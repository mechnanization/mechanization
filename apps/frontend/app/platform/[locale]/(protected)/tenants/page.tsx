'use client';

import { use, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Building2, Plus } from 'lucide-react';
import { PLATFORM_TENANT_STATUS, type PlatformTenantStatus } from '@mechanization/shared-schemas';
import { RefreshFailedAlert } from '@/components/admin/refresh-failed-alert';
import { CreateTenantDialog } from '@/components/platform/tenants/create-tenant-dialog';
import { useTenantColumns } from '@/components/platform/tenants/use-tenant-columns';
import { Button } from '@/components/ui/button';
import { DataTable } from '@/components/ui/data-table';
import { FilterSelect } from '@/components/ui/filter-controls';
import { PageHeader } from '@/components/ui/page-header';
import { listPlatformTenants } from '@/lib/platform-api';
import { CONSOLE_TAB_STORE } from '@/lib/platform-paths';
import { SETTING_UP_LIST_POLL_MS, tenantStatusOf } from '@/lib/platform-tenants';
import { readView } from '@/lib/read-view';
import { useTableLabels } from '@/lib/use-table-labels';
import { usePlatformQuery } from '@/lib/use-platform-query';
import { param, useTabSearch, useUrlPagination, useUrlState } from '@/lib/use-url-state';
import { defaultLocale, isLocale } from '@/i18n/routing';

/**
 * The state of the list in the URL: the status filter and the page. The search term is a name and lives in
 * this tab's storage, never the address (`useTabSearch`), as every register's does.
 */
const PAGE_URL = {
  status: param.oneOf(['', ...PLATFORM_TENANT_STATUS] as const, ''),
};

/**
 * The console's landing page (D3-199): every municipality at a glance, server-paged and searchable, and
 * «بلدية جديدة». A municipality still being set up is re-read every five seconds until none is, so a set-up
 * started from here (or from the command line) finishes on screen without a reload. A failed re-read keeps
 * the rows and says so.
 */
export default function TenantsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale: requested } = use(params);
  const locale = isLocale(requested) ? requested : defaultLocale;
  const t = useTranslations('platform.tenants');
  const tableLabels = useTableLabels({ empty: t('empty'), loadError: t('loadError') });
  const columns = useTenantColumns(locale);
  const [url, setUrl] = useUrlState(PAGE_URL);
  const [pagination, setPagination] = useUrlPagination({ defaultSize: 25 });
  const [search, setSearch] = useTabSearch(CONSOLE_TAB_STORE, 'tenants');
  const [creating, setCreating] = useState(false);

  const status = url.status || undefined;
  const query = usePlatformQuery({
    // The prefix `['platform', 'tenants']` is what every write invalidates, whichever page is open.
    queryKey: ['tenants', 'list', status ?? '', search, pagination.pageIndex, pagination.pageSize],
    queryFn: (signal) =>
      listPlatformTenants(
        { search: search || undefined, status, limit: pagination.pageSize, offset: pagination.pageIndex * pagination.pageSize },
        signal,
      ),
    keepPrevious: true,
    errorMessage: t('loadError'),
    refreshMs: (data) => (data?.items.some((tenant) => tenantStatusOf(tenant) === 'PROVISIONING') ? SETTING_UP_LIST_POLL_MS : false),
  });
  const items = query.data?.items ?? [];
  const total = query.data?.total ?? 0;
  const register = readView(query.data, query.error);

  const narrow = (next: PlatformTenantStatus | '') => setUrl({ status: next }, { clear: ['page'] });

  return (
    <div className="space-y-6">
      <PageHeader
        icon={Building2}
        title={t('title')}
        actions={
          <Button onClick={() => setCreating(true)}>
            <Plus className="size-4" aria-hidden />
            {t('create.open')}
          </Button>
        }
      />

      {register.state === 'ready' && register.refreshFailed ? <RefreshFailedAlert message={register.refreshFailed} onRetry={query.refetch} /> : null}

      {/* `DataTable` draws its own frame; a card around it would be the double frame BAN-4 refuses. */}
      <DataTable
        columns={columns}
        data={items}
        labels={tableLabels}
        getRowId={(tenant) => tenant.id}
        loading={query.loading}
        error={register.state === 'failed' ? register.error : null}
        onRetry={query.refetch}
        manualPagination
        manualFiltering
        sortable={false}
        pageCount={Math.max(Math.ceil(total / pagination.pageSize), 1)}
        totalRowCount={total}
        pagination={pagination}
        onPaginationChange={setPagination}
        searchValue={search}
        onSearchChange={(term) => {
          setSearch(term);
          setPagination((current) => (current.pageIndex === 0 ? current : { ...current, pageIndex: 0 }));
        }}
        activeFiltersCount={url.status ? 1 : 0}
        onClearFilters={() => narrow('')}
        filterBar={
          <FilterSelect
            label={t('statusFilter')}
            value={url.status}
            onChange={(value) => narrow(value)}
            allLabel={t('allStatuses')}
            options={PLATFORM_TENANT_STATUS.map((value) => ({ value, label: t(`status.${value}`) }))}
          />
        }
      />

      <CreateTenantDialog open={creating} onOpenChange={setCreating} locale={locale} />
    </div>
  );
}
