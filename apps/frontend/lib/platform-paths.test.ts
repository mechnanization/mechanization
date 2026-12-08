import { RESERVED_TENANT_SLUGS } from '@mechanization/shared-schemas';
import { describe, expect, it } from 'vitest';
import { isLocale } from '@/i18n/routing';
import {
  CONSOLE_SEGMENT,
  consoleDestination,
  consoleHref,
  consoleLocaleRedirect,
  consoleLoginHref,
  isConsolePath,
} from './platform-paths';

/**
 * Where the console lives in the URL (docs/platform-admin-plan.md §9.5): a segment no municipality can have,
 * addresses that never name another origin or another section, and a language put in front of a URL without one.
 */
describe('the console segment', () => {
  it('is one the API refuses as a municipality’s slug, so the two lists cannot drift apart', () => {
    expect(RESERVED_TENANT_SLUGS).toContain(CONSOLE_SEGMENT);
  });

  it('is the first segment of a console path and nothing else’s', () => {
    expect(isConsolePath('/platform')).toBe(true);
    expect(isConsolePath('/platform/ar/login')).toBe(true);
    expect(isConsolePath('/platform-two/ar')).toBe(false);
    expect(isConsolePath('/acme/ar/platform')).toBe(false);
    expect(isConsolePath('/')).toBe(false);
  });
});

describe('where an operator is sent after signing in', () => {
  it('keeps a page of this console in this language', () => {
    expect(consoleDestination('ar', '/platform/ar/tenants?x=1')).toBe('/platform/ar/tenants?x=1');
    expect(consoleDestination('en', '/platform/en')).toBe('/platform/en');
  });

  it.each([
    ['another origin', 'https://evil.example/platform/ar'],
    ['a protocol-relative address', '//evil.example/platform/ar'],
    ['another scheme', 'javascript:alert(1)'],
    ['a municipality’s portal', '/acme/ar/admin-portal-abc/dashboard'],
    ['the console in another language', '/platform/en/tenants'],
    ['a look-alike segment', '/platform-evil/ar'],
    ['a path that only starts with the home', '/platform/arx'],
  ])('refuses %s and goes home instead', (_what, next) => {
    expect(consoleDestination('ar', next)).toBe('/platform/ar');
    expect(consoleLoginHref('ar', next)).toBe('/platform/ar/login');
  });

  it('puts the page asked for on the sign-in address, encoded', () => {
    expect(consoleLoginHref('ar', '/platform/ar/tenants?page=2')).toBe('/platform/ar/login?next=%2Fplatform%2Far%2Ftenants%3Fpage%3D2');
    expect(consoleLoginHref('en')).toBe('/platform/en/login');
    expect(consoleHref('en', '/login')).toBe('/platform/en/login');
  });
});

describe('a console URL with no language', () => {
  const redirect = (path: string) => consoleLocaleRedirect(path, 'ar', isLocale);

  it('is sent to the visitor’s language, keeping the rest of the path', () => {
    expect(redirect('/platform')).toBe('/platform/ar');
    expect(redirect('/platform/login')).toBe('/platform/ar/login');
    expect(redirect('/platform/tenants/new')).toBe('/platform/ar/tenants/new');
  });

  it('is left alone when it names one, and when it is not the console’s', () => {
    expect(redirect('/platform/en/login')).toBeNull();
    expect(redirect('/platform/ar')).toBeNull();
    expect(redirect('/acme/ar')).toBeNull();
  });
});
