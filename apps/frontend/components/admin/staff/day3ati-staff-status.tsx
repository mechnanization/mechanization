'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useQueryClient } from '@tanstack/react-query';
import { Loader2, RefreshCw, Smartphone } from 'lucide-react';
import type { Day3atiRoleOption } from '@mechanization/shared-schemas';
import { syncStaffDay3ati, type StaffSummary } from '@/lib/api-client';
import { complaintKeys, useComplaintWrite } from '@/lib/complaints';
import { homeContentKeys } from '@/lib/home-content';
import { day3atiRoleName, day3atiRolesKey } from '@/lib/day3ati-roles';
import { Button } from '@/components/ui/button';
import { CellTag } from '@/components/ui/cell-tag';
import { ActionTooltip } from '@/components/ui/tooltip';
import { useToast } from '@/components/ui/toast';

/** Day3ati has not let this client give the role (asked of them for `complaints_officer` on D3-446, 2026-11-30). */
const ROLE_NOT_ALLOWED = 'integration.role_not_allowed';

/**
 * A staff row's Day3ati account: the role an administrator chose for it, whether
 * Day3ati has accepted the account, and «مزامنة مع دعيتي», which sends it again
 * and says what Day3ati answered. Nothing is drawn for an account with no Day3ati
 * role: it is the municipality's alone.
 */
export function Day3atiStaffStatus({
  tenant,
  token,
  staff,
  roles,
  canSync,
}: {
  tenant: string;
  token: string | null;
  staff: StaffSummary;
  /** Day3ati's list, to name the role in the page's language (its key when it is not there). */
  roles: readonly Day3atiRoleOption[];
  /** `POST staff/:id/day3ati-sync` is the administrator's. */
  canSync: boolean;
}) {
  const t = useTranslations('staff.day3ati.status');
  const locale = useLocale();
  const toast = useToast();
  const client = useQueryClient();
  const write = useComplaintWrite(t('syncFailed'));
  if (!staff.day3atiRole) return null;

  const roleName = day3atiRoleName(roles, staff.day3atiRole, locale);
  const ready = staff.day3atiReady === true;

  const sync = (): void => {
    if (!token) return;
    void write.run(
      async () => {
        const result = await syncStaffDay3ati(tenant, token, staff.id);
        const code = result.code ?? '-';
        if (result.outcome === 'upserted') toast.success(t('result.upserted', { name: staff.fullName }));
        else if (result.outcome === 'removed') toast.info(t('result.removed', { name: staff.fullName }));
        else if (result.outcome === 'skipped') toast.info(t('result.skipped'));
        else if (result.outcome === 'tenant_not_mapped') toast.warning(t('result.notMapped'));
        else {
          toast.error(t('result.failed'), {
            description: code === ROLE_NOT_ALLOWED ? t('result.roleNotAllowed', { code }) : t('result.refusal', { code }),
          });
        }
        await Promise.all([
          client.invalidateQueries({ queryKey: ['staff', tenant] }),
          // The sync asked Day3ati for its list afresh: the names and permissions may have moved.
          client.invalidateQueries({ queryKey: day3atiRolesKey(tenant) }),
          client.invalidateQueries({ queryKey: complaintKeys.officers(tenant) }),
          client.invalidateQueries({ queryKey: complaintKeys.availability(tenant) }),
          client.invalidateQueries({ queryKey: homeContentKeys.availability(tenant) }),
        ]);
      },
      (caught) => {
        // Our own refusal (the request itself), not Day3ati's answer to it.
        toast.error(t('syncFailed'), { description: caught instanceof Error ? caught.message : undefined });
        return true;
      },
    );
  };

  return (
    <span className="inline-flex items-center gap-1">
      <ActionTooltip label={ready ? t('readyHint', { role: roleName }) : t('waitingHint', { role: roleName })}>
        <span tabIndex={0} className="rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <CellTag tone={ready ? 'primary' : 'warning'}>
            <Smartphone className="size-3.5" aria-hidden />
            {ready ? roleName : t('waiting', { role: roleName })}
          </CellTag>
        </span>
      </ActionTooltip>
      {canSync && staff.isActive ? (
        <ActionTooltip label={t('sync')}>
          <Button variant="ghost" size="icon-sm" aria-label={t('syncNamed', { name: staff.fullName })} disabled={write.busy} onClick={sync}>
            {write.busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <RefreshCw className="size-4" aria-hidden />}
          </Button>
        </ActionTooltip>
      ) : null}
    </span>
  );
}
