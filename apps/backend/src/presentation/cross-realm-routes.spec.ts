import { INestApplication, RequestMethod } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModuleBuilder } from '@nestjs/testing';
import request from 'supertest';
import { FEATURE_KEYS } from '@mechanization/shared-schemas';
import { NotFoundError } from '../application/common/exceptions';
import { APP_CONFIG } from '../application/common/app.config';
import { SessionRevocationService } from '../application/features/identity/session-revocation.service';
import { StaffPresenceService } from '../application/features/identity/staff-presence.service';
import { PLATFORM_JWT, createPlatformJwt, signPlatformToken } from '../application/features/platform/platform-session-token';
import { TenantService } from '../application/features/tenant/tenant.service';
import {
  PLATFORM_AUDIT_REPOSITORY,
  PLATFORM_OPERATOR_REPOSITORY,
  PLATFORM_REFRESH_TOKEN_REPOSITORY,
} from '../domain/interfaces/base-repository.interface';
import { RegistryPrismaService } from '../infrastructure/prisma/registry-prisma.service';
import { TenantPrismaFactory } from '../infrastructure/prisma/tenant-prisma.factory';
import { DiscoveredRoute, discoverRoutes } from './controllers/route-discovery';

/**
 * The two realms never take each other's tokens, over HTTP, on every route
 * (docs/platform-admin-plan.md §4.2, §4.3). Booted like `cross-tenant-routes.spec.ts`:
 * the real `AppModule`, its middleware mounts, the global guard order and the filter,
 * with the database stubbed — the tenant registry, the session check (always live,
 * so a refusal is the realm's) and the operator's two registry tables (one operator,
 * one live sign-in).
 *
 * - an operator token on every non-public `t/:tenantSlug` route: 401 `SESSION_INVALID`;
 * - a staff or a citizen token, or none, on every non-public platform route: 401;
 * - the operator's own token on `GET platform/auth/me`: 200, the control.
 *
 * And with the realm off (its secrets unset), a platform route answers exactly as a
 * route that does not exist.
 */
const SECRET = 'cross-realm-routes-spec-staff-secret-0123456789';
const PLATFORM_SECRET = 'cross-realm-routes-spec-platform-secret-012345';
const TENANT = 'alpha';
const SOME_ID = '00000000-0000-4000-8000-000000000001';
const OPERATOR_ID = '11111111-1111-4111-8111-111111111111';
const FAMILY_ID = '22222222-2222-4222-8222-222222222222';
const FAR = new Date('2999-01-01T00:00:00Z');

function configureEnvironment(): void {
  process.env.DATABASE_URL = 'postgresql://spec:spec@127.0.0.1:1/never_connected';
  process.env.DIRECT_URL = 'postgresql://spec:spec@127.0.0.1:1/never_connected';
  process.env.JWT_SECRET = SECRET;
  process.env.PLATFORM_JWT_SECRET = PLATFORM_SECRET;
  process.env.PLATFORM_TOTP_KEY = Buffer.alloc(32, 3).toString('base64');
  process.env.SCHEDULER_ENABLED = 'false';
}

const operatorRow = {
  id: OPERATOR_ID,
  email: 'Operator@Example.org',
  emailNormalized: 'operator@example.org',
  displayName: 'Operator',
  passwordHash: 'unused',
  totpSecret: null,
  totpConfirmedAt: null,
  totpFailedAttempts: 0,
  totpLockedUntil: null,
  tokenVersion: 0,
  disabledAt: null,
};

const familyRoot = {
  id: FAMILY_ID,
  operatorId: OPERATOR_ID,
  familyId: FAMILY_ID,
  parentId: null,
  tokenHash: 'unused',
  tokenVersion: 0,
  expiresAt: FAR,
  createdAt: new Date(),
  usedAt: null,
  supersededAt: null,
  retryCount: 0,
  revokedAt: null,
};

/** As in cross-tenant-routes.spec.ts: every `:param` filled, the prefix applied. */
function urlOf(route: DiscoveredRoute): string {
  const joined = [route.controllerPath, route.path]
    .map((part) => part.replace(/^\/+|\/+$/g, ''))
    .filter(Boolean)
    .join('/');
  const filled = joined
    .replace(/:tenantSlug\b/g, TENANT)
    .replace(/:(\w+)\??/g, (_match, name: string) => (/(^id|Id)$/.test(name) ? SOME_ID : 'x1'))
    .replace(/\*/g, 'x1');
  return `/${APP_CONFIG.apiPrefix}/${filled}`;
}

function stubbed(builder: TestingModuleBuilder): TestingModuleBuilder {
  return builder
    .overrideProvider(TenantService)
    .useValue({
      resolve: async (slug: string) => {
        if (slug !== TENANT) throw new NotFoundError('Municipality', slug);
        return { id: 'tenant-alpha', slug: TENANT, schemaName: 'tenant_alpha', adminPathSegment: 'admin', features: FEATURE_KEYS };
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
    .overrideProvider(PLATFORM_OPERATOR_REPOSITORY)
    .useValue({ findById: async (id: string) => (id === OPERATOR_ID ? { ...operatorRow } : null) })
    .overrideProvider(PLATFORM_REFRESH_TOKEN_REPOSITORY)
    .useValue({ findById: async (id: string) => (id === FAMILY_ID ? { ...familyRoot } : null) })
    .overrideProvider(PLATFORM_AUDIT_REPOSITORY)
    .useValue({ record: async () => undefined });
}

async function boot(builder: TestingModuleBuilder): Promise<INestApplication> {
  const app = (await builder.compile()).createNestApplication({ logger: false });
  app.setGlobalPrefix(APP_CONFIG.apiPrefix);
  await app.init();
  return app;
}

const send = (app: INestApplication, route: DiscoveredRoute, token?: string) => {
  const method = RequestMethod[route.method].toLowerCase() as 'get' | 'post' | 'put' | 'patch' | 'delete';
  const call = request(app.getHttpServer())[method](urlOf(route));
  if (token) call.set('Authorization', `Bearer ${token}`);
  return method === 'get' ? call : call.send({});
};

describe('the operator realm and the municipal realm never take each other’s tokens', () => {
  let app: INestApplication;
  let staffJwt: JwtService;
  const routes = discoverRoutes().filter((route) => !route.isPublic);
  const tenantRoutes = routes.filter((route) => route.controllerPath.startsWith('t/:tenantSlug'));
  const platformRoutes = routes.filter((route) => route.isPlatform);
  const operatorToken = signPlatformToken(createPlatformJwt(PLATFORM_SECRET)!, { sub: OPERATOR_ID, tokenVersion: 0, sid: FAMILY_ID }, 600);

  beforeAll(async () => {
    configureEnvironment();
    const { AppModule } = await import('../app.module');
    app = await boot(stubbed(Test.createTestingModule({ imports: [AppModule] })));
    staffJwt = app.get(JwtService);
  }, 120_000);

  afterAll(async () => {
    await app?.close();
  });

  it('finds routes of both realms to ask', () => {
    expect(tenantRoutes.length).toBeGreaterThan(150);
    expect(platformRoutes.map((route) => route.name)).toContain('PlatformAuthController.me');
  });

  it('accepts the operator on the operator’s own route — the control', async () => {
    const response = await request(app.getHttpServer())
      .get(`/${APP_CONFIG.apiPrefix}/platform/auth/me`)
      .set('Authorization', `Bearer ${operatorToken}`);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ id: OPERATOR_ID, email: 'Operator@Example.org', displayName: 'Operator' });
  });

  it('refuses an operator token on every non-public route of a municipality with 401 SESSION_INVALID', async () => {
    const answered: string[] = [];
    for (const route of tenantRoutes) {
      const response = await send(app, route, operatorToken);
      if (response.status !== 401 || response.body?.code !== 'SESSION_INVALID') {
        answered.push(`${route.name} ${RequestMethod[route.method]} → ${response.status} ${response.body?.code ?? ''}`);
      }
    }
    expect(answered).toEqual([]);
  }, 120_000);

  it.each([
    ['no token', () => undefined, 'AUTHENTICATION_REQUIRED'],
    ['a SUPER_ADMIN’s token', () => staffJwt.sign({ sub: SOME_ID, tenantSlug: TENANT, tokenVersion: 0, kind: 'STAFF', role: 'SUPER_ADMIN' }), 'SESSION_INVALID'],
    ['a citizen’s token', () => staffJwt.sign({ sub: SOME_ID, tenantSlug: TENANT, tokenVersion: 0, kind: 'CITIZEN' }), 'SESSION_INVALID'],
  ])('refuses %s on every non-public operator route with 401', async (_who, tokenOf, code) => {
    const answered: string[] = [];
    for (const route of platformRoutes) {
      const response = await send(app, route, tokenOf());
      if (response.status !== 401 || response.body?.code !== code) {
        answered.push(`${route.name} → ${response.status} ${response.body?.code ?? ''}`);
      }
    }
    expect(answered).toEqual([]);
  });
});

describe('an operator realm that is not configured', () => {
  let app: INestApplication;

  beforeAll(async () => {
    configureEnvironment();
    const { AppModule } = await import('../app.module');
    const { TOTP_SECRET_CIPHER } = await import('../domain/interfaces/base-repository.interface');
    // What the two unset secrets produce: no signer, and a cipher with no key.
    app = await boot(
      stubbed(Test.createTestingModule({ imports: [AppModule] }))
        .overrideProvider(PLATFORM_JWT)
        .useValue(null)
        .overrideProvider(TOTP_SECRET_CIPHER)
        .useValue({ isConfigured: () => false }),
    );
  }, 120_000);

  afterAll(async () => {
    await app?.close();
  });

  it('answers every operator route, public ones included, as Nest answers a route that does not exist', async () => {
    const strip = (body: Record<string, unknown>, url: string) => ({
      ...body,
      correlationId: undefined,
      message: String(body.message).replace(url, '<url>'),
    });
    for (const route of discoverRoutes().filter((candidate) => candidate.isPlatform)) {
      const method = RequestMethod[route.method];
      const url = urlOf(route);
      const response = await send(app, route);
      // The control is the same method on a URL no route serves: the route's own URL, lengthened.
      const missingUrl = `${url}-no-such-route`;
      const verb = method.toLowerCase() as 'get' | 'post' | 'put' | 'patch' | 'delete';
      const control = verb === 'get' ? await request(app.getHttpServer()).get(missingUrl) : await request(app.getHttpServer())[verb](missingUrl).send({});
      expect([route.name, response.status, control.status]).toEqual([route.name, 404, 404]);
      expect(strip(response.body, url)).toEqual(strip(control.body, missingUrl));
      expect(response.body.message).toBe(`Cannot ${method} ${url}`);
    }
  });
});
