import type { Locale } from '@/i18n/routing';

/**
 * Where the System Admin console lives in the URL (docs/platform-admin-plan.md §9.5, decided as P2).
 *
 * The first path segment is a municipality everywhere else in the portal, so the console takes
 * a segment no municipality can have: `platform` is in the reserved slugs of shared-schemas
 * (`RESERVED_TENANT_SLUGS`, which `TenantSlug.parseNew` refuses on the API's side). The two lists are
 * held equal by `lib/platform-paths.test.ts`: this module cannot import shared-schemas itself,
 * because `middleware.ts` imports it and the edge runtime has no room for the whole package.
 *
 * Plain functions on strings, so the middleware, the pages and the tests all read the one rule.
 */
export const CONSOLE_SEGMENT = 'platform';

/** The name the console's remembered list searches are kept under (`lib/tab-search.ts` keys them by a tenant; the console has none). */
export const CONSOLE_TAB_STORE = 'platform';

/** The name the console's held retry keys are kept under (`lib/request-id.ts` keys them by a tenant; the console has none). */
export const CONSOLE_KEY_STORE = 'platform';

/** Whether a URL path belongs to the console, by its first segment. */
export function isConsolePath(pathname: string): boolean {
  return pathname.split('/').filter(Boolean)[0] === CONSOLE_SEGMENT;
}

/** The console's own address in a language: `/platform/ar`, `/platform/ar/login`. */
export function consoleHref(locale: Locale, rest = ''): string {
  return `/${CONSOLE_SEGMENT}/${locale}${rest}`;
}

/**
 * The sign-in page, remembering where the operator was going. `next` is kept only when it is a path
 * inside the console in this language: anything else (another origin, another section of the portal)
 * is dropped, so the sign-in cannot be made to send somebody elsewhere.
 */
export function consoleLoginHref(locale: Locale, next?: string | null): string {
  const login = consoleHref(locale, '/login');
  return next && isConsoleDestination(locale, next) ? `${login}?next=${encodeURIComponent(next)}` : login;
}

/** Where a signed-in operator goes after sign-in: the `next` asked for, if it is the console's, else home. */
export function consoleDestination(locale: Locale, next: string | null | undefined): string {
  return next && isConsoleDestination(locale, next) ? next : consoleHref(locale);
}

function isConsoleDestination(locale: Locale, next: string): boolean {
  const home = consoleHref(locale);
  // A path of this console and language, never a protocol-relative or absolute URL (`//host`, `https://…`).
  return (next === home || next.startsWith(`${home}/`) || next.startsWith(`${home}?`)) && !next.startsWith('//') && !/^[a-z][a-z0-9+.-]*:/i.test(next);
}

/**
 * The address a console URL without a language is sent to, or null when it names one.
 * `/platform` → `/platform/ar`; `/platform/login` → `/platform/ar/login`.
 */
export function consoleLocaleRedirect(pathname: string, locale: Locale, isKnownLocale: (value: string) => boolean): string | null {
  const segments = pathname.split('/').filter(Boolean);
  if (segments[0] !== CONSOLE_SEGMENT) return null;
  if (segments[1] && isKnownLocale(segments[1])) return null;
  const rest = segments.slice(1).join('/');
  return `/${CONSOLE_SEGMENT}/${locale}${rest ? `/${rest}` : ''}`;
}
