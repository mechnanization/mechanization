import type { PlatformLoginInput, PlatformSession } from '@mechanization/shared-schemas';
import { API_URL } from './public-config';
import { ApiRequestError, timeoutSignal, type ApiError } from './api/core';
import { clearPlatformSession, getPlatformSession, setPlatformSession } from './platform-session';

/**
 * The System Admin console's calls (docs/platform-admin-plan.md §8.1, §9.5).
 *
 * Its own client, because `apiFetch(tenant, path)` is tenant-bound by construction: it writes
 * `/t/<tenant>` into every URL, carries the staff token and renews it through the staff refresh. The
 * console has no municipality in its URLs and its own realm on the server, so none of that applies, and
 * nothing here reaches `lib/api/core.ts`'s `apiFetch`, `lib/session.ts` or the staff renewal.
 *
 * - **Every URL is `/platform/…`.** No tenant is ever sent.
 * - **The access token** is read from the in-memory session (`lib/platform-session.ts`) per request.
 * - **A 401 on any other route is a token that aged out** (it lives ten minutes): the session is renewed
 *   once with the refresh cookie and the request sent again. If the renewal is refused the session is
 *   cleared and the 401 goes to the caller, which sends the operator to the sign-in page.
 * - **The refusal is the staff client's own `ApiRequestError`**, so `error.message` is the words for its
 *   code in the page's language (`localizeApiError`), and a code with no words falls back to the server's.
 */

/** The three routes that are the session itself: a 401 from them is the answer, never a reason to renew. */
const SESSION_PATHS = ['/auth/login', '/auth/refresh', '/auth/logout'];

const isSessionPath = (path: string) => SESSION_PATHS.some((candidate) => path.startsWith(candidate));

type PlatformInit = Omit<RequestInit, 'headers'> & { headers?: Record<string, string> };

async function send<T>(path: string, init: PlatformInit, mayRenew: boolean): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_URL}/platform${path}`, {
      ...init,
      // The refresh cookie is the operator's alone, sent only to the three session routes it is scoped to.
      credentials: isSessionPath(path) ? 'include' : 'omit',
      headers: {
        'Content-Type': 'application/json',
        ...(getPlatformSession() && !isSessionPath(path) ? { Authorization: `Bearer ${getPlatformSession()!.accessToken}` } : {}),
        ...init.headers,
      },
    });
  } catch (caught) {
    // A request the screen cancelled is not a failed one.
    if (caught instanceof DOMException && caught.name === 'AbortError') throw caught;
    throw new ApiRequestError(0, { code: 'NETWORK_ERROR', message: 'Could not reach the server.' });
  }

  if (response.status === 401 && mayRenew && !isSessionPath(path) && getPlatformSession()) {
    const renewed = await renewPlatformSession();
    if (renewed) return send<T>(path, init, false);
  }

  if (!response.ok) {
    const payload = (await response.json().catch(() => ({ code: 'UNKNOWN', message: 'The request could not be completed.' }))) as ApiError;
    throw new ApiRequestError(response.status, payload);
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

/** A call to a console route. Throws `ApiRequestError`. */
export function platformFetch<T>(path: string, init: PlatformInit = {}): Promise<T> {
  return send<T>(path, init, true);
}

let renewal: Promise<PlatformSession | null> | null = null;

/**
 * Asks for a new access token with the refresh cookie, once at a time in this tab and, where the browser
 * has Web Locks, across tabs (the cookie rotates on every use, so two tabs asking at once would present
 * the one the other just replaced).
 *
 * Resolves the new session, or `null` when the server refuses it (no cookie, an expired or revoked
 * session, an idle one): the in-memory session is cleared and the operator signs in again. A refusal
 * is `null`; a renewal that could not be *asked* (no connection, a 5xx) throws, and leaves the session as
 * it was, because that says nothing about whether it is still good.
 */
export function renewPlatformSession(): Promise<PlatformSession | null> {
  renewal ??= (async () => {
    try {
      const ask = () => send<PlatformSession>('/auth/refresh', { method: 'POST', signal: timeoutSignal(15_000) }, false);
      const locks = typeof navigator === 'undefined' ? undefined : navigator.locks;
      const session = locks ? await locks.request('mechanization.platform.refresh', ask) : await ask();
      setPlatformSession(session);
      return session;
    } catch (caught) {
      if (caught instanceof ApiRequestError && (caught.status === 401 || caught.status === 403)) {
        clearPlatformSession();
        return null;
      }
      throw caught;
    } finally {
      renewal = null;
    }
  })();
  return renewal;
}

/** Signs in: email, password and the current code, together. The session is held in memory. */
export async function signInPlatform(input: PlatformLoginInput): Promise<PlatformSession> {
  const session = await send<PlatformSession>('/auth/login', { method: 'POST', body: JSON.stringify(input), signal: timeoutSignal(20_000) }, false);
  setPlatformSession(session);
  return session;
}

/**
 * Signs out: the server ends the session behind the cookie, and the memory is cleared whatever it answered
 * (a sign-out that could not be reached still ends this tab's session; the server's idle limit ends the rest).
 */
export async function signOutPlatform(): Promise<void> {
  try {
    await send<void>('/auth/logout', { method: 'POST', signal: timeoutSignal(15_000) }, false);
  } finally {
    clearPlatformSession();
  }
}
