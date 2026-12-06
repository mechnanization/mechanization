'use client';

import { use } from 'react';
import { AdminNotFoundView } from '@/components/admin/admin-not-found';

/**
 * An unknown URL *inside* the admin area.
 *
 * A catch-all rather than relying on the root `not-found.tsx`, because the two
 * are different situations. The root 404 is for someone who mistyped a
 * municipality; this is for a signed-in clerk who followed a stale link, and
 * they should land somewhere that still has the sidebar, still knows which
 * municipality they are in, and offers one click back to work.
 *
 * Next matches specific segments before a catch-all, so `/dashboard`,
 * `/citizens` and every other real route are unaffected — this only sees what
 * nothing else claimed. The page itself is `AdminNotFoundView`, which a page of
 * a feature the platform has switched off shows as well (`StaffRouteGuard`,
 * D3-201), so the two cannot be told apart.
 */
export default function AdminNotFound({
  params,
}: {
  params: Promise<{ tenant: string; locale: string; adminPath: string }>;
}) {
  const { tenant, locale, adminPath } = use(params);
  return <AdminNotFoundView base={`/${tenant}/${locale}/${adminPath}`} locale={locale} />;
}
