'use client';

import { use } from 'react';
import { useTranslations } from 'next-intl';
import { ScrollText } from 'lucide-react';
import { municipalToday } from '@mechanization/shared-schemas';
import { RefreshFailedAlert } from '@/components/admin/refresh-failed-alert';
import { AuditAction } from '@/components/platform/audit-action';
import { useAuditColumns } from '@/components/platform/use-audit-columns';
import { DataTable } from '@/components/ui/data-table';
import { DatePicker } from '@/components/ui/date-picker';
import { FilterSelect } from '@/components/ui/filter-controls';
import { PageHeader } from '@/components/ui/page-header';
import { auditJson, KNOWN_AUDIT_ACTIONS, uuidParam, type KnownAuditAction } from '@/lib/platform-audit';
import { listPlatformAudit, listPlatformTenants } from '@/lib/platform-api';
import { readView } from '@/lib/read-view';
import { useTableLabels } from '@/lib/use-table-labels';
import { usePlatformQuery } from '@/lib/use-platform-query';
import { param, useUrlPagination, useUrlState } from '@/lib/use-url-state';
import { defaultLocale, isLocale } from '@/i18n/routing';

/** The log's filters, in the URL: the municipality, the action and the two days. Nothing here is a person's name. */
const PAGE_URL = {
  tenantId: uuidParam,
  action: param.oneOf(['', ...KNOWN_AUDIT_ACTIONS] as const, ''),
  from: param.date(),
  to: param.date(),
};

/**
 * «سجل عمليات المنصة»: everything the console changed, newest first, server-paged. Filters by municipality,
 * action and day are in the address, so a link keeps them (a municipality's overview links its own changes). A
 * row that recorded a change opens to the registry fields it had and the ones it got: the log holds registry
 * fields only, never a municipality's rows, a hash or a secret.
 */
export default function AuditPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale: requested } = use(params);
  const locale = isLocale(requested) ? requested : defaultLocale;
  const t = useTranslations('platform.audit.page');
  const tableLabels = useTableLabels({ empty: t('empty'), loadError: t('loadError') });
  const columns = useAuditColumns(locale);
  const [url, setUrl] = useUrlState(PAGE_URL);
  const [pagination, setPagination] = useUrlPagination({ defaultSize: 50 });
  const language = locale === 'en' ? 'en' : 'ar';

  const query = usePlatformQuery({
    queryKey: ['audit', 'list', url.tenantId, url.action, url.from, url.to, pagination.pageIndex, pagination.pageSize],
    queryFn: (signal) =>
      listPlatformAudit(
        {
          tenantId: url.tenantId || undefined,
          action: url.action || undefined,
          from: url.from || undefined,
          to: url.to || undefined,
          limit: pagination.pageSize,
          offset: pagination.pageIndex * pagination.pageSize,
        },
        signal,
      ),
    keepPrevious: true,
    errorMessage: t('loadError'),
  });
  const items = query.data?.items ?? [];
  const total = query.data?.total ?? 0;
  const register = readView(query.data, query.error);

  // The municipalities the filter offers: a reference list, read once.
  const tenants = usePlatformQuery({
    queryKey: ['tenants', 'filter-options'],
    queryFn: (signal) => listPlatformTenants({ limit: 100, offset: 0 }, signal),
    errorMessage: t('loadError'),
  });

  const narrow = (patch: Partial<{ tenantId: string; action: KnownAuditAction | ''; from: string; to: string }>) => setUrl(patch, { clear: ['page'] });
  const activeFilters = [url.tenantId, url.action, url.from, url.to].filter(Boolean).length;
  const today = municipalToday();

  return (
    <div className="space-y-6">
      <PageHeader icon={ScrollText} title={t('title')} />

      {register.state === 'ready' && register.refreshFailed ? <RefreshFailedAlert message={register.refreshFailed} onRetry={query.refetch} /> : null}

      {/* `DataTable` draws its own frame; a card around it would be the double frame BAN-4 refuses. */}
      <DataTable
        columns={columns}
        data={items}
        labels={tableLabels}
        getRowId={(entry) => entry.id}
        loading={query.loading}
        error={register.state === 'failed' ? register.error : null}
        onRetry={query.refetch}
        manualPagination
        manualFiltering
        sortable={false}
        searchable={false}
        getRowCanExpand={(row) => auditJson(row.original.before) !== null || auditJson(row.original.after) !== null}
        renderSubRow={(row) => (
          <div className="grid gap-3 sm:grid-cols-2">
            {(['before', 'after'] as const).map((side) => (
              <section key={side} aria-label={t(`details.${side}`)} className="min-w-0 space-y-1">
                <h3 className="text-xs font-semibold text-muted-foreground">
                  {t(`details.${side}`)} · <AuditAction action={row.original.action} />
                </h3>
                <pre dir="ltr" className="max-h-64 overflow-auto rounded-md border bg-muted/40 p-2 text-start font-mono text-xs">
                  {auditJson(row.original[side]) ?? t('details.none')}
                </pre>
              </section>
            ))}
          </div>
        )}
        pageCount={Math.max(Math.ceil(total / pagination.pageSize), 1)}
        totalRowCount={total}
        pagination={pagination}
        onPaginationChange={setPagination}
        activeFiltersCount={activeFilters}
        onClearFilters={() => narrow({ tenantId: '', action: '', from: '', to: '' })}
        filterBar={
          <div className="flex flex-wrap items-center gap-2">
            <FilterSelect
              label={t('filters.tenant')}
              value={url.tenantId}
              onChange={(value) => narrow({ tenantId: value })}
              allLabel={t('filters.allTenants')}
              options={(tenants.data?.items ?? []).map((tenant) => ({ value: tenant.id, label: language === 'en' ? tenant.name : tenant.nameAr }))}
            />
            <ActionFilter value={url.action} onChange={(value) => narrow({ action: value })} label={t('filters.action')} allLabel={t('filters.allActions')} />
            <label className="flex items-center gap-2 text-xs text-muted-foreground">
              {t('filters.from')}
              <DatePicker id="audit-from" value={url.from} onChange={(value) => narrow({ from: value })} max={url.to || today} clearable locale={language} />
            </label>
            <label className="flex items-center gap-2 text-xs text-muted-foreground">
              {t('filters.to')}
              <DatePicker id="audit-to" value={url.to} onChange={(value) => narrow({ to: value })} min={url.from || undefined} max={today} clearable locale={language} />
            </label>
          </div>
        }
      />
    </div>
  );
}

/** The action filter: each known action in words, the select's own options being strings. */
function ActionFilter({ value, onChange, label, allLabel }: { value: KnownAuditAction | ''; onChange: (value: KnownAuditAction | '') => void; label: string; allLabel: string }) {
  const t = useTranslations('platform.audit.actions');
  return (
    <FilterSelect<KnownAuditAction>
      label={label}
      value={value}
      onChange={onChange}
      allLabel={allLabel}
      options={KNOWN_AUDIT_ACTIONS.map((action) => ({ value: action, label: t(action.replace(/\./g, '_')) }))}
    />
  );
}
