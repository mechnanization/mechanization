'use client';

import { useCallback, useRef } from 'react';
import { useTranslations } from 'next-intl';
import type { SetOwnerBillingInput, SetUnitFeeExemptionInput } from '@mechanization/shared-schemas';
import { unitLevelsLabel, type VacancyBasis, type VacancyEndReason } from '@mechanization/shared-schemas';
import {
  ApiRequestError,
  confirmVacancy,
  deleteUnit,
  endOccupancy,
  endVacancy,
  linkOccupancyOwner,
  logApiError,
  setOwnerBilling,
  setUnitFeeExemption,
  updateUnit,
  type UnitOccupant,
  type UnitWithOccupants,
} from '@/lib/api-client';
import { outcomeToast, type WriteOutcome } from '@/lib/census-retry-keys';
import { useToast } from '@/components/ui/toast';
import { endTenancyMessage } from '@/components/admin/after-tenancy-question';
import { ownerLinkMessage } from '@/components/admin/building-unit-forms';
import type { EndOccupancyAnswer } from './occupants/end-occupancy-dialog';
import type { ActionKind } from './unit-action-panel';

interface UnitWritesOptions {
  tenant: string;
  token: string | null;
  locale: string;
  /** Re-reads the building after a write. */
  load: () => Promise<void>;
  /** Told after a write that changed the building, for a screen behind this one to refresh (the drawer's). */
  onChanged?: () => void;
  /** Words a vacancy write as a confirmation, not a report (D8c). */
  confirmsVacancy: boolean;
  setAction: (action: ActionKind) => void;
  setBusy: (busy: boolean) => void;
  setActionError: (message: string | null) => void;
  setSelectedUnitId: (id: string | null) => void;
}

/**
 * Every write the unit panel offers, in one place (FX-31).
 *
 * The matrix and the cases page's drawer both render `UnitActionPanel`, and the
 * panel takes these handlers as props. They were written twice, once in each
 * screen, and the two copies drifted: only the drawer's dialogs had a guard
 * against a double submit. One copy now, with the stronger guards.
 *
 * `run` serves the writes whose form stays open under an error line; the three
 * dialog writes (`liftVacancy`, `closeSpell`, `linkOwner`) rethrow instead, so
 * the dialog the officer is looking at shows the refusal.
 */
export function useUnitWrites({
  tenant,
  token,
  locale,
  load,
  onChanged,
  confirmsVacancy,
  setAction,
  setBusy,
  setActionError,
  setSelectedUnitId,
}: UnitWritesOptions) {
  const en = locale === 'en';
  const toast = useToast();
  const tLevels = useTranslations('unitLevels');
  const tArea = useTranslations('unitArea');
  const tOwnerBilling = useTranslations('ownerBilling');
  const tFeeExemption = useTranslations('feeExemption');
  const tReport = useTranslations('vacancyReport');

  /*
    `busy` is React state, set asynchronously: a double-click could pass its
    stale read before the first press commits (SUBMIT-02). Each write path is
    guarded by its own ref, checked and set synchronously.
  */
  const runRef = useRef(false);
  const endingVacancyRef = useRef(false);
  const closingSpellRef = useRef(false);
  const linkingOwnerRef = useRef(false);

  /** Every write funnels through here so the reload and the toast are never forgotten. */
  const run = useCallback(
    async (task: () => Promise<WriteOutcome>, failure: string) => {
      if (!token || runRef.current) return;
      runRef.current = true;
      setBusy(true);
      setActionError(null);
      try {
        // A record an earlier press already wrote is a warning, never the fresh-success toast (SUBMIT-09).
        const { tone, message } = outcomeToast(await task());
        await load();
        onChanged?.();
        setAction(null);
        if (tone === 'warning') toast.warning(message);
        else toast.success(message);
      } catch (caught) {
        logApiError(caught);
        const message = caught instanceof ApiRequestError ? caught.message : failure;
        setActionError(message);
        toast.error(failure, { description: message });
      } finally {
        setBusy(false);
        runRef.current = false;
      }
    },
    [load, onChanged, setAction, setActionError, setBusy, toast, token],
  );

  /**
   * Removes a flat the matrix says exists and the street does not. The server
   * refuses once anything is recorded against the unit, and each refusal names
   * its own remedy; `run` shows it verbatim.
   */
  const removeUnit = (unit: UnitWithOccupants) =>
    run(
      async () => {
        if (!token) throw new Error('unauthenticated');
        await deleteUnit(tenant, token, unit.id);
        setSelectedUnitId(null);
        return en ? `Unit ${unit.unitCode} removed` : `تم حذف الوحدة ${unit.unitCode}`;
      },
      en ? 'Could not remove the unit.' : 'تعذّر حذف الوحدة.',
    );

  /*
    «تأكيد الشغور» is a form under the unit, so it goes through `run`: a
    refusal lands in the error line under the form, which stays open.
  */
  const saveVacancy = (unit: UnitWithOccupants, input: { basis: VacancyBasis; observedAt?: string; notes: string }) =>
    run(
      async () => {
        if (!token) throw new Error('unauthenticated');
        const result = await confirmVacancy(tenant, token, unit.id, {
          basis: input.basis,
          ...(input.observedAt ? { observedAt: input.observedAt } : {}),
          ...(input.notes ? { notes: input.notes } : {}),
        });
        // The server decides report or confirmation from the token (D8c); say what it wrote.
        if (result.vacancy.awaitingConfirmation) return tReport('reported', { unitCode: unit.unitCode });
        return [
          en ? `Unit ${unit.unitCode} confirmed vacant` : `تم تأكيد شغور الوحدة ${unit.unitCode}`,
          result.casesResolved > 0
            ? en
              ? `${result.casesResolved} case(s) closed`
              : `أُغلقت ${result.casesResolved} حالة`
            : null,
        ]
          .filter(Boolean)
          .join('، ');
      },
      confirmsVacancy ? (en ? 'Could not confirm the vacancy.' : 'تعذّر تأكيد الشغور.') : tReport('reportFailed'),
    );

  /** Lifting a vacancy is a dialog, not `run`: a refusal belongs in the dialog, so it is rethrown. */
  const liftVacancy = async (
    unit: UnitWithOccupants,
    input: { reason: VacancyEndReason; endedAt?: string; notes: string },
  ) => {
    if (!token) throw new Error('unauthenticated');
    // No busy state at this level to race (the dialog keeps its own), but a double submit still reached the server twice.
    if (endingVacancyRef.current) return;
    endingVacancyRef.current = true;
    try {
      await endVacancy(tenant, token, unit.id, {
        reason: input.reason,
        ...(input.endedAt ? { endedAt: input.endedAt } : {}),
        ...(input.notes ? { notes: input.notes } : {}),
      });
    } catch (caught) {
      logApiError(caught);
      throw new Error(
        caught instanceof ApiRequestError
          ? caught.message
          : en
            ? 'Could not lift the vacancy.'
            : 'تعذّر إلغاء تأكيد الشغور.',
      );
    } finally {
      endingVacancyRef.current = false;
    }
    await load();
    onChanged?.();
    // «لم تعد شاغرة» leaves somebody unrecorded in the flat; the form for recording them opens rather than being looked for.
    if (input.reason === 'NO_LONGER_VACANT') setAction('occupant');
    toast.success(
      input.reason === 'NO_LONGER_VACANT'
        ? en
          ? 'Vacancy lifted — record whoever lives there now'
          : 'أُلغي تأكيد الشغور — سجّل من يسكنها الآن'
        : en
          ? 'Vacancy lifted and the unit restored'
          : 'أُلغي تأكيد الشغور وعادت الوحدة إلى حالتها السابقة',
    );
  };

  /**
   * Ending a spell, after `EndOccupancyDialog` has asked why. It also changes the
   * citizen's own file, and the message says so. Rethrows for the dialog.
   */
  const closeSpell = async (occupant: UnitOccupant, input: EndOccupancyAnswer) => {
    if (!token) throw new Error('unauthenticated');
    if (closingSpellRef.current) return;
    closingSpellRef.current = true;
    let result: Awaited<ReturnType<typeof endOccupancy>>;
    try {
      result = await endOccupancy(tenant, token, occupant.id, input);
    } catch (caught) {
      logApiError(caught);
      throw new Error(
        caught instanceof ApiRequestError
          ? caught.message
          : en
            ? 'Could not end the occupancy.'
            : 'تعذّر إنهاء الإشغال.',
      );
    } finally {
      closingSpellRef.current = false;
    }
    await load();
    onChanged?.();
    toast.success(endTenancyMessage(result, locale));
  };

  /** «ربط بالمالك» — a refusal is rethrown for the dialog to show, as `closeSpell`'s is. */
  const linkOwner = async (occupant: UnitOccupant, ownerId: string, confirmRecordedAfter: boolean) => {
    if (!token) throw new Error('unauthenticated');
    if (linkingOwnerRef.current) return;
    linkingOwnerRef.current = true;
    let result: Awaited<ReturnType<typeof linkOccupancyOwner>>;
    try {
      result = await linkOccupancyOwner(tenant, token, occupant.id, ownerId, confirmRecordedAfter);
    } catch (caught) {
      logApiError(caught);
      throw new Error(
        caught instanceof ApiRequestError
          ? caught.message
          : en
            ? 'Could not link the owner.'
            : 'تعذّر الربط بالمالك.',
      );
    } finally {
      linkingOwnerRef.current = false;
    }
    await load();
    onChanged?.();
    toast.success(ownerLinkMessage(result, en));
  };

  const saveSeasonal = (
    unit: UnitWithOccupants,
    values: { presenceMonths: number[]; ownerLastStayAt: string | null; vacancyDeclaredAt: string | null },
  ) =>
    run(
      async () => {
        if (!token) throw new Error('unauthenticated');
        await updateUnit(tenant, token, unit.id, values);
        return en ? 'Seasonal details saved' : 'تم حفظ بيانات السكن الموسمي';
      },
      en ? 'Could not save the seasonal details.' : 'تعذّر حفظ بيانات السكن الموسمي.',
    );

  /** «عدد طوابق المسكن» — a flat or house on several levels (0095, D28). */
  const saveLevels = (unit: UnitWithOccupants, levels: number) =>
    run(
      async () => {
        if (!token) throw new Error('unauthenticated');
        await updateUnit(tenant, token, unit.id, { levels });
        return tLevels('field.saved', {
          unitCode: unit.unitCode,
          levels: unitLevelsLabel(levels, locale) ?? tLevels('field.one'),
        });
      },
      tLevels('field.failed'),
    );

  /** «مساحة الوحدة» — the census area billing reads before any card's. */
  const saveArea = (unit: UnitWithOccupants, unitArea: number) =>
    run(
      async () => {
        if (!token) throw new Error('unauthenticated');
        await updateUnit(tenant, token, unit.id, { unitArea });
        return tArea('saved', { unitCode: unit.unitCode, area: unitArea });
      },
      tArea('failed'),
    );

  /** «معفاة من الرسوم» — granted or lifted by a SUPER_ADMIN (0077). */
  const saveFeeExemption = (unit: UnitWithOccupants, input: SetUnitFeeExemptionInput) =>
    run(
      async () => {
        if (!token) throw new Error('unauthenticated');
        await setUnitFeeExemption(tenant, token, unit.id, input);
        return input.reason ? tFeeExemption('granted') : tFeeExemption('lifted');
      },
      tFeeExemption('failed'),
    );

  /** «توزيع الرسم على المالكين» — the officer's choice for a co-owned flat (0075). */
  const saveOwnerBilling = (unit: UnitWithOccupants, input: SetOwnerBillingInput, kind: 'save' | 'withdraw') =>
    run(
      async () => {
        if (!token) throw new Error('unauthenticated');
        await setOwnerBilling(tenant, token, unit.id, input);
        return kind === 'withdraw' ? tOwnerBilling('withdrawn') : tOwnerBilling('saved');
      },
      tOwnerBilling('failed'),
    );

  return {
    run,
    removeUnit,
    saveVacancy,
    liftVacancy,
    closeSpell,
    linkOwner,
    saveSeasonal,
    saveLevels,
    saveArea,
    saveFeeExemption,
    saveOwnerBilling,
  };
}
