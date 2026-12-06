import type { PlatformSession } from '@mechanization/shared-schemas';

/**
 * The System Admin console's session, held **in memory only** (docs/platform-admin-plan.md §4.4, §4.5).
 *
 * Nothing here is ever written to `sessionStorage`, `localStorage` or a cookie the page can read.
 * The access token lives as long as the tab does: a reload loses it and the page asks for a new one
 * with the refresh cookie (`renewPlatformSession`, `lib/platform-api-client.ts`), which only the browser
 * can send, as an httpOnly cookie. So script injected into the portal's origin finds no console token in
 * any storage to read, and the staff session (`lib/session.ts`, keyed per municipality in storage) and
 * this one share no key, no module state and no cookie: a staff session in another tab cannot be taken
 * for an operator's, nor the operator's for a staff member's.
 *
 * A plain store (`useSyncExternalStore` reads it): `get`, `set`, `clear` and `subscribe`.
 */

let current: PlatformSession | null = null;
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of [...listeners]) listener();
}

export function getPlatformSession(): PlatformSession | null {
  return current;
}

export function setPlatformSession(session: PlatformSession): void {
  current = session;
  emit();
}

export function clearPlatformSession(): void {
  if (current === null) return;
  current = null;
  emit();
}

export function subscribePlatformSession(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
