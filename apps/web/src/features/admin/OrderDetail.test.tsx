import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../shared/lib/api', async (orig) => ({
  ...(await orig<typeof import('../../shared/lib/api')>()),
  api: vi.fn(),
}));
import { api } from '../../shared/lib/api';
import OrderDetail from './OrderDetail';

const order = (method: 'COD' | 'KHQR', payment: string, status = 'PENDING') => ({
  id: 'o1',
  number: 'CS-250001',
  status,
  createdAt: '2026-11-19T01:00:00.000Z',
  contactName: 'Dara',
  contactPhone: '+85512345678',
  region: 'PROVINCE',
  deliveryService: 'VET',
  addressLine: 'Siem Reap',
  lat: null,
  lng: null,
  distanceKm: null,
  note: null,
  trackingNumber: null,
  subtotalCents: 2100,
  deliveryFeeCents: 200,
  discountCents: 0,
  totalCents: 2300,
  promoCode: null,
  items: [],
  events: [],
  payment: { method, status: payment, amountCents: 2300, paidAt: null, payBefore: null },
  customer: { id: 'u1', name: 'Dara', telegramUsername: null },
});

function show(data: ReturnType<typeof order>) {
  vi.mocked(api).mockImplementation(async () => data);
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <MemoryRouter initialEntries={['/admin/orders/o1']}>
        <Routes>
          <Route path="/admin/orders/:id" element={<OrderDetail />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
const paymentChoices = async () => {
  await userEvent.click(await screen.findByLabelText('Payment status'));
  return (await screen.findAllByRole('radio')).map((r) => r.textContent);
};

describe('Admin order: payment', () => {
  beforeEach(() => vi.mocked(api).mockReset());

  it('offers only to mark a waiting KHQR order paid', async () => {
    show(order('KHQR', 'PENDING'));
    expect(await paymentChoices()).toEqual(['Pending', 'Paid']);
  });

  it('offers only the refund for a paid, cancelled order', async () => {
    show(order('KHQR', 'PAID', 'CANCELLED'));
    expect(await paymentChoices()).toEqual(['Paid', 'Refunded']);
  });

  it('does not offer to confirm an order that is not paid', async () => {
    show(order('KHQR', 'PENDING'));
    expect(await screen.findByRole('button', { name: 'Cancel order' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Confirm order' })).not.toBeInTheDocument();
  });
});
