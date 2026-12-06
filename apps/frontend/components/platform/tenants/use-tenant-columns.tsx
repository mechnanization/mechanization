'use client';

import { useMemo } from 'react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import type { ColumnDef } from '@tanstack/react-table';
import { getLabels, type PlatformTenantListItem } from '@mechanization/shared-schemas';
import { TenantStatus } from '@/components/platform/tenants/tenant-status';
import { CellTag } from '@/components/ui/cell-tag';
import { formatDateTime } from '@/lib/dates';
import { consoleHref } from '@/lib/platform-paths';
import { tenantStatusOf } from '@/lib/platform-tenants';
import type { Locale } from '@/i18n/routing';

/**
 * The municipalities list's columns: the name in both languages (the one the page is in first) linking to
 * the municipality, its identifier, its state, its tier (or «مخصّصة» when none was applied or the set was
 * changed by hand) and when it last changed. The server pages and filters the list, so none sorts.
 */
export function useTenantColumns(locale: Locale): ColumnDef<PlatformTenantListItem>[] {
  const t = useTranslations('platform.tenants');
  const language = useLocale();
  const tierLabels = getLabels(language === 'en' ? 'en' : 'ar').tierKey;

  return useMemo<ColumnDef<PlatformTenantListItem>[]>(
    () => [
      {
        id: 'name',
        header: t('columns.name'),
        cell: ({ row }) => {
          const tenant = row.original;
          const [first, second] = language === 'en' ? [tenant.name, tenant.nameAr] : [tenant.nameAr, tenant.name];
          return (
            <Link
              href={consoleHref(locale, `/tenants/${tenant.id}`)}
              aria-label={t('openTenant', { name: first })}
              className="block min-w-0 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span dir="auto" className="block truncate font-medium hover:text-primary hover:underline">
                {first}
              </span>
              <span dir="auto" className="block truncate text-xs text-muted-foreground">
                {second}
              </span>
            </Link>
          );
        },
      },
      {
        id: 'slug',
        header: t('columns.slug'),
        cell: ({ row }) => (
          <span dir="ltr" className="font-mono text-xs">
            {row.original.slug}
          </span>
        ),
      },
      {
        id: 'status',
        header: t('columns.status'),
        cell: ({ row }) => <TenantStatus status={tenantStatusOf(row.original)} />,
      },
      {
        id: 'tier',
        header: t('columns.tier'),
        cell: ({ row }) => {
          const tier = row.original.tier;
          return <CellTag tone={tier ? 'neutral' : 'muted'}>{tier ? tierLabels[tier] : t('tierCustom')}</CellTag>;
        },
      },
      {
        id: 'updatedAt',
        header: t('columns.updated'),
        cell: ({ row }) => (
          <span dir="ltr" className="text-xs text-muted-foreground">
            {formatDateTime(row.original.updatedAt)}
          </span>
        ),
      },
    ],
    [t, language, locale, tierLabels],
  );
}
