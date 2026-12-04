import { Logger } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { RedisCacheService } from './redis-cache.service';

/**
 * `localMaxSeconds` bounds how long this process keeps an entry in its own
 * memory, and `delete` drops one key exactly. The memory tier is per process and
 * nothing clears it from another one, so a key that must be seen to change on
 * every process is written and read with the cap (`TenantService`). Built
 * without `REDIS_URL`; where Redis matters it is a stand-in client, so nothing
 * opens a socket.
 */
function service(client?: object) {
  const cache = new RedisCacheService({ get: () => undefined } as unknown as ConfigService);
  if (client) Object.assign(cache, { client });
  return cache;
}

describe('RedisCacheService — localMaxSeconds and delete', () => {
  let cache: RedisCacheService | undefined;

  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-12-04T10:00:00Z'));
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
  });

  afterEach(() => {
    cache?.onModuleDestroy();
    cache = undefined;
    jest.clearAllTimers();
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('keeps a set entry in memory no longer than localMaxSeconds', async () => {
    cache = service();
    await cache.set('k', 'v', 300, { localMaxSeconds: 5 });

    jest.advanceTimersByTime(4_999);
    await expect(cache.get('k', { localMaxSeconds: 5 })).resolves.toBe('v');
    jest.advanceTimersByTime(2);
    await expect(cache.get('k', { localMaxSeconds: 5 })).resolves.toBeNull();
  });

  it('keeps a set entry for its whole TTL without the option, as before', async () => {
    cache = service();
    await cache.set('k', 'v', 300);

    jest.advanceTimersByTime(299_000);
    await expect(cache.get('k')).resolves.toBe('v');
  });

  it('caps a refill from Redis at localMaxSeconds, though the key has minutes left there', async () => {
    let reads = 0;
    cache = service({
      disconnect: () => undefined,
      pipeline: () => {
        const chain = {
          get: () => chain,
          pttl: () => chain,
          exec: async () => {
            reads += 1;
            return [
              [null, JSON.stringify('v')],
              [null, 300_000],
            ];
          },
        };
        return chain;
      },
    });

    await expect(cache.get('k', { localMaxSeconds: 5 })).resolves.toBe('v');
    jest.advanceTimersByTime(4_999);
    await cache.get('k', { localMaxSeconds: 5 });
    expect(reads).toBe(1); // served from memory
    jest.advanceTimersByTime(2);
    await cache.get('k', { localMaxSeconds: 5 });
    expect(reads).toBe(2); // asked Redis again
  });

  it('deletes the key in memory and in Redis', async () => {
    const del = jest.fn().mockResolvedValue(1);
    cache = service({ disconnect: () => undefined, del, set: jest.fn().mockResolvedValue('OK') });
    await cache.set('k', 'v', 300);

    await cache.delete('k');

    expect(del).toHaveBeenCalledWith('k');
    Object.assign(cache, { client: null }); // only memory can answer now
    await expect(cache.get('k')).resolves.toBeNull();
  });

  it('with Redis offline, drops the memory copy and says the Redis one stays', async () => {
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const del = jest.fn();
    cache = service({ disconnect: () => undefined, del });
    Object.assign(cache, { offline: true });
    await cache.set('k', 'v', 300);

    await cache.delete('k');

    expect(del).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('DEL k skipped'));
    await expect(cache.get('k')).resolves.toBeNull();
  });
});
