import type { LoginHistoryEntry } from '@cambo/shared';
import { useQuery } from '@tanstack/react-query';
import { MonitorSmartphone } from 'lucide-react';
import { api } from '../../shared/lib/api';
import { formatDate, formatTime } from '../../shared/lib/format';
import { t } from '../../shared/lib/strings';
import { Badge, Section } from '../../shared/ui/Page';

export function LoginHistory({ userId }: { userId: string }) {
  const history = useQuery({
    queryKey: ['login-history', userId],
    queryFn: () => api<{ items: LoginHistoryEntry[] }>('/me/login-history'),
  });
  const items = history.data?.items;

  return (
    <Section title={t.account.loginHistory} description={t.account.loginHistoryTimezone}>
      {history.isPending && <p role="status" className="text-sm text-muted">{t.common.loading}</p>}
      {history.isError && !items && (
        <div className="flex flex-wrap items-center gap-3">
          <p role="alert" className="text-sm text-danger">{t.account.loginHistoryError}</p>
          <button type="button" className="btn-ghost btn-sm" onClick={() => history.refetch()}>
            {t.home.retry}
          </button>
        </div>
      )}
      {items?.length === 0 && <p className="text-sm text-muted">{t.account.noLoginHistory}</p>}
      {items && items.length > 0 && (
        <ul className="divide-y divide-line border-t border-line">
          {items.map(({ id, browser, operatingSystem, startedAt, isCurrent }) => (
            <li key={id} className="flex items-start gap-3 py-3 last:pb-0">
              <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-raised text-muted">
                <MonitorSmartphone className="size-[18px]" aria-hidden />
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <p className="text-sm font-semibold">{t.account.loginDevice(browser, operatingSystem)}</p>
                  {isCurrent && <Badge tone="green">{t.account.currentSession}</Badge>}
                </div>
                <time dateTime={startedAt} className="mt-0.5 block text-sm text-muted">
                  {t.account.loginStarted(formatDate(startedAt), formatTime(startedAt, 'h23'))}
                </time>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}
