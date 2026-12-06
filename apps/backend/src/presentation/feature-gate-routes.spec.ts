import { INestApplication, RequestMethod } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { FEATURE_KEYS } from '@mechanization/shared-schemas';
import { NotFoundError } from '../application/common/exceptions';
import { APP_CONFIG } from '../application/common/app.config';
import { SessionRevocationService } from '../application/features/identity/session-revocation.service';
import { StaffPresenceService } from '../application/features/identity/staff-presence.service';
import { TenantService } from '../application/features/tenant/tenant.service';
import { RegistryPrismaService } from '../infrastructure/prisma/registry-prisma.service';
import { TenantPrismaFactory } from '../infrastructure/prisma/tenant-prisma.factory';
import { DiscoveredRoute, discoverRoutes } from './controllers/route-discovery';
import { FeatureGuard } from './guards/feature.guard';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { PlatformAuthGuard } from './guards/platform-auth.guard';
import { RolesGuard } from './guards/roles.guard';
import { PresentationModule } from './presentation.module';
import { ThrottlerGuard } from '@nestjs/throttler';

/**
 * A feature switched off answers as a route that does not exist
 * (docs/platform-admin-plan.md §5.1), over every route the API serves.
 *
 * The real `AppModule`, its middleware mounts, guard order and exception filter, with
 * the database stubbed: three municipalities, one with every feature on (`allon`), one
 * with none (`alloff`) and one with two (`mixed`). For each route of a feature that is
 * off, the status and body must equal those of a URL no route serves, with no token,
 * with a staff token and with a citizen token: the guard answers before the throttle and
 * before authentication, or the 401 of an unauthenticated request would say which
 * features a municipality has. A route of a feature that is on, or a core route, is
 * never answered by the gate: with no token it reaches the authentication guard (401).
 */
const SECRET = 'feature-gate-routes-spec-secret-0123456789abcdef';
const SOME_ID = '00000000-0000-4000-8000-000000000001';
const PROBE = '?probe=1';

function configureEnvironment(): void {
  process.env.DATABASE_URL = 'postgresql://spec:spec@127.0.0.1:1/never_connected';
  process.env.DIRECT_URL = 'postgresql://spec:spec@127.0.0.1:1/never_connected';
  process.env.JWT_SECRET = SECRET;
  process.env.SCHEDULER_ENABLED = 'false';
}

const FEATURES: Record<string, readonly string[]> = {
  allon: FEATURE_KEYS,
  alloff: [],
  mixed: ['buildings', 'fees'],
};
const tenantOf = (slug: string) => ({ id: `tenant-${slug}`, slug, schemaName: `tenant_${slug}`, adminPathSegment: 'admin', features: FEATURES[slug]! });

/** The route as a URL a client could send: every `:param` filled, the prefix applied. */
function urlOf(route: DiscoveredRoute, tenantSlug: string, suffix = '', query = ''): string {
  const joined = [route.controllerPath, route.path]
    .map((part) => part.replace(/^\/+|\/+$/g, ''))
    .filter(Boolean)
    .join('/');
  const filled = joined
    .replace(/:tenantSlug\b/g, tenantSlug)
    .replace(/:(\w+)\??/g, (_match, name: string) => (/(^id|Id)$/.test(name) ? SOME_ID : 'x1'))
    .replace(/\*/g, 'x1');
  return `/${APP_CONFIG.apiPrefix}/${filled}${suffix}${query}`;
}

describe('a feature that is switched off answers as a route that does not exist', () => {
  let app: INestApplication;
  let jwt: JwtService;
  const tenantRoutes = discoverRoutes().filter((route) => route.controllerPath.startsWith('t/:tenantSlug'));

  const send = (route: DiscoveredRoute, url: string, token?: string) => {
    const method = RequestMethod[route.method].toLowerCase() as 'get' | 'post' | 'put' | 'patch' | 'delete';
    const call = request(app.getHttpServer())[method](url);
    if (token) call.set('Authorization', `Bearer ${token}`);
    return method === 'get' ? call : call.send({});
  };

  /**
   * What a request to this route would have got had the route not existed: the same method on a URL of the same
   * shape that nothing serves, one segment deeper. (Not a longer last segment: `citizens/landlord-links-x` is served,
   * by the core `citizens/:id`. See the note in docs/security.md about a URL that a core `:param` route also matches.)
   */
  const control = (route: DiscoveredRoute, slug: string, query: string, token?: string) =>
    send(route, urlOf(route, slug, '/no-such-route', query), token);

  const body = (response: request.Response, url: string) => ({
    status: response.status,
    body: { ...response.body, correlationId: undefined, message: String(response.body?.message).replace(url, '<url>') },
  });

  const isOpen = (route: DiscoveredRoute, slug: string) =>
    route.feature.core || (route.feature.keys ?? []).every((key) => FEATURES[slug]!.includes(key));

  const tokenFor = (slug: string, claims: Record<string, unknown>) => jwt.sign({ sub: SOME_ID, tenantSlug: slug, tokenVersion: 0, ...claims });

  beforeAll(async () => {
    configureEnvironment();
    const { AppModule } = await import('../app.module');
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(TenantService)
      .useValue({
        resolve: async (slug: string) => {
          if (!FEATURES[slug]) throw new NotFoundError({ code: 'TENANT_NOT_FOUND', message: 'Tenant was not found' });
          return tenantOf(slug);
        },
      })
      .overrideProvider(RegistryPrismaService)
      .useValue({})
      .overrideProvider(TenantPrismaFactory)
      .useValue({ forSchema: () => ({}) })
      .overrideProvider(SessionRevocationService)
      .useValue({ isCurrent: async () => true, isFamilyLive: async () => true })
      .overrideProvider(StaffPresenceService)
      .useValue({ touch: async () => undefined })
      .compile();
    app = moduleRef.createNestApplication({ logger: false });
    app.setGlobalPrefix(APP_CONFIG.apiPrefix);
    await app.init();
    jwt = app.get(JwtService);
  }, 120_000);

  afterAll(async () => {
    await app?.close();
  });

  it('runs the feature gate first, before the throttle and every authentication guard', () => {
    const guards = (Reflect.getMetadata('providers', PresentationModule) as { provide?: unknown; useClass?: unknown }[])
      .filter((provider) => provider.provide === APP_GUARD)
      .map((provider) => provider.useClass);
    expect(guards).toEqual([FeatureGuard, ThrottlerGuard, JwtAuthGuard, PlatformAuthGuard, RolesGuard]);
  });

  it('has routes of every feature, and of no feature, to ask', () => {
    const keys = new Set(tenantRoutes.flatMap((route) => route.feature.keys ?? []));
    expect([...keys].sort()).toEqual([...FEATURE_KEYS].sort());
    expect(tenantRoutes.some((route) => route.feature.core)).toBe(true);
  });

  it.each(['alloff', 'mixed'])(
    'answers every route of a feature that %s switches off exactly as a missing route, with no token, a staff token and a citizen token',
    async (slug) => {
      const mismatched: string[] = [];
      const tokens: (string | undefined)[] = [
        undefined,
        tokenFor(slug, { kind: 'STAFF', role: 'SUPER_ADMIN' }),
        tokenFor(slug, { kind: 'CITIZEN' }),
      ];
      let asked = 0;
      for (const route of tenantRoutes.filter((candidate) => !isOpen(candidate, slug))) {
        // With a query string: Nest names the whole URL in its 404, so a gate that answered with the path alone would differ.
        const url = urlOf(route, slug, '', PROBE);
        for (const token of tokens) {
          asked += 1;
          const [got, missing] = [await send(route, url, token), await control(route, slug, PROBE, token)];
          const [a, b] = [body(got, url), body(missing, urlOf(route, slug, '/no-such-route', PROBE))];
          // The control's message names its own URL; both read `Cannot <METHOD> <url>` with the url masked.
          if (got.status !== 404 || JSON.stringify(a) !== JSON.stringify(b)) {
            mismatched.push(`${route.name} (${token ? (token === tokens[1] ? 'staff' : 'citizen') : 'no token'}) → ${got.status} ${got.body?.code ?? ''}`);
          }
        }
      }
      expect(asked).toBeGreaterThan(300);
      expect(mismatched).toEqual([]);
    },
    240_000,
  );

  it.each(['allon', 'mixed', 'alloff'])(
    'never answers a core route, or a route of a feature that %s has on, from the gate: it reaches authentication',
    async (slug) => {
      const gated: string[] = [];
      for (const route of tenantRoutes.filter((candidate) => isOpen(candidate, slug) && !candidate.isPublic)) {
        const response = await send(route, urlOf(route, slug));
        if (response.status !== 401 || response.body?.code !== 'AUTHENTICATION_REQUIRED') {
          gated.push(`${route.name} → ${response.status} ${response.body?.code ?? ''}`);
        }
      }
      expect(gated).toEqual([]);
    },
    240_000,
  );

  it('answers a public route of a feature that is off as a missing route too, with no token', async () => {
    const publicOff = tenantRoutes.filter((route) => route.isPublic && !isOpen(route, 'alloff'));
    expect(publicOff.length).toBeGreaterThan(0);
    const mismatched: string[] = [];
    for (const route of publicOff) {
      const url = urlOf(route, 'alloff', '', PROBE);
      const [got, missing] = [await send(route, url), await control(route, 'alloff', PROBE)];
      if (got.status !== 404 || JSON.stringify(body(got, url)) !== JSON.stringify(body(missing, urlOf(route, 'alloff', '/no-such-route', PROBE)))) {
        mismatched.push(`${route.name} → ${got.status}`);
      }
    }
    expect(mismatched).toEqual([]);
  });

  it('still tells an unknown municipality apart: that is the middleware’s, before any feature', async () => {
    const route = tenantRoutes.find((candidate) => candidate.feature.keys?.includes('fees'))!;
    const response = await send(route, urlOf(route, 'nowhere'));
    expect(response.status).toBe(404);
    expect(response.body.code).toBe('TENANT_NOT_FOUND');
  });
});
