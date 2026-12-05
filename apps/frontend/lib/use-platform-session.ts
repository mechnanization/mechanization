'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import type { PlatformSession } from '@mechanization/shared-schemas';
import type { Locale } from '@/i18n/routing';
import { renewPlatformSession } from './platform-api-client';
import { consoleLoginHref } from './platform-paths';
import { getPlatformSession, subscribePlatformSession } from './platform-session';

/** The in-memory console session, and the page re-renders when it changes. Null on the server and before sign-in. */
export function usePlatformSession(): PlatformSession | null {
  return useSyncExternalStore(subscribePlatformSession, getPlatformSession, () => null);
}

/** What the gate is doing: asking the server for a session (`checking`), holding one (`ready`), or unable to ask (`unreachable`). */
export type PlatformGateStatus = 'checking' | 'ready' | 'unreachable';

/**
 * The gate of every console page behind the sign-in (docs/platform-admin-plan.md §4.4).
 *
 * A page that is opened with no session in this tab's memory (a reload, a new tab, a link) asks the
 * server for one with the refresh cookie, once. No session answers by sending the operator to the
 * sign-in page, remembering the address (`consoleLoginHref`). A server that cannot be reached is **not**
 * a sign-out: it says so and offers a retry (`unreachable`), since nothing is known about the session.
 * The session leaving memory later (the idle limit, a sign-out in another tab) sends the operator out
 * the same way.
 *
 * It never reads `lib/session.ts`, `useStaffSession` or any storage: a staff session is not an
 * operator's, and finding one here changes nothing.
 */
export function usePlatformGate(locale: Locale): { status: PlatformGateStatus; session: PlatformSession | null; retry: () => void } {
  const router = useRouter();
  const pathname = usePathname();
  const session = usePlatformSession();
  const [asked, setAsked] = useState(false);
  const [unreachable, setUnreachable] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (getPlatformSession()) {
      setAsked(true);
      return;
    }
    let cancelled = false;
    setUnreachable(false);
    renewPlatformSession()
      .then((renewed) => {
        if (cancelled) return;
        setAsked(true);
        if (!renewed) router.replace(consoleLoginHref(locale, pathname));
      })
      .catch(() => {
        if (!cancelled) setUnreachable(true);
      });
    return () => {
      cancelled = true;
    };
  }, [locale, pathname, router, attempt]);

  // The session ended while the page was open: the sign-in, with this page remembered.
  useEffect(() => {
    if (asked && !session && !unreachable) router.replace(consoleLoginHref(locale, pathname));
  }, [asked, session, unreachable, locale, pathname, router]);

  if (session) return { status: 'ready', session, retry: () => setAttempt((count) => count + 1) };
  return { status: unreachable ? 'unreachable' : 'checking', session: null, retry: () => setAttempt((count) => count + 1) };
}
