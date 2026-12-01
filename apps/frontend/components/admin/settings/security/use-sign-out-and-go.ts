'use client';

import { useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { logoutStaff } from '@/lib/api-client';
import { clearSession } from '@/lib/session';

/**
 * Signs out after a change that ended every session of the account, this one included (a new password, the
 * second factor confirmed or removed: SEC-02), the way the header does it: the server first, then this browser
 * whatever the server answered, and on to sign-in with the reason. The caller's button stays busy until the page
 * moves.
 */
export function useSignOutAndGo(tenant: string, token: string): (target: string) => Promise<void> {
  const router = useRouter();
  return useCallback(
    async (target: string) => {
      try {
        await logoutStaff(tenant, token);
      } catch {
        // The session is over either way.
      }
      clearSession(tenant);
      router.replace(target);
    },
    [tenant, token, router],
  );
}
