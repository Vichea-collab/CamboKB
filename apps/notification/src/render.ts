import { formatPhone, formatUsd, type EventData, type Lang, type OrderSnapshot } from '@cambo/shared';
import { openOrderUrl, statusLine } from './buttons';

/** What the messages say. Pure functions of the event data: easy to read, easy to test. */

const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const REGION = { PHNOM_PENH: 'Phnom Penh', PROVINCE: 'Province' } as const;
const SERVICE = { GRAB: 'Grab', VET: 'VET Express', JNT: 'J&T Express' } as const;
const PAYMENT = { COD: 'Cash on Delivery', KHQR: 'KHQR' } as const;

const awaitingKhqr = (o: OrderSnapshot) =>
  o.status === 'PENDING' && o.payment?.method === 'KHQR' && o.payment.status === 'PENDING';

/** The shop owner's summary of a new order (HTML). */
export function newOrderAlert(o: OrderSnapshot, webOrigin: string): string {
  return [
    `🛒 <b>New order ${o.number}</b>`,
    statusLine(o.status, awaitingKhqr(o)),
    `👤 ${escapeHtml(o.contactName)} · ${escapeHtml(o.contactPhone)}`,
    `🚚 ${REGION[o.region]} · ${SERVICE[o.deliveryService]}${o.distanceKm !== null ? ` · ${o.distanceKm} km` : ''}`,
    `📍 ${escapeHtml(o.addressLine)}`,
    ...(o.lat !== null && o.lng !== null
      ? [`🗺 <a href="https://maps.google.com/?q=${o.lat},${o.lng}">Open map pin</a>`]
      : o.deliveryService === 'GRAB'
        ? ['⚠️ No map pin: ask the customer where to deliver']
        : []),
    ...(o.note ? [`📝 ${escapeHtml(o.note)}`] : []),
    '',
    ...o.items.map((i) => `${i.quantity} × ${escapeHtml(i.name)} — ${formatUsd(i.lineTotalCents)}`),
    '',
    `Subtotal: ${formatUsd(o.subtotalCents)}`,
    `Delivery: ${formatUsd(o.deliveryFeeCents)}`,
    ...(o.discountCents
      ? [
          `Discount${o.promoCode ? ` (${escapeHtml(o.promoCode)})` : ''}: -${formatUsd(o.discountCents)}`,
        ]
      : []),
    `<b>Total: ${formatUsd(o.totalCents)}</b>`,
    `💳 ${o.payment ? PAYMENT[o.payment.method] : '—'}`,
    // With the "Open order" button (https) the link would only repeat it.
    ...(canOpenInTelegram(webOrigin) ? [] : ['', openOrderUrl(webOrigin, o.id)]),
  ].join('\n');
}

export const paymentReceivedAlert = (o: OrderSnapshot) =>
  `💰 Payment received: order ${o.number}, ${formatUsd(o.totalCents)} via KHQR. The order is confirmed.`;

/** The same message once the order has moved on: with where the order is now. */
export const paymentReceivedUpdate = (o: OrderSnapshot) =>
  `${paymentReceivedAlert(o)}\n${statusLine(o.status)}`;

/** An order was cancelled. Money that already came in has to go back. */
export const cancelledAlert = (o: OrderSnapshot) =>
  o.payment?.status === 'PAID'
    ? `⚠️ Order ${o.number} was cancelled, but ${formatUsd(o.totalCents)} was already paid via ${PAYMENT[o.payment.method]}: please refund the customer.`
    : `❌ Order ${o.number} (${formatUsd(o.totalCents)}) was cancelled.`;

export const refundedAlert = (o: OrderSnapshot) => `💸 Order ${o.number}: ${formatUsd(o.totalCents)} marked as refunded.`;

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Yesterday in a few lines, then what is waiting to be done. Lines that would say 0 are left out. */
export function dailySummary(d: EventData<'shop.daily_summary'>): string {
  const day = new Date(`${d.date}T00:00:00Z`).toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  });
  const todo = [
    ...(d.pending ? [`• ${count(d.pending, 'order', 'orders')} waiting`] : []),
    ...(d.refundsDue ? [`• ${count(d.refundsDue, 'refund', 'refunds')} to send`] : []),
    ...(d.lowStock ? [`• ${count(d.lowStock, 'product', 'products')} low or sold out`] : []),
  ];
  return [
    `📊 ${day.replace(',', '')}`,
    '',
    d.orders ? `🛒 ${count(d.orders, 'order', 'orders')} · ${formatUsd(d.revenueCents)}` : 'No orders.',
    ...(d.cancelled ? [`❌ ${d.cancelled} cancelled`] : []),
    ...(d.newCustomers ? [`👤 ${count(d.newCustomers, 'new customer', 'new customers')}`] : []),
    ...(todo.length ? ['', 'To do now:', ...todo] : []),
  ].join('\n');
}

/** Stock running low, or gone: the owner can open the product to restock. */
export function lowStockAlert(p: { productId: string; name: string; stock: number }, webOrigin: string): string {
  const head = p.stock === 0 ? `🚫 <b>Sold out</b>: ${escapeHtml(p.name)}` : `⚠️ <b>Low stock</b>: ${escapeHtml(p.name)} — only ${p.stock} left.`;
  return [head, `${webOrigin}/admin/products/${p.productId}`].join('\n');
}

export const newCustomerAlert = (c: { name: string; phone: string; telegramUsername: string | null }) =>
  `👋 <b>New customer</b>: ${escapeHtml(c.name)} · ${escapeHtml(formatPhone(c.phone))}${c.telegramUsername ? ` · @${escapeHtml(c.telegramUsername)}` : ''}`;

/** Telegram only opens a Mini App from an https address. On http (local development) the message carries a plain link. */
export const canOpenInTelegram = (webOrigin: string) => webOrigin.startsWith('https://');
export const orderUrl = (webOrigin: string, number: string) =>
  `${webOrigin}/account/orders/${encodeURIComponent(number)}`;

export const payUrl = (webOrigin: string, number: string) =>
  `${webOrigin}/orders/${encodeURIComponent(number)}/pay`;

export type CustomerKind = 'placed' | 'status' | 'paid' | 'expired' | 'tracking' | 'reminder' | 'refunded';

const STATUS_MESSAGE: Record<Lang, Record<string, string>> = {
  en: {
    CONFIRMED: '👍 Your order {n} is confirmed.',
    PACKED: '📦 Your order {n} is packed and ready.',
    SHIPPING: '🚚 Your order {n} is on the way.',
    DELIVERED: '🎉 Your order {n} was delivered. Thank you for shopping with us!',
    CANCELLED: '❌ Your order {n} was cancelled. Message us if this is a surprise.',
  },
  km: {
    CONFIRMED: '👍 ការបញ្ជាទិញ {n} របស់អ្នកត្រូវបានបញ្ជាក់។',
    PACKED: '📦 ការបញ្ជាទិញ {n} របស់អ្នកត្រូវបានវេចខ្ចប់រួចរាល់។',
    SHIPPING: '🚚 ការបញ្ជាទិញ {n} របស់អ្នកកំពុងដឹកជញ្ជូន។',
    DELIVERED: '🎉 ការបញ្ជាទិញ {n} របស់អ្នកបានដឹកដល់ហើយ។ សូមអរគុណសម្រាប់ការទិញទំនិញ!',
    CANCELLED: '❌ ការបញ្ជាទិញ {n} របស់អ្នកត្រូវបានបោះបង់។ សូមផ្ញើសារមកយើងបើមានចម្ងល់។',
  },
};

const CUSTOMER_TEXT: Record<
  Lang,
  {
    placedKhqr: string;
    placed: string;
    paid: string;
    refunded: string;
    /** Refunded, but the order was not cancelled. */
    refundedOpen: string;
    /** An unpaid KHQR order was cancelled: the customer may have saved its QR. */
    cancelledUnpaid: string;
    expired: string;
    reminder: string;
    tracking: string;
    fallbackStatus: string;
    moreItems: (n: number) => string;
    minute: (n: number) => string;
    orderAgainBtn: string;
    payNowBtn: string;
    viewOrderBtn: string;
  }
> = {
  en: {
    placedKhqr:
      '🧾 We received your order {n}. Pay {total} with KHQR within {hold} minutes to confirm it.',
    placed: '✅ We received your order {n}. Total {total}. We will confirm it shortly.',
    paid: '💳 Payment received for order {n} ({total}). Your order is confirmed.',
    refunded:
      '💸 We sent back {total} for your cancelled order {n}. It should reach your bank account shortly. Message us if it does not arrive.',
    refundedOpen:
      '💸 We sent back {total} for your order {n}. It should reach your bank account shortly. Message us if it does not arrive.',
    cancelledUnpaid:
      "❌ Your order {n} was cancelled. Please don't pay its QR. If you already paid, we will refund you.",
    expired:
      "⏰ Order {n} expired because it wasn't paid within {hold} minutes. You can order again any time.",
    reminder:
      '⏳ Order {n} is still waiting for payment. Pay {total} with KHQR within {mins}, or the order will be cancelled.',
    tracking:
      "📮 Tracking number for order {n}: {tracking} ({carrier}). Use it on the carrier's app or website to follow your parcel.",
    fallbackStatus: '📌 Your order {n} is now {status}.',
    moreItems: (n) => `• and ${n} more`,
    minute: (n) => `${n} ${n === 1 ? 'minute' : 'minutes'}`,
    orderAgainBtn: '🛒 Order again',
    payNowBtn: '💳 Pay now',
    viewOrderBtn: '📦 View my order',
  },
  km: {
    placedKhqr:
      '🧾 យើងបានទទួលការបញ្ជាទិញ {n}។ សូមបង់ប្រាក់ {total} តាម KHQR ក្នុងរយៈពេល {hold} នាទី ដើម្បីបញ្ជាក់។',
    placed: '✅ យើងបានទទួលការបញ្ជាទិញ {n}។ សរុប {total}។ យើងនឹងបញ្ជាក់ជូនក្នុងពេលឆាប់ៗ។',
    paid: '💳 បានទទួលការបង់ប្រាក់សម្រាប់ការបញ្ជាទិញ {n} ({total})។ ការបញ្ជាទិញរបស់អ្នកត្រូវបានបញ្ជាក់។',
    refunded:
      '💸 យើងបានផ្ញើប្រាក់ {total} ត្រឡប់វិញសម្រាប់ការបញ្ជាទិញដែលបានបោះបង់ {n}។ ប្រាក់នឹងចូលគណនីធនាគាររបស់អ្នកក្នុងពេលឆាប់ៗ។',
    refundedOpen:
      '💸 យើងបានផ្ញើប្រាក់ {total} ត្រឡប់វិញសម្រាប់ការបញ្ជាទិញ {n}។ ប្រាក់នឹងចូលគណនីធនាគាររបស់អ្នកក្នុងពេលឆាប់ៗ។',
    cancelledUnpaid:
      '❌ ការបញ្ជាទិញ {n} របស់អ្នកត្រូវបានបោះបង់។ សូមកុំបង់ប្រាក់តាម QR របស់វា។ ប្រសិនបើអ្នកបានបង់រួចហើយ យើងនឹងសងប្រាក់វិញជូនអ្នក។',
    expired:
      '⏰ ការបញ្ជាទិញ {n} បានផុតកំណត់ដោយសារមិនបានបង់ប្រាក់ក្នុងរយៈពេល {hold} នាទី។ អ្នកអាចបញ្ជាទិញម្ដងទៀតបានគ្រប់ពេល។',
    reminder:
      '⏳ ការបញ្ជាទិញ {n} កំពុងរង់ចាំការបង់ប្រាក់។ សូមបង់ប្រាក់ {total} តាម KHQR ក្នុងរយៈពេល {mins} បើមិនដូច្នោះទេការបញ្ជាទិញនឹងត្រូវបោះបង់។',
    tracking:
      '📮 លេខតាមដានសម្រាប់ការបញ្ជាទិញ {n}៖ {tracking} ({carrier})។ ប្រើវាលើកម្មវិធី ឬគេហទំព័រដឹកជញ្ជូនដើម្បីតាមដានកញ្ចប់។',
    fallbackStatus: '📌 ការបញ្ជាទិញ {n} របស់អ្នកឥឡូវនេះគឺ {status}។',
    moreItems: (n) => `• និង ${n} មុខទៀត`,
    minute: (n) => `${n} នាទី`,
    orderAgainBtn: '🛒 បញ្ជាទិញម្ដងទៀត',
    payNowBtn: '💳 បង់ប្រាក់ឥឡូវនេះ',
    viewOrderBtn: '📦 មើលការបញ្ជាទិញរបស់ខ្ញុំ',
  },
};

const ITEMS_SHOWN = 5;
/** What was ordered, a few lines at most. Plain text: customer messages are not HTML. */
const itemLines = (o: OrderSnapshot, lang: Lang) => [
  ...o.items.slice(0, ITEMS_SHOWN).map((i) => `• ${i.quantity} × ${i.name}`),
  ...(o.items.length > ITEMS_SHOWN ? [CUSTOMER_TEXT[lang].moreItems(o.items.length - ITEMS_SHOWN)] : []),
];

/** The customer's message for one thing that happened to their order. Internal admin notes are never included. */
export function customerMessage(
  kind: CustomerKind,
  o: OrderSnapshot,
  ctx: { webOrigin: string; lang?: Lang; holdMinutes?: number; minutesLeft?: number },
): string {
  const lang: Lang = ctx.lang ?? 'en';
  const c = CUSTOMER_TEXT[lang];
  let text: string;
  if (kind === 'placed') {
    text = awaitingKhqr(o) ? c.placedKhqr : c.placed;
  } else if (kind === 'paid') text = c.paid;
  else if (kind === 'refunded') text = o.status === 'CANCELLED' ? c.refunded : c.refundedOpen;
  else if (kind === 'status' && o.status === 'CANCELLED' && o.payment?.method === 'KHQR' && o.payment.status === 'UNPAID')
    text = c.cancelledUnpaid;
  else if (kind === 'expired') text = c.expired;
  else if (kind === 'reminder') text = c.reminder;
  else if (kind === 'tracking') text = c.tracking;
  else text = STATUS_MESSAGE[lang][o.status] ?? c.fallbackStatus;
  const filled = text
    .replace('{n}', o.number)
    .replace('{total}', formatUsd(o.totalCents))
    .replace('{hold}', String(ctx.holdMinutes ?? 10))
    .replace('{status}', o.status.toLowerCase())
    .replace('{mins}', c.minute(ctx.minutesLeft ?? 1))
    .replace('{tracking}', o.trackingNumber ?? '')
    .replace('{carrier}', SERVICE[o.deliveryService]);
  const body = kind === 'placed' ? [filled, '', ...itemLines(o, lang)].join('\n') : filled;
  // With the button (https) the link would only repeat it.
  return canOpenInTelegram(ctx.webOrigin)
    ? body
    : [body, '', kind === 'reminder' ? payUrl(ctx.webOrigin, o.number) : orderUrl(ctx.webOrigin, o.number)].join('\n');
}

/** The button under a customer's message: opens their order (or the shop, after an expired order) as a Mini App. */
export function customerKeyboard(
  kind: CustomerKind,
  o: OrderSnapshot,
  webOrigin: string,
  lang: Lang = 'en',
) {
  if (!canOpenInTelegram(webOrigin)) return undefined;
  const c = CUSTOMER_TEXT[lang];
  const button =
    kind === 'expired'
      ? { text: c.orderAgainBtn, web_app: { url: webOrigin } }
      : kind === 'reminder' || (kind === 'placed' && awaitingKhqr(o))
        ? { text: c.payNowBtn, web_app: { url: payUrl(webOrigin, o.number) } }
        : { text: c.viewOrderBtn, web_app: { url: orderUrl(webOrigin, o.number) } };
  return { inline_keyboard: [[button]] };
}

type Entity = { type: string; offset: number; length: number; [k: string]: unknown };
const STATUS_LINE = /^\S+ Status: [^\n]*$/m;

/**
 * The message text with its status line replaced (or added under the title, for a message sent before the line existed).
 * Telegram hands back a message as plain text plus entities (bold, links), so entities after the change move with it.
 * Offsets count UTF-16 units, which is what JavaScript string lengths count too.
 */
export function withStatusLine(text: string, entities: Entity[] | undefined, line: string) {
  const found = STATUS_LINE.exec(text);
  const at = found ? found.index : (text.indexOf('\n') < 0 ? text.length : text.indexOf('\n')) + 1;
  const removed = found ? found[0].length : 0;
  const insert = found ? line : text.indexOf('\n') < 0 ? `\n${line}` : `${line}\n`;
  const delta = insert.length - removed;
  return {
    text: text.slice(0, at) + insert + text.slice(at + removed),
    entities: entities?.map((e) => (e.offset >= at + removed ? { ...e, offset: e.offset + delta } : e)),
  };
}
