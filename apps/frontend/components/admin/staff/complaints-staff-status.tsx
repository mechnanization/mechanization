'use client';

import { useTranslations } from 'next-intl';
import { useQueryClient } from '@tanstack/react-query';
import { Loader2, MessageSquareWarning, RefreshCw } from 'lucide-react';
import { syncStaffDay3ati, type StaffSummary } from '@/lib/api-client';
import { complaintKeys, useComplaintWrite } from '@/lib/complaints';
import { Button } from '@/components/ui/button';
import { CellTag } from '@/components/ui/cell-tag';
import { ActionTooltip } from '@/components/ui/tooltip';
import { useToast } from '@/components/ui/toast';

/** Day3ati has not yet let this client create complaints officers: asked of them on D3-446 (2026-11-30). */
const ROLE_NOT_ALLOWED = 'integration.role_not_allowed';

/**
 * A staff row's «يعالج الشكاوى»: whether Day3ati has accepted the account as a
 * complaints officer, and «مزامنة مع دعيتي», which sends its Day3ati role again
 * and says what Day3ati answered. Nothing is drawn for an account that does not
 * handle complaints.
 */
export function ComplaintsStaffStatus({
  tenant,
  token,
  staff,
  canSync,
}: {
  tenant: string;
  token: string | null;
  staff: StaffSummary;
  /** `POST staff/:id/day3ati-sync` is the administrator's. */
  canSync: boolean;
}) {
  const t = useTranslations('staff.complaints');
  const toast = useToast();
  const client = useQueryClient();
  const write = useComplaintWrite(t('syncFailed'));
  if (!staff.handlesComplaints) return null;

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
          client.invalidateQueries({ queryKey: complaintKeys.officers(tenant) }),
          client.invalidateQueries({ queryKey: complaintKeys.availability(tenant) }),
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
      <ActionTooltip label={staff.complaintsReady ? t('readyHint') : t('waitingHint')}>
        <span tabIndex={0} className="rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <CellTag tone={staff.complaintsReady ? 'primary' : 'warning'}>
            <MessageSquareWarning className="size-3.5" aria-hidden />
            {staff.complaintsReady ? t('officer') : t('waiting')}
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
