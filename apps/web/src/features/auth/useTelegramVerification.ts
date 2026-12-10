import type { PublicUser } from '@cambo/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../../shared/lib/api';
import { isTelegramMiniApp, openTelegramChat } from '../../shared/lib/telegram';

export type TgPurpose = 'LOGIN' | 'CHANGE_PHONE';
type Status = 'idle' | 'starting' | 'waiting' | 'verified' | 'expired' | 'declined' | 'error';
type StatusResponse = {
  /** DECLINED: the customer tapped "Not me" in the bot (LOGIN). */
  status: 'PENDING' | 'VERIFIED' | 'COMPLETED' | 'EXPIRED' | 'DECLINED';
  /** LOGIN: the 2-digit code the bot shows too, so the customer can tell it is their own request. */
  matchCode?: string;
  phone?: string;
  firstName?: string;
};

const POLL_MS = 2000;
const GIVE_UP_MS = 10 * 60 * 1000;

/** Where a finished request leaves the page: a "Not me" tap is told apart from a plain expiry. */
const endOf = (st: StatusResponse): Status | undefined =>
  st.status === 'DECLINED' ? 'declined' : st.status === 'EXPIRED' || st.status === 'COMPLETED' ? 'expired' : undefined;

/**
 * Start a phone verification through the store's Telegram bot and poll until the
 * customer has shared their number (or the link expires).
 */
export function useTelegramVerification(purpose: TgPurpose, phone?: string) {
  const [state, setState] = useState<{
    status: Status;
    deepLink?: string;
    requestId?: string;
    matchCode?: string;
    firstName?: string;
    maskedPhone?: string;
    /** Set when the server already started the session (a bot link claimed for LOGIN). */
    user?: PublicUser;
    error?: unknown;
  }>({
    status: 'idle',
  });
  const stopPolling = useRef<(() => void) | undefined>(undefined);
  const attempt = useRef(0);

  const stop = useCallback(() => {
    stopPolling.current?.();
    stopPolling.current = undefined;
  }, []);
  useEffect(() => () => {
    attempt.current++;
    stop();
  }, [stop]);

  /** Ask every 2 s whether the number was shared, until verified, expired or given up. */
  const poll = useCallback(
    (requestId: string) => {
      stop();
      const startedAt = Date.now();
      let cancelled = false;
      let checking = false;
      const check = async () => {
        if (cancelled || checking) return;
        if (Date.now() - startedAt > GIVE_UP_MS) {
          stop();
          setState((s) => ({ ...s, status: 'expired' }));
          return;
        }
        checking = true;
        try {
          const st = await api<StatusResponse>(`/auth/telegram/${requestId}/status`);
          if (cancelled) return;
          if (st.status === 'VERIFIED') {
            stop();
            setState((s) => ({ ...s, status: 'verified', maskedPhone: st.phone, firstName: st.firstName }));
          } else {
            const end = endOf(st);
            if (end) {
              stop();
              setState((s) => ({ ...s, status: end }));
            } else if (st.matchCode) setState((s) => (s.matchCode ? s : { ...s, matchCode: st.matchCode }));
          }
        } catch {
          // Transient network error: keep polling until the give-up time.
        } finally {
          checking = false;
        }
      };
      const resume = () => {
        if (document.visibilityState !== 'hidden') void check();
      };
      const timer = setInterval(check, POLL_MS);
      window.addEventListener('focus', resume);
      window.addEventListener('pageshow', resume);
      document.addEventListener('visibilitychange', resume);
      stopPolling.current = () => {
        cancelled = true;
        clearInterval(timer);
        window.removeEventListener('focus', resume);
        window.removeEventListener('pageshow', resume);
        document.removeEventListener('visibilitychange', resume);
      };
    },
    [stop],
  );

  // A reload, or a phone that suspended the page while the customer was in Telegram, must not
  // lose a verification that already happened: ask the server what this browser has open.
  useEffect(() => {
    let live = true;
    const startedWith = attempt.current;
    api<{ request: (StatusResponse & { requestId: string }) | null }>(`/auth/telegram/current?purpose=${purpose}`)
      .then(({ request }) => {
        if (!live || startedWith !== attempt.current || !request) return;
        if (request.status === 'VERIFIED') {
          setState({ status: 'verified', requestId: request.requestId, maskedPhone: request.phone, firstName: request.firstName });
        } else if (request.status === 'PENDING') {
          setState({ status: 'waiting', requestId: request.requestId, matchCode: request.matchCode });
          poll(request.requestId);
        }
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [purpose, poll]);

  const start = useCallback(async () => {
    const currentAttempt = ++attempt.current;
    stop();
    setState({ status: 'starting' });
    const miniApp = isTelegramMiniApp();
    // Keep the original browser tab available and reserve the new tab while the tap is still active.
    const popup = miniApp ? null : window.open('about:blank', '_blank');
    if (popup) popup.opener = null;
    try {
      const res = await api<{ requestId: string; deepLink: string; matchCode?: string }>('/auth/telegram/start', {
        method: 'POST',
        body: phone ? { purpose, phone } : { purpose },
      });
      if (currentAttempt !== attempt.current) {
        popup?.close();
        return;
      }
      setState({ status: 'waiting', deepLink: res.deepLink, requestId: res.requestId, matchCode: res.matchCode });
      poll(res.requestId);
      // Show the login match code before the customer opens the bot from the Mini App.
      if (popup && !popup.closed) {
        try {
          popup.location.replace(res.deepLink);
        } catch {
          popup.close();
        }
      }
      else if (miniApp && purpose === 'CHANGE_PHONE') openTelegramChat(res.deepLink, false);
    } catch (error) {
      popup?.close();
      if (currentAttempt === attempt.current) {
        stop();
        setState({ status: 'error', error });
      }
    }
  }, [purpose, phone, stop, poll]);

  /**
   * The website end of a sign-up that started in the bot: exchange the one-time link token for the verified
   * request. If the server started the session itself, the answer carries the user.
   */
  const claim = useCallback(
    async (token: string) => {
      const currentAttempt = ++attempt.current;
      stop();
      setState({ status: 'starting' });
      try {
        const res = await api<StatusResponse & { requestId: string; user?: PublicUser }>('/auth/telegram/claim', { method: 'POST', body: { token } });
        if (currentAttempt === attempt.current)
          setState({ status: 'verified', requestId: res.requestId, maskedPhone: res.phone, firstName: res.firstName, user: res.user });
      } catch {
        if (currentAttempt === attempt.current) setState({ status: 'expired' });
      }
    },
    [stop],
  );

  const reset = useCallback(() => {
    attempt.current++;
    stop();
    setState({ status: 'idle' });
  }, [stop]);

  return { ...state, start, claim, reset };
}
