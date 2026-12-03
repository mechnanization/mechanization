'use client';

import { useMemo } from 'react';
import { useTranslations } from 'next-intl';
import type { ColumnDef } from '@tanstack/react-table';
import {
  BadgeDollarSign,
  Ban,
  Banknote,
  CheckCircle2,
  HandCoins,
  Loader2,
  Pencil,
  RotateCcw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import type { Day3atiRoleOption } from '@mechanization/shared-schemas';
import type { StaffSummary } from '@/lib/api-client';
import { formatDate } from '@/lib/dates';
import type { useStaffPresence } from '@/lib/use-staff-presence';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { CellTag } from '@/components/ui/cell-tag';
import { ActionTooltip } from '@/components/ui/tooltip';
import { PresenceCell } from '@/components/admin/staff/presence-cell';
import { Day3atiStaffStatus } from '@/components/admin/staff/day3ati-staff-status';

/** What a row's actions do; the page owns the state each one opens. */
export interface StaffRowActions {
  openProfile: (staff: StaffSummary) => void;
  paySalary: (staff: StaffSummary) => void;
  payCommission: (staff: StaffSummary) => void;
  edit: (staff: StaffSummary) => void;
  toggleActive: (staff: StaffSummary) => void;
  remove: (staff: StaffSummary) => void;
}

/**
 * The directory's columns (PAGE-15: moved out of the staff page unchanged, their words in `staff.directory`).
 * The row a write is running on (`busyId`) has its actions off.
 */
export function useStaffColumns({
  selfId,
  busyId,
  locale,
  roleLabel,
  presence,
  canPaySalary,
  canPayCommission,
  actions,
  tenant,
  token,
  canSyncDay3ati,
  day3atiRoles,
}: {
  selfId: string | null;
  busyId: string | null;
  locale: string;
  roleLabel: (role: string) => string;
  presence: ReturnType<typeof useStaffPresence>;
  canPaySalary: boolean;
  canPayCommission: boolean;
  actions: StaffRowActions;
  /** The account's Day3ati role and its sync in the status cell (`Day3atiStaffStatus`). */
  tenant: string;
  token: string | null;
  canSyncDay3ati: boolean;
  /** Day3ati's role list, to name a role in the page's language. */
  day3atiRoles: readonly Day3atiRoleOption[];
}): ColumnDef<StaffSummary>[] {
  const tStaff = useTranslations('staff');
  const t = useTranslations('staff.directory');

  return useMemo<ColumnDef<StaffSummary>[]>(
    () => [
      {
        // Name and email in one searchable value — the search box promises both.
        id: 'fullName',
        accessorFn: (row) => `${row.fullName} ${row.email}`,
        header: t('member'),
        cell: ({ row }) => {
          const staff = row.original;
          return (
            <div className="flex min-w-0 items-center gap-3">
              <span
                aria-hidden
                className={cn(
                  'flex size-9 shrink-0 items-center justify-center rounded-full text-sm font-bold',
                  staff.isActive ? 'bg-primary/10 text-primary' : 'bg-muted text-muted-foreground',
                )}
              >
                {initials(staff)}
              </span>
              <div className="min-w-0">
                <p className="flex items-center gap-2 truncate font-medium">
                  <span className="truncate">{staff.fullName}</span>
                  {staff.id === selfId ? <CellTag tone="muted">{t('you')}</CellTag> : null}
                </p>
                <a
                  href={`mailto:${staff.email}`}
                  dir="ltr"
                  className="block truncate text-xs text-muted-foreground hover:text-primary hover:underline"
                >
                  {staff.email}
                </a>
              </div>
            </div>
          );
        },
      },
      {
        accessorKey: 'role',
        header: t('role'),
        cell: ({ row }) => (
          <CellTag tone={row.original.role === 'SUPER_ADMIN' ? 'primary' : 'neutral'}>
            {roleLabel(row.original.role)}
          </CellTag>
        ),
      },
      {
        accessorKey: 'isActive',
        header: t('status'),
        cell: ({ row }) => (
          <div className="flex items-center gap-1.5">
            {row.original.isActive ? (
              <CellTag tone="success">
                <CheckCircle2 className="size-3.5" aria-hidden />
                {t('active')}
              </CellTag>
            ) : (
              <CellTag tone="muted">
                <Ban className="size-3.5" aria-hidden />
                {t('disabled')}
              </CellTag>
            )}
            {row.original.hasConfirmedTotp ? (
              <ActionTooltip label={t('totpSetUp')}>
                <span className="text-muted-foreground">
                  <ShieldCheck className="size-4" aria-label={t('totpOn')} />
                </span>
              </ActionTooltip>
            ) : null}
            <Day3atiStaffStatus
              tenant={tenant}
              token={token}
              staff={row.original}
              roles={day3atiRoles}
              canSync={canSyncDay3ati}
            />
          </div>
        ),
      },
      {
        /*
          «الحضور» — here now, or when they last were.

          Its own column rather than another tag in «الحالة», because the two
          answer different questions: «الحالة» is whether this account *may*
          sign in, «الحضور» is whether somebody is using it. An account can be
          فعّال and away for a week, which is the normal state of most of them.

          Sorted on the raw timestamp, so «متصل الآن» sorts above «منذ ٥
          دقائق» above «لم يظهر بعد» — an administrator asking "who is on right
          now" gets them at one end of one sort.
        */
        id: 'presence',
        // The presence read's stamp, fresher than the roster's; the roster's until it arrives.
        accessorFn: (row) => {
          const seen = presence.lastSeen(row.id) ?? row.lastSeenAt ?? null;
          return seen ? new Date(seen).getTime() : 0;
        },
        header: tStaff('presence.header'),
        cell: ({ row }) => (
          <PresenceCell
            online={row.original.isActive && presence.isOnline(row.original.id)}
            lastSeenAt={presence.lastSeen(row.original.id) ?? row.original.lastSeenAt ?? null}
            now={presence.now()}
            locale={locale}
          />
        ),
      },
      {
        accessorKey: 'lastLoginAt',
        header: t('lastLogin'),
        cell: ({ row }) =>
          row.original.lastLoginAt ? (
            <span className="tabular-nums">{formatDate(row.original.lastLoginAt)}</span>
          ) : (
            <span className="text-xs text-muted-foreground">{t('never')}</span>
          ),
      },
      {
        id: 'actions',
        header: t('actions'),
        enableSorting: false,
        meta: { mobile: 'actions' },
        cell: ({ row }) => {
          const staff = row.original;
          const isSelf = staff.id === selfId;
          const busy = busyId === staff.id;
          return (
            <div className="flex items-center gap-1.5">
              {staff.role === 'FIELD_INSPECTOR' ? (
                <ActionTooltip label={t('performance')}>
                  <Button
                    variant="outline"
                    size="icon-sm"
                    aria-label={t('performance')}
                    onClick={() => actions.openProfile(staff)}
                  >
                    <BadgeDollarSign className="size-4" aria-hidden />
                  </Button>
                </ActionTooltip>
              ) : null}

              {/* Active accounts only: the directory is who works here now. */}
              {canPaySalary && staff.isActive ? (
                <ActionTooltip label={tStaff('payout.paySalary')}>
                  <Button
                    variant="outline"
                    size="icon-sm"
                    aria-label={tStaff('payout.paySalary')}
                    disabled={busy}
                    onClick={() => actions.paySalary(staff)}
                  >
                    <Banknote className="size-4" aria-hidden />
                  </Button>
                </ActionTooltip>
              ) : null}

              {/* Disabled inspectors too: what was earned is owed whether or not they still work here. */}
              {canPayCommission && staff.role === 'FIELD_INSPECTOR' ? (
                <ActionTooltip label={tStaff('commission.action')}>
                  <Button
                    variant="outline"
                    size="icon-sm"
                    aria-label={tStaff('commission.action')}
                    disabled={busy}
                    onClick={() => actions.payCommission(staff)}
                  >
                    <HandCoins className="size-4" aria-hidden />
                  </Button>
                </ActionTooltip>
              ) : null}

              <ActionTooltip label={t('edit')}>
                <Button
                  variant="outline"
                  size="icon-sm"
                  aria-label={t('edit')}
                  disabled={busy}
                  onClick={() => actions.edit(staff)}
                >
                  <Pencil className="size-4" aria-hidden />
                </Button>
              </ActionTooltip>

              {!isSelf ? (
                <ActionTooltip
                  label={staff.isActive ? tStaff('toggle.disableHint') : tStaff('toggle.reactivateHint')}
                >
                  <Button
                    variant="outline"
                    size="icon-sm"
                    aria-label={staff.isActive ? tStaff('toggle.disable') : tStaff('toggle.reactivate')}
                    disabled={busy}
                    onClick={() => actions.toggleActive(staff)}
                  >
                    {busy ? (
                      <Loader2 className="size-4 animate-spin" aria-hidden />
                    ) : staff.isActive ? (
                      <Ban className="size-4" aria-hidden />
                    ) : (
                      <RotateCcw className="size-4" aria-hidden />
                    )}
                  </Button>
                </ActionTooltip>
              ) : null}

              {!isSelf ? (
                <ActionTooltip label={t('delete')}>
                  <Button
                    variant="outline"
                    size="icon-sm"
                    aria-label={t('delete')}
                    className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                    disabled={busy}
                    onClick={() => actions.remove(staff)}
                  >
                    <Trash2 className="size-4" aria-hidden />
                  </Button>
                </ActionTooltip>
              ) : null}
            </div>
          );
        },
      },
    ],
    [
      selfId,
      busyId,
      locale,
      roleLabel,
      presence,
      t,
      tStaff,
      canPaySalary,
      canPayCommission,
      actions,
      tenant,
      token,
      canSyncDay3ati,
      day3atiRoles,
    ],
  );
}

/** Two letters for a staff member's avatar: their first and last initials. */
function initials(staff: StaffSummary): string {
  return `${staff.firstName.trim().charAt(0)}${staff.lastName.trim().charAt(0)}`.toUpperCase();
}
