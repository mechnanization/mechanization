import type { Request, Response } from 'express';
import { readCookie } from './staff-refresh-cookie';

/**
 * The platform operator's refresh token, in a cookie of its own
 * (docs/platform-admin-plan.md §4.4).
 *
 * The staff cookie's attributes (`HttpOnly; Secure; SameSite=Strict`) and, like
 * it, **no `Path`**: the browser then scopes the cookie to the directory of the URL
 * that set it, `/api/v1/platform/auth`, so it travels to sign-in, refresh and
 * sign-out and to nothing else, and the staff cookie (scoped under
 * `/api/v1/t/<slug>/auth/staff`) never reaches these routes. No `Max-Age`: it ends
 * with the browser, as the operator's session has no «تذكّرني».
 */
const PLATFORM_REFRESH_COOKIE = 'platform_refresh';

const ATTRIBUTES = 'HttpOnly; Secure; SameSite=Strict';

export function readPlatformRefreshCookie(request: Request): string | undefined {
  return readCookie(request, PLATFORM_REFRESH_COOKIE);
}

export function setPlatformRefreshCookie(response: Response, token: string): void {
  response.append('Set-Cookie', `${PLATFORM_REFRESH_COOKIE}=${token}; ${ATTRIBUTES}`);
}

export function clearPlatformRefreshCookie(response: Response): void {
  response.append(
    'Set-Cookie',
    `${PLATFORM_REFRESH_COOKIE}=; ${ATTRIBUTES}; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT`,
  );
}
