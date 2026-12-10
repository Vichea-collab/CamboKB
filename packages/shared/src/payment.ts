import type { OrderStatus } from './status';
import type { PaymentMethod, PaymentStatus } from './types';

type Payment = { method: PaymentMethod; status: PaymentStatus };

/**
 * A KHQR order moves forward only once the money is in. Until then it can only be cancelled. The exception is a
 * refund made while the parcel is on the way: it can no longer be cancelled, so it must be able to arrive.
 */
export function needsPaymentFirst(payment: Payment | null | undefined, order?: OrderStatus): boolean {
  if (payment?.method !== 'KHQR' || payment.status === 'PAID') return false;
  return !(payment.status === 'REFUNDED' && order === 'SHIPPING');
}

/**
 * What an admin may change a payment to by hand. The other statuses are only ever set by the system:
 * PENDING when a KHQR order is placed, EXPIRED when its time runs out.
 */
export function paymentStatusChoices(
  { method, status }: Payment,
  order: OrderStatus,
): PaymentStatus[] {
  const cancelled = order === 'CANCELLED';
  // Paid and cancelled means a refund is due: the only way out is to send the money back.
  if (status === 'PAID')
    return method === 'COD' && !cancelled ? ['UNPAID', 'REFUNDED'] : ['REFUNDED'];
  // Cash is never collected for a cancelled order. A KHQR transfer can still have arrived.
  if (method === 'COD' && cancelled && status !== 'REFUNDED') return [];
  return ['PAID'];
}
