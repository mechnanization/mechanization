'use client';

import { use, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { Archive, UserPlus, UsersRound } from 'lucide-react';
import { getLabels, STAFF_ROLE, TREASURY_WORK_ROLES } from '@mechanization/shared-schemas';
import {
  ApiRequestError,
  createStaff,
  deleteStaff,
  getStaff,
  logApiError,
  setStaffActive,
  updateStaff,
} from '@/lib/api-client';
import type { StaffSummary } from '@/lib/api-client';
import { useStaffSession } from '@/lib/use-staff-session';
import { useStaffQuery } from '@/lib/use-staff-query';
import { complaintKeys } from '@/lib/complaints';
import { homeContentKeys } from '@/lib/home-content';
import { day3atiPayload, useDay3atiRoles } from '@/lib/day3ati-roles';
import { param, useTabSearch, useUrlPagination, useUrlState } from '@/lib/use-url-state';
import { hasRole, STAFF_READ_ROLES } from '@/lib/staff-roles';
import { useFeatureShown } from '@/lib/tenant-features';
import { useTableLabels } from '@/lib/use-table-labels';
import { readView } from '@/lib/read-view';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { DataTable } from '@/components/ui/data-table';
import { PageHeader } from '@/components/ui/page-header';
import { ChipGroup, SegmentedControl } from '@/components/ui/segmented-control';
import { StatItem, StatStrip } from '@/components/ui/stat-strip';
import { useToast } from '@/components/ui/toast';
import { StaffForm, type StaffFormValues } from '@/components/admin/staff-form';
import { DeletedStaffSection } from '@/components/admin/staff/deleted-staff-section';
import { StaffSalaryDialog } from '@/components/admin/staff/staff-salary-dialog';
import { CreatedTotpDialog, type CreatedTotp } from '@/components/admin/staff/created-totp-dialog';
import { useStaffColumns, type StaffRowActions } from '@/components/admin/staff/use-staff-columns';
import { InspectorPayoutDialog } from '@/components/admin/inspector-payout-dialog';
import { RefreshFailedAlert } from '@/components/admin/refresh-failed-alert';
import { useStaffPresence } from '@/lib/use-staff-presence';
import { navLabel } from '@/components/admin/nav';

/** The role chips: «all», or one of the roles the server knows. */
const ROLE_FILTERS = ['all', ...STAFF_ROLE] as const;

/**
 * The two halves of the directory. An account that is disabled keeps its row,
 * its details and everything it did; what the archive changes is where that
 * row is read, so the list of people who can sign in today is only those
 * people. «الأرشيف» is the place, «معطّل» is still the state (TXT-3).
 */
const VIEWS = ['active', 'archived'] as const;

/**
 * `?view=` — the active directory or the archive; `?role=` — which role either
 * is narrowed to. Module scope: `useUrlState` memoises on it.
 */
const FILTERS = {
  view: param.oneOf(VIEWS, 'active'),
  role: param.oneOf(ROLE_FILTERS, 'all'),
};

/**
 * Staff account administration — SUPER_ADMIN only.
 *
 * The role check here is a courtesy, not the protection: every `/staff` route
 * is `@Roles('SUPER_ADMIN')` on the server. Redirecting rather than rendering
 * a permission error keeps a page that can only ever say "no" out of an
 * auditor's way.
 *
 * PAGE-15 (cleanup sprint, 2026-12-01): its words in `staff.directory` and `staff.totp`, the columns in
 * `components/admin/staff/use-staff-columns.tsx`, the one-time key in `created-totp-dialog.tsx`; a failed re-read
 * keeps the directory (`readView`), and a save or a switch on or off runs once per press (in-flight refs).
 */
export default function StaffPage({
  params,
}: {
  params: Promise<{ tenant: string; locale: string; adminPath: string }>;
}) {
  const { tenant, locale, adminPath } = use(params);
  const router = useRouter();
  const base = `/${tenant}/${locale}/${adminPath}`;
  const tStaff = useTranslations('staff');
  const t = useTranslations('staff.directory');

  const staff = useStaffSession(tenant, base);
  // SUPER_ADMIN's alone: anyone else is sent to the dashboard and given no token meanwhile.
  const isAdmin = staff.user === null ? null : hasRole(STAFF_READ_ROLES, staff.user.role);
  const token = isAdmin ? staff.token : null;
  const selfId = isAdmin ? (staff.user?.id ?? null) : null;
  const role = isAdmin ? (staff.user?.role ?? null) : null;
  /** A failed *write*. The read reports its own failure through the query. */
  const [actionError, setActionError] = useState<string | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<StaffSummary | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  /** The account whose deletion is being confirmed, or null. */
  const [pendingDelete, setPendingDelete] = useState<StaffSummary | null>(null);
  /** The staff member a salary is being paid to, or null. */
  const [paying, setPaying] = useState<StaffSummary | null>(null);
  /** The inspector a commission is being paid to, or null. */
  const [payingCommission, setPayingCommission] = useState<StaffSummary | null>(null);
  /** The one-time authenticator key of an administrator just created, or null. */
  const [createdTotp, setCreatedTotp] = useState<CreatedTotp | null>(null);
  /*
    Set before the state each write also sets: two presses in one tick both read
    `submitting` or `busyId` as it was, and a double press made two accounts.
  */
  const submittingRef = useRef(false);
  const togglingRef = useRef(false);
  const toast = useToast();

  useEffect(() => {
    if (isAdmin === false) router.replace(base);
  }, [isAdmin, base, router]);

  /*
    Unparameterised: the whole staff list, filtered and paged in the browser.

    That is right here and nowhere else on the portal — a municipality has a
    dozen accounts, not a register of thousands — so the search box below
    filters in TanStack and never reaches the API. It still benefits from the cache:
    coming back to this screen shows the accounts immediately and re-reads
    behind them.
  */
  const query = useStaffQuery({
    queryKey: ['staff', tenant],
    queryFn: (accessToken, signal) => getStaff(tenant, accessToken, signal),
    tenant,
    base,
    token,
    errorMessage: t('loadFailed'),
  });
  /*
    A failed first read is the table's: it has no rows to show and needs the
    retry. A failed *re*-read keeps the rows on screen with a notice above them,
    rather than swapping the directory for an error state under an open dialog.
  */
  const view = readView(query.data, query.error);
  /*
    «متصل الآن» stops being true on its own, with nothing on this page to
    invalidate it — so presence is its own light read, polled once a minute on
    the server's clock (`useStaffPresence`), and the roster above, which
    computes every inspector's earnings, is read once.
  */
  const presence = useStaffPresence({ tenant, base, token, errorMessage: tStaff('presence.loadError') });
  /*
    The Day3ati roles this municipality may give: what «حساب دعيتي» in the form offers, and what the
    status cell names a role by. The administrator's read (`GET staff/day3ati-roles`); kept a few minutes on
    the server, so opening the form does not ask Day3ati each time.
  */
  const day3atiRoles = useDay3atiRoles(tenant, base, token, role === 'SUPER_ADMIN', tStaff('day3ati.loadError'));
  const day3atiForm = useMemo(
    () => ({
      answer: day3atiRoles.data,
      loading: day3atiRoles.loading,
      failed: Boolean(day3atiRoles.error) && !day3atiRoles.data,
      retry: day3atiRoles.refetch,
    }),
    [day3atiRoles.data, day3atiRoles.loading, day3atiRoles.error, day3atiRoles.refetch],
  );

  const day3atiRoleList = useMemo(() => day3atiRoles.data?.roles ?? [], [day3atiRoles.data]);

  const items = useMemo(() => query.data?.items ?? [], [query.data]);

  /** Re-reads the accounts after a create, an edit, a deactivation or a reset. */
  const queryClient = useQueryClient();
  const load = useCallback(
    () => queryClient.invalidateQueries({ queryKey: ['staff', tenant] }),
    [queryClient, tenant],
  );

  const submitForm = useCallback(
    async (values: StaffFormValues) => {
      if (!token || submittingRef.current) return;
      submittingRef.current = true;
      setSubmitting(true);
      setFormError(null);
      // A new account sends its choice; an edit only a change of Day3ati role (a key, or null to remove it).
      const day3ati = day3atiPayload({
        choice: values.day3ati,
        isEditing: Boolean(editing),
        editingRole: editing?.day3atiRole ?? null,
        staffRole: values.role,
      });
      try {
        if (editing) {
          await updateStaff(tenant, token, editing.id, {
            firstName: values.firstName.trim(),
            lastName: values.lastName.trim(),
            email: values.email.trim(),
            role: values.role,
            ...day3ati,
            // Absent means "keep the current one" — the server treats an
            // omitted password as no change rather than a reset.
            ...(values.password ? { password: values.password } : {}),
          });
        } else {
          const result = await createStaff(tenant, token, {
            firstName: values.firstName.trim(),
            lastName: values.lastName.trim(),
            email: values.email.trim(),
            password: values.password,
            role: values.role,
            ...day3ati,
          });

          if (result.totp) {
            setCreatedTotp({
              email: values.email.trim(),
              name: `${values.firstName.trim()} ${values.lastName.trim()}`,
              secret: result.totp.secret,
              keyUri: result.totp.keyUri,
            });
          }
        }
        setFormOpen(false);
        setEditing(null);
        await load();
        // The administrator may have changed their own Day3ati role: the menu and the team lists read it again.
        void queryClient.invalidateQueries({ queryKey: complaintKeys.availability(tenant) });
        void queryClient.invalidateQueries({ queryKey: complaintKeys.officers(tenant) });
        void queryClient.invalidateQueries({ queryKey: ['news-availability', tenant] });
        void queryClient.invalidateQueries({ queryKey: homeContentKeys.availability(tenant) });
      } catch (caught) {
        logApiError(caught);
        setFormError(caught instanceof ApiRequestError ? caught.message : t('saveFailed'));
      } finally {
        submittingRef.current = false;
        setSubmitting(false);
      }
    },
    [tenant, token, editing, load, t, queryClient],
  );

  const toggleActive = useCallback(
    async (staff: StaffSummary) => {
      if (!token || togglingRef.current) return;
      togglingRef.current = true;
      setBusyId(staff.id);
      const reactivating = !staff.isActive;
      try {
        await setStaffActive(tenant, token, staff.id, reactivating);
        await load();
        toast.success(reactivating ? tStaff('toast.reactivated') : tStaff('toast.disabled'), {
          description: reactivating
            ? tStaff('toast.reactivatedDescription', { name: staff.fullName })
            : tStaff('toast.disabledDescription', { name: staff.fullName }),
        });
      } catch (caught) {
        logApiError(caught);
        const message = caught instanceof ApiRequestError ? caught.message : tStaff('toast.updateFailed');
        setActionError(message);
        toast.error(tStaff('toast.updateFailed'), { description: message });
      } finally {
        togglingRef.current = false;
        setBusyId(null);
      }
    },
    [tenant, token, load, toast, tStaff],
  );

  const removeStaff = useCallback(
    async (staff: StaffSummary) => {
      if (!token) throw new Error(t('sessionEnded'));
      setBusyId(staff.id);
      try {
        await deleteStaff(tenant, token, staff.id);
        await load();
        toast.success(tStaff('toast.deleted'), {
          description: tStaff('toast.deletedDescription', { name: staff.fullName }),
        });
      } catch (caught) {
        logApiError(caught);
        const message = caught instanceof ApiRequestError ? caught.message : tStaff('toast.deleteFailed');
        setActionError(message);
        // Rethrown so the dialog stays open with the reason in place — the
        // server refuses the last SUPER_ADMIN, and that is worth reading.
        throw new Error(message);
      } finally {
        setBusyId(null);
      }
    },
    [tenant, token, load, toast, tStaff, t],
  );

  const labels = getLabels(locale);
  const roleLabel = useCallback(
    (role: string) => labels.staffRole?.[role as never] ?? role,
    [labels],
  );

  /*
    The directory's view survives a reload: the role chip and the page in the
    URL, the search — a name or an email — in this tab's storage, never the URL
    (`tab-search.ts`).
  */
  const [filters, setFilters] = useUrlState(FILTERS);
  const [search, setSearch] = useTabSearch(tenant, 'staff');
  const [pagination, setPagination] = useUrlPagination({ defaultSize: 10 });

  const archived = filters.view === 'archived';
  /*
    The directory is the accounts that can sign in; the archive is the ones
    that cannot. Both are read from the same request — the server returns
    every account that has not been deleted — so switching views costs nothing
    and the counts on the switch are always in step with the rows under it.
  */
  const activeStaff = useMemo(() => items.filter((staff) => staff.isActive), [items]);
  const archivedStaff = useMemo(() => items.filter((staff) => !staff.isActive), [items]);
  const pool = archived ? archivedStaff : activeStaff;

  const roles = useMemo(() => {
    const counts = new Map<string, number>();
    for (const staff of pool) counts.set(staff.role, (counts.get(staff.role) ?? 0) + 1);
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  }, [pool]);
  /**
   * Which role the list is narrowed to; «all» is everyone in this view.
   *
   * A role nobody holds — a stale link, the last such account deleted, or a
   * role held only in the other view — reads as «all» once the accounts are
   * in, rather than an empty table under a chip row with nothing selected.
   */
  const roleFilter =
    filters.role !== 'all' && roles.some(([role]) => role === filters.role) ? filters.role : 'all';
  const shown = useMemo(
    () => (roleFilter === 'all' ? pool : pool.filter((staff) => staff.role === roleFilter)),
    [pool, roleFilter],
  );
  const activeCount = activeStaff.length;
  /*
    Counted off the active half only, for the same reason the column refuses to
    call a disabled account present: a revoked session cannot be making
    requests. On the server's clock, recomputed on each render — which the
    presence read's one-minute poll is what drives.
  */
  const onlineCount = activeStaff.filter((staff) => presence.isOnline(staff.id)).length;
  /* Every field inspector, disabled ones included, as the «الموظفون» count beside it includes them. */
  const inspectors = items.filter((staff) => staff.role === 'FIELD_INSPECTOR');
  /*
    «صرف راتب / أجر» is a finance act on a staff page: offered to the roles that
    may record an expense, which `ExpensesController` enforces either way.
  */
  // D3-201: a salary and a commission are paid out of the treasury, so neither is offered without it.
  const treasuryShown = useFeatureShown('treasury');
  const canPaySalary = treasuryShown && hasRole(TREASURY_WORK_ROLES, role);
  /*
    «صرف عمولة» reads the inspector's figures by id, which only the manager
    may (`StaffController.getInspectorProfile`); the payout itself is open to
    the treasury's working roles, and an accountant reaches it by the API.
  */
  const canPayCommission = treasuryShown && role === 'SUPER_ADMIN';
  /* «مزامنة مع دعيتي»: `POST staff/:id/day3ati-sync` is the administrator's. */
  const canSyncDay3ati = role === 'SUPER_ADMIN';

  const rowActions = useMemo<StaffRowActions>(
    () => ({
      openProfile: (staff) => router.push(`${base}/inspector/profile/${staff.id}`),
      paySalary: setPaying,
      payCommission: setPayingCommission,
      edit: (staff) => {
        setEditing(staff);
        setFormError(null);
        setFormOpen(true);
      },
      toggleActive: (staff) => void toggleActive(staff),
      remove: setPendingDelete,
    }),
    [router, base, toggleActive],
  );
  const columns = useStaffColumns({
    selfId,
    busyId,
    locale,
    roleLabel,
    presence,
    canPaySalary,
    canPayCommission,
    actions: rowActions,
    tenant,
    token,
    canSyncDay3ati,
    day3atiRoles: day3atiRoleList,
  });

  /*
    The directory's table labels: the shared ones, with what this table says
    that no other does. The column picker is asked for (`columnsMenu`): this
    table keeps its choice of columns. The archive overrides two more from the
    `staff.archive` messages: an empty table means "nobody has been added yet" in the
    directory and "nobody has been disabled" in the archive, and saying the
    first in the second told an admin their staff had vanished (STA-1).
    `searchApplied` and `totalRows` are templates the table fills in itself, read raw.
  */
  const tableLabels = useTableLabels({
    searchAriaLabel: t('searchAriaLabel'),
    searchPlaceholder: t('searchPlaceholder'),
    searchApplied: t.raw('searchApplied') as string,
    empty: t('empty'),
    emptySearch: t('emptySearch'),
    loadError: t('tableLoadError'),
    totalRows: t.raw('totalRows') as string,
    ...(archived ? { searchAriaLabel: tStaff('archive.search'), empty: tStaff('archive.empty') } : {}),
  }, { columnsMenu: true });

  if (!token) return null;

  return (
    <div className="w-full space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <PageHeader
        icon={UsersRound}
        title={navLabel('staff', locale)}
        actions={
          <Button
            onClick={() => {
              setEditing(null);
              setFormError(null);
              setFormOpen(true);
            }}
          >
            <UserPlus className="size-4" aria-hidden />
            {t('add')}
          </Button>
        }
      />

      {actionError ? (
        <Alert variant="destructive" live="alert">
          {actionError}
        </Alert>
      ) : null}
      {view.state === 'ready' && view.refreshFailed ? (
        <RefreshFailedAlert message={view.refreshFailed} onRetry={query.refetch} />
      ) : null}

      {/* ── At a glance ─────────────────────────────────────────────── */}
      <StatStrip>
        <StatItem value={items.length} label={tStaff('stats.staff')} />
        <StatItem value={activeCount} label={tStaff('stats.active')} />
        <StatItem value={onlineCount} label={tStaff('stats.onlineNow')} className="text-success" />
        <StatItem value={archivedStaff.length} label={tStaff('stats.inArchive')} />
        <StatItem value={inspectors.length} label={tStaff('stats.inspectors')} />
      </StatStrip>

      {/* ── The directory, and the archive beside it ────────────────── */}
      <section className="space-y-3">
        {/*
          Always rendered, both counts on it, so an archived account is always
          one press away and an empty archive says so itself rather than
          leaving an admin to wonder where a disabled account went.
        */}
        <SegmentedControl
          aria-label={tStaff('views.label')}
          value={filters.view}
          size="sm"
          fullWidth={false}
          // A role chosen in one view rarely exists in the other, and page 3
          // of the directory is not page 3 of the archive.
          onChange={(view) =>
            setFilters({ view: view as (typeof VIEWS)[number] }, { clear: ['page', 'role'] })
          }
          options={[
            {
              value: 'active',
              label: tStaff('views.active', { count: activeStaff.length }),
              icon: UsersRound,
            },
            {
              value: 'archived',
              label: tStaff('views.archived', { count: archivedStaff.length }),
              icon: Archive,
            },
          ]}
        />
        {roles.length > 1 ? (
          <ChipGroup
            aria-label={t('role')}
            value={roleFilter}
            // Back to page one in the same write, as the table did when its rows changed.
            onChange={(role) =>
              setFilters({ role: role as (typeof ROLE_FILTERS)[number] }, { clear: ['page'] })
            }
            options={[
              { value: 'all', label: t('allRoles', { count: pool.length }) },
              ...roles.map(([role, count]) => ({ value: role, label: `${roleLabel(role)} (${count})` })),
            ]}
          />
        ) : null}
        {/* The table draws its own frame; a card around it was a second one (BAN-4). */}
        <DataTable
          columns={columns}
          data={shown}
          labels={tableLabels}
          columnStorageKey="staff"
          getRowId={(row) => row.id}
          loading={query.loading}
          error={view.state === 'failed' ? view.error : null}
          onRetry={query.refetch}
          pagination={pagination}
          onPaginationChange={setPagination}
          searchValue={search}
          onSearchChange={setSearch}
        />
        <p className="text-xs leading-relaxed text-muted-foreground">
          {archived ? tStaff('captions.archived') : tStaff('captions.active')}
        </p>
      </section>

      {/* ── Deleted staff, restorable ─────────────────────────────── */}
      <DeletedStaffSection
        tenant={tenant}
        base={base}
        token={token}
        locale={locale}
        onRestored={load}
        onError={setActionError}
      />

      {paying ? (
        <StaffSalaryDialog
          tenant={tenant}
          base={base}
          token={token}
          locale={locale}
          role={role ?? undefined}
          staff={paying}
          onClose={() => setPaying(null)}
        />
      ) : null}

      <InspectorPayoutDialog
        open={payingCommission !== null}
        onOpenChange={(next) => !next && setPayingCommission(null)}
        tenant={tenant}
        base={base}
        token={token}
        locale={locale}
        staff={payingCommission ? { id: payingCommission.id, name: payingCommission.fullName } : null}
        onRecorded={load}
      />

      <StaffForm
        open={formOpen}
        editing={editing}
        submitting={submitting}
        error={formError}
        onOpenChange={(next) => {
          setFormOpen(next);
          if (!next) setEditing(null);
        }}
        onSubmit={(values) => void submitForm(values)}
        locale={locale}
        day3ati={day3atiForm}
      />

      {/*
        «حذف» hides the account: it leaves this list and cannot sign in, and its
        row, its details and everything it did stay on record; it can be
        restored. Confirmed by typing the account's email — unique, where two
        staff can share a name (DES-3).
      */}
      <ConfirmDialog
        open={pendingDelete !== null}
        onOpenChange={(open) => {
          if (!open) setPendingDelete(null);
        }}
        title={tStaff('delete.title')}
        description={
          pendingDelete ? (
            <>
              {tStaff.rich('delete.body', {
                name: pendingDelete.fullName,
                strong: (chunks) => <span className="font-semibold text-foreground">{chunks}</span>,
              })}
              <span className="mt-2 block text-muted-foreground">{tStaff('delete.hint')}</span>
            </>
          ) : null
        }
        confirmLabel={tStaff('delete.confirm')}
        requireText={pendingDelete?.email}
        requireTextHint={tStaff('delete.requireTextHint')}
        onConfirm={async () => {
          if (pendingDelete) await removeStaff(pendingDelete);
        }}
      />

      <CreatedTotpDialog created={createdTotp} onClose={() => setCreatedTotp(null)} />
    </div>
  );
}
