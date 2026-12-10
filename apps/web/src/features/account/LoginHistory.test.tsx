import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

vi.mock('../../shared/lib/api', async (orig) => ({ ...(await orig<typeof import('../../shared/lib/api')>()), api: vi.fn() }));
import { api } from '../../shared/lib/api';
import { useLang } from '../../shared/lib/i18n';
import { LoginHistory } from './LoginHistory';

it('shows the browsers and sign-in times in Cambodia, including after midnight', async () => {
  useLang.getState().setLang('en');
  vi.mocked(api).mockResolvedValue({ items: [
    { id: '1', browser: 'Chrome', operatingSystem: 'macOS', startedAt: '2026-12-10T04:32:00.000Z', isCurrent: true },
    { id: '2', browser: 'Safari', operatingSystem: 'iOS', startedAt: '2026-12-09T17:32:00.000Z', isCurrent: false },
  ] });

  render(
    <QueryClientProvider client={new QueryClient()}>
      <LoginHistory userId="u1" />
    </QueryClientProvider>,
  );

  expect(await screen.findByText('Chrome on macOS')).toBeVisible();
  expect(screen.getByText('Started 10 Dec 2026 at 11:32')).toHaveAttribute('datetime', '2026-12-10T04:32:00.000Z');
  expect(screen.getByText('Started 10 Dec 2026 at 00:32')).toBeVisible();
  expect(screen.getByText('Cambodia time (UTC+7)')).toBeVisible();
  expect(screen.getByText('This session').closest('li')).toHaveTextContent('Chrome on macOS');
});
