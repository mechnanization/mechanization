import { createHash, timingSafeEqual } from 'node:crypto';

/**
 * Whether an `Authorization` header is `Bearer <secret>`, compared in constant
 * time: the one comparison for a shared secret a route is opened with
 * (`METRICS_TOKEN` on `/metrics`; `CRON_SECRET` on `internal/cron` went with
 * that controller in DEAD-09).
 *
 * Digests first, because `timingSafeEqual` throws on inputs of different
 * lengths, and the length check that avoids it would itself leak the length.
 * `!==` stops at the first differing byte, which lets a caller narrow a secret
 * down by timing, and `/metrics` skips the throttler.
 */
export function bearerMatches(header: string | undefined, secret: string): boolean {
  return timingSafeEqual(digest(header ?? ''), digest(`Bearer ${secret}`));
}

function digest(value: string): Buffer {
  return createHash('sha256').update(value).digest();
}
