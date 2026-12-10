import { Clock, Phone, Send } from 'lucide-react';
import { Link } from 'react-router';
import { useMe } from '../features/auth/auth';
import { telHref, useStore } from '../features/info/store-api';
import { t } from '../shared/lib/strings';

const links = () =>
  [
    ['/contact', t.footer.contact],
    ['/delivery', t.footer.delivery],
    ['/warranty', t.footer.warranty],
    ['/privacy', t.footer.privacy],
  ] as const;

const heading = 'text-xs font-semibold uppercase tracking-wider text-ink/70';

export function Footer() {
  const store = useStore();
  const info = store.data?.info;
  const me = useMe();
  const name = store.data?.storeName ?? t.brand.name;
  const telegram = info?.telegram?.replace(/^@/, '');
  return (
    <footer className="mt-8 border-t border-line pt-5 text-sm text-muted sm:mt-14 sm:pt-8">
      <div className="grid gap-5 sm:grid-cols-2 sm:gap-8 lg:grid-cols-[1.4fr_1fr_1.2fr]">
        <div className="min-w-0 space-y-1 [overflow-wrap:anywhere] sm:col-span-2 lg:col-span-1">
          <p className="font-display text-lg font-bold text-ink">{name}</p>
          <p>{t.brand.tagline}</p>
        </div>

        <nav aria-label={t.footer.info}>
          <p className={heading}>{t.footer.help}</p>
          <ul className="mt-1 grid grid-cols-2 gap-x-3 lg:block">
            {links().map(([to, label]) => (
              <li key={to}>
                <Link to={to} className="flex min-h-11 items-center hover:text-ink lg:inline-flex lg:min-h-9">
                  {label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        {(info?.phone || info?.hours || telegram) && (
          <div className="min-w-0 space-y-2.5 rounded-2xl border border-line bg-surface p-3 sm:space-y-3 sm:rounded-none sm:border-0 sm:bg-transparent sm:p-0">
            <p className={heading}>{t.footer.contactUs}</p>
            {(info?.phone || info?.hours) && (
              <div className="grid items-start gap-x-4 gap-y-2 min-[360px]:grid-cols-2 sm:grid-cols-1 sm:gap-y-3">
                {info?.phone && (
                  <a
                    className="flex min-h-11 items-center gap-2.5 font-semibold text-ink hover:text-yellow sm:gap-3"
                    href={telHref(info.phone)}
                  >
                    <Phone aria-hidden className="size-4 shrink-0 text-yellow" />
                    <span className="min-w-0 [overflow-wrap:anywhere]">
                      <span className="block text-xs font-normal text-muted">{t.footer.callUs}</span>
                      {info.phone}
                    </span>
                  </a>
                )}
                {info?.hours && (
                  <div className="flex min-h-11 items-center gap-2.5 sm:min-h-0 sm:items-start sm:gap-3">
                    <Clock aria-hidden className="size-4 shrink-0 text-yellow sm:mt-0.5" />
                    <p className="min-w-0 whitespace-pre-line [overflow-wrap:anywhere]">{info.hours}</p>
                  </div>
                )}
              </div>
            )}
            {telegram && (
              <a
                href={`https://t.me/${telegram}`}
                target="_blank"
                rel="noopener noreferrer"
                className="flex min-h-11 w-full items-center justify-center gap-2 rounded-full border border-line px-3 text-center font-semibold text-ink transition-colors hover:border-yellow hover:text-yellow sm:inline-flex sm:w-auto sm:px-4"
              >
                <Send aria-hidden className="size-4 shrink-0" />
                {t.footer.telegram}
              </a>
            )}
          </div>
        )}
      </div>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-line py-3 text-xs sm:mt-8 sm:py-4">
        <p>
          © {new Date().getFullYear()} {name}
        </p>
        {me.data?.role === 'ADMIN' && (
          <Link to="/admin" className="inline-flex min-h-11 items-center opacity-70 hover:opacity-100 hover:text-ink">
            {t.nav.admin}
          </Link>
        )}
      </div>
    </footer>
  );
}
