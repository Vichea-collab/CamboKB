import type { LoginHistoryEntry } from '@cambo/shared';
import { useQuery } from '@tanstack/react-query';
import { MonitorSmartphone, Send } from 'lucide-react';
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
    <Section title={t.account.loginHistory} description={t.account.loginHistoryTimezone} className="lg:col-span-2">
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
        <ul className="divide-y divide-line rounded-xl border border-line bg-bg/50">
          {items.map(({ id, browser, operatingSystem, isTelegramMiniApp, startedAt, isCurrent }) => (
            <li key={id} className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-0.5 px-3 py-3 sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:px-4">
              <span className={`row-span-2 grid size-9 place-items-center rounded-xl sm:row-span-1 ${isTelegramMiniApp ? 'bg-sky-400/10 text-sky-300' : 'bg-raised text-muted'}`}>
                {isTelegramMiniApp ? <Send className="size-[18px]" aria-hidden /> : <MonitorSmartphone className="size-[18px]" aria-hidden />}
              </span>
              <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                <p className="text-sm font-semibold">{t.account.loginDevice(isTelegramMiniApp ? t.account.telegramMiniApp : browser, operatingSystem)}</p>
                {isCurrent && <Badge tone="green">{t.account.currentSession}</Badge>}
              </div>
              <time dateTime={startedAt} className="col-start-2 text-sm text-muted tabular-nums sm:col-start-3 sm:text-right">
                {t.account.loginStarted(formatDate(startedAt), formatTime(startedAt, 'h23'))}
              </time>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}
