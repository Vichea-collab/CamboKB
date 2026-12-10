import { useTheme } from './theme';
import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router';

/**
 * Telegram's Mini App script (window.Telegram.WebApp) is only useful when the store is opened inside
 * Telegram. It used to sit in the page head, where it blocked the first paint of every visitor for as
 * long as telegram.org took to answer (over a second, and a hang where telegram.org is slow or blocked).
 */
const SCRIPT_SRC = 'https://telegram.org/js/telegram-web-app.js';

// React Router can replace Telegram's launch fragment as the customer moves around the shop.
const launchHash = window.location.hash;
const nativeBridge = () =>
  (window as Window & { TelegramWebviewProxy?: { postEvent(event: string, data: string): void } })
    .TelegramWebviewProxy;

/** The native bridge also identifies the Mini App when launch data is absent. */
export const isTelegramMiniApp = () =>
  launchHash.includes('tgWebApp') ||
  window.location.hash.includes('tgWebApp') ||
  Boolean(telegramApp()?.initData) ||
  typeof nativeBridge()?.postEvent === 'function';

/** Load the script when inside Telegram; resolves when it is ready, or after `timeoutMs` so the store never waits for it. */
export function loadTelegramScript(timeoutMs = 3000): Promise<void> {
  if (!isTelegramMiniApp()) return Promise.resolve();
  return new Promise((resolve) => {
    const script = document.createElement('script');
    script.src = SCRIPT_SRC;
    script.async = true;
    const done = () => resolve();
    script.addEventListener('load', done);
    script.addEventListener('error', done);
    setTimeout(done, timeoutMs);
    document.head.appendChild(script);
  });
}

/** Telegram's native top-bar back button controls. */
export type TelegramBackButton = {
  isVisible?: boolean;
  show(): void;
  hide(): void;
  onClick(cb: () => void): void;
  offClick(cb: () => void): void;
};

/** The parts of Telegram's WebApp object we use. Older Telegram versions lack the newer calls. */
export type TelegramWebApp = {
  /** The signed launch data (query-string form) the server checks to log the customer in. */
  initData?: string;
  ready(): void;
  openTelegramLink?(url: string): void;
  close?(): void;
  expand(): void;
  setHeaderColor?(color: string): void;
  setBackgroundColor?(color: string): void;
  setBottomBarColor?(color: string): void;
  disableVerticalSwipes?(): void;
  /** The phone's own light or dark theme, and its colours. */
  colorScheme?: 'light' | 'dark';
  themeParams?: { bg_color?: string };
  onEvent?(event: string, cb: () => void): void;
  BackButton?: TelegramBackButton;
};

/** The phone's own background, but only when both the phone and the shop are dark: otherwise the shop keeps its own. */
function phoneBackground(app: TelegramWebApp): string | undefined {
  const bg = app.themeParams?.bg_color;
  return useTheme.getState().theme === 'dark' && app.colorScheme === 'dark' && bg && /^#[0-9a-f]{6}$/i.test(bg) ? bg : undefined;
}

/**
 * Make the store feel like part of Telegram: full height, and no accidental close or collapse when a swipe
 * down at the top of a long list is meant as scrolling. On a dark phone the header, page and bottom bar all
 * use the phone's own background, so the store blends into Telegram instead of showing a different shade
 * (and it follows the phone or the shop's theme switch). `color` is the shop's own colour, used otherwise.
 */
export function configureTelegramApp(app: TelegramWebApp | undefined, color: string | (() => string)): void {
  if (!app) return;
  app.ready();
  app.expand();
  const paint = () => {
    const phone = phoneBackground(app);
    // Drop an earlier phone colour first, so the shop's own colour is read from the current theme.
    document.documentElement.style.removeProperty('--color-bg');
    const bg = phone ?? (typeof color === 'function' ? color() : color);
    app.setHeaderColor?.(bg);
    app.setBackgroundColor?.(bg);
    app.setBottomBarColor?.(bg);
    if (phone) document.documentElement.style.setProperty('--color-bg', phone);
  };
  paint();
  app.onEvent?.('themeChanged', paint);
  useTheme.subscribe(paint);
  app.disableVerticalSwipes?.();
}

export const telegramApp = () =>
  (window as { Telegram?: { WebApp?: TelegramWebApp } }).Telegram?.WebApp;

/** Open the bot through Telegram itself. A login handoff dismisses the Mini App overlay. */
export function openTelegramChat(url: string, dismissMiniApp: boolean): boolean {
  const link = new URL(url, window.location.href);
  if (link.origin !== 'https://t.me') return false;

  // Mobile Telegram injects this bridge even if its SDK script did not load or lost launch metadata.
  const bridge = nativeBridge();
  if (typeof bridge?.postEvent === 'function') {
    try {
      bridge.postEvent('web_app_open_tg_link', JSON.stringify({ path_full: link.pathname + link.search }));
      if (dismissMiniApp) bridge.postEvent('web_app_close', '{}');
      return true;
    } catch {
      // Try the SDK if the native bridge is unavailable.
    }
  }

  if (!isTelegramMiniApp()) return false;
  const app = telegramApp();
  if (!app?.openTelegramLink) return false;
  try {
    app.openTelegramLink(url);
  } catch {
    return false;
  }
  if (dismissMiniApp) app.close?.();
  return true;
}

/**
 * The Mini App's signed launch data, or undefined outside Telegram. Read from Telegram's script when it
 * loaded, else from the launch parameters in the address (the script may have timed out).
 */
export function telegramInitData(): string | undefined {
  if (!isTelegramMiniApp()) return undefined;
  const fromScript = telegramApp()?.initData;
  if (fromScript) return fromScript;
  const fromHash = (hash: string) => new URLSearchParams(hash.slice(1)).get('tgWebAppData');
  return fromHash(window.location.hash) || fromHash(launchHash) || undefined;
}

/**
 * Keeps Telegram's native top-bar back button in sync with the router:
 * shows when navigated into a subpage, hides at the home page, and walks back on click.
 */
export function useTelegramBackButton(): void {
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    const app = telegramApp();
    const btn = app?.BackButton;
    if (!btn) return;

    if (location.pathname === '/') {
      btn.hide();
      return;
    }

    const handleClick = () => {
      if (window.history.length > 1) {
        navigate(-1);
      } else {
        navigate('/');
      }
    };

    btn.show();
    btn.onClick(handleClick);
    return () => {
      btn.offClick(handleClick);
    };
  }, [location.pathname, navigate]);
}
