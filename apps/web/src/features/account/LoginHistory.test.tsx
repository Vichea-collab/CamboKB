import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

vi.mock('../../shared/lib/api', async (orig) => ({ ...(await orig<typeof import('../../shared/lib/api')>()), api: vi.fn() }));
import { api } from '../../shared/lib/api';
import { useLang } from '../../shared/lib/i18n';
import { LoginHistory } from './LoginHistory';

it('shows Telegram sign-ins, device fallbacks and Cambodia times', async () => {
  useLang.getState().setLang('en');
  vi.mocked(api).mockResolvedValue({ items: [
    { id: '1', browser: 'Chrome', operatingSystem: 'macOS', isTelegramMiniApp: false, startedAt: '2026-12-10T04:32:00.000Z', isCurrent: true },
    { id: '2', browser: null, operatingSystem: 'iOS', isTelegramMiniApp: true, startedAt: '2026-12-09T17:32:00.000Z', isCurrent: false },
    { id: '3', browser: null, operatingSystem: 'macOS', isTelegramMiniApp: false, startedAt: '2026-12-08T09:32:00.000Z', isCurrent: false },
  ] });

  render(
    <QueryClientProvider client={new QueryClient()}>
      <LoginHistory userId="u1" />
    </QueryClientProvider>,
  );

  expect(await screen.findByText('Chrome on macOS')).toBeVisible();
  expect(screen.getByText('Telegram Mini App on iOS')).toBeVisible();
  expect(screen.getByText('macOS device')).toBeVisible();
  expect(screen.getByText('Started 10 Dec 2026 at 11:32')).toHaveAttribute('datetime', '2026-12-10T04:32:00.000Z');
  expect(screen.getByText('Started 10 Dec 2026 at 00:32')).toBeVisible();
  expect(screen.getByText('Cambodia time (UTC+7)')).toBeVisible();
  expect(screen.getByText('This session').closest('li')).toHaveTextContent('Chrome on macOS');
});
