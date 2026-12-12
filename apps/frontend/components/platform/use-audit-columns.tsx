'use client';

import { useMemo } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import type { ColumnDef } from '@tanstack/react-table';
import { ChevronDown } from 'lucide-react';
import type { PlatformAuditEntryView } from '@mechanization/shared-schemas';
import { AuditAction } from '@/components/platform/audit-action';
import { Button } from '@/components/ui/button';
import { formatDateTime } from '@/lib/dates';
import { hasAuditDetails } from '@/lib/platform-audit';
import { consoleHref } from '@/lib/platform-paths';
import { cn } from '@/lib/utils';
import type { Locale } from '@/i18n/routing';

/**
 * The log's columns: when, what was done, by whom (the system when no operator), to which municipality (a link
 * to it) and to which entity, and a button that opens the before-and-after of an entry that recorded one. The
 * server pages and filters the log, so none sorts.
 */
export function useAuditColumns(locale: Locale): ColumnDef<PlatformAuditEntryView>[] {
  const t = useTranslations('platform.audit.page');
  const tAudit = useTranslations('platform.audit');

  return useMemo<ColumnDef<PlatformAuditEntryView>[]>(
    () => [
      {
        id: 'time',
        header: t('columns.time'),
        cell: ({ row }) => (
          <time dateTime={row.original.createdAt} dir="ltr" className="text-xs">
            {formatDateTime(row.original.createdAt)}
          </time>
        ),
      },
      { id: 'action', header: t('columns.action'), cell: ({ row }) => <span className="font-medium"><AuditAction action={row.original.action} /></span> },
      { id: 'operator', header: t('columns.operator'), cell: ({ row }) => row.original.operator?.displayName ?? <span className="text-muted-foreground">{tAudit('system')}</span> },
      {
        id: 'municipality',
        header: t('columns.municipality'),
        cell: ({ row }) =>
          row.original.tenant ? (
            <Link
              href={consoleHref(locale, `/tenants/${row.original.tenant.id}`)}
              dir="ltr"
              className="rounded-sm font-mono text-xs hover:text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {row.original.tenant.slug}
            </Link>
          ) : (
            '—'
          ),
      },
      { id: 'entity', header: t('columns.entity'), cell: ({ row }) => <span dir="ltr" className="font-mono text-xs">{row.original.entityType}</span> },
      {
        id: 'details',
        header: () => <span className="sr-only">{t('details.show')}</span>,
        cell: ({ row }) =>
          hasAuditDetails(row.original) ? (
            <Button
              variant="ghost"
              size="sm"
              aria-expanded={row.getIsExpanded()}
              aria-label={row.getIsExpanded() ? t('details.hide') : t('details.show')}
              onClick={() => row.toggleExpanded()}
            >
              <ChevronDown className={cn('size-4 transition-transform', row.getIsExpanded() && 'rotate-180')} aria-hidden />
            </Button>
          ) : null,
      },
    ],
    [t, tAudit, locale],
  );
}
