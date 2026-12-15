'use client';

import { useId } from 'react';
import { useTranslations } from 'next-intl';
import type { SetOwnerBillingInput, SetUnitFeeExemptionInput } from '@mechanization/shared-schemas';
import {
  ArrowLeftToLine,
  ArrowRightToLine,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  DoorClosed,
  Footprints,
  Loader2,
  MoveHorizontal,
  ShieldAlert,
  Trash2,
  UserPlus,
} from 'lucide-react';
import {
  getLabels,
  isStructuralUnitType,
  MAX_UNIT_COLUMN,
  type DamageLevel,
  type UnitType,
  type VacancyBasis,
  type VacancyEndReason,
} from '@mechanization/shared-schemas';
import {
  createCase,
  recordDamage,
  recordOccupancy,
  type BuildingDetail,
  type DamageAssessmentRow,
  type UnitOccupant,
  type UnitWithOccupants,
} from '@/lib/api-client';
import { CENSUS_KEY_SCOPES, replayWords, sendWithRetryKey, type WriteOutcome } from '@/lib/census-retry-keys';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { SummaryList, SummaryRow } from '@/components/ui/summary-list';
import { UnitCorrectionDeleteButton } from '@/components/admin/unit-correction-delete-dialog';
import { DuplexMergeButton } from '@/components/admin/duplex-merge-dialog';
import {
  activeVacancy,
  lapsedVacancy,
  surveyStatusLabel,
  vacancyReport,
  CaseForm,
  effectiveUnitStatus,
  floorLabel,
  logVisitWithFollowUp,
  occupancyMessage,
  unitOwners,
  VisitForm,
} from '../building-unit-forms';
import { type EndOccupancyAnswer } from './occupants/end-occupancy-dialog';
import { AddPersonForm } from './occupants/add-person-form';
import { OccupantList } from './occupants/occupant-list';
import { ConfirmVacancyForm } from './vacancy/confirm-vacancy-form';
import { SeasonalHomePanel } from './vacancy/seasonal-home-panel';
import { VacancyPanel } from './vacancy/vacancy-panel';
import { UnitLevelsPanel, upperFlatOf } from '../unit-levels';
import { OwnerBillingPanel } from '../owner-billing-panel';
import { UnitAreaPanel } from '../unit-area-panel';
import { FeeExemptionPanel } from '../fee-exemption-panel';
import { showsOwnerBilling } from '@/lib/owner-billing';
import { FEE_EXEMPTION_GRANT_ROLES, FEE_EXEMPTION_READ_ROLES, hasRole, VACANCY_CONFIRMER_ROLES } from '@/lib/staff-roles';
import { ReinspectNotice } from '../damage/reinspect-notice';
import { DamageForm } from '../damage/damage-form';
import { damageInput, isUninhabitableNow } from '@/lib/damage-reading';

/** What the matrix's action buttons open under the selected unit. */
export type ActionKind = 'occupant' | 'case' | 'damage' | 'visit' | 'vacancy' | 'resize' | null;

type Span = { startCol: number; endCol: number };

/** What the matrix hands down for the width edit of the selected unit. */
export interface UnitResize {
  /** The selected unit as the matrix draws it, and how far each edge may go. */
  selectedSpan: { block: Span; limits: { minStart: number; maxEnd: number } } | null;
  /** The span being drawn, while «تعديل عرض الوحدة» is open on this unit. */
  activeDraft: (Span & { unitId: string }) | null;
  /** The building's widest floor. */
  buildingCols: number;
  setSpanDraft: (draft: (Span & { unitId: string }) | null) => void;
  setPendingResize: (change: { unit: UnitWithOccupants; from: Span; to: Span }) => void;
}

/**
 * The selected unit's panel on the matrix: its code, what can be done with it, the forms those open, and what is known
 * about it. Moved out of `building-unit-matrix-view.tsx` whole (FX-18): the view keeps the state, the one write guard
 * (`run`, `busy`) and every handler, and hands them down, so a press here goes through the same path it always did.
 */
/** One 56px tile of the unit's actions: icon and label, start-aligned (FX-19). */
const TILE = 'h-14 coarse:h-14 w-full justify-start text-start whitespace-normal';

export function UnitActionPanel({
  tenant,
  locale,
  base,
  token,
  role,
  viewerId,
  canWrite,
  inSheet,
  titled = true,
  casesShown,
  feesShown,
  building,
  selectedUnit,
  resize,
  damage,
  action,
  setAction,
  actionError,
  setActionError,
  busy,
  run,
  load,
  vacancyBlocked,
  typeName,
  setSelectedUnitId,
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
}: {
  tenant: string;
  locale: string;
  /** `/<tenant>/<locale>/<adminPath>`. */
  base: string;
  token: string | null;
  role: string | null;
  /** The signed-in officer — lets the visit form recognise their own visit from earlier today. */
  viewerId: string | null;
  canWrite: boolean;
  /** In the phone's sheet, whose title already names the unit: an open form replaces the actions, with a way back (FX-20). */
  inSheet: boolean;
  /** Draws its own box and the unit's code. Off in the cases drawer, whose header already is both (FX-31). */
  titled?: boolean;
  casesShown: boolean;
  feesShown: boolean;
  building: BuildingDetail;
  selectedUnit: UnitWithOccupants;
  /**
   * «تعديل عرض الوحدة»: the matrix draws units as blocks across columns, so only it can offer this. The cases
   * drawer lists units without a grid, passes null, and the tile is not offered there (FX-31).
   */
  resize: UnitResize | null;
  damage: { current: DamageLevel | null; history: DamageAssessmentRow[] } | null;
  action: ActionKind;
  setAction: (action: ActionKind) => void;
  actionError: string | null;
  setActionError: (message: string | null) => void;
  busy: boolean;
  /** The view's one write guard (SUBMIT-02): every write here goes through it. */
  run: (task: () => Promise<WriteOutcome>, failure: string) => Promise<void>;
  load: () => Promise<void>;
  /** Why «تأكيد الشغور» cannot be pressed on this unit, or null. */
  vacancyBlocked: string | null;
  typeName: (unit: { unitType: UnitType; unitTypeId?: string | null }) => string;
  setSelectedUnitId: (unitId: string | null) => void;
  removeUnit: (unit: UnitWithOccupants) => Promise<void>;
  saveVacancy: (
    unit: UnitWithOccupants,
    input: { basis: VacancyBasis; observedAt?: string; notes: string },
  ) => Promise<void>;
  liftVacancy: (
    unit: UnitWithOccupants,
    input: { reason: VacancyEndReason; endedAt?: string; notes: string },
  ) => Promise<void>;
  closeSpell: (occupant: UnitOccupant, input: EndOccupancyAnswer) => Promise<void>;
  linkOwner: (occupant: UnitOccupant, ownerId: string, confirmRecordedAfter: boolean) => Promise<void>;
  saveSeasonal: (
    unit: UnitWithOccupants,
    values: { presenceMonths: number[]; ownerLastStayAt: string | null; vacancyDeclaredAt: string | null },
  ) => Promise<void>;
  saveLevels: (unit: UnitWithOccupants, levels: number) => Promise<void>;
  saveArea: (unit: UnitWithOccupants, unitArea: number) => Promise<void>;
  saveFeeExemption: (unit: UnitWithOccupants, input: SetUnitFeeExemptionInput) => Promise<void>;
  saveOwnerBilling: (unit: UnitWithOccupants, input: SetOwnerBillingInput, kind: 'save' | 'withdraw') => Promise<void>;
}) {
  const en = locale === 'en';
  const labels = getLabels(locale);
  const selectedSpan = resize?.selectedSpan ?? null;
  const activeDraft = resize?.activeDraft ?? null;
  const tVacancy = useTranslations('vacancyRenewal');
  const tReport = useTranslations('vacancyReport');
  const vacancyReasonId = useId();
  /*
    D-5 (D8c, FX-25): every census writer may record a vacancy, but only SUPER_ADMIN, ADMINISTRATIVE_OFFICER
    and COLLECTOR confirm one. Anyone else — the field inspector — writes a report the office confirms. The
    server decides it from the token; this only words the action to match.
  */
  const canRecordVacancy = canWrite;
  const confirmsVacancy = hasRole(VACANCY_CONFIRMER_ROLES, role);
  const standingVacancy = activeVacancy(selectedUnit);
  const lapsed = lapsedVacancy(selectedUnit);
  const report = vacancyReport(selectedUnit);
  // A report of this year is confirmed in place; one from an earlier year is renewed like a lapsed confirmation.
  const approvesReport = confirmsVacancy && report !== null && lapsed === null;
  const vacancyMode: 'report' | 'confirm' | 'approve' = !confirmsVacancy ? 'report' : approvesReport ? 'approve' : 'confirm';
  /*
    Hidden once a vacancy of this year stands — the panel below carries it and the control that lifts it —
    unless it is a report and this viewer confirms: then confirming it is exactly what is left to do.
  */
  const vacancyActionShown = canRecordVacancy && (!standingVacancy || lapsed !== null || approvesReport);

  /*
    Laid out the way the building above it is: the code, then what can
    be done, then what is known — so the form a button opens lands
    directly under that button rather than under a list of occupants.
  */
  return (
    <div className={inSheet || !titled ? 'space-y-4' : 'space-y-4 rounded-lg border border-primary/40 bg-primary/[0.03] p-4'}>
      {inSheet || !titled ? null : (
        <p className="text-base font-bold">
          <span dir="ltr" className="font-mono">
            {building.code}-{selectedUnit.unitCode}
          </span>
        </p>
      )}

      {inSheet && action ? (
        <Button
          type="button"
          size="sm"
          variant="ghost"
          disabled={busy}
          onClick={() => {
            setActionError(null);
            setAction(null);
          }}
        >
          <ChevronLeft className="size-4 rtl:rotate-180" aria-hidden />
          {en ? 'Back to actions' : 'رجوع إلى الإجراءات'}
        </Button>
      ) : null}

      {canWrite && !(inSheet && action) ? (
        <div className="space-y-3">
          {/*
            «إضافة شخص إلى الوحدة» is what a visit to a unit is almost always
            for, so it is the one full-width action; the rest are even 56px
            tiles under it (FX-19).

            The survey — people, visits, vacancy, damage, cases — is about a unit
            somebody could live or work in. A «طابق أعمدة» or «طابق فارغ» is
            structure: nothing to visit or declare empty, and no occupancy the
            server would accept (`assertOccupiableUnit`). So only the edits stay.
          */}
          {!isStructuralUnitType(selectedUnit.unitType) ? (
            <Button
              className="h-12 w-full"
              aria-pressed={action === 'occupant'}
              disabled={busy}
              onClick={() => {
                setActionError(null);
                setAction(action === 'occupant' ? null : 'occupant');
              }}
            >
              <UserPlus className="size-4" aria-hidden />
              {en ? 'Add a person to this unit' : 'إضافة شخص إلى الوحدة'}
            </Button>
          ) : null}
          <div className="grid grid-cols-2 gap-2">
            {!isStructuralUnitType(selectedUnit.unitType) ? (
              <>
                <Button
                  size="sm"
                  className={TILE}
                  variant={action === 'visit' ? 'default' : 'outline'}
                  disabled={busy}
                  onClick={() => {
                    setActionError(null);
                    setAction(action === 'visit' ? null : 'visit');
                  }}
                >
                  <Footprints className="size-4 shrink-0" aria-hidden />
                  {en ? 'Log a visit' : 'تسجيل زيارة'}
                </Button>
                {/*
                  Hidden once a vacancy stands (see `vacancyActionShown`): a greyed-out «تأكيد الشغور» beside
                  the panel that carries it would read as unavailable rather than already done.
                */}
                {vacancyActionShown ? (
                  <Button
                    size="sm"
                    className={TILE}
                    variant={action === 'vacancy' ? 'default' : 'outline'}
                    disabled={busy || vacancyBlocked !== null}
                    aria-describedby={vacancyBlocked ? vacancyReasonId : undefined}
                    onClick={() => {
                      setActionError(null);
                      setAction(action === 'vacancy' ? null : 'vacancy');
                    }}
                  >
                    <DoorClosed className="size-4 shrink-0" aria-hidden />
                    {vacancyMode === 'report'
                      ? tReport('report')
                      : lapsed
                        ? tVacancy('renew')
                        : en
                          ? 'Confirm vacant'
                          : 'تأكيد الشغور'}
                  </Button>
                ) : null}
                <Button
                  size="sm"
                  className={TILE}
                  variant={action === 'damage' ? 'default' : 'outline'}
                  disabled={busy}
                  onClick={() => {
                    setActionError(null);
                    setAction(action === 'damage' ? null : 'damage');
                  }}
                >
                  <ShieldAlert className="size-4 shrink-0" aria-hidden />
                  {en ? 'Assess this unit' : 'كشف ضرر على الوحدة'}
                </Button>
                {casesShown ? (
                  <Button
                    size="sm"
                    className={TILE}
                    variant={action === 'case' ? 'default' : 'outline'}
                    disabled={busy}
                    onClick={() => {
                      setActionError(null);
                      setAction(action === 'case' ? null : 'case');
                    }}
                  >
                    <ClipboardList className="size-4 shrink-0" aria-hidden />
                    {en ? 'Open a follow-up case' : 'فتح حالة متابعة'}
                  </Button>
                ) : null}
              </>
            ) : null}
            {resize ? (
              <Button
                size="sm"
                className={TILE}
                variant={action === 'resize' ? 'default' : 'outline'}
                disabled={busy || !selectedSpan}
                onClick={() => {
                  setActionError(null);
                  if (action === 'resize' || !selectedSpan) {
                    setAction(null);
                    return;
                  }
                  resize.setSpanDraft({
                    unitId: selectedUnit.id,
                    startCol: selectedSpan.block.startCol,
                    endCol: selectedSpan.block.endCol,
                  });
                  setAction('resize');
                }}
              >
                <MoveHorizontal className="size-4 shrink-0" aria-hidden />
                {en ? 'Adjust width' : 'تعديل عرض الوحدة'}
              </Button>
            ) : null}
            {/* «دمج كدوبلكس» (D28): a flat and the one above it that are one home. */}
            {token ? (
              <DuplexMergeButton
                tenant={tenant}
                token={token}
                unitId={selectedUnit.id}
                hasUpper={upperFlatOf(building.units, selectedUnit) !== null}
                locale={locale}
                disabled={busy}
                className={`${TILE} border border-input`}
                onMerged={() => {
                  setAction(null);
                  void load();
                }}
              />
            ) : null}
          </div>
          {/* A disabled action says why in text, not only in a tooltip a thumb cannot reach (CTL-8). */}
          {vacancyBlocked && vacancyActionShown && !isStructuralUnitType(selectedUnit.unitType) ? (
            <p id={vacancyReasonId} className="text-sm text-muted-foreground">
              {vacancyBlocked}
            </p>
          ) : null}
          {/*
            Set apart on purpose. «حذف الوحدة» deletes on a single tap, with no
            dialog behind it, so it does not get a tile beside «تسجيل زيارة»
            and the thumb that meant to press that. SUPER_ADMIN gets «حذف
            تصحيحي…» instead: a previewed, audited delete that also works on
            a unit the ordinary one refuses.
          */}
          {(role === 'SUPER_ADMIN' && token) || (selectedUnit.occupants.length === 0 && selectedUnit.visitCount === 0) ? (
            <div className="flex flex-wrap gap-2 border-t pt-3">
              {role === 'SUPER_ADMIN' && token ? (
                <UnitCorrectionDeleteButton
                  tenant={tenant}
                  token={token}
                  unit={selectedUnit}
                  locale={locale}
                  disabled={busy}
                  onDeleted={() => {
                    setSelectedUnitId(null);
                    setAction(null);
                    void load();
                  }}
                />
              ) : (
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={busy}
                  onClick={() => void removeUnit(selectedUnit)}
                  className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                >
                  <Trash2 className="size-4" aria-hidden />
                  {en ? 'Delete unit' : 'حذف الوحدة'}
                </Button>
              )}
            </div>
          ) : null}
        </div>
      ) : null}

      {resize && activeDraft && selectedSpan ? (
        <SpanEditor
          en={en}
          busy={busy}
          draft={activeDraft}
          saved={selectedSpan.block}
          limits={selectedSpan.limits}
          buildingCols={resize.buildingCols}
          onChange={(span) => resize.setSpanDraft({ unitId: selectedUnit.id, ...span })}
          onCancel={() => setAction(null)}
          // The same confirmation a drag asks for — one change, asked about one way (DES-5).
          onSave={() =>
            resize.setPendingResize({
              unit: selectedUnit,
              from: { startCol: selectedSpan.block.startCol, endCol: selectedSpan.block.endCol },
              to: { startCol: activeDraft.startCol, endCol: activeDraft.endCol },
            })
          }
        />
      ) : null}

      {action === 'occupant' && token ? (
        <AddPersonForm
          key={selectedUnit.id}
          tenant={tenant}
          token={token}
          busy={busy}
          locale={locale}
          newFileHref={(residence) =>
            `${base}/citizens/new?buildingId=${encodeURIComponent(building.id)}&unitId=${encodeURIComponent(selectedUnit.id)}&residence=${residence}`
          }
          vacancy={activeVacancy(selectedUnit)}
          owners={unitOwners(selectedUnit)}
          // Opens «مساحة الوحدة» when the census holds none — a matrix
          // painted from the street records that a flat exists, not
          // that anyone has measured it.
          unitArea={selectedUnit.unitArea}
          onSubmit={({ citizen, role: occRole, endsVacancy, ...rest }) =>
            void run(
              async () => {
                if (!token) throw new Error('unauthenticated');
                const result = await recordOccupancy(tenant, token, {
                  unitId: selectedUnit.id,
                  citizenId: citizen.id,
                  role: occRole,
                  ...rest,
                  ...(endsVacancy ? { endsVacancy } : {}),
                });
                return occupancyMessage(
                  citizen.fullName,
                  selectedUnit.unitCode,
                  result,
                  en,
                  unitOwners(selectedUnit).find((owner) => owner.citizenId === rest.landlordCitizenId)
                    ?.citizenName,
                );
              },
              en ? 'Could not record the occupancy.' : 'تعذّر تسجيل الإشغال.',
            )
          }
        />
      ) : null}

      {casesShown && action === 'case' ? (
        <CaseForm
          busy={busy}
          locale={locale}
          onSubmit={(values) =>
            void run(
              async () => {
                if (!token) throw new Error('unauthenticated');
                const opened = await sendWithRetryKey(tenant, CENSUS_KEY_SCOPES.unitCase(selectedUnit.id), (clientRequestId) =>
                  createCase(tenant, token, {
                    notes: values.notes,
                    caseType: values.caseType,
                    buildingId: building.id,
                    unitId: selectedUnit.id,
                    propertyNumber: building.parcelNumber,
                    buildingName: building.name ?? undefined,
                    scheduledRevisitAt: values.revisitAt || undefined,
                    clientRequestId,
                  }),
                );
                if (opened.replayed) return { message: replayWords(locale)('caseOpened'), replayed: true };
                return en ? 'Follow-up case opened' : 'تم فتح حالة المتابعة';
              },
              en ? 'Could not open the case.' : 'تعذّر فتح الحالة.',
            )
          }
        />
      ) : null}

      {action === 'visit' ? (
        <VisitForm
          busy={busy}
          locale={locale}
          attempts={selectedUnit.visitCount}
          viewerId={viewerId}
          visits={selectedUnit.visits}
          onSubmit={(values) =>
            void run(
              async () => {
                if (!token) throw new Error('unauthenticated');
                return logVisitWithFollowUp(
                  tenant,
                  token,
                  {
                    unitId: selectedUnit.id,
                    buildingId: building.id,
                    parcelNumber: building.parcelNumber,
                    buildingName: building.name,
                  },
                  values,
                  en,
                );
              },
              en ? 'Could not log the visit.' : 'تعذّر تسجيل الزيارة.',
            )
          }
        />
      ) : null}

      {action === 'vacancy' ? (
        <ConfirmVacancyForm
          key={selectedUnit.id}
          unit={selectedUnit}
          locale={locale}
          busy={busy}
          mode={vacancyMode}
          report={approvesReport ? report : null}
          onSubmit={(values) => void saveVacancy(selectedUnit, values)}
        />
      ) : null}

      {action === 'damage' ? (
        <DamageForm
          busy={busy}
          locale={locale}
          target={{ kind: 'unit', code: selectedUnit.unitCode }}
          onSubmit={(values) =>
            void run(
              async () => {
                if (!token) throw new Error('unauthenticated');
                const target = { unitId: selectedUnit.id };
                const reading = await sendWithRetryKey(tenant, CENSUS_KEY_SCOPES.damage(target), (clientRequestId) =>
                  recordDamage(tenant, token, { ...damageInput(values, target), clientRequestId }),
                );
                if (reading.replayed) return { message: replayWords(locale)('damageRecorded'), replayed: true };
                return en ? 'Assessment recorded' : 'تم تسجيل الكشف';
              },
              en ? 'Could not record the assessment.' : 'تعذّر تسجيل الكشف.',
            )
          }
        />
      ) : null}

      {actionError ? (
        <Alert variant="destructive" live="alert">
          {actionError}
        </Alert>
      ) : null}

      <SummaryList>
        <SummaryRow label={en ? 'Floor' : 'الطابق'}>
          {floorLabel(selectedUnit.floor, en)}
        </SummaryRow>
        <SummaryRow label={en ? 'Unit type' : 'نوع الوحدة'}>
          {typeName(selectedUnit)}
        </SummaryRow>
        <SummaryRow
          label={en ? 'Survey status' : 'حالة المسح'}
          className={
            selectedUnit.surveyStatus === 'COMPLETE'
              ? 'text-success'
              : undefined
          }
        >
          {surveyStatusLabel(selectedUnit, labels, en)}
        </SummaryRow>
      </SummaryList>

      <ReinspectNotice history={damage?.history ?? []} target={{ unitId: selectedUnit.id }} />

      <OccupantList
        unit={selectedUnit}
        locale={locale}
        // The panel is narrow at every width: a table here prints its columns over each other (LAY-6).
        compact
        canWrite={canWrite}
        busy={busy}
        citizenHref={(citizenId) => `${base}/citizens/${citizenId}`}
        onEnd={closeSpell}
        onLinkOwner={linkOwner}
        session={token ? { tenant, token } : undefined}
        onOwnershipEnded={() => void load()}
      />

      {/* Why the flat reads «شاغرة», and the control that lifts it. */}
      <VacancyPanel
        unit={selectedUnit}
        unitCode={`${building.code}-${selectedUnit.unitCode}`}
        locale={locale}
        busy={busy}
        canWrite={canWrite}
        onEnd={(values) => liftVacancy(selectedUnit, values)}
      />

      {/* Keep the standalone area draft while the add-person flow owns the visible fields. */}
      <UnitAreaPanel
        unit={selectedUnit}
        busy={busy}
        canEdit={canWrite}
        hidden={action === 'occupant' && Boolean(token)}
        onSave={(unitArea) => void saveArea(selectedUnit, unitArea)}
      />

      {/* «عدد طوابق المسكن» — a home on several levels (0095, D28). */}
      <UnitLevelsPanel
        unit={selectedUnit}
        locale={locale}
        busy={busy}
        canEdit={canWrite}
        onSave={(levels) => void saveLevels(selectedUnit, levels)}
      />

      {/* «معفاة من الرسوم» — shown to all; granted and lifted by a SUPER_ADMIN. */}
      {feesShown ? (
        <FeeExemptionPanel
          unit={selectedUnit}
          locale={locale}
          busy={busy}
          canGrant={hasRole(FEE_EXEMPTION_GRANT_ROLES, role)}
          whitelistHref={hasRole(FEE_EXEMPTION_READ_ROLES, role) ? `${base}/fees/exemptions` : undefined}
          onSave={(input) => void saveFeeExemption(selectedUnit, input)}
        />
      ) : null}

      {/* «توزيع الرسم على المالكين» — a flat several people own. */}
      {feesShown && showsOwnerBilling(selectedUnit) ? (
        <OwnerBillingPanel
          unit={selectedUnit}
          locale={locale}
          busy={busy}
          canWrite={canWrite}
          uninhabitable={isUninhabitableNow(damage?.history ?? [], { unitId: selectedUnit.id })}
          onSave={(input, kind) => void saveOwnerBilling(selectedUnit, input, kind)}
        />
      ) : null}

      {effectiveUnitStatus(selectedUnit) === 'SEASONAL' ? (
        <SeasonalHomePanel
          unit={selectedUnit}
          locale={locale}
          busy={busy}
          canWrite={canWrite}
          onSave={(values) => void saveSeasonal(selectedUnit, values)}
        />
      ) : null}
    </div>
  );
}

/**
 * «تعديل عرض الوحدة» — moves the selected unit's two edges, one column at a
 * time or straight to the nearest neighbour.
 *
 * Laid out left to right whatever the locale, as the matrix above it is
 * (`dir="ltr"`): «◀» moves an edge towards the left of the screen in Arabic
 * too, which is the only reading that survives an officer looking from the
 * buttons to the grid and back. Each edge stops at the nearest block on its
 * side, so a gap — at the start of a row, in its middle, beside a setback — is
 * filled exactly and never drawn over; the server refuses the same overlap.
 */
function SpanEditor({
  en,
  busy,
  draft,
  saved,
  limits,
  buildingCols,
  onChange,
  onCancel,
  onSave,
}: {
  en: boolean;
  busy: boolean;
  draft: { startCol: number; endCol: number };
  saved: { startCol: number; endCol: number };
  limits: { minStart: number; maxEnd: number };
  /** The building's widest floor — where «fill right» stops when nothing is to the right. */
  buildingCols: number;
  onChange: (span: { startCol: number; endCol: number }) => void;
  onCancel: () => void;
  onSave: () => void;
}) {
  const { startCol, endCol } = draft;
  const changed = startCol !== saved.startCol || endCol !== saved.endCol;
  const columns = endCol - startCol + 1;
  /*
    «Fill right» with no neighbour on that side runs to the building's own last
    column, not the grid's hard limit: a gap at the end of a row is the columns
    the floors below have and this one does not.
  */
  const fillEnd = limits.maxEnd === MAX_UNIT_COLUMN ? Math.max(buildingCols, endCol) : limits.maxEnd;

  const edge = (
    label: string,
    controls: Array<{ icon: typeof ChevronLeft; title: string; disabled: boolean; next: { startCol: number; endCol: number } }>,
  ) => (
    <div className="flex items-center justify-between gap-2">
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
      <div dir="ltr" className="flex items-center gap-1">
        {controls.map(({ icon: Icon, title, disabled, next }) => (
          <Button
            key={title}
            type="button"
            size="sm"
            variant="outline"
            className="size-9 p-0"
            title={title}
            aria-label={title}
            disabled={busy || disabled}
            onClick={() => onChange(next)}
          >
            <Icon className="size-4" aria-hidden />
          </Button>
        ))}
      </div>
    </div>
  );

  return (
    <div className="space-y-3 rounded-lg border bg-muted/20 p-3">
      <p className="text-xs leading-relaxed text-muted-foreground">
        {en
          ? `Columns ${startCol}–${endCol} (${columns} wide). Each edge stops at the next unit on its side, so a gap can be filled but nothing is covered.`
          : `الأعمدة ${startCol}–${endCol} (${columns} ${columns === 1 ? 'عمود' : 'أعمدة'}). كل حافة تتوقف عند الوحدة المجاورة، فيُملأ الفراغ دون تغطية أي وحدة.`}
      </p>

      {edge(en ? 'Left edge' : 'الحافة اليسرى', [
        {
          icon: ArrowLeftToLine,
          title: en ? 'Extend left to the next unit' : 'توسيع لليسار حتى الوحدة المجاورة',
          disabled: startCol <= limits.minStart,
          next: { startCol: limits.minStart, endCol },
        },
        {
          icon: ChevronLeft,
          title: en ? 'Extend left by one column' : 'توسيع لليسار عموداً واحداً',
          disabled: startCol <= limits.minStart,
          next: { startCol: startCol - 1, endCol },
        },
        {
          icon: ChevronRight,
          title: en ? 'Shrink from the left' : 'تقليص من اليسار',
          disabled: startCol >= endCol,
          next: { startCol: startCol + 1, endCol },
        },
      ])}

      {edge(en ? 'Right edge' : 'الحافة اليمنى', [
        {
          icon: ChevronLeft,
          title: en ? 'Shrink from the right' : 'تقليص من اليمين',
          disabled: endCol <= startCol,
          next: { startCol, endCol: endCol - 1 },
        },
        {
          icon: ChevronRight,
          title: en ? 'Extend right by one column' : 'توسيع لليمين عموداً واحداً',
          disabled: endCol >= limits.maxEnd,
          next: { startCol, endCol: endCol + 1 },
        },
        {
          icon: ArrowRightToLine,
          title: en ? 'Extend right to the next unit' : 'توسيع لليمين حتى الوحدة المجاورة',
          disabled: endCol >= fillEnd,
          next: { startCol, endCol: fillEnd },
        },
      ])}

      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={onCancel}>
          {en ? 'Cancel' : 'إلغاء'}
        </Button>
        <Button type="button" size="sm" disabled={busy || !changed} onClick={onSave}>
          {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
          {en ? 'Save width' : 'حفظ العرض'}
        </Button>
      </div>
    </div>
  );
}
