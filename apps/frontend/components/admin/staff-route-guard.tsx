'use client';

import { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { AdminNotFoundView } from '@/components/admin/admin-not-found';
import { canAccessPath, defaultPathFor, featureOfPath, featureOffForPath } from '@/components/admin/nav';
import { enabledFeaturesOf, useTenantFeatures } from '@/lib/tenant-features';
import { loadSession } from '@/lib/session';
import { Skeleton } from '@/components/ui/skeleton';

export function StaffRouteGuard({
  tenant,
  base,
  children,
}: {
  tenant: string;
  /** `/{tenant}/{locale}/{adminPath}` — what every admin path hangs off. */
  base: string;
  children: React.ReactNode;
}): React.JSX.Element {
  const router = useRouter();
  const pathname = usePathname();
  const features = useTenantFeatures();
  const [state, setState] = useState<'checking' | 'allowed'>('checking');

  useEffect(() => {
    const session = loadSession(tenant);

    if (!session || session.user.kind !== 'STAFF') {
      router.replace(`${base}/login`);
      return;
    }

    if (!canAccessPath(pathname ?? base, base, session.user.role)) {
      /**
       * `replace`, not `push`: the screen they could not open should not sit
       * in history behind the one they landed on, or Back walks straight into
       * the same redirect again.
       */
      router.replace(`${base}${defaultPathFor(session.user.role, enabledFeaturesOf(features))}`);
      return;
    }

    setState('allowed');
    // The set is read for a role's landing only; a change of it does not re-run the check of who may be here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tenant, base, pathname, router]);

  /*
    A page of a feature the platform has not enabled (D3-201): while the shell does not yet know the set, the
    page waits behind the same skeleton rather than draw and fire its reads at an API that will answer 404; once
    it knows, a disabled feature's page is the admin's own not-found, the one an address nobody claimed gets, never
    a redirect. A set the shell could not learn hides nothing: the API's 404 stays the authority.
  */
  const here = pathname ?? base;
  const gated = featureOfPath(here, base);
  const waitingForFeatures = features.state === 'loading' && gated !== null && gated !== 'core';

  if (state === 'checking' || waitingForFeatures) {
    return (
      <div className="w-full space-y-6 px-4 py-6 sm:px-6 lg:px-8">
        <div className="flex items-center gap-3">
          <Skeleton className="size-10 rounded-xl" />
          <div className="space-y-1.5">
            <Skeleton className="h-6 w-48" />
            <Skeleton className="h-4 w-72" />
          </div>
        </div>
        <div className="space-y-4">
          <Skeleton className="h-10 w-full rounded-lg" />
          <Skeleton className="h-[28rem] w-full rounded-xl" />
        </div>
      </div>
    );
  }

  if (featureOffForPath(here, base, enabledFeaturesOf(features))) {
    return <AdminNotFoundView base={base} locale={base.split('/')[2] ?? 'ar'} />;
  }

  return <>{children}</>;
}
