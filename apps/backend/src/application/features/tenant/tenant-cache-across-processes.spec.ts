import { EventEmitter } from 'node:events';
import { Logger } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { Prisma } from '../../../generated/registry-client';
import { Tenant, TenantProps } from '../../../domain/entities/tenant.entity';
import { TenantRepository } from '../../../domain/interfaces/tenant-repository.interface';
import { RedisCacheService } from '../../../infrastructure/cache/redis-cache.service';
import { APP_CONFIG } from '../../common/app.config';
import { TenantService } from './tenant.service';

/**
 * How long a change to a municipality goes unseen, with more than one process.
 *
 * Production runs the API as a pm2 cluster. Each process has its own memory tier
 * in `RedisCacheService`, and nothing clears it from another process: a delete
 * reaches this process and Redis only. Before the cap, the process that read the
 * registry kept its copy for the whole `TENANT_CACHE_TTL_SECONDS` (300 s) and one
 * that read Redis for up to 30 s, so a deactivated municipality went on being
 * served that long by whichever process held it.
 *
 * Two processes here are two `RedisCacheService` instances over one stand-in
 * Redis (a shared map with expiries), each under its own `TenantService`, over
 * one stand-in registry. Built without `REDIS_URL`, so nothing opens a socket.
 */

const LOCAL_MAX_MS = APP_CONFIG.cache.tenantLocalMaxSeconds * 1000;
const REDIS_TTL_SECONDS = 300;

const ACTIVE: TenantProps = {
  id: 'tenant-1',
  slug: 'albazourieh',
  name: 'Albazourieh',
  nameAr: 'البازورية',
  schemaName: 'tenant_albazourieh',
  adminPathSegment: 'admin-portal-a91f',
  referencePrefix: 'ALB',
  config: null,
  isActive: true,
  provisionedAt: new Date('2024-01-01T00:00:00.000Z'),
  features: ['buildings', 'fees'],
};
const DEACTIVATED: TenantProps = { ...ACTIVE, isActive: false };

type Stored = { raw: string; expiresAt: number };

/** The commands `RedisCacheService` sends, over a map every "process" shares. */
function sharedRedis(store: Map<string, Stored>) {
  const live = (key: string): Stored | undefined => {
    const entry = store.get(key);
    if (entry && entry.expiresAt <= Date.now()) {
      store.delete(key);
      return undefined;
    }
    return entry;
  };
  return {
    status: 'ready',
    disconnect: () => undefined,
    set: async (key: string, raw: string, _mode: string, ttlSeconds: number) => {
      store.set(key, { raw, expiresAt: Date.now() + ttlSeconds * 1000 });
      return 'OK';
    },
    del: async (key: string) => (store.delete(key) ? 1 : 0),
    // `invalidatePrefix`'s path, so a prefix delete really deletes here and a test
    // that must tell the two apart fails on the breadth, not on a missing command.
    scanStream: ({ match }: { match: string }) => {
      const stream = new EventEmitter();
      const prefix = match.replace(/\*$/, '');
      void Promise.resolve().then(() => {
        stream.emit('data', [...store.keys()].filter((key) => key.startsWith(prefix)));
        stream.emit('end');
      });
      return stream;
    },
    pipeline: () => {
      const ops: Array<['get' | 'pttl' | 'del', string]> = [];
      const chain = {
        get: (key: string) => (ops.push(['get', key]), chain),
        pttl: (key: string) => (ops.push(['pttl', key]), chain),
        del: (key: string) => (ops.push(['del', key]), chain),
        exec: async () =>
          ops.map(([op, key]) => {
            if (op === 'del') return [null, store.delete(key) ? 1 : 0];
            const entry = live(key);
            if (op === 'get') return [null, entry?.raw ?? null];
            return [null, entry ? entry.expiresAt - Date.now() : -2];
          }),
      };
      return chain;
    },
  };
}

function unreachable(): Prisma.PrismaClientKnownRequestError {
  return new Prisma.PrismaClientKnownRequestError("Can't reach database server", {
    code: 'P1001',
    clientVersion: '5.22.0',
  });
}

/** The registry every process reads: one row, which a test changes, and an outage switch. */
function registry() {
  const state = { row: ACTIVE, down: false };
  const repository: Partial<TenantRepository> = {
    findBySlug: async () => {
      if (state.down) throw unreachable();
      return Tenant.rehydrate(state.row);
    },
  };
  return { state, repository: repository as TenantRepository };
}

const caches: RedisCacheService[] = [];

/** One API process: its own cache (sharing `store` as its Redis, or none) and its own `TenantService`. */
function apiProcess(repository: TenantRepository, store: Map<string, Stored> | null) {
  const cache = new RedisCacheService({ get: () => undefined } as unknown as ConfigService);
  if (store) Object.assign(cache, { client: sharedRedis(store) });
  caches.push(cache);
  const config = { getOrThrow: () => REDIS_TTL_SECONDS } as unknown as ConfigService;
  return { service: new TenantService(repository, cache, config), cache };
}

const refused = { code: 'TENANT_NOT_ACCEPTING' };

describe('TenantService across processes: a change is seen within tenantLocalMaxSeconds', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-12-04T10:00:00Z'));
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    for (const cache of caches.splice(0)) cache.onModuleDestroy();
    jest.clearAllTimers();
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('with Redis: the process that read the registry itself sees an eviction made by another', async () => {
    const { state, repository } = registry();
    const store = new Map<string, Stored>();
    const { service: a } = apiProcess(repository, store);
    const { service: b } = apiProcess(repository, store);

    await a.resolve('albazourieh'); // A read the registry and wrote the entry.
    state.row = DEACTIVATED;
    await b.evict('albazourieh'); // The console's write ran on B.

    jest.advanceTimersByTime(LOCAL_MAX_MS - 1000);
    await expect(a.resolve('albazourieh')).resolves.toBeDefined(); // still inside the bound

    jest.advanceTimersByTime(1001);
    await expect(a.resolve('albazourieh')).rejects.toMatchObject(refused);
  });

  it('with Redis: a process that read the entry from Redis sees the eviction too', async () => {
    const { state, repository } = registry();
    const store = new Map<string, Stored>();
    const { service: a } = apiProcess(repository, store);
    const { service: b } = apiProcess(repository, store);

    await a.resolve('albazourieh');
    await b.resolve('albazourieh'); // B's copy came from Redis.
    state.row = DEACTIVATED;
    await a.evict('albazourieh');

    jest.advanceTimersByTime(LOCAL_MAX_MS + 1);
    await expect(b.resolve('albazourieh')).rejects.toMatchObject(refused);
  });

  it('without Redis: every process reads the registry again within the bound', async () => {
    const { state, repository } = registry();
    const { service: a } = apiProcess(repository, null);
    const { service: b } = apiProcess(repository, null);

    await a.resolve('albazourieh');
    await b.resolve('albazourieh');
    state.row = DEACTIVATED; // no eviction can reach another process without Redis

    jest.advanceTimersByTime(LOCAL_MAX_MS + 1);
    await expect(a.resolve('albazourieh')).rejects.toMatchObject(refused);
    await expect(b.resolve('albazourieh')).rejects.toMatchObject(refused);
  });

  it('an outage serves what the process last saw, even when it saw it in Redis', async () => {
    const { state, repository } = registry();
    const store = new Map<string, Stored>();
    const { service: a } = apiProcess(repository, store);
    const { service: b } = apiProcess(repository, store);

    await b.resolve('albazourieh'); // B remembers the active row, from the registry.
    state.row = DEACTIVATED;
    await a.evict('albazourieh');
    await expect(a.resolve('albazourieh')).rejects.toMatchObject(refused); // A wrote the new row to Redis.

    jest.advanceTimersByTime(LOCAL_MAX_MS + 1);
    await expect(b.resolve('albazourieh')).rejects.toMatchObject(refused); // B read it from Redis.

    // Redis loses the entry and the registry goes down: B falls back on memory.
    store.clear();
    state.down = true;
    jest.advanceTimersByTime(LOCAL_MAX_MS + 1);
    await expect(b.resolve('albazourieh')).rejects.toMatchObject(refused);
  });

  it('evicts exactly one municipality, not every slug it is a prefix of', async () => {
    const { repository } = registry();
    const store = new Map<string, Stored>();
    const { service: a, cache: shared } = apiProcess(repository, store);

    await shared.set('tenant:resolve:abc', { slug: 'abc' }, REDIS_TTL_SECONDS);
    await shared.set('tenant:resolve:abc-def', { slug: 'abc-def' }, REDIS_TTL_SECONDS);
    await a.evict('ABC'); // the URL's spelling: keys are lower case

    expect([...store.keys()]).toEqual(['tenant:resolve:abc-def']);
    await expect(shared.get('tenant:resolve:abc-def')).resolves.toEqual({ slug: 'abc-def' });
    await expect(shared.get('tenant:resolve:abc')).resolves.toBeNull();
  });
});
