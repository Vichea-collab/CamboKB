import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../shared/lib/api', async (orig) => ({ ...(await orig<typeof import('../../shared/lib/api')>()), api: vi.fn() }));
import { api } from '../../shared/lib/api';
import { Footer } from '../../app/Footer';
import Contact from './ContactPage';
import Delivery from './DeliveryPage';
import Privacy from './PrivacyPage';
import Warranty from './WarrantyPage';

const store = (info: Partial<Record<string, string>> = {}) => ({
  storeName: 'Cambo Supply',
  info: { phone: '', telegram: '', facebook: '', address: '', hours: '', warranty: '', ...info },
  delivery: {
    provinceFeeCents: 200,
    phnomPenhStandardFeeCents: 150,
    grabTiers: [
      { maxKm: 3, feeCents: 150 },
      { maxKm: 5, feeCents: 200 },
    ],
    grabBeyondFeeCents: 250,
  },
});

const renderPage = (node: React.ReactNode, data = store()) => {
  vi.mocked(api).mockResolvedValue(data);
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>{node}</MemoryRouter>
    </QueryClientProvider>,
  );
};

describe('info pages', () => {
  beforeEach(() => vi.mocked(api).mockReset());

  it('offers a back link to the shop', async () => {
    renderPage(<Contact />);
    expect(await screen.findByRole('link', { name: 'Back to the shop' })).toHaveAttribute('href', '/');
  });

  it('Contact shows only the details the owner has filled in', async () => {
    renderPage(<Contact />, store({ phone: '087 522 210', telegram: 'Cambo_KB_Bot', hours: 'Daily 8:00–20:00' }));
    expect(await screen.findByRole('link', { name: /087 522 210/ })).toHaveAttribute('href', 'tel:+85587522210');
    expect(screen.getByRole('link', { name: /@Cambo_KB_Bot/ })).toHaveAttribute('href', 'https://t.me/Cambo_KB_Bot');
    expect(screen.getByText('Daily 8:00–20:00')).toBeInTheDocument();
    expect(screen.queryByText(/Facebook/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Address/)).not.toBeInTheDocument();
  });

  it('Contact says so when nothing is configured yet', async () => {
    renderPage(<Contact />);
    expect(await screen.findByText(/contact details are coming soon/i)).toBeInTheDocument();
  });

  it('Delivery quotes the live fees from the store settings', async () => {
    renderPage(<Delivery />);
    expect(await screen.findByText(/Up to 3 km/)).toBeInTheDocument();
    expect(screen.getByText(/Up to 5 km/)).toBeInTheDocument();
    expect(screen.getAllByText('$1.50').length).toBeGreaterThan(0);
    expect(screen.getByText('$2.50')).toBeInTheDocument();
    expect(screen.getAllByText('$2.00').length).toBeGreaterThan(0);
  });

  it("Warranty shows the owner's text, or a safe default that promises nothing specific", async () => {
    renderPage(<Warranty />, store({ warranty: 'Keyboards: 7 days for defects.\n\nMice: 3 days.' }));
    expect(await screen.findByText('Keyboards: 7 days for defects.')).toBeInTheDocument();
    expect(screen.getByText('Mice: 3 days.')).toBeInTheDocument();
  });

  it('Warranty falls back to a default when the owner has not written one', async () => {
    renderPage(<Warranty />);
    expect(await screen.findByText(/ask us before you buy/i)).toBeInTheDocument();
  });

  it('Privacy explains what is collected and why', async () => {
    renderPage(<Privacy />);
    expect(await screen.findByRole('heading', { name: 'Privacy' })).toBeInTheDocument();
    expect(screen.getAllByText(/phone number/i).length).toBeGreaterThan(0);
    expect(screen.getByText(/never sell/i)).toBeInTheDocument();
  });
});

describe('footer', () => {
  it('links to every info page and shows the phone when set', async () => {
    renderPage(<Footer />, store({ phone: '087 522 210' }));
    for (const name of ['Contact', 'Delivery', 'Warranty & returns', 'Privacy']) {
      expect(await screen.findByRole('link', { name })).toBeInTheDocument();
    }
    expect(screen.getByRole('link', { name: 'Call us 087 522 210' })).toHaveAttribute('href', 'tel:+85587522210');
  });

  it('offers a Telegram button (a leading @ is ignored) and hides it when not set', async () => {
    const { unmount } = renderPage(<Footer />, store({ telegram: '@Cambo_KB_Bot' }));
    expect(await screen.findByRole('link', { name: 'Message us on Telegram' })).toHaveAttribute(
      'href',
      'https://t.me/Cambo_KB_Bot',
    );
    unmount();
    renderPage(<Footer />, store({ phone: '087 522 210' }));
    await screen.findByRole('link', { name: 'Call us 087 522 210' });
    expect(screen.queryByRole('link', { name: 'Message us on Telegram' })).not.toBeInTheDocument();
  });

  it('shows the Admin link only to admins', async () => {
    const as = (user: { role: string } | null) =>
      vi.mocked(api).mockImplementation(async (path: string) => (path === '/auth/session' ? { user } : store()));
    const wrap = (node: React.ReactNode) => (
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter>{node}</MemoryRouter>
      </QueryClientProvider>
    );
    as({ role: 'ADMIN' });
    const admin = render(wrap(<Footer />));
    expect(await screen.findByRole('link', { name: 'Admin' })).toHaveAttribute('href', '/admin');
    admin.unmount();
    as({ role: 'CUSTOMER' });
    render(wrap(<Footer />));
    await screen.findByRole('link', { name: 'Privacy' });
    expect(screen.queryByRole('link', { name: 'Admin' })).not.toBeInTheDocument();
  });
});
