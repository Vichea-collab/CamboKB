import { describe, expect, it } from 'vitest';
import { needsPaymentFirst, paymentStatusChoices } from './payment';

describe('what an admin may set a payment to', () => {
  const choices = (
    method: 'COD' | 'KHQR',
    status: Parameters<typeof paymentStatusChoices>[0]['status'],
    order: Parameters<typeof paymentStatusChoices>[1] = 'PENDING',
  ) => paymentStatusChoices({ method, status }, order);

  it('can mark money that is still owed as paid, and nothing else', () => {
    expect(choices('KHQR', 'PENDING')).toEqual(['PAID']);
    expect(choices('COD', 'UNPAID')).toEqual(['PAID']);
  });

  it('can record a KHQR payment that turned out to have arrived after the order closed', () => {
    expect(choices('KHQR', 'UNPAID', 'CANCELLED')).toEqual(['PAID']);
    expect(choices('KHQR', 'EXPIRED', 'CANCELLED')).toEqual(['PAID']);
  });

  it('has no cash to collect on a cancelled order', () => {
    expect(choices('COD', 'UNPAID', 'CANCELLED')).toEqual([]);
  });

  it('can refund what was paid, and undo a cash payment recorded by mistake', () => {
    expect(choices('COD', 'PAID')).toEqual(['UNPAID', 'REFUNDED']);
    expect(choices('KHQR', 'PAID', 'CONFIRMED')).toEqual(['REFUNDED']);
  });

  it('keeps the refund reminder: a paid, cancelled order can only be refunded', () => {
    expect(choices('COD', 'PAID', 'CANCELLED')).toEqual(['REFUNDED']);
    expect(choices('KHQR', 'PAID', 'CANCELLED')).toEqual(['REFUNDED']);
  });

  it('can take back a refund marked by mistake', () => {
    expect(choices('KHQR', 'REFUNDED', 'CANCELLED')).toEqual(['PAID']);
  });
});

describe('orders that must be paid before they move on', () => {
  it('lets a parcel that is already on the way be delivered, even if the money was sent back', () => {
    expect(needsPaymentFirst({ method: 'KHQR', status: 'REFUNDED' }, 'SHIPPING')).toBe(false);
    expect(needsPaymentFirst({ method: 'KHQR', status: 'REFUNDED' }, 'PACKED')).toBe(true);
    expect(needsPaymentFirst({ method: 'KHQR', status: 'PENDING' }, 'SHIPPING')).toBe(true);
  });

  it('is only KHQR without the money', () => {
    expect(needsPaymentFirst({ method: 'KHQR', status: 'PENDING' })).toBe(true);
    expect(needsPaymentFirst({ method: 'KHQR', status: 'REFUNDED' })).toBe(true);
    expect(needsPaymentFirst({ method: 'KHQR', status: 'PAID' })).toBe(false);
    expect(needsPaymentFirst({ method: 'COD', status: 'UNPAID' })).toBe(false);
    expect(needsPaymentFirst(null)).toBe(false);
  });
});
