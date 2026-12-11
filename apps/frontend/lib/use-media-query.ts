'use client';

import { useSyncExternalStore } from 'react';

/**
 * Whether a CSS media query matches, following it as the window changes.
 *
 * `fallback` is what the server and a browser without `matchMedia` get, so the
 * first paint and a jsdom test agree with each other.
 */
export function useMediaQuery(query: string, fallback = false): boolean {
  return useSyncExternalStore(
    (notify) => {
      if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return () => undefined;
      const list = window.matchMedia(query);
      list.addEventListener('change', notify);
      return () => list.removeEventListener('change', notify);
    },
    () => (typeof window === 'undefined' || typeof window.matchMedia !== 'function' ? fallback : window.matchMedia(query).matches),
    () => fallback,
  );
}
