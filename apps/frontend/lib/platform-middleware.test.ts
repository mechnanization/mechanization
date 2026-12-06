import { NextRequest } from 'next/server';
import { describe, expect, it } from 'vitest';
import { middleware } from '../middleware';

/**
 * The console in the middleware (docs/platform-admin-plan.md §9.5): `/platform/…` is handled before a
 * municipality's logic reads «platform» as a slug, a URL with no language is sent to the visitor's, and every
 * answer carries the policy.
 */
const run = (path: string, headers: Record<string, string> = {}) =>
  middleware(new NextRequest(`http://localhost${path}`, { headers }));

describe('a console URL with no language', () => {
  it('is sent to Arabic by default, keeping the rest of the path', () => {
    expect(run('/platform').headers.get('location')).toBe('http://localhost/platform/ar');
    expect(run('/platform/login').headers.get('location')).toBe('http://localhost/platform/ar/login');
  });

  it('is sent to the visitor’s language: the cookie first, then Accept-Language', () => {
    expect(run('/platform', { cookie: 'NEXT_LOCALE=en' }).headers.get('location')).toBe('http://localhost/platform/en');
    expect(run('/platform/login', { 'accept-language': 'en-GB,en;q=0.9' }).headers.get('location')).toBe(
      'http://localhost/platform/en/login',
    );
  });

  it('keeps its policy on the redirect', () => {
    expect(run('/platform').headers.get('content-security-policy')).toContain("default-src 'self'");
  });
});

describe('a console URL with a language', () => {
  it('passes, with the policy, and is neither redirected nor read as a municipality’s', () => {
    for (const path of ['/platform/ar', '/platform/en/login', '/platform/ar/tenants/abc']) {
      const response = run(path);
      expect(response.headers.get('location')).toBeNull();
      expect(response.headers.get('x-middleware-rewrite')).toBeNull();
      expect(response.headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
    }
  });
});

describe('everything that is not the console', () => {
  it('still sends a municipality with no language to its own, never to the console', () => {
    expect(run('/acme').headers.get('location')).toBe('http://localhost/acme/ar');
    expect(run('/platformx').headers.get('location')).toBe('http://localhost/platformx/ar');
  });

  it('still answers /api/… with the app’s own 404', () => {
    expect(run('/api/anything').headers.get('x-middleware-rewrite')).toBe('http://localhost/not-found');
  });

  it('does not take «platform» for the console when it is not the first segment', () => {
    expect(run('/acme/ar/platform').headers.get('location')).toBeNull();
    expect(run('/acme/platform').headers.get('location')).toBe('http://localhost/acme/ar/platform');
  });
});
