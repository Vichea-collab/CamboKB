import { canTransition, needsPaymentFirst, type OrderStatus } from '@cambo/shared';
import type { AppDeps } from '../../http/app';
import { AppError, notFound } from '../../http/errors';
import { publishAdminEvent } from '../../lib/events';
import { kickEvents } from '../events/outbox';
import { announceStatusChanged } from '../events/snapshot';
import { cancelOrder } from './orders';

/** Tell the open admin screens an order (or its payment) changed. Never throws. */
export async function publishOrderUpdate(
  deps: AppDeps,
  orderId: string,
  kind: 'order' | 'payment' = 'order',
): Promise<void> {
  try {
    const o = await deps.prisma.order.findUnique({
      where: { id: orderId },
      select: { number: true, status: true, payment: { select: { status: true } } },
    });
    if (!o) return;
    if (kind === 'payment')
      publishAdminEvent({
        type: 'payment.updated',
        orderId,
        number: o.number,
        status: o.payment?.status ?? 'UNPAID',
      });
    else publishAdminEvent({ type: 'order.updated', orderId, number: o.number, status: o.status });
  } catch (err) {
    deps.logger.warn({ err, orderId }, 'could not publish live order update');
  }
}

/**
 * Move an order to a new status: checks the move is allowed, gives stock back on a
 * cancellation, records who did it, then tells the customer (Telegram) and the open
 * admin screens. Used by the admin screen and by the Telegram order buttons.
 * Throws AppError 404 / 409.
 */
export async function changeOrderStatus(
  deps: AppDeps,
  id: string,
  status: OrderStatus,
  actorUserId: string | null,
  note?: string,
): Promise<{ number: string; from: OrderStatus; paidOnDelivery: boolean }> {
  const { prisma } = deps;
  const result = await prisma.$transaction(async (tx) => {
    // Payment before order, the same order the bank confirmation locks them in, so the two cannot deadlock.
    await tx.$queryRaw`SELECT id FROM "Payment" WHERE "orderId" = ${id}::uuid FOR UPDATE`;
    await tx.$queryRaw`SELECT id FROM "Order" WHERE id = ${id}::uuid FOR UPDATE`;
    const order = await tx.order.findUnique({ where: { id }, include: { items: true, payment: true } });
    if (!order) throw notFound('Order');
    if (!canTransition(order.status, status)) {
      throw new AppError(
        409,
        'INVALID_TRANSITION',
        `Can't change an order from ${order.status} to ${status}`,
        { status: order.status, number: order.number },
      );
    }
    if (status !== 'CANCELLED' && needsPaymentFirst(order.payment, order.status)) {
      throw new AppError(
        409,
        'PAYMENT_REQUIRED',
        order.payment?.status === 'REFUNDED'
          ? "This order's payment was refunded, so it can only be cancelled."
          : "This order isn't paid yet. It can only be cancelled until the KHQR payment is in.",
      );
    }
    if (status === 'CANCELLED') await cancelOrder(tx, order, actorUserId, note);
    else {
      await tx.order.update({ where: { id }, data: { status } });
      await tx.orderStatusEvent.create({
        data: {
          orderId: id,
          fromStatus: order.status,
          toStatus: status,
          note: note ?? null,
          actorUserId,
        },
      });
    }
    // Cash on delivery is collected at the door, so a delivered COD order is a paid one. Done before the
    // announcement so the messages and reports already show it as paid. (KHQR is paid by the bank's confirmation.)
    let paidOnDelivery = false;
    if (status === 'DELIVERED') {
      const { count } = await tx.payment.updateMany({
        where: { orderId: id, method: 'COD', status: { not: 'PAID' } },
        data: { status: 'PAID', paidAt: new Date() },
      });
      paidOnDelivery = count > 0;
    }
    await announceStatusChanged(tx, id);
    return { number: order.number, from: order.status, paidOnDelivery };
  });
  // A cancellation gave stock back.
  if (status === 'CANCELLED') await deps.cache.invalidate('catalog');
  kickEvents(deps);
  void publishOrderUpdate(deps, id);
  if (result.paidOnDelivery) void publishOrderUpdate(deps, id, 'payment');
  return result;
}
