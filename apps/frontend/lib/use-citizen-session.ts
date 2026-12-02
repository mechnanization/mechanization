'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ApiRequestError } from './api-client';
import { clearSession, loadSession } from './session';

/**
 * The signed-in citizen's token on a portal page, the way «ملفّي» reads it: a
 * staff session or none sends the visitor to `signIn`. For «ملفّي» and the
 * request pages that is the front door, the one way in (no second sign-in form
 * on an inner page); for «مدفوعاتي», the pay-only door, it is its own sign-in by
 * رقم مرجعي and phone (decision U-23, PAGE-16). Null until the session has been
 * read on the client.
 *
 * `endIfSignedOut` is for a read or a write that came back 401: the session has
 * ended (expired, revoked), so it is cleared and the visitor goes back to
 * `signIn`. It answers whether it did, so the caller stops there.
 */
export function useCitizenSession(tenant: string, signIn: string): {
  token: string | null;
  /** The signed-in citizen's id, with the token; what a per-citizen key scope is named by. */
  citizenId: string | null;
  /** The name the session carries, for a greeting. */
  name: string | null;
  endIfSignedOut: (caught: unknown) => boolean;
} {
  const router = useRouter();
  const [signedIn, setSignedIn] = useState<{ token: string; citizenId: string; name: string } | null>(null);

  useEffect(() => {
    const session = loadSession(tenant);
    if (session?.user.kind === 'CITIZEN') {
      setSignedIn({ token: session.accessToken, citizenId: session.user.id, name: session.user.name });
    } else router.replace(signIn);
  }, [tenant, signIn, router]);

  const endIfSignedOut = useCallback(
    (caught: unknown): boolean => {
      if (!(caught instanceof ApiRequestError) || caught.status !== 401) return false;
      clearSession(tenant);
      router.replace(signIn);
      return true;
    },
    [tenant, signIn, router],
  );

  return {
    token: signedIn?.token ?? null,
    citizenId: signedIn?.citizenId ?? null,
    name: signedIn?.name ?? null,
    endIfSignedOut,
  };
}
