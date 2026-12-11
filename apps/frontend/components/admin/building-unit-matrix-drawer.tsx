'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import type { SetOwnerBillingInput, SetUnitFeeExemptionInput } from '@mechanization/shared-schemas';
import {
  Building2,
  ClipboardList,
  DoorClosed,
  Footprints,
  Loader2,
  MousePointerClick,
  Pencil,
  ShieldAlert,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import {
  getLabels,
  isStructuralUnitType,
  type UnitType,
  defaultUnitTypeFor,
  unitLevelsLabel,
  type CitizenResidence,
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
  houseGrowthQuestionOf,
  type DuplicateUnitCandidate,
  type HouseGrowthQuestion,
  endOccupancy,
  endVacancy,
  getBuilding,
  getBuildingDamage,
  linkOccupancyOwner,
  logApiError,
  recordDamage,
  recordOccupancy,
  setOwnerBilling,
  setUnitFeeExemption,
  updateUnit,
  type BuildingDetail,
  type DamageAssessmentRow,
  type UnitOccupant,
  type UnitWithOccupants,
} from '@/lib/api-client';
import { CENSUS_KEY_SCOPES, outcomeToast, replayWords, sendWithRetryKey, type WriteOutcome } from '@/lib/census-retry-keys';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Sheet } from '@/components/ui/sheet';
import { useToast } from '@/components/ui/toast';
import { cn } from '@/lib/utils';
import { MATRIX_UNIT_TYPES } from '@/components/citizen/unit-fields';
import { chosenType, figuresByType, unitTypeLabel, unitTypeOptions, useUnitTypes } from '@/lib/unit-types';
import { endTenancyMessage } from '@/components/admin/after-tenancy-question';
import { BuildingElevation } from '@/components/admin/property-illustrations';
import { UnitCorrectionDeleteButton } from '@/components/admin/unit-correction-delete-dialog';
import { useStaffRole, useStaffViewer } from '@/lib/use-staff-session';
import { DuplexMergeButton } from '@/components/admin/duplex-merge-dialog';
import {
  activeVacancy,
  lapsedVacancy,
  surveyStatusLabel,
  vacancyReport,
  BuildingSummaryBadges,
  CaseForm,
  cellBadge,
  effectiveUnitStatus,
  floorLabel,
  layoutBuilding,
  logVisitWithFollowUp,
  occupancyMessage,
  ownerLinkMessage,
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
import { OwnerBillingPanel } from './owner-billing-panel';
import { FeeExemptionPanel } from './fee-exemption-panel';
import { HouseGrowthPrompt, UnitLevelsPanel, upperFlatOf } from './unit-levels';
import { showsOwnerBilling } from '@/lib/owner-billing';
import { DamageForm } from './damage/damage-form';
import { DamageHistory } from './damage/damage-history';
import { DamageReadFailed } from './damage/damage-read-failed';
import { ReinspectNotice } from './damage/reinspect-notice';
import { damageInput, isUninhabitableNow } from '@/lib/damage-reading';
import { FEE_EXEMPTION_GRANT_ROLES, hasRole, VACANCY_CONFIRMER_ROLES } from '@/lib/staff-roles';
import { useFeatureShown } from '@/lib/tenant-features';

/**
 * One building's units, floor by floor, with the things an officer standing in
 * its stairwell actually does.
 *
 * The grid is the point. A list of units sorted by code tells you nothing you
 * could not get from a table; a floor-by-floor elevation tells you *where the
 * gaps are* — that the third floor is done and the fourth has never been
 * answered — which is the shape of the next visit. Floors run top-down, the way
 * the building stands, so the ground floor is where the eye expects it.
 *
 * Every cell is a real row whether or not anyone has been inside it (D1). A
 * «غير ممسوحة» flat is not an absence of data, it is a datum: nobody has been,
 * and somebody should go.
 *
 * The actions are here rather than on their own pages because each one is
 * something learned at the door and lost by the time a form is found: who
 * answered, why nobody did, that the flat is empty, that the ceiling is down.
 */

/** Which unit action is open, if any. `null` = just the matrix. */
type ActionKind = 'occupant' | 'case' | 'damage' | 'visit' | 'vacancy' | null;

export function BuildingUnitMatrixDrawer({
  open,
  onClose,
  tenant,
  token,
  buildingId,
  canWrite,
  onChanged,
  onEditBuilding,
  registerHref,
  citizenHref,
  focusUnitId = null,
  locale = 'ar',
}: {
  open: boolean;
  onClose: () => void;
  tenant: string;
  token: string;
  /** Null while the drawer is closing — nothing is fetched. */
  buildingId: string | null;
  /** AUDITOR and ACCOUNTANT read the matrix; they do not write to it. */
  canWrite: boolean;
  /** Fired after any write, so the ledger behind the drawer re-reads its rows. */
  onChanged?: () => void;
  /** Opens the building editor — the only route to a matrix for an empty shell. */
  onEditBuilding?: (building: BuildingDetail) => void;
  /**
   * Where «إضافة شخص إلى الوحدة» sends a person who is not on file yet — the
   * registration form, pointed at this unit, with نوع الملف preset.
   *
   * A URL the caller builds, rather than a router push from in here: this
   * drawer is opened from two different routes (the ledger and the map) whose
   * admin base paths it has no business reconstructing.
   */
  registerHref?: (
    buildingId: string,
    unitId: string,
    residence: CitizenResidence,
  ) => string;
  /**
   * Where an occupant's name goes — their own record.
   *
   * Built by the caller for the same reason `registerHref` is: three routes
   * open this drawer and none of their admin base paths are this component's
   * to reconstruct. Optional, and where it is absent the name renders as plain
   * text rather than a link that goes nowhere.
   *
   * The occupancy list is the one place in the census that names a person, and
   * it was a dead end: an officer reading «مستأجر: فلان» had to memorise the
   * name, leave the matrix, and search the citizens page for it.
   */
  citizenHref?: (citizenId: string) => string;
  /**
   * The flat to open on — the one a case is about, when the drawer is opened
   * from that case. Selected once the building has loaded, and scrolled to.
   */
  focusUnitId?: string | null;
  locale?: string;
}) {
  const en = locale === 'en';
  // D3-201: a follow-up case is Cases', the exemption and the owners' split of a bill are Fees'.
  const casesShown = useFeatureShown('cases');
  const feesShown = useFeatureShown('fees');
  const cadastreShown = useFeatureShown('cadastre');
  const { adminPath = '' } = useParams<{ adminPath?: string }>();
  const base = `/${tenant}/${locale}/${adminPath}`;
  const tVacancy = useTranslations('vacancyRenewal');
  const tReport = useTranslations('vacancyReport');
  const tOwnerBilling = useTranslations('ownerBilling');
  const tFeeExemption = useTranslations('feeExemption');
  const labels = getLabels(locale);
  const toast = useToast();
  /** The signed-in officer — lets the visit form recognise their own visit from earlier today. */
  const viewerId = useStaffViewer(tenant)?.id ?? null;

  const [building, setBuilding] = useState<BuildingDetail | null>(null);
  const [damage, setDamage] = useState<{
    current: DamageLevel | null;
    history: DamageAssessmentRow[];
  } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** The damage read failed: the building must not read as undamaged (ERR-02). */
  const [damageFailed, setDamageFailed] = useState(false);

  const [selectedUnitId, setSelectedUnitId] = useState<string | null>(null);
  const [action, setAction] = useState<ActionKind>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  /** SUPER_ADMIN deletes through «حذف تصحيحي…», which previews and audits. */
  const role = useStaffRole(tenant);
  // D-5 (D8c): a census writer outside these roles reports a vacancy; these confirm one. Same rule as the matrix.
  const confirmsVacancy = hasRole(VACANCY_CONFIRMER_ROLES, role);

  const load = useCallback(async () => {
    if (!buildingId) return;
    setLoading(true);
    setError(null);
    try {
      const [detail, condition] = await Promise.all([
        getBuilding(tenant, token, buildingId),
        // A failed damage read must not take the matrix down with it: the units
        // are the reason the drawer was opened, the condition log is context.
        // It is said, though, beside the history (ERR-02), never shown as «undamaged».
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
  }, [tenant, token, buildingId, en]);

  /** Reads the damage history alone, so a retry does not reload the matrix under an open form. */
  const retryDamage = useCallback(async () => {
    if (!buildingId) return;
    try {
      setDamage(await getBuildingDamage(tenant, token, buildingId));
      setDamageFailed(false);
    } catch (caught) {
      logApiError(caught);
    }
  }, [tenant, token, buildingId]);

  useEffect(() => {
    if (!open || !buildingId) {
      setBuilding(null);
      setDamage(null);
      setDamageFailed(false);
      setSelectedUnitId(null);
      setAction(null);
      setActionError(null);
      return;
    }
    void load();
  }, [open, buildingId, load]);

  const unitPanelRef = useRef<HTMLElement | null>(null);
  const focusedFor = useRef<string | null>(null);
  useEffect(() => {
    if (!open) {
      focusedFor.current = null;
      return;
    }
    if (!building || !focusUnitId || focusedFor.current === focusUnitId) return;
    if (!building.units.some((unit) => unit.id === focusUnitId)) return;
    focusedFor.current = focusUnitId;
    setSelectedUnitId(focusUnitId);
    // On a narrow drawer the unit's panel is what the next effect scrolls to; on a wide one, the cell.
    if (!window.matchMedia('(min-width: 1024px)').matches) return;
    window.setTimeout(() => {
      document.getElementById(`matrix-unit-${focusUnitId}`)?.scrollIntoView({ block: 'center' });
    }, 60);
  }, [open, building, focusUnitId]);
  useEffect(() => {
    if (!selectedUnitId) return;
    // Side by side on a wide drawer; stacked below the floors on a narrow one, where the panel would be off screen.
    if (window.matchMedia('(min-width: 1024px)').matches) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    unitPanelRef.current?.scrollIntoView({ block: 'start', behavior: reduced ? 'auto' : 'smooth' });
  }, [selectedUnitId]);

  /** Floors top-down, so the matrix stands the way the building does, with a
   *  row for every basement the register declares even when it is still empty —
   *  and for every floor a home's upper level reaches (0095), so a unit can be
   *  added beside it. Each row lists the units entering on it. */
  const floors = useMemo(
    () =>
      layoutBuilding(building?.units ?? [], building?.basementsCount).map(({ floor, blocks }) => ({
        floor,
        units: blocks.filter((block) => !block.continuation).map((block) => block.unit),
      })),
    [building],
  );

  const selectedUnit = useMemo(
    () => building?.units.find((unit) => unit.id === selectedUnitId) ?? null,
    [building, selectedUnitId],
  );

  /**
   * The spells running in the open unit **right now**.
   *
   * Deliberately not the same question the delete guard asks. That one tests
   * `occupants.length === 0` — every spell ever, ended ones included — because
   * `deleteUnit` refuses on a historical occupancy too: D2 keeps ended spells
   * precisely so the municipality outlives the card, and a cascade would erase
   * them. Narrowing it to live spells would show «حذف الوحدة» on a unit the
   * server will refuse to delete.
   *
   * «تأكيد الشغور» is the opposite: a flat whose last tenant moved out *is*
   * empty and may be marked so. Only somebody *living* there contradicts it —
   * a مستأجر or شاغل بتسامح — or a seasonal home, whose owners being away is
   * what the state means. An owner does not: refusing over the owner is what
   * taught inspectors to end an ownership just to record an empty flat. See
   * `vacancyBlocker`.
   */
  const vacancyBlocked = useMemo(
    () => (selectedUnit ? vacancyBlocker(selectedUnit, en, confirmsVacancy) : null),
    [selectedUnit, en, confirmsVacancy],
  );

  /** Which floor's «إضافة وحدة» row is open, and the type chosen in it. */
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
  /**
   * The units the server held out when «إضافة وحدة» hit its duplicate guard.
   *
   * Carries the floor and type it was asked about, not just the candidates:
   * the confirmation re-sends the *same* addition with the flag set, and the
   * add row it came from may already have been closed or moved to another
   * floor by the time the officer answers.
   */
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

  /*
    `busy` is React state, set asynchronously: a double-click or a stuck
    re-render could pass its stale read before either of the paths below
    commits (SUBMIT-02). Each write path below is guarded by its own ref,
    checked and set synchronously, mirroring the `busy` state it already sets.
  */
  const runRef = useRef(false);
  const addingRef = useRef(false);
  const endingVacancyRef = useRef(false);
  const closingSpellRef = useRef(false);
  const linkingOwnerRef = useRef(false);

  /** Every write funnels through here so the reload and the toast are never forgotten. */
  const run = useCallback(
    async (task: () => Promise<WriteOutcome>, failure: string) => {
      if (runRef.current) return;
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
    [load, onChanged, toast],
  );

  /**
   * Adds a flat to one floor of the matrix.
   *
   * The counterpart to the blueprint, which can only state a floor *range* and
   * a count per floor. Real buildings are not uniform — a ground floor with one
   * محل under three flats a storey, a fourth floor added since the survey — and
   * until now the only way to record the odd one out was to re-run a blueprint
   * wide enough to cover it, which tops every other floor up to the same count
   * and invents flats that do not exist.
   *
   * Only the type is asked. The floor comes from the row the button sits in,
   * and `unitCode` is the server's to derive — `floor × 100 + sequence`, under
   * an advisory lock so two officers filling one matrix cannot both claim the
   * same position.
   */
  const addOnFloor = async (floor: number, unitType: string, acknowledged = false, houseGrowth?: HouseGrowth) => {
    // `unitType` here is the select's value (see `addingType`); what is sent is what it stands for.
    const chosen = chosenType(unitType, addTypeOptions);
    if (!building || !chosen || addingRef.current) return;

    addingRef.current = true;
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
      onChanged?.();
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

      // A house on somebody's file is about to grow: ask before anything is written (D28).
      const question = houseGrowthQuestionOf(caught);
      if (question) {
        setGrowthQuestion({ floor, unitType, question });
        return;
      }

      /*
        The floor already has a unit of this type, and the server is holding it
        out rather than refusing outright.

        This whole branch is why `addOnFloor` no longer goes through `run`.
        `run` treats every rejection as final — it prints the server's message
        and stops — so the one refusal that is *a question* arrived here as a
        wall: «يوجد على هذا الطابق ٢ وحدات مسجَّلة من النوع نفسه… تأكَّد أن هذه
        وحدة مختلفة قبل المتابعة» told the officer exactly what to confirm and
        gave them nothing to confirm it with. A floor with four flats on it is
        ordinary, so the commonest legitimate addition in the building was the
        one this screen could not make.

        The picker has had the acknowledgement since D18; the drawer never got
        it, which is how the same guard became helpful in one place and a dead
        end in the other. The answer is allowed to be yes.
      */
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
      addingRef.current = false;
    }
  };

  /**
   * Removes a flat the matrix says exists and the street does not.
   *
   * The server refuses the moment anything has been recorded against the unit —
   * an occupancy current or past, a visit, a damage assessment, a citizen's
   * card naming it — and each refusal names its own remedy. Those messages are
   * surfaced verbatim by `run`, which is the point: «عليها كشف ضرر» tells the
   * officer something a generic failure would not, and the alternative to
   * deleting is different in each case.
   */
  const removeUnit = (unit: UnitWithOccupants) =>
    run(
      async () => {
        await deleteUnit(tenant, token, unit.id);
        setSelectedUnitId(null);
        return en ? `Unit ${unit.unitCode} removed` : `تم حذف الوحدة ${unit.unitCode}`;
      },
      en ? 'Could not remove the unit.' : 'تعذّر حذف الوحدة.',
    );

  /*
    «تأكيد الشغور» is a form under the unit now, like «كشف ضرر», so it goes
    through `run`: a refusal — «يسكنها مستأجر مسجَّل» is a thing to act on —
    lands in the error line under the form, which stays open.
  */
  const saveVacancy = (
    unit: UnitWithOccupants,
    input: { basis: VacancyBasis; observedAt?: string; notes: string },
  ) =>
    run(
      async () => {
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

  /*
    Lifting a vacancy is still a dialog (`EndVacancyDialog`), so it does not go
    through `run`: a refusal belongs in the dialog the officer is looking at,
    not a toast behind it, and this rethrows for the dialog to show.
  */
  const liftVacancy = async (
    unit: UnitWithOccupants,
    input: { reason: VacancyEndReason; endedAt?: string; notes: string },
  ) => {
    // No busy state at this level to race (the dialog keeps its own), but a
    // double submit still reached the server twice, so the ref alone guards it.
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
    /*
      «لم تعد شاغرة» leaves the flat occupied by somebody unrecorded, so the
      next step is to record them — the form opens rather than being looked for.
    */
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
    Ending a spell also changes the citizen's own file — an owner's claim is
    released, a tenant's card is kept as an ended tenancy — see
    `TenancyService.endOccupancy`, and the message says so, because that half
    happens inside a file the officer is not looking at.
  */
  const closeSpell = async (occupant: UnitOccupant, input: EndOccupancyAnswer) => {
    // Not through `run`: a refusal belongs in the dialog the officer is
    // looking at, so it is rethrown for `EndOccupancyDialog` to show.
    // No busy state at this level to race (the dialog keeps its own), but a
    // double submit still reached the server twice, so the ref alone guards it.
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
    // No busy state at this level to race (the dialog keeps its own), but a
    // double submit still reached the server twice, so the ref alone guards it.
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
        await updateUnit(tenant, token, unit.id, values);
        return en ? 'Seasonal details saved' : 'تم حفظ بيانات السكن الموسمي';
      },
      en ? 'Could not save the seasonal details.' : 'تعذّر حفظ بيانات السكن الموسمي.',
    );

  /** «عدد طوابق المسكن» — a flat or house on several levels (0095, D28). */
  const saveLevels = (unit: UnitWithOccupants, levels: number) =>
    run(
      async () => {
        await updateUnit(tenant, token, unit.id, { levels });
        return tLevels('field.saved', {
          unitCode: unit.unitCode,
          levels: unitLevelsLabel(levels, locale) ?? tLevels('field.one'),
        });
      },
      tLevels('field.failed'),
    );

  /** «معفاة من الرسوم» — granted or lifted by a SUPER_ADMIN (0077). */
  const saveFeeExemption = (unit: UnitWithOccupants, input: SetUnitFeeExemptionInput) =>
    run(
      async () => {
        await setUnitFeeExemption(tenant, token, unit.id, input);
        return input.reason ? tFeeExemption('granted') : tFeeExemption('lifted');
      },
      tFeeExemption('failed'),
    );

  /** «توزيع الرسم على المالكين» — the officer's choice for a co-owned flat (0075). */
  const saveOwnerBilling = (unit: UnitWithOccupants, input: SetOwnerBillingInput, kind: 'save' | 'withdraw') =>
    run(
      async () => {
        await setOwnerBilling(tenant, token, unit.id, input);
        return kind === 'withdraw' ? tOwnerBilling('withdrawn') : tOwnerBilling('saved');
      },
      tOwnerBilling('failed'),
    );

  return (
    <Sheet
      open={open}
      onClose={onClose}
      closeLabel={en ? 'Close' : 'إغلاق'}
      // Wide enough on a reviewer's screen for the floors and the chosen unit side by side.
      className="max-w-3xl lg:max-w-6xl"
      title={building ? building.code : en ? 'Building' : 'المبنى'}
      description={
        building
          ? [
              building.name,
              en ? `Parcel ${building.parcelNumber}` : `عقار ${building.parcelNumber}`,
              // A sector is Cadastre's (D3-201).
              cadastreShown ? building.zoneName : null,
            ]
              .filter(Boolean)
              .join(' — ')
          : undefined
      }
    >
      {loading ? (
        <div className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" aria-hidden />
          {en ? 'Loading…' : 'جاري التحميل…'}
        </div>
      ) : error ? (
        <div className="space-y-3 py-8 text-center">
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
          <Button variant="outline" size="sm" onClick={() => void load()}>
            {en ? 'Retry' : 'إعادة المحاولة'}
          </Button>
        </div>
      ) : building ? (
        <div className="space-y-5">
          {/* ── What the structure is ─────────────────────────────── */}
          <BuildingSummaryBadges
            building={building}
            locale={locale}
            damageLevel={damage?.current ?? null}
          />

          {canWrite ? (
            <div className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setSelectedUnitId(null);
                  setActionError(null);
                  setAction('damage');
                }}
              >
                <ShieldAlert className="size-4" aria-hidden />
                {en ? 'Assess the building' : 'كشف ضرر على المبنى'}
              </Button>
              {onEditBuilding ? (
                <Button variant="outline" size="sm" onClick={() => onEditBuilding(building)}>
                  <Pencil className="size-4" aria-hidden />
                  {/* Matches the page view's wording. The drawer's host decides
                      where this goes, so it does not promise info-only here —
                      it promises the building rather than its units, which is
                      what every current caller opens. */}
                  {en ? 'Edit building details' : 'تعديل معلومات المبنى'}
                </Button>
              ) : null}
            </div>
          ) : null}

          {/*
            Two columns on a wide drawer: the building — its drawing and its
            floors — and the chosen unit beside it, held in view while the
            floors scroll, so picking a flat never sends its details below
            the last floor. One column on a narrow screen, the unit after the
            floors, scrolled to when picked.
          */}
          <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] lg:items-start">
          <div className="min-w-0 space-y-3">
          {/* ── The matrix ────────────────────────────────────────── */}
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
              {canWrite && onEditBuilding ? (
                <Button size="sm" onClick={() => onEditBuilding(building)}>
                  {en ? 'Generate the matrix' : 'توليد المصفوفة'}
                </Button>
              ) : null}
            </div>
          ) : (
            <div className="space-y-2">
              {/*
                The building as it stands, above the floor lists it is drawn
                from — the same drawing «عقارات المواطن» and the matrix page show.
                Any unit in it can be pressed and opens that unit below.
              */}
              <section className="rounded-lg border bg-muted/40 p-3">
                <p className="mb-1 text-xs font-medium text-muted-foreground">
                  {en ? 'The building — press a unit to open it' : 'شكل المبنى — اضغط على وحدة لفتحها'}
                </p>
                <div className="h-52 sm:h-60 lg:h-72">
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
              {floors.map(({ floor, units }) => (
                <div key={floor} className="rounded-lg border">
                  <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5 border-b bg-muted/30 px-3 py-1.5">
                    <p className="text-xs font-semibold">{floorLabel(floor, en)}</p>
                    <div className="flex items-center gap-3">
                      <p className="text-xs text-muted-foreground">
                        {en ? `${units.length} units` : `${units.length} وحدة`}
                      </p>
                      {/*
                        Per floor, because the floor is the thing the officer is
                        looking at. The blueprint in the building editor can only
                        state a range and a count per floor, so recording a
                        ground-floor محل under three flats a storey meant running
                        a blueprint wide enough to cover it — which tops every
                        other floor up to the same count and invents flats.
                      */}
                      {canWrite && addingFloor !== floor ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            setAddingFloor(floor);
                            // What this structure is made of — and, below
                            // ground, what is actually down there rather than
                            // what the block is made of above it.
                            setAddingType(defaultUnitTypeFor(building.structureType, floor));
                            setActionError(null);
                          }}
                          // A real target, and a gutter in front of it. It was
                          // 11px text in 2px of padding sitting beside the unit
                          // count — on a tablet, one thumb covering both. The
                          // floor header is the only place a unit can be added
                          // from in this drawer, so a mis-tap here is the
                          // difference between recording a flat and reading a
                          // number.
                          className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-dashed px-2.5 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-50"
                        >
                          <UserPlus className="size-3.5 shrink-0" aria-hidden />
                          {en ? 'Add unit' : 'إضافة وحدة'}
                        </button>
                      ) : null}
                    </div>
                  </div>

                  {addingFloor === floor ? (
                    <div className="space-y-2 border-b bg-background px-3 py-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <Select value={addingType} onValueChange={setAddingType}>
                          <SelectTrigger className="h-8 min-w-0 flex-1 basis-full text-xs sm:basis-0">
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
                          onClick={() => void addOnFloor(floor, addingType)}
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
                          {en
                            ? 'The code is assigned from the floor.'
                            : 'يُشتق رمز الوحدة من الطابق.'}
                        </span>
                      </div>

                      {/*
                        The floor already has one of these — the moment of
                        noticing, and the answer is allowed to be yes.

                        `addUnit` takes the next free position on the floor, so
                        no database constraint could ever refuse a second محل
                        beside an existing محل. That is how one physical shop
                        came to be in the register twice, and the guard exists
                        to make somebody look. What it must not be is a wall:
                        four flats a floor is ordinary, and the names below are
                        the only thing that tells two identical-looking units
                        apart.
                      */}
                      {growthQuestion && growthQuestion.floor === floor ? (
                        <HouseGrowthPrompt
                          question={growthQuestion.question}
                          floor={growthQuestion.floor}
                          floorText={(level) => floorLabel(level, en)}
                          structureIsHouse={building?.structureType === 'INDEPENDENT_HOUSE'}
                          busy={busy}
                          locale={locale}
                          onAnswer={(growth) =>
                            void addOnFloor(growthQuestion.floor, growthQuestion.unitType, false, growth)
                          }
                          onCancel={() => {
                            setGrowthQuestion(null);
                            setAddingFloor(null);
                            setAddingType('');
                          }}
                        />
                      ) : null}

                      {duplicateUnits && duplicateUnits.floor === floor ? (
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
                                {/*
                                  The fact that actually settles it. A floor
                                  whose محل already has a named مستأجر is a
                                  floor where «إضافة وحدة» is almost certainly
                                  the wrong button, and no amount of code and
                                  area says that as directly as a name does.
                                */}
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
                                void addOnFloor(
                                  duplicateUnits.floor,
                                  duplicateUnits.unitType,
                                  true,
                                  duplicateUnits.houseGrowth,
                                )
                              }
                            >
                              {busy ? (
                                <Loader2 className="size-3.5 animate-spin" aria-hidden />
                              ) : null}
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
                  <ul className="grid grid-cols-1 gap-2 p-2 sm:grid-cols-2 lg:grid-cols-3">
                    {units.map((unit) => {
                      const badge = cellBadge(unit, labels, en);
                      const selected = unit.id === selectedUnitId;
                      return (
                        <li key={unit.id}>
                          <button
                            id={`matrix-unit-${unit.id}`}
                            type="button"
                            onClick={() => {
                              setSelectedUnitId(selected ? null : unit.id);
                              setAction(null);
                              setActionError(null);
                            }}
                            aria-pressed={selected}
                            className={cn(
                              'w-full rounded-md border bg-card p-2.5 text-start transition-colors duration-150 ease-out',
                              selected
                                ? 'border-primary bg-primary/5 ring-1 ring-primary'
                                : 'hover:border-primary/40 hover:bg-accent/40',
                            )}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-mono text-sm font-bold" dir="ltr">
                                {unit.unitCode}
                              </span>
                              <span className="text-xs text-muted-foreground">
                                {typeName(unit)}
                              </span>
                            </div>
                            <Badge variant={badge.variant} className="mt-1.5 max-w-full truncate">
                              {badge.short}
                            </Badge>
                            {badge.detail ? (
                              <span className="mt-1 block truncate text-xs text-muted-foreground">
                                {badge.detail}
                              </span>
                            ) : null}
                            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
                              {unit.postedNumber ? (
                                <span>
                                  {en ? 'Door: ' : 'الباب: '}
                                  <span dir="ltr">{unit.postedNumber}</span>
                                </span>
                              ) : null}
                              {/*
                                The count, not the status (D10). «٣ محاولات» is
                                the difference between assigning a door and
                                escalating it, and the status alone cannot say
                                it — three fruitless visits and one read the
                                same `VISITED_NO_ANSWER`.
                              */}
                              {unit.visitCount > 0 ? (
                                <span className="flex items-center gap-1">
                                  <Footprints className="size-3 shrink-0" aria-hidden />
                                  {en
                                    ? `${unit.visitCount} attempt${unit.visitCount === 1 ? '' : 's'}`
                                    : `${unit.visitCount} محاولة`}
                                </span>
                              ) : null}
                            </div>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </div>
          )}

          {building.units.length > 0 ? <UnitStateLegend locale={locale} /> : null}
          </div>

          {/*
            The chosen unit. Pinned beside the floors on a wide drawer, with
            its own scroll when its forms run longer than the screen.
          */}
          <aside
            ref={unitPanelRef}
            className="min-w-0 scroll-mt-4 space-y-3 lg:sticky lg:top-0 lg:max-h-[calc(100dvh-9rem)] lg:overflow-y-auto"
            aria-label={en ? 'The chosen unit' : 'الوحدة المختارة'}
          >
          {/* ── The selected unit, and what can be done with it ─ */}
          {selectedUnit ? (
            <section className="overflow-hidden rounded-lg border bg-card shadow-sm">
              <header className="flex items-start gap-3 border-b bg-muted/30 px-4 py-3">
                <div className="min-w-0 flex-1 space-y-1">
                  <h3 className="truncate font-mono text-lg font-bold" dir="ltr" title={`${building.code}-${selectedUnit.unitCode}`}>
                    {building.code}-{selectedUnit.unitCode}
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    {floorLabel(selectedUnit.floor, en)} · {typeName(selectedUnit)} ·{' '}
                    {surveyStatusLabel(selectedUnit, labels, en)}
                  </p>
                  <Badge variant={cellBadge(selectedUnit, labels, en).variant} className="max-w-full truncate">
                    {cellBadge(selectedUnit, labels, en).short}
                  </Badge>
                </div>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={en ? 'Close this unit' : 'إغلاق الوحدة'}
                  onClick={() => {
                    setSelectedUnitId(null);
                    setAction(null);
                    setActionError(null);
                  }}
                >
                  <X className="size-4" aria-hidden />
                </Button>
              </header>
              <div className="space-y-4 p-4">

              <ReinspectNotice history={damage?.history ?? []} target={{ unitId: selectedUnit.id }} />

              <OccupantList
                unit={selectedUnit}
                compact
                locale={locale}
                canWrite={canWrite}
                busy={busy}
                citizenHref={citizenHref}
                onEnd={closeSpell}
                onLinkOwner={linkOwner}
                session={token ? { tenant, token } : undefined}
                onOwnershipEnded={() => {
                  void load();
                  onChanged?.();
                }}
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

              {canWrite ? (
                <div className="flex flex-wrap gap-2">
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
                        A flat cannot be empty and lived in at the same time.

                        This was enabled over live occupancies and wrote «شاغرة»
                        straight across them — leaving a unit that says nobody is
                        there beside the rows naming who is, and quietly dropping
                        the owner's occupancy fee, because `isUnoccupied` exempts a
                        vacant flat. The server refuses that outright now, and a
                        seasonal home as well; the button says why rather than
                        letting an officer discover it from an error.

                        Hidden entirely once a vacancy of this year is standing: the
                        panel above carries it and the control that lifts it, and a
                        greyed-out «تأكيد الشغور» beside it would read as the action
                        being unavailable rather than already done. Except a report
                        before a role that confirms it (D8c): confirming it is what
                        is left to do.
                      */}
                      {activeVacancy(selectedUnit) &&
                      !lapsedVacancy(selectedUnit) &&
                      !(confirmsVacancy && vacancyReport(selectedUnit)) ? null : (
                        <Button
                          size="sm"
                          variant={action === 'vacancy' ? 'default' : 'outline'}
                          disabled={busy || vacancyBlocked !== null}
                          title={vacancyBlocked ?? undefined}
                          onClick={() => {
                            setActionError(null);
                            setAction(action === 'vacancy' ? null : 'vacancy');
                          }}
                        >
                          <DoorClosed className="size-4" aria-hidden />
                          {!confirmsVacancy
                            ? tReport('report')
                            : lapsedVacancy(selectedUnit)
                              ? tVacancy('renew')
                              : en
                                ? 'Confirm vacant'
                                : 'تأكيد الشغور'}
                        </Button>
                      )}
                      <Button
                        size="sm"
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

                  {/*
                    Offered only for a flat nothing has been recorded against.

                    The condition mirrors the server's refusals rather than
                    trusting them to arrive: a unit with an occupant — current
                    or historical — a visit, or a damage assessment is one whose
                    deletion would cascade that history away, and the server
                    says no. Hiding the button in the cases it would be refused
                    keeps «حذف الوحدة» meaning "this flat does not exist" rather
                    than "try and find out".

                    The remaining refusal, a citizen's card naming the unit, is
                    not visible from here — so it still arrives as a message,
                    and `run` surfaces it verbatim.
                  */}
                  {/* «دمج كدوبلكس» (D28): a flat and the one above it that are one home. */}
                  <DuplexMergeButton
                    tenant={tenant}
                    token={token}
                    unitId={selectedUnit.id}
                    hasUpper={building ? upperFlatOf(building.units, selectedUnit) !== null : false}
                    locale={locale}
                    disabled={busy}
                    onMerged={() => {
                      setAction(null);
                      void load();
                      onChanged?.();
                    }}
                  />
                  {role === 'SUPER_ADMIN' ? (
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
                        onChanged?.();
                      }}
                    />
                  ) : canWrite &&
                  selectedUnit.occupants.length === 0 &&
                  selectedUnit.visitCount === 0 ? (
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

              {action === 'occupant' ? (
                <AddPersonForm
                  tenant={tenant}
                  token={token}
                  busy={busy}
                  locale={locale}
                  newFileHref={
                    registerHref
                      ? (residence) => registerHref(building.id, selectedUnit.id, residence)
                      : undefined
                  }
                  vacancy={activeVacancy(selectedUnit)}
                  owners={unitOwners(selectedUnit)}
                  // See the matrix page's own call — the field opens only where
                  // the census has no area for this flat.
                  unitArea={selectedUnit.unitArea}
                  unitType={selectedUnit.unitType}
                  onSubmit={({ citizen, role, endsVacancy, ...rest }) =>
                    void run(
                      async () => {
                        const result = await recordOccupancy(tenant, token, {
                          unitId: selectedUnit.id,
                          citizenId: citizen.id,
                          role,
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
                        // No survey-status side effect any more: the door that
                        // did not open is a visit, and `VisitForm` records it
                        // with its attempt. See `FOLLOW_UP_CASE`.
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
                      () =>
                        logVisitWithFollowUp(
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
                        ),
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
                  mode={
                    !confirmsVacancy
                      ? 'report'
                      : vacancyReport(selectedUnit) && !lapsedVacancy(selectedUnit)
                        ? 'approve'
                        : 'confirm'
                  }
                  report={confirmsVacancy && !lapsedVacancy(selectedUnit) ? vacancyReport(selectedUnit) : null}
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
              </div>
            </section>
          ) : action === 'damage' && canWrite ? null : building.units.length > 0 ? (
            <div className="rounded-lg border bg-muted/30 p-4">
              <p className="flex items-center gap-2 text-sm font-semibold">
                <MousePointerClick className="size-4 text-primary" aria-hidden />
                {en ? 'Choose a unit' : 'اختر وحدة'}
              </p>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                {en
                  ? 'Press a unit in the drawing or in the floors to see who is in it and what can be recorded for it.'
                  : 'اضغط على وحدة في الشكل أو في قائمة الطوابق لترى من فيها وما يمكن تسجيله لها.'}
              </p>
            </div>
          ) : null}

          {/* Building-level assessment, when no unit is selected. */}
          {!selectedUnit && action === 'damage' && canWrite ? (
            <div className="space-y-3 rounded-lg border border-primary/40 bg-primary/[0.03] p-3">
              <DamageForm
                busy={busy}
                locale={locale}
                target={{ kind: 'building', code: building.code }}
                onSubmit={(values) =>
                  void run(
                    async () => {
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

          </aside>
          </div>

          {/* ── The damage history panel (P4-T2) ──────────────────── */}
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
    </Sheet>
  );
}

