import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PlatformSession } from '@mechanization/shared-schemas';
import { ApiRequestError } from './api/core';
import { platformFetch, renewPlatformSession, signInPlatform, signOutPlatform } from './platform-api-client';
import { clearPlatformSession, getPlatformSession, setPlatformSession } from './platform-session';
import { API_URL } from './public-config';

/**
 * The console's calls and its session (docs/platform-admin-plan.md §4.4, §9.5): every URL is `/platform/…`
 * with no municipality in it, the access token is held in memory and never in storage, a token that aged
 * out is renewed once with the cookie and the request sent again, and a refusal of the renewal ends the session
 * while a renewal that could not be asked does not.
 */
const OPERATOR = { id: 'op-1', email: 'ops@example.org', displayName: 'Operator' };
const session = (accessToken: string): PlatformSession => ({ accessToken, expiresAt: '2026-12-05T10:10:00.000Z', operator: OPERATOR });

type Call = { url: string; init: RequestInit & { headers: Record<string, string> } };
let calls: Call[];

/** `fetch`, answering from a script: each entry is a status and a body, or an error to throw. */
function script(...answers: Array<{ status: number; body?: unknown } | Error>) {
  calls = [];
  const queue = [...answers];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: Call['init']) => {
      calls.push({ url, init });
      const next = queue.shift();
      if (!next) throw new Error(`unscripted call ${url}`);
      if (next instanceof Error) throw next;
      return new Response(next.status === 204 ? null : JSON.stringify(next.body ?? {}), { status: next.status });
    }),
  );
}

/** Any touch of browser storage fails the test: the console keeps nothing there. */
function forbidStorage() {
  const refuse = () => {
    throw new Error('the console session must not touch storage');
  };
  for (const name of ['sessionStorage', 'localStorage']) {
    vi.stubGlobal(name, new Proxy({}, { get: refuse, set: refuse }));
  }
  vi.stubGlobal('document', {
    documentElement: { lang: 'en' },
    get cookie() {
      return refuse();
    },
    set cookie(_value: string) {
      refuse();
    },
  });
}

beforeEach(() => {
  clearPlatformSession();
  forbidStorage();
});
afterEach(() => {
  vi.unstubAllGlobals();
  clearPlatformSession();
});

describe('signing in', () => {
  it('posts the three parts to /platform/auth/login with the cookie, holds the session in memory, sends no token', async () => {
    script({ status: 200, body: session('first') });
    const input = { email: 'ops@example.org', password: 'correct horse', totpCode: '123456' };

    await expect(signInPlatform(input)).resolves.toEqual(session('first'));

    expect(calls[0]!.url).toBe(`${API_URL}/platform/auth/login`);
    expect(calls[0]!.init).toMatchObject({ method: 'POST', credentials: 'include', body: JSON.stringify(input) });
    expect(calls[0]!.init.headers.Authorization).toBeUndefined();
    expect(getPlatformSession()).toEqual(session('first'));
  });

  it('is not renewed when the sign-in itself is refused: a 401 there is the answer', async () => {
    script({ status: 401, body: { code: 'PLATFORM_LOGIN_INVALID', kind: 'UNAUTHORIZED', message: 'no' } });
    setPlatformSession(session('stale'));

    await expect(signInPlatform({ email: 'a@b.co', password: 'x'.repeat(8), totpCode: '000000' })).rejects.toMatchObject({
      status: 401,
      code: 'PLATFORM_LOGIN_INVALID',
    });
    expect(calls).toHaveLength(1);
  });
});

describe('a call to the console', () => {
  it('goes to /platform/… with the bearer token and no cookie, and never names a municipality', async () => {
    script({ status: 200, body: { items: [] } });
    setPlatformSession(session('held'));

    await platformFetch('/tenants?limit=25');

    expect(calls[0]!.url).toBe(`${API_URL}/platform/tenants?limit=25`);
    expect(calls[0]!.url).not.toContain('/t/');
    expect(calls[0]!.init.credentials).toBe('omit');
    expect(calls[0]!.init.headers.Authorization).toBe('Bearer held');
  });

  it('renews a token that aged out once, with the cookie, and sends the request again with the new one', async () => {
    script({ status: 401, body: { code: 'SESSION_INVALID' } }, { status: 200, body: session('fresh') }, { status: 200, body: { ok: true } });
    setPlatformSession(session('old'));

    await expect(platformFetch('/tenants')).resolves.toEqual({ ok: true });

    expect(calls.map((call) => call.url.replace(API_URL, ''))).toEqual(['/platform/tenants', '/platform/auth/refresh', '/platform/tenants']);
    expect(calls[1]!.init).toMatchObject({ method: 'POST', credentials: 'include' });
    expect(calls[1]!.init.headers.Authorization).toBeUndefined();
    expect(calls[2]!.init.headers.Authorization).toBe('Bearer fresh');
    expect(getPlatformSession()?.accessToken).toBe('fresh');
  });

  it('renews once, not once per request: two calls that aged out together share one refresh', async () => {
    script(
      { status: 401, body: { code: 'SESSION_INVALID' } },
      { status: 401, body: { code: 'SESSION_INVALID' } },
      { status: 200, body: session('fresh') },
      { status: 200, body: { n: 1 } },
      { status: 200, body: { n: 2 } },
    );
    setPlatformSession(session('old'));

    await Promise.all([platformFetch('/tenants'), platformFetch('/audit')]);

    expect(calls.filter((call) => call.url.endsWith('/auth/refresh'))).toHaveLength(1);
  });

  it('ends the session and answers the 401 when the renewal is refused', async () => {
    script({ status: 401, body: { code: 'SESSION_INVALID' } }, { status: 401, body: { code: 'SESSION_INVALID' } });
    setPlatformSession(session('old'));

    await expect(platformFetch('/tenants')).rejects.toMatchObject({ status: 401 });

    expect(getPlatformSession()).toBeNull();
    expect(calls).toHaveLength(2);
  });

  it('does not end the session when the renewal could not be asked: that says nothing about it', async () => {
    script({ status: 401, body: { code: 'SESSION_INVALID' } }, new TypeError('offline'));
    setPlatformSession(session('old'));

    await expect(platformFetch('/tenants')).rejects.toBeInstanceOf(ApiRequestError);

    expect(getPlatformSession()?.accessToken).toBe('old');
  });

  it('does not try to renew a 401 when there was no session to begin with', async () => {
    script({ status: 401, body: { code: 'AUTHENTICATION_REQUIRED' } });
    await expect(platformFetch('/tenants')).rejects.toMatchObject({ status: 401 });
    expect(calls).toHaveLength(1);
  });

  it('never renews a 401 from a session route, even when a screen reaches it through platformFetch', async () => {
    script({ status: 401, body: { code: 'SESSION_INVALID' } });
    setPlatformSession(session('held'));

    await expect(platformFetch('/auth/logout', { method: 'POST' })).rejects.toMatchObject({ status: 401 });

    expect(calls).toHaveLength(1);
    expect(calls[0]!.init.headers.Authorization).toBeUndefined();
  });

  it('turns a network failure into a status 0, which every screen reads as offline', async () => {
    script(new TypeError('Failed to fetch'));
    await expect(platformFetch('/tenants')).rejects.toMatchObject({ status: 0, code: 'NETWORK_ERROR' });
  });

  it('answers a 204 with nothing', async () => {
    script({ status: 204 });
    await expect(platformFetch('/something', { method: 'DELETE' })).resolves.toBeUndefined();
  });
});

describe('renewing from a page with no session (a reload)', () => {
  it('takes the new session from the cookie and holds it in memory', async () => {
    script({ status: 200, body: session('from-cookie') });
    await expect(renewPlatformSession()).resolves.toEqual(session('from-cookie'));
    expect(getPlatformSession()).toEqual(session('from-cookie'));
  });

  it('answers null when there is no session behind the cookie', async () => {
    script({ status: 401, body: { code: 'SESSION_INVALID' } });
    await expect(renewPlatformSession()).resolves.toBeNull();
    expect(getPlatformSession()).toBeNull();
  });

  it('asks through a Web Lock where the browser has them, so two tabs do not present one cookie together', async () => {
    script({ status: 200, body: session('locked') });
    const request = vi.fn(async (_name: string, work: () => Promise<unknown>) => work());
    vi.stubGlobal('navigator', { locks: { request } });

    await renewPlatformSession();

    expect(request).toHaveBeenCalledWith('mechanization.platform.refresh', expect.any(Function));
  });
});

describe('signing out', () => {
  it('ends the server’s session and the one in memory', async () => {
    script({ status: 204 });
    setPlatformSession(session('held'));

    await signOutPlatform();

    expect(calls[0]!.url).toBe(`${API_URL}/platform/auth/logout`);
    expect(calls[0]!.init).toMatchObject({ method: 'POST', credentials: 'include' });
    expect(getPlatformSession()).toBeNull();
  });

  it('clears the memory even when the server could not be reached, and says it could not', async () => {
    script(new TypeError('offline'));
    setPlatformSession(session('held'));

    await expect(signOutPlatform()).rejects.toMatchObject({ status: 0 });

    expect(getPlatformSession()).toBeNull();
  });
});
