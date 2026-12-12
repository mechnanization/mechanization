import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';

interface MemoryCacheEntry {
  value: unknown;
  expiresAt: number;
}

/**
 * The longest an L2 hit is kept in L1. Never longer than the key has left in
 * Redis (audit CACHE-01): a 20 s audit key read from Redis used to sit in L1
 * for a flat 30 s, so a read could be served up to 30 s after Redis had
 * expired it, and any future key under 30 s inherited that.
 */
const L1_REFILL_MAX_MS = 30_000;

/** How an entry may be kept in this process's own memory. */
export interface CacheEntryOptions {
  /**
   * The most this process keeps the entry in memory, whatever its Redis TTL.
   *
   * The memory tier is per process and nothing clears it in another one:
   * `delete` and `invalidatePrefix` reach this process and Redis only. Without
   * a cap, the process that `set` an entry serves it from memory for its whole
   * TTL, and one that read it from Redis for up to 30 s, so a key deleted
   * elsewhere goes on being served that long. With it, every process reads
   * Redis (or, with no Redis, the source) again within this many seconds.
   * Pass the same value to `get` and to `set` for the key.
   */
  localMaxSeconds?: number;
}

/** The memory tier's lifetime for an entry with `ttlMs` left, under `options`. */
function localLifetimeMs(ttlMs: number, options: CacheEntryOptions): number {
  return options.localMaxSeconds === undefined ? ttlMs : Math.min(ttlMs, options.localMaxSeconds * 1000);
}

/**
 * What actually went wrong, for the case where ioredis hands over an error that
 * does not say.
 *
 * A refused connection to `localhost` is the common one and the worst offender:
 * Node attempts `::1` and `127.0.0.1` together and reports the pair as an
 * `AggregateError`, whose own `message` is the empty string. Logging
 * `error.message` printed «Redis error:» followed by nothing — the one line
 * that was supposed to say the cache was down said nothing at all, once a
 * second. The cause was on the error the entire time, as `code` and `errors[]`.
 */
function describeRedisError(error: Error): string {
  if (error.message) return error.message;

  const code = (error as NodeJS.ErrnoException).code;
  if (error instanceof AggregateError) {
    const addresses = (error.errors as unknown[])
      .map((inner) => inner as { address?: string; port?: number });
    const where = addresses
      .filter((inner) => inner?.address)
      .map((inner) => `${inner.address}:${inner.port}`)
      .join(', ');
    const label = code ?? (addresses[0] as NodeJS.ErrnoException | undefined)?.code ?? 'connection failed';
    return where ? `${label} ${where}` : label;
  }

  return code ?? 'connection failed';
}

/**
 * Fast multi-tier cache service:
 * - L1: In-memory Map cache with TTL and prefix invalidation (always active, ~0ms).
 * - L2: Redis (optional, active when `REDIS_URL` is provided).
 *
 * When Redis is unset or offline, L1 in-memory caching ensures that tenant lookups,
 * dashboard metrics, settings, and queries are fast and cached.
 */
@Injectable()
export class RedisCacheService implements OnModuleDestroy {
  private readonly logger = new Logger(RedisCacheService.name);
  private readonly client: Redis | null;
  private readonly memoryCache = new Map<string, MemoryCacheEntry>();
  private readonly pruneTimer: NodeJS.Timeout;

  /** Whether L2 is currently unreachable — see `reportOffline`. */
  private offline = false;
  private suppressed = 0;

  constructor(config: ConfigService) {
    const url = config.get<string>('REDIS_URL');
    if (!url) {
      this.logger.log('REDIS_URL not set — using high-performance in-memory cache');
      this.client = null;
    } else {
      this.client = new Redis(url, {
        lazyConnect: true,
        maxRetriesPerRequest: 1,
        /*
          Keep trying, but slowly. Giving up permanently would be worse than a
          cold cache: L2 would stay dead until someone restarted the process,
          with nothing in the log still saying so. Capped well above ioredis's
          2s default because every attempt while Redis is down is wasted work
          and L1 is already serving every read.
        */
        retryStrategy: (times: number) => Math.min(times * 200, 10_000),
      });

      this.client.on('error', (error: Error) => this.reportOffline(describeRedisError(error)));
      this.client.on('ready', () => this.reportOnline());
      this.client.connect().catch((error: Error) => this.reportOffline(describeRedisError(error)));
    }

    // Periodically prune expired items every 60 seconds
    this.pruneTimer = setInterval(() => this.pruneExpired(), 60_000);
    if (this.pruneTimer.unref) this.pruneTimer.unref();
  }

  /**
   * Redis being unreachable is logged once per outage, at `warn`.
   *
   * ioredis emits `error` on every reconnection attempt, so a cache nobody had
   * started produced an ERROR line roughly once a second, forever. That is not
   * a louder signal than one line — it is a quieter one. `scripts/start.mjs`
   * opens a 30-line unfiltered window on any ERROR so that a real stack trace
   * is never swallowed, and a flood of these holds that window open over
   * whatever actually broke. A routine WARN prints itself and nothing else.
   *
   * `warn` rather than `error` because offline Redis is a supported mode and
   * not a fault: L1 keeps serving, and the class contract above says so. The
   * recovery is logged too, because an outage nobody saw end is one people go
   * on believing they still have.
   */
  private reportOffline(reason: string): void {
    if (this.offline) {
      this.suppressed += 1;
      return;
    }
    this.offline = true;
    this.suppressed = 0;
    this.logger.warn(`Redis unreachable (${reason}) — serving from the in-memory cache until it returns`);
  }

  private reportOnline(): void {
    if (!this.offline) return;
    const retries = this.suppressed;
    this.offline = false;
    this.suppressed = 0;
    this.logger.log(
      `Redis reconnected${retries > 0 ? ` — ${retries} retries were not logged` : ''}`,
    );
  }

  private pruneExpired(): void {
    const now = Date.now();
    for (const [key, entry] of this.memoryCache.entries()) {
      if (entry.expiresAt <= now) {
        this.memoryCache.delete(key);
      }
    }
  }

  async get<T>(key: string, options: CacheEntryOptions = {}): Promise<T | null> {
    const now = Date.now();
    const mem = this.memoryCache.get(key);
    if (mem) {
      if (mem.expiresAt > now) {
        return mem.value as T;
      }
      this.memoryCache.delete(key);
    }

    if (!this.client || this.offline) return null;
    try {
      // The value and its remaining life in one round trip.
      const replies = await this.client.pipeline().get(key).pttl(key).exec();
      const [getError, raw] = replies?.[0] ?? [null, null];
      if (getError) throw getError;
      if (!raw) return null;
      const parsed = JSON.parse(raw as string) as T;
      const [, pttl] = replies?.[1] ?? [null, null];
      const remaining = typeof pttl === 'number' ? pttl : -2;
      /*
        PTTL: -1 is a key with no expiry (kept the usual 30 s), -2 a key that
        expired between the two commands (served once, not kept), and anything
        else the milliseconds it has left, which caps L1. The caller's
        `localMaxSeconds` caps it further.
      */
      if (remaining === -1) {
        this.memoryCache.set(key, { value: parsed, expiresAt: now + localLifetimeMs(L1_REFILL_MAX_MS, options) });
      } else if (remaining > 0) {
        this.memoryCache.set(key, {
          value: parsed,
          expiresAt: now + localLifetimeMs(Math.min(L1_REFILL_MAX_MS, remaining), options),
        });
      }
      return parsed;
    } catch (error) {
      this.logger.warn(`GET ${key} failed: ${describeRedisError(error as Error)}`);
      return null;
    }
  }

  async set(key: string, value: unknown, ttlSeconds: number, options: CacheEntryOptions = {}): Promise<void> {
    const expiresAt = Date.now() + localLifetimeMs(ttlSeconds * 1000, options);
    this.memoryCache.set(key, { value, expiresAt });

    if (!this.client || this.offline) return;
    try {
      await this.client.set(key, JSON.stringify(value), 'EX', ttlSeconds);
    } catch (error) {
      this.logger.warn(`SET ${key} failed: ${describeRedisError(error as Error)}`);
    }
  }

  /**
   * Sets the key only if nobody holds it, and says whether this caller did.
   *
   * A gate rather than a cache entry: two requests that both read "absent" and
   * then both `set` would each go on to do the guarded work. The in-process
   * map answers for this instance; `SET … NX` answers across instances, so two
   * pm2 workers seeing the same account in the same minute stamp it once.
   * With Redis unset or down, this instance's own answer stands.
   */
  async setIfAbsent(key: string, value: unknown, ttlSeconds: number): Promise<boolean> {
    const now = Date.now();
    const mem = this.memoryCache.get(key);
    if (mem && mem.expiresAt > now) return false;
    this.memoryCache.set(key, { value, expiresAt: now + ttlSeconds * 1000 });

    if (!this.client || this.offline) return true;
    try {
      const won = await this.client.set(key, JSON.stringify(value), 'EX', ttlSeconds, 'NX');
      return won === 'OK';
    } catch (error) {
      this.logger.warn(`SET NX ${key} failed: ${describeRedisError(error as Error)}`);
      return true;
    }
  }

  /**
   * The Redis client while it is connected, else null: for a caller that needs
   * a command this cache does not wrap (`RedisThrottlerStorage`'s counter) and
   * must not wait on a reconnect. Unset, still connecting and offline are all
   * null, so the caller falls back at once rather than queue behind ioredis.
   */
  connectedClient(): Redis | null {
    if (!this.client || this.offline || this.client.status !== 'ready') return null;
    return this.client;
  }

  /**
   * Drops one key, here and in Redis: exactly that key, where `invalidatePrefix`
   * would also take every key that merely starts with it (`tenant:resolve:abc`
   * is a prefix of `tenant:resolve:abc-def`).
   *
   * Other processes' memory still holds it until it expires there, which is why
   * a key that must be seen to change everywhere is written with
   * `localMaxSeconds`. With Redis offline the Redis copy stays until its TTL,
   * and the log says so.
   */
  async delete(key: string): Promise<void> {
    this.memoryCache.delete(key);

    if (!this.client) return;
    if (this.offline) {
      this.logger.warn(`DEL ${key} skipped: Redis is unreachable, so its copy stays until it expires`);
      return;
    }
    try {
      await this.client.del(key);
    } catch (error) {
      this.logger.warn(`DEL ${key} failed: ${describeRedisError(error as Error)}`);
    }
  }

  /**
   * Invalidates every key under a prefix across both L1 in-memory cache and Redis.
   */
  async invalidatePrefix(prefix: string): Promise<void> {
    // Invalidate L1 memory
    for (const key of this.memoryCache.keys()) {
      if (key.startsWith(prefix)) {
        this.memoryCache.delete(key);
      }
    }

    if (!this.client) return;
    try {
      const stream = this.client.scanStream({ match: `${prefix}*`, count: 100 });
      const pipeline = this.client.pipeline();
      let keyCount = 0;

      stream.on('data', (keys: string[]) => {
        if (keys.length > 0) {
          for (const key of keys) {
            pipeline.del(key);
          }
          keyCount += keys.length;
        }
      });

      await new Promise<void>((resolve, reject) => {
        stream.on('end', async () => {
          try {
            if (keyCount > 0) {
              await pipeline.exec();
            }
            resolve();
          } catch (error) {
            reject(error);
          }
        });
        stream.on('error', reject);
      });
    } catch (error) {
      this.logger.warn(`Invalidate ${prefix}* failed: ${describeRedisError(error as Error)}`);
    }
  }

  onModuleDestroy(): void {
    clearInterval(this.pruneTimer);
    this.memoryCache.clear();
    this.client?.disconnect();
  }
}
