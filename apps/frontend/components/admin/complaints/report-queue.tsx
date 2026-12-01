'use client';

import { useCallback, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Inbox } from 'lucide-react';
import { COMPLAINT_PRIORITY, getLabels } from '@mechanization/shared-schemas';
import {
  COMPLAINT_QUEUE_MAX_PAGES,
  COMPLAINT_QUEUE_TABS,
  complaintFiltersKey,
  complaintQueueFilters,
  complaintTabCount,
  complaintText,
  statusesOfTab,
  useComplaintCategories,
  useComplaintCounts,
  useComplaintOfficers,
  useComplaintQueue,
  useComplaintStatuses,
  useComplaintTeams,
  type ComplaintQueueTab,
} from '@/lib/complaints';
import { readView } from '@/lib/read-view';
import { param } from '@/lib/url-state';
import { useTableLabels } from '@/lib/use-table-labels';
import { useTabSearch, useUrlState } from '@/lib/use-url-state';
import { RefreshFailedAlert } from '@/components/admin/refresh-failed-alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { DataTable } from '@/components/ui/data-table';
import { FilterSelect } from '@/components/ui/filter-controls';
import { ErrorState } from '@/components/ui/states';
import { Tabs, TabsContent, TabsCount, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useQueueColumns } from './queue-columns';

/** The queue's place in the address; the search term stays in the tab (`useTabSearch`). */
const QUEUE = {
  tab: param.oneOf(COMPLAINT_QUEUE_TABS, 'new'),
  status: param.id(),
  category: param.id(),
  team: param.id(),
  assignee: param.id(),
  priority: param.oneOf(['', ...COMPLAINT_PRIORITY] as const, ''),
};

const NO_FILTERS = { status: '', category: '', team: '', assignee: '', priority: '' } as const;

/**
 * The reports residents sent (D3-404, D3-423 to D3-426): tabs by stage with
 * their counts and the overdue ones, filters and a search, newest first,
 * «عرض المزيد» for the next page. Re-read while open, so a new report shows
 * within seconds.
 */
export function ReportQueue({
  tenant,
  base,
  locale,
  token,
  staffId,
}: {
  tenant: string;
  base: string;
  locale: string;
  token: string;
  staffId: string;
}) {
  const t = useTranslations('complaints.queue');
  const labels = getLabels(locale);
  const [values, setValues] = useUrlState(QUEUE);
  const [search, setSearch] = useTabSearch(tenant, 'complaints');

  const filters = complaintQueueFilters(values, search);
  const filtersKey = complaintFiltersKey(filters);
  /** How many pages «عرض المزيد» has asked for, for the filters it was asked under. */
  const [loaded, setLoaded] = useState({ filtersKey, pages: 1 });
  const pages = loaded.filtersKey === filtersKey ? loaded.pages : 1;

  const options = { locale, errorMessage: t('loadError') };
  const queue = useComplaintQueue(tenant, base, token, { ...options, filters, pages });
  const counts = useComplaintCounts(tenant, base, token, options);
  const categories = useComplaintCategories(tenant, base, token, options);
  const statuses = useComplaintStatuses(tenant, base, token, options);
  const teams = useComplaintTeams(tenant, base, token, options);
  const officers = useComplaintOfficers(tenant, base, token, t('loadError'));

  const refetchQueue = queue.refetch;
  const onPhotoExpired = useCallback(() => refetchQueue(), [refetchQueue]);
  const columns = useQueueColumns({ base, locale, onPhotoExpired });

  // The rows of another filter, kept while this one loads, are not this one's answer.
  const answer = queue.data?.filtersKey === filtersKey ? queue.data : undefined;
  const view = readView(answer, queue.error);

  const inactive = (name: string, active: boolean): string => (active ? name : t('inactive', { name }));
  const categoryOptions = useMemo(
    () =>
      (categories.data ?? []).map((category) => ({
        value: category.id,
        label: inactive(complaintText(category.name, locale), category.isActive),
      })),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `inactive` reads only `t`, which `locale` covers.
    [categories.data, locale],
  );
  const statusOptions = useMemo(
    () =>
      statusesOfTab(statuses.data ?? [], values.tab).map((status) => ({
        value: status.id,
        label: complaintText(status.name, locale),
      })),
    [statuses.data, values.tab, locale],
  );
  const teamOptions = (teams.data ?? []).map((team) => ({
    value: team.id,
    label: inactive(complaintText(team.name, locale), team.isActive),
  }));
  const assigneeOptions = useMemo(() => {
    const accepted = (officers.data ?? []).filter((officer) => officer.day3atiUserId);
    const mine = accepted.find((officer) => officer.staffId === staffId);
    return [
      ...(mine ? [{ value: mine.day3atiUserId!, label: t('filters.assignedToMe') }] : []),
      ...accepted
        .filter((officer) => officer !== mine)
        .map((officer) => ({ value: officer.day3atiUserId!, label: officer.fullName })),
    ];
  }, [officers.data, staffId, t]);
  const priorityOptions = COMPLAINT_PRIORITY.map((value) => ({ value, label: labels.complaintPriority[value] }));

  const activeFilters = [values.status, values.category, values.team, values.assignee, values.priority].filter(
    Boolean,
  ).length;

  const tableLabels = useTableLabels({
    searchAriaLabel: t('searchLabel'),
    searchPlaceholder: t('searchPlaceholder'),
    searchApplied: t.raw('searchApplied') as string,
    empty: t(`empty.${values.tab}`),
    emptySearch: t('emptySearch'),
    clearFilters: t('filters.clear'),
  });

  const selectTab = (tab: string): void =>
    // A status belongs to one stage: another tab drops it.
    setValues({ tab: tab as ComplaintQueueTab, status: '' });

  return (
    <div className="space-y-4">
      {view.state === 'ready' && view.refreshFailed ? (
        <RefreshFailedAlert message={queue.refusal ?? view.refreshFailed} onRetry={queue.refetch} />
      ) : null}

      <Card className="overflow-hidden">
        <Tabs value={values.tab} onValueChange={selectTab} dir={locale === 'en' ? 'ltr' : 'rtl'}>
          <TabsList variant="line" aria-label={t('tabsLabel')}>
            {COMPLAINT_QUEUE_TABS.map((tab) => (
              <TabsTrigger key={tab} value={tab}>
                {t(`tabs.${tab}`)}
                {counts.data ? <TabsCount>{complaintTabCount(counts.data, tab)}</TabsCount> : null}
              </TabsTrigger>
            ))}
          </TabsList>
          <TabsContent value={values.tab}>
            <CardContent className="p-0">
              {view.state === 'failed' ? (
                // The reason matters here: Day3ati down, the account refused and the module off need different steps.
                <ErrorState
                  title={t('loadErrorTitle')}
                  description={queue.refusal ?? view.error}
                  offline={queue.offline}
                  onRetry={queue.refetch}
                />
              ) : (
                /* One frame: the card's (BAN-4). */
                <DataTable
                  className="rounded-none border-0 shadow-none"
                  columns={columns}
                  data={answer?.items ?? []}
                  labels={tableLabels}
                  getRowId={(report) => report.id}
                  loading={view.state === 'loading'}
                  manualFiltering
                  paginated={false}
                  sortable={false}
                  searchValue={search}
                  onSearchChange={setSearch}
                  activeFiltersCount={activeFilters}
                  onClearFilters={() => setValues(NO_FILTERS)}
                  emptyIcon={<Inbox className="size-6" aria-hidden />}
                  filterBar={
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 md:flex md:flex-wrap md:items-center">
                      <FilterSelect
                        label={t('filters.status')}
                        value={values.status}
                        onChange={(status) => setValues({ status })}
                        options={statusOptions}
                        allLabel={t('filters.allStatuses')}
                      />
                      <FilterSelect
                        label={t('filters.category')}
                        value={values.category}
                        onChange={(category) => setValues({ category })}
                        options={categoryOptions}
                        allLabel={t('filters.allCategories')}
                      />
                      <FilterSelect
                        label={t('filters.priority')}
                        value={values.priority}
                        onChange={(priority) => setValues({ priority })}
                        options={priorityOptions}
                        allLabel={t('filters.allPriorities')}
                      />
                      <FilterSelect
                        label={t('filters.team')}
                        value={values.team}
                        onChange={(team) => setValues({ team })}
                        options={teamOptions}
                        allLabel={t('filters.allTeams')}
                      />
                      <FilterSelect
                        label={t('filters.assignee')}
                        value={values.assignee}
                        onChange={(assignee) => setValues({ assignee })}
                        options={assigneeOptions}
                        allLabel={t('filters.allAssignees')}
                      />
                      {activeFilters > 0 ? (
                        <Button variant="ghost" size="sm" className="justify-self-start" onClick={() => setValues(NO_FILTERS)}>
                          {t('filters.clear')}
                        </Button>
                      ) : null}
                    </div>
                  }
                />
              )}
            </CardContent>
          </TabsContent>
        </Tabs>
      </Card>

      {answer?.nextCursor ? (
        <div className="flex flex-col items-center gap-2">
          {pages < COMPLAINT_QUEUE_MAX_PAGES ? (
            <Button
              variant="outline"
              onClick={() => setLoaded({ filtersKey, pages: pages + 1 })}
              disabled={queue.fetching}
            >
              {queue.fetching ? t('loadingMore') : t('loadMore')}
            </Button>
          ) : (
            <p className="text-sm text-muted-foreground">{t('capped', { count: answer.items.length })}</p>
          )}
        </div>
      ) : null}
    </div>
  );
}
