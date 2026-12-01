import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../shared/lib/api', async (orig) => ({
  ...(await orig<typeof import('../../shared/lib/api')>()),
  api: vi.fn(),
}));
vi.mock('../../shared/ui/MapPicker', () => ({
  default: () => <div data-testid="map-picker" />,
}));
vi.mock('./components/TelegramStatus', () => ({
  TelegramStatus: () => null,
}));

import { api } from '../../shared/lib/api';
import SettingsPage from './Settings';

const baseSettings = () => ({
  storeName: 'Cambo Keyboard Supply',
  telegramNotify: true,
  info: { phone: '', telegram: '', facebook: '', address: '', hours: '', warranty: '' },
  delivery: {
    store: { lat: 11.5714, lng: 104.8872 },
    phnomPenhStandardFeeCents: 150,
    provinceFeeCents: 200,
    grabBeyondFeeCents: 250,
    grabTiers: [
      { maxKm: 3, feeCents: 150 },
      { maxKm: 5, feeCents: 200 },
    ],
  },
});

function renderSettings() {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <SettingsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('admin settings delivery fees', () => {
  beforeEach(() => {
    vi.mocked(api).mockImplementation(async (path: string) => {
      if (path === '/admin/settings') return baseSettings();
      return {};
    });
  });

  it('aligns top fee inputs vertically even when labels wrap differently', async () => {
    renderSettings();
    const pp = await screen.findByLabelText('Phnom Penh, standard ($)');
    const prov = screen.getByLabelText('Province ($)');
    const beyond = screen.getByLabelText('Grab, beyond last tier ($)');

    expect(pp.closest('label')).toHaveClass('flex', 'flex-col', 'justify-between');
    expect(prov.closest('label')).toHaveClass('flex', 'flex-col', 'justify-between');
    expect(beyond.closest('label')).toHaveClass('flex', 'flex-col', 'justify-between');
  });

  it('keeps remaining tier fees accurate after deleting an earlier tier and supports decimal km edits', async () => {
    renderSettings();
    await screen.findByLabelText('Tier 1 fee');

    await userEvent.click(screen.getByRole('button', { name: 'Remove tier 1' }));

    expect(screen.getByLabelText('Tier 1 km')).toHaveValue('5');
    expect(screen.getByLabelText('Tier 1 fee')).toHaveValue('2.00');
    expect(screen.getByRole('button', { name: 'Remove tier 1' })).toHaveClass('size-12');

    const kmInput = screen.getByLabelText('Tier 1 km');
    await userEvent.clear(kmInput);
    await userEvent.type(kmInput, '3.5');
    expect(kmInput).toHaveValue('3.5');
    await userEvent.tab();
    expect(kmInput).toHaveValue('3.5');
  });
});
