'use client';

import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import type { SetOwnerBillingInput, SetUnitFeeExemptionInput } from '@mechanization/shared-schemas';
import {
  ArrowLeftToLine,
  ArrowRightToLine,
  Building2,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  DoorClosed,
  Footprints,
  Loader2,
  Grid2X2,
  MoveHorizontal,
  Pencil,
  Plus,
  ShieldAlert,
  Trash2,
  UserPlus,
} from 'lucide-react';
import {
  buildingWidth,
  getLabels,
  isStructuralUnitType,
  type UnitType,
  defaultUnitTypeFor,
  MAX_UNIT_COLUMN,
  unitLevelsLabel,
  type DamageLevel,
  type HouseGrowth,
  type UpsertUnitInput,
  type VacancyBasis,
  type VacancyEndReason,
} from '@mechanization/shared-schemas';
import {
  addUnit,
  ApiRequestError,
  confirmVacancy,
  createCase,
  deleteUnit,
  duplicateUnitsOf,
  endOccupancy,
  endVacancy,
  getBuilding,
  getBuildingDamage,
  houseGrowthQuestionOf,
  linkOccupancyOwner,
  logApiError,
  recordDamage,
  recordOccupancy,
  resizeUnitSpan,
  setOwnerBilling,
  setUnitFeeExemption,
  updateUnit,
  type BuildingDetail,
  type DamageAssessmentRow,
  type DuplicateUnitCandidate,
  type HouseGrowthQuestion,
  type UnitOccupant,
  type UnitWithOccupants,
} from '@/lib/api-client';
import { CENSUS_KEY_SCOPES, outcomeToast, replayWords, sendWithRetryKey, type WriteOutcome } from '@/lib/census-retry-keys';
import { clearSession } from '@/lib/session';
import { useStaffSession } from '@/lib/use-staff-session';
import { Alert } from '@/components/ui/alert';
import { BackLink } from '@/components/ui/back-link';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Button, buttonVariants } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { SummaryList, SummaryRow } from '@/components/ui/summary-list';
import { BuildingCensusSummary } from '@/components/admin/building-census-summary';
import { useToast } from '@/components/ui/toast';
import { cn } from '@/lib/utils';
import { MATRIX_UNIT_TYPES } from '@/components/citizen/unit-fields';
import { chosenType, figuresByType, unitTypeLabel, unitTypeOptions, useUnitTypes } from '@/lib/unit-types';
import { endTenancyMessage } from '@/components/admin/after-tenancy-question';
import { BuildingElevation } from '@/components/admin/property-illustrations';
import { ActivityTrail } from '@/components/admin/activity-trail';
import { UnitCorrectionDeleteButton } from '@/components/admin/unit-correction-delete-dialog';
import { DuplexMergeButton } from '@/components/admin/duplex-merge-dialog';
import { AUDIT_ENTITY } from '@/lib/audit-labels';
import {
  activeVacancy,
  lapsedVacancy,
  CaseForm,
  cellBadge,
  effectiveUnitStatus,
  floorLabel,
  layoutBuilding,
  logVisitWithFollowUp,
  occupancyMessage,
  ownerLinkMessage,
  spanLimitsAcross,
  UnitStateLegend,
  unitOwners,
  vacancyBlocker,
  VisitForm,
} from './building-unit-forms';
import { type EndOccupancyAnswer } from './units/occupants/end-occupancy-dialog';
import { AddPersonForm } from './units/occupants/add-person-form';
import { OccupantList } from './units/occupants/occupant-list';
import { ConfirmVacancyForm } from './units/vacancy/confirm-vacancy-form';
import { SeasonalHomePanel } from './units/vacancy/seasonal-home-panel';
import { VacancyPanel } from './units/vacancy/vacancy-panel';
import { HouseGrowthPrompt, UnitContinuationTile, UnitLevelsPanel, upperFlatOf } from './unit-levels';
import { OwnerBillingPanel } from './owner-billing-panel';
import { UnitAreaPanel } from './unit-area-panel';
import { FeeExemptionPanel } from './fee-exemption-panel';
import { showsOwnerBilling } from '@/lib/owner-billing';
import { CENSUS_WRITE_ROLES, FEE_EXEMPTION_GRANT_ROLES, FEE_EXEMPTION_READ_ROLES, hasRole } from '@/lib/staff-roles';
import { useFeatureShown } from '@/lib/tenant-features';
import { DamageForm } from './damage/damage-form';
import { DamageHistory } from './damage/damage-history';
import { DamageReadFailed } from './damage/damage-read-failed';
import { ReinspectNotice } from './damage/reinspect-notice';
import { damageInput, isUninhabitableNow } from '@/lib/damage-reading';


type ActionKind = 'occupant' | 'case' | 'damage' | 'visit' | 'vacancy' | 'resize' | null;

/**
 * One colour per confirmed-unit *status*, not identity — the inverse of the
 * creation wizard's grid, which colours by identity because nothing has a
 * status yet. Here the operationally useful signal is "what state is this
 * unit in," reusing `cellBadge`'s existing occupancy/survey classification so
 * this page and the drawer can never disagree about what a colour means.
 */
const STATUS_BLOCK_CLASSES: Record<
  'soft-success' | 'soft-warning' | 'soft-destructive' | 'soft-info' | 'soft-muted',
  string
> = {
  'soft-success': 'bg-success/15 text-success ring-success/40',
  'soft-warning': 'bg-warning/15 text-warning ring-warning/40',
  'soft-destructive': 'bg-destructive/15 text-destructive ring-destructive/40',
  'soft-info': 'bg-info/15 text-info ring-info/40',
  'soft-muted': 'bg-muted text-muted-foreground ring-border',
};

/**
 * The height of one floor's row, in all three of the matrix's columns.
 *
 * Stated once and applied identically to the floor label, the unit blocks and
 * the «+», because those three live in separate columns now and nothing else
 * would keep them aligned. An intrinsic height would not: a floor holding a
 * unit with a visit count is taller than one that does not, so the columns
 * would drift apart by one visit badge at a time until the «+» beside «الثالث»
 * belonged to the second floor.
 *
 * 5rem, because a tile carries up to four lines: the unit code, its state
 * («شاغرة»), who is recorded on it, and the visit count. The old `min-h-14`
 * (3.5rem) grew with its content, and 4rem held the code and the count but
 * clipped the two state lines — a fixed height has to fit the fullest tile, or
 * the fullest tile is the one whose state disappears.
 */
const MATRIX_ROW_HEIGHT = 'h-20';

export function BuildingUnitMatrixView({
  tenant,
  locale,
  adminPath,
  buildingId,
  selectedUnitId: selectedUnitIdProp,
  onSelectUnit,
}: {
  tenant: string;
  locale: string;
  adminPath: string;
  buildingId: string;
  /**
   * The selected unit, when the embedding owns it — the matrix page keeps it
   * in `?unit=`. Both or neither: without `onSelectUnit` the selection is
   * local state, so an embedding that passes nothing is never tied to the URL.
   */
  selectedUnitId?: string | null;
  onSelectUnit?: (unitId: string | null) => void;
}) {
  const router = useRouter();
  const toast = useToast();
  const en = locale === 'en';
  const tVacancy = useTranslations('vacancyRenewal');
  // D3-201: a follow-up case is Cases', the exemption and the owners' split of a bill are Fees'.
  const casesShown = useFeatureShown('cases');
  const feesShown = useFeatureShown('fees');
  const tOwnerBilling = useTranslations('ownerBilling');
  const tFeeExemption = useTranslations('feeExemption');
  const labels = getLabels(locale);
  const base = `/${tenant}/${locale}/${adminPath}`;

  const { token, user: staffUser } = useStaffSession(tenant, base);
  const role = staffUser?.role || null;
  /** The signed-in officer — lets the visit form recognise their own visit from earlier today. */
  const viewerId = staffUser?.id ?? null;

  // An allow-list (`CENSUS_WRITE_ROLES`), never a list of who may not: a role added later starts read-only.
  const canWrite = hasRole(CENSUS_WRITE_ROLES, role);

  const [building, setBuilding] = useState<BuildingDetail | null>(null);
  const [damage, setDamage] = useState<{
    current: DamageLevel | null;
    history: DamageAssessmentRow[];
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  /** The damage read failed: the building must not read as undamaged (ERR-02). */
  const [damageFailed, setDamageFailed] = useState(false);

  const [localSelectedUnitId, setLocalSelectedUnitId] = useState<string | null>(null);
  const requestedUnitId = onSelectUnit ? (selectedUnitIdProp ?? null) : localSelectedUnitId;
  const setSelectedUnitId = onSelectUnit ?? setLocalSelectedUnitId;
  /*
    Local, always — even where the selection is in the URL. `action` opens a
    form that writes (occupy, vacate, damage, resize…), and a reload or a
    shared link must never reopen one of those.
  */
  const [action, setAction] = useState<ActionKind>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const [detail, condition] = await Promise.all([
        getBuilding(tenant, token, buildingId),
        getBuildingDamage(tenant, token, buildingId).catch((caught) => {
          logApiError(caught);
          return 'FAILED' as const;
        }),
      ]);
      setBuilding(detail);
      // A failed damage read is not an undamaged building (ERR-02): say so, beside the history.
      setDamage(condition === 'FAILED' ? null : condition);
      setDamageFailed(condition === 'FAILED');
    } catch (caught) {
      logApiError(caught);
      if (caught instanceof ApiRequestError && caught.status === 401) {
        clearSession(tenant);
        router.replace(`${base}/login`);
        return;
      }
      setError(
        caught instanceof ApiRequestError
          ? caught.message
          : en
            ? 'Could not load the building.'
            : 'تعذّر تحميل المبنى.',
      );
    } finally {
      setLoading(false);
    }
  }, [tenant, token, buildingId, en, router, base]);

  /** Reads the damage history alone, so a retry does not reload the matrix under an open form. */
  const retryDamage = useCallback(async () => {
    if (!token) return;
    try {
      setDamage(await getBuildingDamage(tenant, token, buildingId));
      setDamageFailed(false);
    } catch (caught) {
      logApiError(caught);
    }
  }, [tenant, token, buildingId]);

  useEffect(() => {
    void load();
  }, [load]);

  // The whole building at once, so a home's upper levels sit in its own columns (0095).
  const floors = useMemo(
    () => layoutBuilding(building?.units ?? [], building?.basementsCount),
    [building],
  );

  const selectedUnit = useMemo(
    () => building?.units.find((unit) => unit.id === requestedUnitId) ?? null,
    [building, requestedUnitId],
  );
  /*
    The selection as the screen uses it: an id that names no unit of this
    building — a `?unit=` from a link to a unit since deleted, or from another
    building — is no selection at all, rather than a lit-up nothing.
  */
  const selectedUnitId = selectedUnit?.id ?? null;

  /*
    «تعديل عرض الوحدة» — the span being drawn, before it is saved.

    Held here rather than in the panel because the matrix above draws it: the
    officer sees the block grow into the gap as they press, against the real
    neighbours, before anything is written. Only read while the resize action
    is open on that unit, so closing the panel or picking another unit is
    enough to discard it.
  */
  const [spanDraft, setSpanDraft] = useState<{ unitId: string; startCol: number; endCol: number } | null>(
    null,
  );
  const activeDraft =
    action === 'resize' && spanDraft && spanDraft.unitId === selectedUnitId ? spanDraft : null;

  /** The selected unit as the matrix draws it, and how far each edge may go. */
  const selectedSpan = useMemo(() => {
    if (!selectedUnit) return null;
    for (const { blocks } of floors) {
      // Its entrance block; a «دوبلكس» widens on every floor it occupies at once.
      const block = blocks.find((candidate) => candidate.unit === selectedUnit && !candidate.continuation);
      if (block) return { block, limits: spanLimitsAcross(floors, selectedUnit, MAX_UNIT_COLUMN)! };
    }
    return null;
  }, [floors, selectedUnit]);

  /*
    One column grid for the whole building, as the creation wizard paints it,
    so a setback floor shows its empty columns instead of stretching across
    them. Widened while a draft reaches past it, so the preview is never
    clipped.
  */
  const baseWidth = buildingWidth(floors);

  /*
    Dragging an edge — «اسحب حافة الوحدة».

    The edge follows the pointer column by column and stops at the nearest
    neighbour, as the buttons in the panel do. Nothing is written on release:
    the officer is asked first (`pendingResize`), because a drag that ends a
    column off is easy to make with a thumb and the matrix is what every
    census figure is read from. Cancelling puts the block back.

    Held to the building's own width while dragging. Letting the grid grow under
    the pointer would shrink every column as the edge moved, so the column the
    pointer was over would keep sliding away from it; growing past the widest
    floor stays in the panel's buttons.
  */
  type Span = { startCol: number; endCol: number };
  const [drag, setDrag] = useState<{
    unit: UnitWithOccupants;
    edge: 'start' | 'end';
    original: Span;
    limits: { minStart: number; maxEnd: number };
    row: HTMLElement;
    span: Span;
  } | null>(null);
  const [pendingResize, setPendingResize] = useState<{
    unit: UnitWithOccupants;
    from: Span;
    to: Span;
  } | null>(null);
  /** The drag as last rendered — read on pointer-up, outside any state updater. */
  const dragRef = useRef(drag);
  dragRef.current = drag;

  useEffect(() => {
    if (!drag) return;
    const columnAt = (clientX: number) => {
      const box = drag.row.getBoundingClientRect();
      const gap = parseFloat(getComputedStyle(drag.row).columnGap) || 0;
      const cell = (box.width + gap) / baseWidth;
      return Math.min(baseWidth, Math.max(1, Math.floor((clientX - box.left + gap / 2) / cell) + 1));
    };
    const onMove = (event: PointerEvent) => {
      const col = columnAt(event.clientX);
      setDrag((current) => {
        if (!current) return current;
        const span =
          current.edge === 'start'
            ? {
                startCol: Math.min(current.original.endCol, Math.max(current.limits.minStart, col)),
                endCol: current.original.endCol,
              }
            : {
                startCol: current.original.startCol,
                endCol: Math.max(current.original.startCol, Math.min(current.limits.maxEnd, baseWidth, col)),
              };
        return span.startCol === current.span.startCol && span.endCol === current.span.endCol
          ? current
          : { ...current, span };
      });
    };
    const onUp = () => {
      // Read from the ref, then two plain updates: a state updater must stay pure,
      // and scheduling the confirmation from inside one is what React warns about.
      const current = dragRef.current;
      if (
        current &&
        (current.span.startCol !== current.original.startCol || current.span.endCol !== current.original.endCol)
      ) {
        setPendingResize({ unit: current.unit, from: current.original, to: current.span });
      }
      setDrag(null);
    };
    const onCancel = () => setDrag(null);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setDrag(null);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      window.removeEventListener('keydown', onKey);
    };
    // Re-bound only when a drag starts or ends, not on every column it crosses.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [Boolean(drag), baseWidth]);

  /** What the matrix draws in place of a unit's stored span, and what it had. */
  const preview: (Span & { unitId: string; original: Span }) | null = drag
    ? { unitId: drag.unit.id, ...drag.span, original: drag.original }
    : pendingResize
      ? { unitId: pendingResize.unit.id, ...pendingResize.to, original: pendingResize.from }
      : activeDraft && selectedSpan
        ? { ...activeDraft, original: selectedSpan.block }
        : null;

  const gridWidth = Math.max(baseWidth, preview?.endCol ?? 1);

  /*
    Why «تأكيد الشغور» cannot be pressed here — a مستأجر or شاغل بتسامح living
    in the unit, or a seasonal home. Never the owner. See `vacancyBlocker`; the
    server applies the same rules.
  */
  const vacancyBlocked = useMemo(
    () => (selectedUnit ? vacancyBlocker(selectedUnit, en) : null),
    [selectedUnit, en],
  );

  const [addingFloor, setAddingFloor] = useState<number | null>(null);
  /** The select's value: a unit type's id, or a base `UnitType` while the list is not loaded. */
  const [addingType, setAddingType] = useState('');
  /*
    «أنواع الوحدات» (0109): every type, so a unit whose type was switched off
    since still shows its own name; only the active ones are offered for a new
    unit. Empty while it loads — the select then offers the base types, and the
    server files the unit under its system type.
  */
  const tUnitTypes = useTranslations('unitTypes');
  const unitTypesQuery = useUnitTypes(tenant, base, token, {
    includeInactive: true,
    errorMessage: tUnitTypes('loadError'),
  });
  const unitTypes = useMemo(() => unitTypesQuery.data ?? [], [unitTypesQuery.data]);
  /** The drawings the elevation gives the types that have one (0111). */
  const figures = useMemo(() => figuresByType(unitTypes), [unitTypes]);
  const addTypeOptions = useMemo(
    () =>
      unitTypeOptions({
        types: unitTypes,
        locale,
        unitTypeLabels: labels.unitType,
        fallback: MATRIX_UNIT_TYPES,
        // A building does not contain a «منزل مستقل»; the house question is asked by the server.
        omitBases: ['INDEPENDENT_HOUSE'],
        withStructural: true,
      }),
    [unitTypes, locale, labels],
  );
  /** A unit's type name: the municipality's name for its type, else its base's label. */
  const typeName = (unit: { unitType: UnitType; unitTypeId?: string | null }): string =>
    unitTypeLabel(unitTypes, unit, locale, labels.unitType);
  const [duplicateUnits, setDuplicateUnits] = useState<{
    floor: number;
    unitType: string;
    candidates: DuplicateUnitCandidate[];
    /** The house-growth answer already given, carried into the re-send. */
    houseGrowth?: HouseGrowth;
  } | null>(null);
  /** «هذا المنزل يصبح مبنى» (D28) — asked by the server before a house on a file grows. */
  const [growthQuestion, setGrowthQuestion] = useState<{
    floor: number;
    unitType: string;
    question: HouseGrowthQuestion;
  } | null>(null);
  const tLevels = useTranslations('unitLevels');
  const tArea = useTranslations('unitArea');

  /** One write at a time through `run`, whatever `busy` has caught up with. */
  const runRef = useRef(false);
  const run = useCallback(
    async (task: () => Promise<WriteOutcome>, failure: string) => {
      // Checked and set before the busy state, which lands a render later: a double-click passed it (SUBMIT-02, the drawer's fix).
      if (!token || runRef.current) return;
      runRef.current = true;
      setBusy(true);
      setActionError(null);
      try {
        // A record an earlier press already wrote is a warning, never the fresh-success toast (SUBMIT-09).
        const { tone, message } = outcomeToast(await task());
        await load();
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
    [load, toast, token],
  );

  const addOnFloor = async (floor: number, unitType: string, acknowledged = false, houseGrowth?: HouseGrowth) => {
    // `unitType` here is the select's value (see `addingType`); what is sent is what it stands for.
    const chosen = chosenType(unitType, addTypeOptions);
    if (!building || !chosen || !token) return;

    setBusy(true);
    setActionError(null);
    try {
      const created = await addUnit(tenant, token, building.id, {
        floor,
        unitType: chosen.unitType as UpsertUnitInput['unitType'],
        ...(chosen.unitTypeId ? { unitTypeId: chosen.unitTypeId } : {}),
        ...(acknowledged ? { acknowledgedDuplicates: true } : {}),
        ...(houseGrowth ? { houseGrowth } : {}),
      });
      await load();
      setAddingFloor(null);
      setAddingType('');
      setDuplicateUnits(null);
      setGrowthQuestion(null);
      // «طابق إضافي» adds no unit: the home rose a level.
      toast.success(
        houseGrowth === 'EXTRA_LEVEL'
          ? tLevels('growth.levelAdded', {
              unitCode: created.unitCode,
              name: unitLevelsLabel(created.levels, locale) ?? '',
            })
          : tLevels('growth.unitAdded', { unitCode: created.unitCode }),
      );
    } catch (caught) {
      logApiError(caught);
      const question = houseGrowthQuestionOf(caught);
      if (question) {
        setGrowthQuestion({ floor, unitType, question });
        return;
      }
      const clashes = duplicateUnitsOf(caught);
      if (clashes) {
        setGrowthQuestion(null);
        setDuplicateUnits({ floor, unitType, candidates: clashes, houseGrowth });
        return;
      }
      const failure = en ? 'Could not add the unit.' : 'تعذّرت إضافة الوحدة.';
      const message = caught instanceof ApiRequestError ? caught.message : failure;
      setActionError(message);
      toast.error(failure, { description: message });
    } finally {
      setBusy(false);
    }
  };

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
    «تأكيد الشغور» is a form under the unit now, like «كشف ضرر», so it goes
    through `run`: a refusal lands in the error line under the form, which
    stays open. The drawer does the same.
  */
  const saveVacancy = (
    unit: UnitWithOccupants,
    input: { basis: VacancyBasis; observedAt?: string; notes: string },
  ) =>
    run(
      async () => {
        if (!token) throw new Error('unauthenticated');
        const result = await confirmVacancy(tenant, token, unit.id, {
          basis: input.basis,
          ...(input.observedAt ? { observedAt: input.observedAt } : {}),
          ...(input.notes ? { notes: input.notes } : {}),
        });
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
      en ? 'Could not confirm the vacancy.' : 'تعذّر تأكيد الشغور.',
    );

  /*
    Lifting a vacancy is still a dialog (`EndVacancyDialog`), so it does not go
    through `run`: a refusal belongs in the dialog the officer is looking at,
    and this rethrows for the dialog to show.
  */
  const liftVacancy = async (
    unit: UnitWithOccupants,
    input: { reason: VacancyEndReason; endedAt?: string; notes: string },
  ) => {
    if (!token) throw new Error('unauthenticated');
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
    }
    await load();
    // «لم تعد شاغرة» leaves somebody unrecorded in the flat; the form for
    // recording them opens rather than being looked for.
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

  /*
    Ending a spell, after `EndOccupancyDialog` has asked why.

    Not routed through `run`: a refusal belongs in the dialog the officer is
    looking at, not in a toast behind it, so the error is rethrown for the
    dialog to show and the dialog stays open.
  */
  const closeSpell = async (occupant: UnitOccupant, input: EndOccupancyAnswer) => {
    if (!token) throw new Error('unauthenticated');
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
    }
    await load();
    toast.success(endTenancyMessage(result, locale));
  };

  /** «ربط بالمالك» — a refusal is rethrown for the dialog to show, as `closeSpell`'s is. */
  const linkOwner = async (occupant: UnitOccupant, ownerId: string, confirmRecordedAfter: boolean) => {
    if (!token) throw new Error('unauthenticated');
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
    }
    await load();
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

  const cancelHref = `${base}/buildings`;

  return (
    <div className="w-full space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      {/*
        Wraps rather than overflows. On a phone this row can carry «رجوع», the
        section, a building code and the current step at once — more than 343px
        of gutter-less screen holds — and a breadcrumb that runs off the edge
        takes the page's horizontal scroll with it.
      */}
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs sm:text-sm text-muted-foreground">
        <BackLink fallbackHref={cancelHref} label={en ? 'Back' : 'رجوع'} />
        <span aria-hidden className="h-4 w-px shrink-0 bg-border" />
        <Link
          href={cancelHref}
          className="transition-colors hover:text-foreground font-medium"
        >
          <span>{en ? 'Building Census' : 'سجل المباني'}</span>
        </Link>
        <ChevronRight className="size-3.5 rtl:rotate-180 text-muted-foreground/60" aria-hidden />
        <span className="text-foreground font-semibold">
          {building ? building.code : en ? 'Unit Matrix' : 'مصفوفة الوحدات'}
        </span>
      </div>

      {loading ? (
        <div className="flex items-center justify-center gap-2 py-16 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" aria-hidden />
          {en ? 'Loading…' : 'جاري التحميل…'}
        </div>
      ) : error ? (
        <div className="space-y-3 py-12 text-center">
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
          <Button variant="outline" size="sm" onClick={() => void load()}>
            {en ? 'Retry' : 'إعادة المحاولة'}
          </Button>
        </div>
      ) : building ? (
        <div className="space-y-6">
          <div className="space-y-4 border-b border-border/80 pb-5">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-mono text-xl font-bold text-foreground" dir="ltr">
                  {building.code}
                </h1>
                {building.name ? (
                  <span className="text-sm font-medium text-muted-foreground">{building.name}</span>
                ) : null}
              </div>

              {/*
                The actions come before the facts, and all three are one width.

                Packed to their own labels they were three different buttons of
                three different sizes, which reads as a ranking nobody intended;
                on a phone they are a stack, on a desk a row of equal thirds.
              */}
              {canWrite ? (
                <div className="grid grid-cols-1 gap-2 sm:shrink-0 sm:grid-cols-3">
                  <Button
                    variant="outline"
                    size="sm"
                    className="w-full"
                    onClick={() => {
                      setSelectedUnitId(null);
                      setActionError(null);
                      setAction('damage');
                    }}
                  >
                    <ShieldAlert className="size-4" aria-hidden />
                    {en ? 'Assess the building' : 'كشف ضرر على المبنى'}
                  </Button>
                  {/*
                    Two buttons where there was one, because they were two jobs
                    behind a single label. «تعديل معلومات المبنى» corrects the
                    shell and never opens the matrix; «تعديل مصفوفة الوحدات»
                    lands directly on the grid, which is what someone reading
                    this screen usually came to change.
                  */}
                  <Button
                    variant="outline"
                    size="sm"
                    className="w-full"
                    onClick={() =>
                      router.push(
                        `${base}/buildings/${encodeURIComponent(building.id)}/edit?step=units`,
                      )
                    }
                  >
                    <Grid2X2 className="size-4" aria-hidden />
                    {en ? 'Edit unit matrix' : 'تعديل مصفوفة الوحدات'}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="w-full"
                    onClick={() =>
                      router.push(
                        `${base}/buildings/${encodeURIComponent(building.id)}/edit?scope=info`,
                      )
                    }
                  >
                    <Pencil className="size-4" aria-hidden />
                    {en ? 'Edit building details' : 'تعديل معلومات المبنى'}
                  </Button>
                </div>
              ) : null}
            </div>

            {/*
              The census summary — shared with «فحص الملف» (`BuildingCensusSummary`).
              Capped in width by the column it sits in: on a desk, a label at one
              edge of the page and its value at the other are too far apart to
              read as a pair.
            */}
            <BuildingCensusSummary
              building={{ ...building, located: building.latitude != null }}
              damageLevel={damage?.current ?? null}
              locale={locale}
            />
          </div>

          {/* ── The matrix, painted the way it was drawn ─────────────── */}
          {/* Keyed on the units rather than on `floors`, which now also carries
              a row for each declared-but-empty basement — a building with no
              matrix at all still needs the offer to generate one. */}
          {building.units.length === 0 ? (
            <div className="space-y-3 rounded-lg border border-dashed p-6 text-center">
              <Building2 className="mx-auto size-8 text-muted-foreground" aria-hidden />
              <p className="text-sm font-medium">
                {en ? 'No units recorded yet' : 'لم تُسجَّل أي وحدة بعد'}
              </p>
              <p className="text-xs leading-relaxed text-muted-foreground">
                {en
                  ? 'The shell exists but its matrix is empty. Generate the floors from the building editor — the flats are recorded as existing, not as surveyed.'
                  : 'المبنى مسجَّل لكن مصفوفة وحداته فارغة. ولّد الطوابق من محرّر المبنى — تُسجَّل الوحدات كموجودة، لا كممسوحة.'}
              </p>
              {canWrite ? (
                <Link
                  href={`${base}/buildings/${encodeURIComponent(building.id)}/edit?step=units`}
                  className={buttonVariants({ size: 'sm' })}
                >
                  {en ? 'Generate the matrix' : 'توليد المصفوفة'}
                </Link>
              ) : null}
            </div>
          ) : (
            <>
            {/*
              The building as it stands — the drawing «عقارات المواطن» shows —
              above the matrix it is drawn from. Any unit in it can be pressed,
              and picks that unit below; the picked one is the one lit.
            */}
            <section className="rounded-xl border bg-muted/40 p-3">
              <p className="mb-1 text-xs font-medium text-muted-foreground">
                {en ? 'The building — press a unit to open it' : 'شكل المبنى — اضغط على وحدة لفتحها'}
              </p>
              <div className="h-56 sm:h-72 lg:h-80">
                <BuildingElevation
                  building={building}
                  highlight={selectedUnitId ? new Set([selectedUnitId]) : new Set<string>()}
                  tone="occupant"
                  selected={selectedUnitId}
                  pickAny
                  stage
                  figures={figures}
                  onSelect={(unitId) => {
                    setSelectedUnitId(unitId === selectedUnitId ? null : unitId);
                    setAction(null);
                    setActionError(null);
                  }}
                    locale={locale}
                  />
              </div>
            </section>
            <div
              dir="ltr"
              className="flex items-stretch gap-2 rounded-xl border border-border/80 bg-muted/10 p-2 sm:gap-3 sm:p-3"
            >
              {/*
                ── Three columns, and only the middle one scrolls ─────────

                The matrix used to be one scroll container holding rows of
                «label · blocks · add», which put both the floor label and the
                «+» *inside* the scrollable area. On a tablet that had two
                consequences and neither was survivable:

                  • A twelve-flat floor is wider than the viewport, so the «+»
                    sat past the right-hand edge — the officer scrolled to find
                    it, and by the time it was on screen the floor label had
                    scrolled off the left, so they were adding a unit to a floor
                    they could no longer identify.
                  • The row could not shrink below its own content, so the
                    label, the last block and the «+» ended up abutting with no
                    gutter between them at all — a 36px «+» pressed against a
                    unit block, both of them tap targets, doing entirely
                    different things.

                So the label column and the «+» column are lifted out of the
                scroll container and pinned either side of it. Nothing overlaps
                anything, because nothing shares a stacking context with
                anything: the three columns are siblings, and the only one that
                scrolls carries only unit blocks.

                The rows of all three columns are given the same fixed height
                rather than an intrinsic one — see `MATRIX_ROW_HEIGHT`. That is
                what keeps them aligned, and it is not optional: a floor whose
                units carry a visit count is taller than one whose units do not,
                and three columns measuring themselves independently would drift
                apart by exactly that much, one floor at a time.
              */}

              {/* Floor labels — outside the scroll, so they never leave */}
              <div className="flex shrink-0 flex-col gap-1.5 sm:gap-2">
                {floors.map(({ floor }) => (
                  <div
                    key={floor}
                    className={cn(
                      MATRIX_ROW_HEIGHT,
                      'flex w-12 items-center justify-end text-xs font-medium tabular-nums text-muted-foreground sm:w-20',
                      floor < 0 && 'font-mono text-foreground/70',
                    )}
                  >
                    {floorLabel(floor, en)}
                  </div>
                ))}
              </div>

              {/*
                The units themselves — the only thing that scrolls, and only
                sideways.

                `overflow-y-hidden` is not a default being restated. CSS turns
                the other axis of an `overflow-x-auto` box into `auto` as well,
                so this strip was a scroll container in both directions, and any
                pixel of vertical overflow grew a vertical scrollbar — which on
                Windows then took 17px of width and forced a horizontal one
                beside it. The rows have a fixed height; there is nothing below
                them to scroll to.

                `pb-1` keeps a real scrollbar, where a floor is wide enough to
                need one, off the bottom row of tiles.
              */}
              <div className="min-w-0 flex-1 overflow-x-auto overflow-y-hidden overscroll-x-contain pb-1 [scrollbar-width:thin]">
                <div className="flex flex-col gap-1.5 sm:gap-2">
                  {floors.map(({ floor, blocks }) => (
                    <div
                      key={floor}
                      data-matrix-row
                      className={cn(MATRIX_ROW_HEIGHT, 'grid gap-1.5 sm:gap-2', drag && 'cursor-ew-resize select-none')}
                      style={{
                        // 2.75rem = 44px, the smallest block an officer can hit
                        // reliably while holding a tablet in one hand.
                        gridTemplateColumns: `repeat(${gridWidth}, minmax(2.75rem, 1fr))`,
                      }}
                    >
                      {blocks.map(({ unit, startCol, endCol, continuation }) => {
                        const badge = cellBadge(unit, labels, en);
                        /*
                          The upper level of a home entering below (0095): its
                          columns, its colours, the same unit when tapped — and
                          no drag handles, since its width is its entrance's.
                        */
                        if (continuation) {
                          const following = preview !== null && preview.unitId === unit.id;
                          const upFrom = following ? preview.startCol : startCol;
                          const upTo = following ? preview.endCol : endCol;
                          return (
                            <div
                              key={`${unit.id}-up`}
                              className="h-full min-w-0"
                              style={{ gridColumn: `${upFrom} / ${upTo + 1}`, gridRow: 1 }}
                            >
                              <UnitContinuationTile
                                unitCode={unit.unitCode}
                                levels={unit.levels ?? 1}
                                locale={locale}
                                selected={unit.id === selectedUnitId}
                                toneClassName={STATUS_BLOCK_CLASSES[badge.variant]}
                                onSelect={() => {
                                  setSelectedUnitId(unit.id === selectedUnitId ? null : unit.id);
                                  setAction(null);
                                  setActionError(null);
                                }}
                              />
                            </div>
                          );
                        }
                        const selected = unit.id === selectedUnitId;
                        const drafting = preview !== null && preview.unitId === unit.id;
                        const from = drafting ? preview.startCol : startCol;
                        const to = drafting ? preview.endCol : endCol;
                        const delta = drafting ? to - from - (preview.original.endCol - preview.original.startCol) : 0;
                        const draggable = canWrite && !busy && !pendingResize;
                        const beginDrag = (edge: 'start' | 'end') => (event: ReactPointerEvent<HTMLSpanElement>) => {
                          if (!draggable || event.button !== 0) return;
                          event.preventDefault();
                          event.stopPropagation();
                          const row = event.currentTarget.closest('[data-matrix-row]');
                          const limits = spanLimitsAcross(floors, unit, MAX_UNIT_COLUMN);
                          if (!(row instanceof HTMLElement) || !limits) return;
                          setSelectedUnitId(unit.id);
                          setAction(null);
                          setActionError(null);
                          setDrag({ unit, edge, original: { startCol, endCol }, limits, row, span: { startCol, endCol } });
                        };
                        return (
                          <Fragment key={unit.id}>
                          {/* Columns this change gives back — shown where they will be empty. */}
                          {drafting
                            ? columnsBetween(preview.original, { startCol: from, endCol: to }).map((col) => (
                                <span
                                  key={`freed-${col}`}
                                  aria-hidden
                                  style={{ gridColumn: `${col} / ${col + 1}`, gridRow: 1 }}
                                  className="pointer-events-none rounded-md border-2 border-dashed border-destructive/60 bg-destructive/5 motion-safe:animate-pulse"
                                />
                              ))
                            : null}
                          <div
                            className="group relative h-full min-w-0"
                            style={{ gridColumn: `${from} / ${to + 1}`, gridRow: 1 }}
                          >
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedUnitId(selected ? null : unit.id);
                              setAction(null);
                              setActionError(null);
                            }}
                            aria-pressed={selected}
                            title={`${unit.unitCode} — ${badge.text}`}
                            /*
                              Every ring inset, and the selected tile no longer
                              scaled up.

                              `scale-[1.03]` pushed the chosen tile a few pixels
                              past its row on every side. Inside a scroll
                              container that is overflow, so selecting a flat
                              was what made the scrollbars appear, and the ring
                              around it was clipped to one blue line between
                              two floors. An inset ring is drawn inside the tile
                              and can be neither; the keyboard focus ring is
                              inset for the same reason.
                            */
                            className={cn(
                              'flex h-full w-full flex-col items-center justify-center gap-0.5 rounded-md px-1 py-1.5 text-center ring-1 ring-inset transition-shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                              STATUS_BLOCK_CLASSES[badge.variant],
                              selected && 'ring-2 ring-primary',
                              drafting && 'outline-dashed outline-2 -outline-offset-4 outline-primary',
                              drag?.unit.id === unit.id && 'cursor-ew-resize',
                            )}
                          >
                            <span className="font-mono text-xs font-bold">{unit.unitCode}</span>
                            {(unit.levels ?? 1) > 1 ? (
                              <span className="block max-w-full truncate text-xs leading-tight opacity-80">
                                {unitLevelsLabel(unit.levels, locale)}
                              </span>
                            ) : null}
                            {/*
                              The state is written on the tile, not only in its
                              tooltip: a phone has no hover, and «شاغرة» beside an
                              owner's name was the one thing the matrix could
                              not show. Truncated rather than wrapped so a
                              narrow block keeps its height.
                            */}
                            <span className="block max-w-full truncate text-xs font-medium leading-tight">
                              {badge.short}
                            </span>
                            {badge.detail ? (
                              <span className="hidden max-w-full truncate text-xs leading-tight opacity-80 sm:block">
                                {badge.detail}
                              </span>
                            ) : null}
                            {unit.visitCount > 0 ? (
                              <span className="flex items-center gap-0.5 text-xs opacity-80">
                                <Footprints className="size-2.5 shrink-0" aria-hidden />
                                {unit.visitCount}
                              </span>
                            ) : null}
                          </button>

                          {/* Columns this change takes in, pulsing over the block. */}
                          {drafting
                            ? columnsBetween({ startCol: from, endCol: to }, preview.original).map((col) => (
                                <span
                                  key={`gained-${col}`}
                                  aria-hidden
                                  style={{
                                    left: `${((col - from) / (to - from + 1)) * 100}%`,
                                    width: `${100 / (to - from + 1)}%`,
                                  }}
                                  className="pointer-events-none absolute inset-y-0 rounded-md bg-primary/20 ring-2 ring-inset ring-primary motion-safe:animate-pulse"
                                />
                              ))
                            : null}
                          {drafting && delta !== 0 ? (
                            <span
                              aria-hidden
                              className={cn(
                                'pointer-events-none absolute -top-1 left-1/2 -translate-x-1/2 rounded-full px-1.5 text-xs font-bold tabular-nums shadow',
                                delta > 0 ? 'bg-primary text-primary-foreground' : 'bg-destructive text-destructive-foreground',
                              )}
                            >
                              {delta > 0 ? `+${delta}` : delta}
                            </span>
                          ) : null}

                          {/*
                            The two grips. Beside the button rather than inside it,
                            so pressing one never also selects-or-deselects the
                            tile. Live only on the selected tile (and the one being
                            dragged) — a phone taps the flat, then drags its edge.
                            On every other tile they take no pointer at all: an
                            invisible grip with `touch-none` on both edges of every
                            tile turned a swipe that started near an edge into a
                            resize instead of a scroll. A mouse still sees them on
                            hover. `left`/`right` are physical on purpose: the
                            matrix is drawn `dir="ltr"` (0001 on the left), RTL-1's
                            stated exception. Wider on a finger (LAY-7).
                          */}
                          {draggable
                            ? (['start', 'end'] as const).map((edge) => (
                                <span
                                  key={edge}
                                  aria-hidden
                                  title={en ? 'Drag to resize' : 'اسحب لتعديل العرض'}
                                  onPointerDown={beginDrag(edge)}
                                  className={cn(
                                    'absolute inset-y-1 z-10 flex w-3 cursor-ew-resize touch-none items-center justify-center transition-opacity duration-150 ease-out coarse:w-6',
                                    edge === 'start' ? 'left-0' : 'right-0',
                                    selected || drag?.unit.id === unit.id
                                      ? 'opacity-100'
                                      : 'pointer-events-none opacity-0 coarse:hidden group-hover:pointer-events-auto group-hover:opacity-100',
                                  )}
                                >
                                  <span className="h-8 w-1 rounded-full bg-primary/80 shadow" />
                                </span>
                              ))
                            : null}
                          </div>
                          </Fragment>
                        );
                      })}
                    </div>
                  ))}
                </div>
              </div>

              {/* «+» per floor — outside the scroll, so it is always reachable */}
              {canWrite ? (
                <div className="flex shrink-0 flex-col gap-1.5 sm:gap-2">
                  {floors.map(({ floor }) =>
                    addingFloor === floor ? (
                      /*
                        A spacer, not nothing.

                        The inline add-form for this floor is open below, so the
                        button is withdrawn — but removing the row outright
                        would shorten this column by one and slide every floor
                        beneath it up against the wrong label.
                      */
                      <div key={floor} className={cn(MATRIX_ROW_HEIGHT, 'w-11')} aria-hidden />
                    ) : (
                      <button
                        key={floor}
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          setAddingFloor(floor);
                          setAddingType(defaultUnitTypeFor(building.structureType, floor));
                          setActionError(null);
                        }}
                        aria-label={
                          en
                            ? `Add unit on floor ${floorLabel(floor, en)}`
                            : `إضافة وحدة على الطابق ${floorLabel(floor, en)}`
                        }
                        className={cn(
                          MATRIX_ROW_HEIGHT,
                          'flex w-11 items-center justify-center rounded-md border border-dashed border-border/70 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-50',
                        )}
                      >
                        <Plus className="size-4" aria-hidden />
                      </button>
                    ),
                  )}
                </div>
              ) : null}
            </div>
            </>
          )}

          {building.units.length > 0 ? <UnitStateLegend locale={locale} /> : null}

          <ConfirmDialog
            open={pendingResize !== null}
            onOpenChange={(open) => {
              if (!open) setPendingResize(null);
            }}
            title={pendingResize ? resizeTitle(pendingResize, en) : ''}
            description={
              pendingResize
                ? en
                  ? `From columns ${pendingResize.from.startCol}–${pendingResize.from.endCol} to ${pendingResize.to.startCol}–${pendingResize.to.endCol}. Only its place on the matrix changes — its code, occupants and bills stay as they are.`
                  : `من الأعمدة ${pendingResize.from.startCol}–${pendingResize.from.endCol} إلى ${pendingResize.to.startCol}–${pendingResize.to.endCol}. يتغيّر موقعها على المصفوفة فقط — رمزها وشاغلوها ورسومها تبقى كما هي.`
                : undefined
            }
            confirmLabel={en ? 'Yes, save' : 'نعم، احفظ'}
            cancelLabel={en ? 'Cancel' : 'إلغاء'}
            busyLabel={en ? 'Working…' : 'جارٍ التنفيذ…'}
            onConfirm={async () => {
              if (!pendingResize || !token) return;
              const { unit, to } = pendingResize;
              try {
                await resizeUnitSpan(tenant, token, unit.id, to);
              } catch (caught) {
                logApiError(caught);
                throw new Error(
                  caught instanceof ApiRequestError
                    ? caught.message
                    : en
                      ? 'Could not resize the unit.'
                      : 'تعذّر تعديل عرض الوحدة.',
                );
              }
              await load();
              // The panel's editor, if that is where the change came from, has done its job.
              setAction(null);
              toast.success(en ? `Unit ${unit.unitCode} resized` : `تم تعديل عرض الوحدة ${unit.unitCode}`);
            }}
          />

          {/* ── Add-unit inline flow, open for at most one floor ─────── */}
          {addingFloor !== null ? (
            <div className="space-y-2 rounded-lg border bg-muted/20 p-3">
              <p className="text-xs font-semibold text-muted-foreground">
                {floorLabel(addingFloor, en)}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <Select value={addingType} onValueChange={setAddingType}>
                  <SelectTrigger className="h-9 min-w-0 flex-1 basis-full text-xs sm:basis-0">
                    <SelectValue placeholder={en ? 'Unit type…' : 'نوع الوحدة…'} />
                  </SelectTrigger>
                  <SelectContent>
                    {addTypeOptions.map((option) => (
                      <SelectItem key={option.value} value={option.value}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button
                  size="sm"
                  disabled={busy || !addingType || duplicateUnits !== null || growthQuestion !== null}
                  onClick={() => void addOnFloor(addingFloor, addingType)}
                >
                  {busy ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : null}
                  {en ? 'Add' : 'إضافة'}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={busy}
                  onClick={() => {
                    setAddingFloor(null);
                    setAddingType('');
                    setDuplicateUnits(null);
                    setGrowthQuestion(null);
                  }}
                >
                  {en ? 'Cancel' : 'إلغاء'}
                </Button>
                <span className="text-xs text-muted-foreground">
                  {en ? 'The code is assigned from the floor.' : 'يُشتق رمز الوحدة من الطابق.'}
                </span>
              </div>

              {growthQuestion && growthQuestion.floor === addingFloor ? (
                <HouseGrowthPrompt
                  question={growthQuestion.question}
                  floor={growthQuestion.floor}
                  floorText={(floor) => floorLabel(floor, en)}
                  structureIsHouse={building?.structureType === 'INDEPENDENT_HOUSE'}
                  busy={busy}
                  locale={locale}
                  onAnswer={(growth) => void addOnFloor(growthQuestion.floor, growthQuestion.unitType, false, growth)}
                  onCancel={() => {
                    setGrowthQuestion(null);
                    setAddingFloor(null);
                    setAddingType('');
                  }}
                />
              ) : null}

              {duplicateUnits && duplicateUnits.floor === addingFloor ? (
                <Alert
                  variant="warning"
                  title={en
                    ? 'This floor already has a unit of the same type. Is the one you are adding different?'
                    : 'يوجد على هذا الطابق وحدة من النوع نفسه. هل الوحدة التي تضيفها مختلفة عنها؟'}
                >
                  <ul className="space-y-1">
                    {duplicateUnits.candidates.map((row) => (
                      <li
                        key={row.id}
                        className="rounded-md bg-background/70 px-2 py-1.5 text-xs leading-relaxed"
                      >
                        <span className="font-mono font-medium" dir="ltr">
                          {row.unitCode}
                        </span>
                        {row.postedNumber && row.postedNumber !== row.unitCode ? (
                          <span className="text-muted-foreground" dir="ltr">
                            {' '}
                            ({row.postedNumber})
                          </span>
                        ) : null}
                        <span className="text-muted-foreground">
                          {' — '}
                          {[
                            labels.unitType[row.unitType],
                            row.side,
                            row.unitArea != null
                              ? en
                                ? `${row.unitArea} m²`
                                : `${row.unitArea} م²`
                              : null,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </span>
                        {row.occupants.length > 0 ? (
                          <span className="block font-medium">
                            {row.occupants
                              .map(
                                (occupant) =>
                                  `${labels.occupancyRole[occupant.role]}: ${
                                    occupant.citizenName ?? (en ? 'Unnamed' : 'بلا اسم')
                                  }`,
                              )
                              .join('، ')}
                          </span>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                  <div className="mt-1 flex flex-wrap items-center gap-2">
                    <Button
                      size="sm"
                      disabled={busy}
                      onClick={() =>
                        void addOnFloor(duplicateUnits.floor, duplicateUnits.unitType, true, duplicateUnits.houseGrowth)
                      }
                    >
                      {busy ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : null}
                      {en ? 'Yes, it is a different unit' : 'نعم، هذه وحدة مختلفة'}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={busy}
                      onClick={() => {
                        setDuplicateUnits(null);
                        setAddingFloor(null);
                        setAddingType('');
                      }}
                    >
                      {en ? 'No, it is one of these' : 'لا، إنها إحداها'}
                    </Button>
                  </div>
                </Alert>
              ) : null}
            </div>
          ) : null}

          {/* ── The selected unit, and what can be done with it ─ */}
          {selectedUnit ? (
            /*
              Laid out the way the building above it is: the code, then what can
              be done, then what is known — so the form a button opens lands
              directly under that button rather than under a list of occupants.
            */
            <div className="space-y-4 rounded-lg border border-primary/40 bg-primary/[0.03] p-4">
              <p className="text-base font-bold">
                <span dir="ltr" className="font-mono">
                  {building.code}-{selectedUnit.unitCode}
                </span>
              </p>

              {/*
                One width for every action: a stack on a phone, where «إضافة
                شخص إلى الوحدة» does not fit half a screen, and even columns from
                `sm` up.
              */}
              {canWrite ? (
                <div className="space-y-2">
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {/*
                      The survey — people, visits, vacancy, damage, cases — is about a unit
                      somebody could live or work in. A «طابق أعمدة» or «طابق فارغ» is
                      structure: nothing to visit or declare empty, and no occupancy the
                      server would accept (`assertOccupiableUnit`). So only the edits stay.
                    */}
                    {!isStructuralUnitType(selectedUnit.unitType) ? (
                      <>
                        <Button
                          size="sm"
                          className="w-full"
                          variant={action === 'occupant' ? 'default' : 'outline'}
                          disabled={busy}
                          onClick={() => {
                            setActionError(null);
                            setAction(action === 'occupant' ? null : 'occupant');
                          }}
                        >
                          <UserPlus className="size-4" aria-hidden />
                          {en ? 'Add a person to this unit' : 'إضافة شخص إلى الوحدة'}
                        </Button>
                        <Button
                          size="sm"
                          className="w-full"
                          variant={action === 'visit' ? 'default' : 'outline'}
                          disabled={busy}
                          onClick={() => {
                            setActionError(null);
                            setAction(action === 'visit' ? null : 'visit');
                          }}
                        >
                          <Footprints className="size-4" aria-hidden />
                          {en ? 'Log a visit' : 'تسجيل زيارة'}
                        </Button>
                        {/*
                          Hidden once a confirmation is standing: the panel above
                          carries it and the control that lifts it, and a greyed-out
                          «تأكيد الشغور» beside it would read as unavailable rather
                          than already done.
                        */}
                        {activeVacancy(selectedUnit) && !lapsedVacancy(selectedUnit) ? null : (
                          <Button
                            size="sm"
                            className="w-full"
                            variant={action === 'vacancy' ? 'default' : 'outline'}
                            disabled={busy || vacancyBlocked !== null}
                            title={vacancyBlocked ?? undefined}
                            onClick={() => {
                              setActionError(null);
                              setAction(action === 'vacancy' ? null : 'vacancy');
                            }}
                          >
                            <DoorClosed className="size-4" aria-hidden />
                            {lapsedVacancy(selectedUnit) ? tVacancy('renew') : en ? 'Confirm vacant' : 'تأكيد الشغور'}
                          </Button>
                        )}
                        <Button
                          size="sm"
                          className="w-full"
                          variant={action === 'damage' ? 'default' : 'outline'}
                          disabled={busy}
                          onClick={() => {
                            setActionError(null);
                            setAction(action === 'damage' ? null : 'damage');
                          }}
                        >
                          <ShieldAlert className="size-4" aria-hidden />
                          {en ? 'Assess this unit' : 'كشف ضرر على الوحدة'}
                        </Button>
                        {casesShown ? (
                          <Button
                            size="sm"
                            className="w-full"
                            variant={action === 'case' ? 'default' : 'outline'}
                            disabled={busy}
                            onClick={() => {
                              setActionError(null);
                              setAction(action === 'case' ? null : 'case');
                            }}
                          >
                            <ClipboardList className="size-4" aria-hidden />
                            {en ? 'Open a follow-up case' : 'فتح حالة متابعة'}
                          </Button>
                        ) : null}
                      </>
                    ) : null}
                    <Button
                      size="sm"
                      className="w-full"
                      variant={action === 'resize' ? 'default' : 'outline'}
                      disabled={busy || !selectedSpan}
                      onClick={() => {
                        setActionError(null);
                        if (action === 'resize' || !selectedSpan) {
                          setAction(null);
                          return;
                        }
                        setSpanDraft({
                          unitId: selectedUnit.id,
                          startCol: selectedSpan.block.startCol,
                          endCol: selectedSpan.block.endCol,
                        });
                        setAction('resize');
                      }}
                    >
                      <MoveHorizontal className="size-4" aria-hidden />
                      {en ? 'Adjust width' : 'تعديل عرض الوحدة'}
                    </Button>
                  </div>
                  {/*
                    Out of the grid on purpose. It deletes on a single tap, with no
                    dialog behind it, so it does not get a cell the same size as
                    «تسجيل زيارة» right beside the thumb that meant to press that.
                  */}
                  {/*
                    SUPER_ADMIN gets «حذف تصحيحي…» instead: a previewed, audited
                    delete that also works on a unit the ordinary one refuses.
                  */}
                  {/* «دمج كدوبلكس» (D28): a flat and the one above it that are one home. */}
                  {token ? (
                    <DuplexMergeButton
                      tenant={tenant}
                      token={token}
                      unitId={selectedUnit.id}
                      hasUpper={upperFlatOf(building.units, selectedUnit) !== null}
                      locale={locale}
                      disabled={busy}
                      onMerged={() => {
                        setAction(null);
                        void load();
                      }}
                    />
                  ) : null}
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
                  ) : selectedUnit.occupants.length === 0 && selectedUnit.visitCount === 0 ? (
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
                  ) : null}
                </div>
              ) : null}

              {activeDraft && selectedSpan ? (
                <SpanEditor
                  en={en}
                  busy={busy}
                  draft={activeDraft}
                  saved={selectedSpan.block}
                  limits={selectedSpan.limits}
                  buildingCols={buildingWidth(floors)}
                  onChange={(span) => setSpanDraft({ unitId: selectedUnit.id, ...span })}
                  onCancel={() => setAction(null)}
                  // The same confirmation a drag asks for — one change, asked about one way (DES-5).
                  onSave={() =>
                    setPendingResize({
                      unit: selectedUnit,
                      from: { startCol: selectedSpan.block.startCol, endCol: selectedSpan.block.endCol },
                      to: { startCol: activeDraft.startCol, endCol: activeDraft.endCol },
                    })
                  }
                />
              ) : null}

              {action === 'occupant' && token ? (
                <AddPersonForm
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
                  unitType={selectedUnit.unitType}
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
                  {labels.surveyStatus[selectedUnit.surveyStatus]}
                </SummaryRow>
              </SummaryList>

              <ReinspectNotice history={damage?.history ?? []} target={{ unitId: selectedUnit.id }} />

              <OccupantList
                unit={selectedUnit}
                locale={locale}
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

              {/* «مساحة الوحدة» — corrected here, never on a card (a linked card shows it locked). */}
              <UnitAreaPanel
                unit={selectedUnit}
                busy={busy}
                canEdit={canWrite}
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
          ) : null}

          {!selectedUnit && action === 'damage' && canWrite ? (
            <div className="space-y-3 rounded-lg border border-primary/40 bg-primary/[0.03] p-4">
              <DamageForm
                busy={busy}
                locale={locale}
                target={{ kind: 'building', code: building.code }}
                onSubmit={(values) =>
                  void run(
                    async () => {
                      if (!token) throw new Error('unauthenticated');
                      const target = { buildingId: building.id };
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
              {actionError ? (
                <p role="alert" className="text-xs text-destructive">
                  {actionError}
                </p>
              ) : null}
            </div>
          ) : null}

          {/* The structure's own «غير صالحة للسكن», from a whole-building reading. */}
          {damageFailed ? <DamageReadFailed onRetry={() => void retryDamage()} /> : null}
          <ReinspectNotice history={damage?.history ?? []} target={{ buildingId: building.id }} />

          {damage ? (
            <DamageHistory history={damage.history} current={damage.current} units={building.units} locale={locale} />
          ) : null}

          {building.notes ? (
            <p className="rounded-md border bg-muted/20 px-3 py-2 text-xs leading-relaxed text-muted-foreground">
              {building.notes}
            </p>
          ) : null}
        </div>
      ) : null}

      {/*
        «سجل التعديلات» — every change to this building and its units, by whom,
        from what to what, and why, for everyone who can read the building.

        Folded by default. It was removed from here once because creating a
        building lands the officer on this page, and an open panel under the new
        record only told them they had just created it; and because it rendered
        for SUPER_ADMIN and AUDITOR alone. The second reason is gone — the
        history endpoint serves every reader of the building — and folding
        answers the first: the line says how many changes there are, and opens
        when somebody wants to know which.
      */}
      {building ? (
        <ActivityTrail
          tenant={tenant}
          locale={locale}
          base={base}
          entityType={AUDIT_ENTITY.building}
          entityId={building.id}
          className="mt-4"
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

/** How many columns a span covers. */
function spanSize(span: { startCol: number; endCol: number }): number {
  return span.endCol - span.startCol + 1;
}

/** «توسيع / تقليص / نقل الوحدة …؟» — named for what the drag did. */
function resizeTitle(
  change: { unit: { unitCode: string }; from: { startCol: number; endCol: number }; to: { startCol: number; endCol: number } },
  en: boolean,
): string {
  const code = change.unit.unitCode;
  const grew = spanSize(change.to) - spanSize(change.from);
  if (grew > 0) return en ? `Extend unit ${code}?` : `توسيع الوحدة ${code}؟`;
  if (grew < 0) return en ? `Shrink unit ${code}?` : `تقليص الوحدة ${code}؟`;
  return en ? `Move unit ${code}?` : `نقل الوحدة ${code}؟`;
}

/** The columns `a` covers that `b` does not, left to right. */
function columnsBetween(
  a: { startCol: number; endCol: number },
  b: { startCol: number; endCol: number },
): number[] {
  const out: number[] = [];
  for (let col = a.startCol; col <= a.endCol; col += 1) {
    if (col < b.startCol || col > b.endCol) out.push(col);
  }
  return out;
}
