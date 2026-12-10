import { beforeEach, describe, expect, it } from 'vitest';
import {
  createProduct,
  createTestApp,
  resetDb,
  signedInAgent,
  WEB_ORIGIN,
} from '../../../test/helpers';
import { sweepKhqrPayments } from '../payments/khqr';

type Ctx = Awaited<ReturnType<typeof createTestApp>>;
type Agent = Awaited<ReturnType<typeof signedInAgent>>['agent'];
const MIN = 60_000;

describe('what can happen to an order, given its payment', () => {
  let ctx: Ctx;
  let admin: Agent;
  let customer: Agent;
  let product: Awaited<ReturnType<typeof createProduct>>;

  beforeEach(async () => {
    await resetDb();
    ctx = await createTestApp();
    ({ agent: admin } = await signedInAgent(ctx.app, ctx.prisma, { role: 'ADMIN' }));
    ({ agent: customer } = await signedInAgent(ctx.app, ctx.prisma, { name: 'Dara' }));
    product = await createProduct(ctx.prisma, { priceCents: 2100, stock: 20 });
  });

  const place = async (method: 'COD' | 'KHQR' = 'KHQR') => {
    const res = await customer
      .post('/api/v1/orders')
      .set('Origin', WEB_ORIGIN)
      .send({
        items: [{ productId: product.id, quantity: 2 }],
        region: method === 'COD' ? 'PHNOM_PENH' : 'PROVINCE',
        deliveryService: 'VET',
        contactName: 'Dara',
        contactPhone: '012345678',
        addressLine: 'Siem Reap',
        paymentMethod: method,
      });
    expect(res.status).toBe(201);
    return res.body as { id: string; number: string; totalCents: number };
  };
  const adminPost = (path: string, body: object) =>
    admin.post(`/api/v1/admin/orders/${path}`).set('Origin', WEB_ORIGIN).send(body);
  const setStatus = (id: string, status: string) => adminPost(`${id}/status`, { status });
  const setPayment = (id: string, status: string) => adminPost(`${id}/payment`, { status });
  const saved = (id: string) =>
    ctx.prisma.order.findUniqueOrThrow({ where: { id }, include: { payment: true } });
  const stock = async () =>
    (await ctx.prisma.product.findUniqueOrThrow({ where: { id: product.id } })).stock;
  const view = async (number: string) =>
    (await customer.get(`/api/v1/orders/${number}/payment`)).body;
  const closeWindow = (orderId: string) =>
    ctx.prisma.payment.update({
      where: { orderId },
      data: { expiresAt: new Date(Date.now() - 3 * MIN), lastCheckedAt: null },
    });
  const payAtBank = async (orderId: string, amount: number) => {
    const code = await ctx.prisma.khqrCode.findFirstOrThrow({ where: { payment: { orderId } } });
    ctx.bakong.pay(code.md5, { amount });
  };
  const queued = async (type: string) =>
    (await ctx.prisma.serviceEvent.findMany({ where: { type } })).map((r) => r.payload);

  describe('cancelling an unpaid KHQR order', () => {
    it('closes the payment and takes the QR away from the customer', async () => {
      const o = await place();
      expect((await setStatus(o.id, 'CANCELLED')).body.payment.status).toBe('UNPAID');
      expect(await view(o.number)).toMatchObject({ status: 'UNPAID', khqr: null, canRenew: false });
      const renew = await customer
        .post(`/api/v1/orders/${o.number}/payment/khqr`)
        .set('Origin', WEB_ORIGIN);
      expect(renew.status).toBe(409);
    });

    it('stays in the admin list as cancelled after the payment window closes', async () => {
      const o = await place();
      await setStatus(o.id, 'CANCELLED');
      await closeWindow(o.id);
      expect(await sweepKhqrPayments(ctx.deps)).toMatchObject({ expired: 0 });
      expect((await saved(o.id)).payment!.status).toBe('UNPAID');
      expect((await admin.get('/api/v1/admin/orders')).body.total).toBe(1);
      expect((await admin.get('/api/v1/admin/orders/counts')).body.CANCELLED).toBe(1);
    });

    it('still catches money paid with a saved QR, and asks for a refund', async () => {
      const o = await place();
      await setStatus(o.id, 'CANCELLED');
      await payAtBank(o.id, o.totalCents / 100);
      expect(await sweepKhqrPayments(ctx.deps)).toMatchObject({ paid: 1 });
      expect(await saved(o.id)).toMatchObject({ status: 'CANCELLED', payment: { status: 'PAID' } });
      expect((await admin.get('/api/v1/admin/stats')).body.refundsDue).toHaveLength(1);
    });

    it('stops asking the bank once the QR can no longer be paid', async () => {
      const o = await place();
      await setStatus(o.id, 'CANCELLED');
      await closeWindow(o.id);
      await sweepKhqrPayments(ctx.deps);
      const asked = ctx.bakong.calls.length;
      await ctx.prisma.payment.updateMany({ data: { lastCheckedAt: null } });
      await sweepKhqrPayments(ctx.deps);
      expect(ctx.bakong.calls).toHaveLength(asked);
    });

    it('stops asking after the QR runs out, even if the wrong amount came in', async () => {
      const o = await place();
      await setStatus(o.id, 'CANCELLED');
      await payAtBank(o.id, 1);
      await closeWindow(o.id);
      await sweepKhqrPayments(ctx.deps);
      const asked = ctx.bakong.calls.length;
      await ctx.prisma.payment.updateMany({ data: { lastCheckedAt: null } });
      await sweepKhqrPayments(ctx.deps);
      expect(ctx.bakong.calls).toHaveLength(asked);
    });

    it('does not mark an order that was left open before this rule as expired', async () => {
      const o = await place();
      await ctx.prisma.order.update({ where: { id: o.id }, data: { status: 'DELIVERED' } });
      await closeWindow(o.id);
      await sweepKhqrPayments(ctx.deps);
      expect((await saved(o.id)).payment!.status).toBe('UNPAID');
    });
  });

  describe('moving an unpaid KHQR order forward', () => {
    it.each(['CONFIRMED', 'PACKED', 'SHIPPING', 'DELIVERED'])('is refused: %s', async (to) => {
      const o = await place();
      const res = await setStatus(o.id, to);
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('PAYMENT_REQUIRED');
      expect((await saved(o.id)).status).toBe('PENDING');
    });
  });

  describe('refunding a KHQR order before it is delivered', () => {
    const paidAndRefunded = async (stage: 'CONFIRMED' | 'SHIPPING') => {
      const o = await place();
      await setPayment(o.id, 'PAID');
      if (stage === 'SHIPPING') await setStatus(o.id, 'SHIPPING');
      expect((await setPayment(o.id, 'REFUNDED')).status).toBe(200);
      return o;
    };

    it('leaves only cancelling, and says it was refunded', async () => {
      const o = await paidAndRefunded('CONFIRMED');
      const res = await setStatus(o.id, 'PACKED');
      expect(res.status).toBe(409);
      expect(res.body.error.message).toMatch(/refunded/);
      expect((await setStatus(o.id, 'CANCELLED')).status).toBe(200);
    });

    it('does not strand a parcel that is already on the way', async () => {
      const o = await paidAndRefunded('SHIPPING');
      expect((await setStatus(o.id, 'DELIVERED')).status).toBe(200);
    });
  });

  describe('changing the payment by hand', () => {
    it('confirms the order and tells the customer when KHQR is marked paid', async () => {
      const o = await place();
      const res = await setPayment(o.id, 'PAID');
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ status: 'CONFIRMED', payment: { status: 'PAID' } });
      expect(res.body.events.at(-1)).toMatchObject({
        fromStatus: 'PENDING',
        toStatus: 'CONFIRMED',
      });
      expect(await queued('payment.confirmed')).toHaveLength(1);
    });

    it('leaves a cash order where it is when it is marked paid', async () => {
      const o = await place('COD');
      expect((await setPayment(o.id, 'PAID')).body.status).toBe('PENDING');
      expect(await queued('payment.confirmed')).toHaveLength(0);
    });

    it.each(['FAILED', 'EXPIRED', 'REFUNDED', 'UNPAID'])(
      'refuses to set an unpaid KHQR order to %s, which would hold its stock for good',
      async (status) => {
        const o = await place();
        const res = await setPayment(o.id, status);
        expect(res.status).toBe(409);
        expect(res.body.error.code).toBe('PAYMENT_CHANGE_NOT_ALLOWED');
        expect((await saved(o.id)).payment!.status).toBe('PENDING');
        expect(await stock()).toBe(18);
      },
    );

    it('cannot make a refund that is due disappear', async () => {
      const o = await place();
      await setPayment(o.id, 'PAID');
      await setStatus(o.id, 'CANCELLED');
      expect((await setPayment(o.id, 'UNPAID')).status).toBe(409);
      expect((await admin.get('/api/v1/admin/stats')).body.refundsDue).toHaveLength(1);
    });
  });

  describe('the numbers on the dashboard', () => {
    it('count a KHQR order only once the money is in', async () => {
      const cash = await place('COD');
      const khqr = await place();
      const before = (await admin.get('/api/v1/admin/stats')).body;
      expect(before.today).toEqual({ orders: 1, revenueCents: cash.totalCents });
      expect(before.week).toEqual({ orders: 1, revenueCents: cash.totalCents });
      expect(before.pendingCount).toBe(1);
      expect(before.khqrWaitingCount).toBe(1);

      await payAtBank(khqr.id, khqr.totalCents / 100);
      await sweepKhqrPayments(ctx.deps);
      const after = (await admin.get('/api/v1/admin/stats')).body;
      expect(after.today).toEqual({ orders: 2, revenueCents: cash.totalCents + khqr.totalCents });
      expect(after.khqrWaitingCount).toBe(0);
    });
  });
});
