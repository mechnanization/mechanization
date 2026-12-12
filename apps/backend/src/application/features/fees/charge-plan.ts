import {
  chargedUnitStates,
  feeUnitState,
  matchBracket,
  payerRoleOfCard,
  roofWeight,
  unitLevels,
  unitPayer,
  type FeeAssessmentLine,
  type FeeBasis,
  type FeeBearer,
  type FeeMatrixBracket,
  type FeePayerRole,
  type FeeUnassessableReason,
  type LevelFactors,
} from '@mechanization/shared-schemas';
import {
  billableUnits,
  isUnsurveyed,
  parcelOf,
  type BillablePropertyEntry,
  type BillableUnit,
} from '../../../domain/entities/billable-unit';
import { unassessableUnit, type UnassessableUnit } from './tiered-area';
import { inPlace, type Place } from './place-targets';
import { couldBeTypeOf, isUnitTypeId, NO_UNIT_TYPES, unitHasType, type UnitTypeTargets } from './unit-type-targets';

/**
 * The charge planner (BF-11; docs/billing-charges-plan.md §2–§4, decisions D13,
 * D14, D16 of open-decisions §32): the holdings of everyone a notice reaches,
 * the notice, and what is already charged in its period → **unit charges**, one
 * per unit and liable person, each with its part and amount.
 *
 * Pure: no I/O, no clock. The rules are `assessCitizen`'s wherever they stay,
 * in its order, and the planner differs from it only where a decision says so:
 *
 *  1. **Exclusions first**, each unit counted once across the run: «معفاة من
 *     الرسوم», under review (the occupancy fee only, with vacancy relief nobody
 *     proved, BF-2A), «غير صالحة للسكن», a state the notice does not charge.
 *  2. **Who pays** is the payer table (BF-20): a card bears a unit when its
 *     holder's role is the payer of the unit's state.
 *  3. **Co-owners pay parts under every basis**, TIERED_AREA included (D16,
 *     reversing D5 of 2026-10-23's one shared bill). The unit's amount is priced
 *     once and split by largest remainder, so the parts add up to the whole to
 *     the pound (finding 14).
 *  4. **A unit reaches a person once**, whatever cards bring it (finding 7).
 *  5. **Once per period** (D6, D14): a unit the caller says is already charged
 *     for this fee type and period (`alreadyCharged`, by unit key) is charged to
 *     nobody, whoever holds it now. And a unit whose parts in this run come to
 *     more than the whole — two people each the full payer — is held and
 *     counted, never charged twice.
 *  6. **FLAT** is a person's charge (`unitKey` null), as today
 *     (`flatCategoryCharge`'s let-offs); BF-21 makes the aimed FLAT exact.
 *  7. **Land and tents** follow the notice's categories, as `unitMatches` does.
 *  8. **The same refusals as today**, naming the unit: an unsurveyed building
 *     (`UNSURVEYED`), no area (`NO_AREA`, 0 included, BF-61), no bracket
 *     (`NO_BRACKET`), أسهم missing (`SHARES_MISSING`), no roof factor
 *     (`NO_LEVEL_FACTOR`). A refused person gets no charge; the others' parts of
 *     a unit they share are charged as they are, never enlarged to cover theirs.
 *
 * A unit is keyed `unit:<census id>`, else `line:<card line id>`, else
 * `card:<card id>` (S6). A unit whose caller read no id at all is keyed to its
 * holder (`holder:<citizen>:<n>`): it is charged, and never matched with
 * another person's.
 */

/** What makes a notice price a unit: the fields of a notice the planner reads. */
export interface ChargePlanNotice {
  amount: number;
  basis: FeeBasis;
  /** Absent is `OCCUPANT` (`FEE_BEARER`). */
  bearer?: FeeBearer;
  /** The حالة الوحدة values charged (0100); absent is the bearer's own. */
  unitStates?: readonly string[];
  targetCategory?: string;
  /**
   * The categories and, since BF-24, the unit types by id (a uuid, never a `FEE_TARGET_CATEGORY` value) the notice aims at:
   * a unit is charged when any one names it. `unitTypes` says what a type id means.
   */
  targetCategories?: readonly string[];
  unitTypes?: UnitTypeTargets;
  /**
   * The units one person is charged for, chosen one by one (BF-25; `unitChosen`): of what a holder has, these and no
   * others, narrowed further by the categories and types above. Only a notice to one citizen carries it.
   */
  unitIds?: readonly string[];
  /**
   * The place a notice is aimed at (BF-26; `place-targets.ts`): the parcels of its sectors and its pasted list, which the
   * caller read. A unit is charged only when its parcel is in it, on top of the categories, types and states, which it
   * intersects. Absent is everywhere.
   */
  places?: Place;
  /** «معامل السقوف» (0095), read under PER_UNIT; absent is an empty table. */
  levelFactors?: LevelFactors;
  /** The bracket table, under TIERED_AREA. */
  matrixBrackets?: readonly FeeMatrixBracket[];
}

export interface ChargeHolder {
  citizenId: string;
  /** Their latest registration's current cards, occupancies attached (`holdingsOf`). */
  entries: readonly BillablePropertyEntry[];
}

export interface ChargePlanInput {
  notice: ChargePlanNotice;
  holders: readonly ChargeHolder[];
  /** Unit keys already charged for this fee type and period, by any notice (D6, D14). */
  alreadyCharged?: ReadonlySet<string>;
  /** People already charged a person-level (FLAT) charge for this fee type and period (BF-12). */
  alreadyChargedPeople?: ReadonlySet<string>;
}

/** One charge: a unit (or nobody's unit, under FLAT), the person liable, their part and its amount. */
export interface PlannedCharge {
  /** Null for a person-level charge (FLAT). */
  unitKey: string | null;
  unitId: string | null;
  /** The card and card line the unit was read from, when it has them (`fee_charges`, SET NULL). */
  propertyEntryId?: string | null;
  buildingUnitId?: string | null;
  liableCitizenId: string;
  /** Their part of the unit (D16); 1/1 when they bear it alone. */
  part: { numerator: number; denominator: number };
  /** The part's amount, whole pounds, after the largest-remainder split. */
  amount: number;
  /** The unit's whole amount before the split (the FLAT amount for a person-level charge). */
  unitAmount: number;
  /** What the charge was raised on; null for a person-level charge. */
  line: FeeAssessmentLine | null;
  /** A FLAT charge aimed at a type (BF-21): the units in scope that made the person liable. */
  units?: FeeAssessmentLine[];
  /**
   * Why the unit is this person's (BF-33): the role their card gives them on it, and the unit's state as the payer
   * table reads it (`feeUnitState`). Absent on a person-level charge, which has no unit.
   */
  role?: FeePayerRole;
  state?: string;
}

interface PlannedRefusal {
  citizenId: string;
  code: FeeUnassessableReason;
  unit?: UnassessableUnit;
}

/** A unit held because its claims disagree: parts above the whole, or copies priced differently. */
interface PlannedConflict {
  unitKey: string;
  unitId: string | null;
  unitCode: string | null;
  propertyNumber: string | null;
  citizenIds: string[];
  /** Under TIERED_AREA, the brackets its copies fell in; empty under every other basis. */
  bracketCodes: string[];
}

/** Units left uncharged, each counted once across the run however many people hold it. */
export interface ChargePlanCounts {
  exempt: number;
  uninhabitable: number;
  underReview: number;
  outOfScope: number;
  /** Units nobody in the run bears under the payer table. */
  notBorne: number;
  /** Co-owned units this person's part of which is 0: the responsible owner pays. */
  coOwnerPaid: number;
  alreadyCharged: number;
  /** TIERED_AREA units whose type no bracket names (D11). */
  outsideTable: number;
  /** Units whose parts in this run come to more than the whole, or whose copies disagree on the amount: held. */
  conflicting: number;
  /** Units of a kind or type the notice does not tick (BF-33). */
  notTicked: number;
  /** Units nobody typed that may be a type the notice names: read as their base's, so left out (BF-33). */
  unconfirmedType: number;
  /** Units outside the place the notice is aimed at (BF-26). */
  outsidePlace: number;
  /** Units of one person the notice to him did not choose (BF-25). */
  notChosen: number;
}

/**
 * A unit the notice leaves uncharged, for one reason, named once however many people hold it (BF-33): what the preview
 * lists under «ما لا يُحتسب». The same unit can be left out for two reasons (a tenant's card of a unit its owner pays),
 * and is then in two lists, once in each. A person-level FLAT charge already made this period has no unit: its fields
 * are null and its key is the person's.
 */
interface PlannedLeftOut {
  reason: keyof ChargePlanCounts;
  unitKey: string;
  unitId: string | null;
  unitCode: string | null;
  propertyNumber: string | null;
  unitType: string | null;
  propertyType: string | null;
  area: number | null;
  /** The unit's state as the payer table reads it (`feeUnitState`). */
  state: string | null;
  /** The people who hold it and were left out for this reason. */
  citizenIds: string[];
}

export interface ChargePlan {
  charges: PlannedCharge[];
  /** Every unit left uncharged, by reason, each once: the lists behind `counts` (BF-33). */
  leftOut: PlannedLeftOut[];
  refusals: PlannedRefusal[];
  counts: ChargePlanCounts;
  /**
   * The same reasons by person, each of their units once: what their own bill
   * says it left out (`billsFromCharges`). A unit counted for several people is
   * on each one's notes and once in `counts`.
   */
  people: Map<string, PersonNotes>;
  /** Units out of the notice's states (0100), by state, each unit once. */
  outOfScopeByState: Record<string, number>;
  /**
   * TIERED_AREA units no bracket names (D11), by unit type, each unit once. A type of the municipality's own is its own
   * row (`unitTypeId`): a restaurant outside the table beside the shops the table prices (per-type brackets).
   */
  outsideTableByType: Array<{ unitType: string | null; unitTypeId: string | null; count: number }>;
  conflicts: PlannedConflict[];
  /** The unit keys `alreadyCharged` kept off this run, for the preview's «محتسبة في إشعار آخر» (BF-29). */
  alreadyChargedKeys: string[];
}

export type PersonNotes = Record<keyof ChargePlanCounts, number>;

const PROPERTY_TYPE_CATEGORIES = new Set(['BUILDING', 'HOUSE', 'LAND', 'TENT']);

function categoriesOf(notice: Pick<ChargePlanNotice, 'targetCategory' | 'targetCategories'>): readonly string[] | undefined {
  return notice.targetCategories ?? (notice.targetCategory ? [notice.targetCategory] : undefined);
}

/** The ids a unit can be chosen by (BF-25): its census unit's, its card line's, and a card with neither's own. */
function unitIdsOf(unit: BillableUnit): string[] {
  const ids = [unit.unitId, unit.buildingUnitId];
  if (!unit.unitId && !unit.buildingUnitId) ids.push(unit.propertyEntryId);
  return ids.filter((id): id is string => Boolean(id)).map((id) => id.toLowerCase());
}

/** Whether a unit is among those a notice to one person chose (BF-25); every unit when it chose none. */
export function unitChosen(unit: BillableUnit, unitIds: readonly string[] | undefined): boolean {
  if (!unitIds?.length) return true;
  const own = unitIdsOf(unit);
  return unitIds.some((id) => own.includes(id.toLowerCase()));
}

/** The ids of every unit a person holds that a notice to them could choose (BF-25): what `unitIds` is checked against. */
export function chooseableUnitIds(units: readonly BillableUnit[]): Set<string> {
  return new Set(units.flatMap(unitIdsOf));
}

/**
 * Why a unit the notice does not aim at is left out, or null when it does (BF-33). The place comes first, then the units a
 * person chose, then the kinds and types; a unit nobody typed that a ticked custom type might describe is its own reason.
 */
function untargeted(
  unit: BillableUnit,
  notice: Pick<ChargePlanNotice, 'places' | 'unitIds' | 'unitTypes'>,
  categories: readonly string[] | undefined,
): 'outsidePlace' | 'notChosen' | 'unconfirmedType' | 'notTicked' | null {
  if (!inPlace(notice.places, unit.parcelNumber)) return 'outsidePlace';
  if (!unitChosen(unit, notice.unitIds)) return 'notChosen';
  if (unitMatches(unit, categories, notice.unitTypes)) return null;
  return couldBeTypeOf(unit, categories, notice.unitTypes ?? NO_UNIT_TYPES) ? 'unconfirmedType' : 'notTicked';
}

/** `assessCitizen`'s `unitMatches`: a category names a نوع العقار or a نوع الوحدة. */
function unitMatches(unit: BillableUnit, categories: readonly string[] | undefined, types: UnitTypeTargets = NO_UNIT_TYPES): boolean {
  if (!categories) return true;
  return categories.some((category) =>
    isUnitTypeId(category)
      ? // A «نوع الوحدة» by id (BF-24): units of exactly that type, a unit with none being its base's system type.
        unitHasType(unit, category, types)
      : PROPERTY_TYPE_CATEGORIES.has(category)
        ? unit.propertyType === category
        : unit.unitType === category,
  );
}

/** `assessCitizen`'s `unsurveyedCanMatter`: only a notice an unsurveyed building could hold units of. */
function unsurveyedCanMatter(categories: readonly string[] | undefined): boolean {
  if (!categories) return true;
  return categories.some((category) =>
    // A type by id could name any unit a building holds, so an unsurveyed one can matter (BF-24).
    isUnitTypeId(category) ? true : PROPERTY_TYPE_CATEGORIES.has(category) ? category === 'BUILDING' : category !== 'INDEPENDENT_HOUSE',
  );
}

/** The unit's key (S6), or its holder's when the caller read no id. */
function keyOf(unit: BillableUnit, citizenId: string, index: number): string {
  if (unit.unitId) return `unit:${unit.unitId}`;
  if (unit.buildingUnitId) return `line:${unit.buildingUnitId}`;
  if (unit.propertyEntryId) return `card:${unit.propertyEntryId}`;
  return `holder:${citizenId}:${index}`;
}

/** This person's part of the unit: an owner's share of a co-owned flat, else the whole. */
function partOf(unit: BillableUnit): { numerator: number; denominator: number } {
  if (unit.occupancyType === 'OWNER' && unit.ownerShare) {
    return { numerator: unit.ownerShare.numerator, denominator: unit.ownerShare.denominator };
  }
  return { numerator: 1, denominator: 1 };
}

/** A priced unit one person bears, before the run splits it among everyone who does. */
interface Claim {
  key: string;
  citizenId: string;
  unit: BillableUnit;
  unitAmount: number;
  part: { numerator: number; denominator: number };
  line: FeeAssessmentLine;
}

type Priced = { kind: 'priced'; claims: Claim[] } | { kind: 'refused'; refusal: PlannedRefusal };

export function planCharges(input: ChargePlanInput): ChargePlan {
  const { notice } = input;
  const alreadyCharged = input.alreadyCharged ?? new Set<string>();
  const alreadyChargedPeople = input.alreadyChargedPeople ?? new Set<string>();
  const categories = categoriesOf(notice);
  const bearer = notice.bearer ?? 'OCCUPANT';
  const states = chargedUnitStates({ bearer, unitStates: notice.unitStates });

  const seen = emptyNotes();
  const people = new Map<string, Record<keyof ChargePlanCounts, Set<string>>>();
  const stateOf = new Map<string, string>();
  const typeOf = new Map<string, { unitType: string | null; unitTypeId: string | null }>();
  /** One unit left uncharged for one reason: counted once across the run, and on its holder's own notes. */
  const leftOut = new Map<string, PlannedLeftOut>();
  const note = (reason: keyof ChargePlanCounts, key: string, citizenId: string, unit?: BillableUnit) => {
    seen[reason].add(key);
    const listed = leftOut.get(`${reason}|${key}`);
    if (listed) {
      if (!listed.citizenIds.includes(citizenId)) listed.citizenIds.push(citizenId);
    } else {
      leftOut.set(`${reason}|${key}`, {
        reason,
        unitKey: key,
        unitId: unit?.unitId ?? null,
        unitCode: unit?.unitCode ?? null,
        propertyNumber: unit?.propertyNumber ?? null,
        unitType: unit?.unitType ?? null,
        propertyType: unit?.propertyType ?? null,
        area: unit?.unitArea ?? null,
        state: unit ? feeUnitState(unit) : null,
        citizenIds: [citizenId],
      });
    }
    let mine = people.get(citizenId);
    if (!mine) {
      mine = emptyNotes();
      people.set(citizenId, mine);
    }
    mine[reason].add(key);
  };
  const charges: PlannedCharge[] = [];
  const refusals: PlannedRefusal[] = [];
  const conflicts: PlannedConflict[] = [];
  const borne = new Set<string>();
  const holders = uniqueHolders(input.holders);

  if (notice.basis === 'FLAT') {
    const amount = Math.round(notice.amount);
    for (const holder of holders) {
      let units: FeeAssessmentLine[] | undefined;
      if (categories || notice.unitIds?.length || notice.places) {
        // BF-21: aimed at a type, a person is liable once if they bear one unit in scope by the payer table.
        const reading = flatBearing(holder.entries, { ...notice, bearer }, holder.citizenId);
        for (const left of reading.letOff) {
          if (left.reason === 'outOfScope') stateOf.set(left.key, feeUnitState(left.unit));
          note(left.reason, left.key, holder.citizenId, left.unit);
        }
        if (reading.bearing.length === 0) continue;
        units = reading.bearing.map((unit) => lineOf(unit, notice.basis));
      }
      if (alreadyChargedPeople.has(holder.citizenId)) {
        note('alreadyCharged', `holder:${holder.citizenId}`, holder.citizenId);
        continue;
      }
      charges.push({
        unitKey: null,
        unitId: null,
        liableCitizenId: holder.citizenId,
        part: { numerator: 1, denominator: 1 },
        amount,
        unitAmount: amount,
        line: null,
        ...(units ? { units } : {}),
      });
    }
    return finish();
  }

  const claims: Claim[] = [];
  for (const holder of holders) {
    const priced = priceHolder(holder);
    if (priced.kind === 'refused') refusals.push(priced.refusal);
    else claims.push(...priced.claims);
  }

  // Every claim on one unit, across people: priced once, split by part.
  const byKey = new Map<string, Claim[]>();
  for (const claim of claims) byKey.set(claim.key, [...(byKey.get(claim.key) ?? []), claim]);
  for (const [key, list] of byKey) {
    const amounts = new Set(list.map((claim) => claim.unitAmount));
    const partSum = list.reduce((sum, claim) => sum + claim.part.numerator / claim.part.denominator, 0);
    if (amounts.size > 1 || partSum > 1 + 1e-9) {
      for (const claim of list) note('conflicting', key, claim.citizenId, claim.unit);
      const first = list[0]!.unit;
      conflicts.push({
        unitKey: key,
        unitId: first.unitId ?? null,
        unitCode: first.unitCode ?? null,
        propertyNumber: first.propertyNumber,
        citizenIds: [...new Set(list.map((claim) => claim.citizenId))].sort(),
        bracketCodes: [...new Set(list.flatMap((claim) => (claim.line.bracketCode ? [claim.line.bracketCode] : [])))].sort(),
      });
      continue;
    }
    charges.push(...splitByLargestRemainder(list));
  }
  return finish();

  function finish(): ChargePlan {
    const byState: Record<string, number> = {};
    for (const key of seen.outOfScope) {
      const state = stateOf.get(key);
      if (state) byState[state] = (byState[state] ?? 0) + 1;
    }
    const byType = new Map<string, { unitType: string | null; unitTypeId: string | null; count: number }>();
    for (const key of seen.outsideTable) {
      const type = typeOf.get(key) ?? { unitType: null, unitTypeId: null };
      const row = byType.get(`${type.unitType ?? ''}|${type.unitTypeId ?? ''}`) ?? { ...type, count: 0 };
      row.count += 1;
      byType.set(`${type.unitType ?? ''}|${type.unitTypeId ?? ''}`, row);
    }
    return {
      charges,
      leftOut: [...leftOut.values()],
      refusals,
      counts: countsOf(seen, borne),
      people: new Map([...people].map(([citizenId, mine]) => [citizenId, countsOf(mine, new Set())])),
      outOfScopeByState: byState,
      outsideTableByType: [...byType.values()],
      conflicts,
      alreadyChargedKeys: [...seen.alreadyCharged],
    };
  }

  /** One person's units, filtered, deduplicated and priced; or the refusal that stops their charges. */
  function priceHolder(holder: ChargeHolder): Priced {
    const refuse = (code: FeeUnassessableReason, unit?: BillableUnit): Priced => ({
      kind: 'refused',
      refusal: { citizenId: holder.citizenId, code, ...(unit ? { unit: unassessableUnit(unit) } : {}) },
    });

    // An unsurveyed building outside the place a notice is aimed at is nothing to it (BF-26).
    const unsurveyed = unsurveyedCanMatter(categories)
      ? holder.entries.find((entry) => isUnsurveyed(entry) && inPlace(notice.places, parcelOf(entry)))
      : undefined;
    if (unsurveyed) {
      return {
        kind: 'refused',
        refusal: {
          citizenId: holder.citizenId,
          code: 'UNSURVEYED',
          unit: { unitCode: null, propertyNumber: unsurveyed.propertyNumber, unitType: null, unitArea: null, levels: 1 },
        },
      };
    }

    const owed: Array<{ key: string; unit: BillableUnit }> = [];
    const mine = new Set<string>();
    let index = 0;
    for (const unit of holder.entries.flatMap(billableUnits)) {
      const key = keyOf(unit, holder.citizenId, index++);
      const aimedAt = untargeted(unit, notice, categories);
      if (aimedAt) {
        note(aimedAt, key, holder.citizenId, unit);
        continue;
      }
      if (unit.exempt) {
        note('exempt', key, holder.citizenId, unit);
        continue;
      }
      const reliefHeld = Boolean(unit.reliefUnproven) && !states.includes(feeUnitState(unit));
      if (bearer === 'OCCUPANT' && (unit.underReview || reliefHeld)) {
        note('underReview', key, holder.citizenId, unit);
        continue;
      }
      if (unit.uninhabitable) {
        note('uninhabitable', key, holder.citizenId, unit);
        continue;
      }
      if (!states.includes(feeUnitState(unit))) {
        stateOf.set(key, feeUnitState(unit));
        note('outOfScope', key, holder.citizenId, unit);
        continue;
      }
      if (unitPayer(feeUnitState(unit), bearer) !== payerRoleOfCard(unit.occupancyType)) {
        note('notBorne', key, holder.citizenId, unit);
        continue;
      }
      // Finding 7: the same unit on two of this person's cards is one charge.
      if (mine.has(key)) continue;
      mine.add(key);
      borne.add(key);
      if (alreadyCharged.has(key)) {
        note('alreadyCharged', key, holder.citizenId, unit);
        continue;
      }
      owed.push({ key, unit });
    }

    const undecidable = owed.find(({ unit }) => unit.occupancyType === 'OWNER' && unit.ownerShareUndecidable);
    if (undecidable) return refuse('SHARES_MISSING', undecidable.unit);

    const priced: Claim[] = [];
    for (const { key, unit } of owed) {
      const part = partOf(unit);
      if (part.numerator === 0) {
        note('coOwnerPaid', key, holder.citizenId, unit);
        continue;
      }
      const line = lineOf(unit, notice.basis);

      let unitAmount: number;
      if (notice.basis === 'PER_UNIT') {
        const roofs = roofWeight(unit, notice.levelFactors ?? {});
        if (roofs === null) return refuse('NO_LEVEL_FACTOR', unit);
        unitAmount = Math.round(notice.amount * roofs);
        if (roofs !== 1) line.levelFactor = roofs;
      } else if (notice.basis === 'PER_AREA') {
        if (!(unit.unitArea !== null && unit.unitArea > 0)) return refuse('NO_AREA', unit);
        unitAmount = Math.round(notice.amount * unit.unitArea);
      } else {
        if (!notice.matrixBrackets) {
          throw new Error('planCharges: a TIERED_AREA notice reached the planner without its bracket table');
        }
        const match = matchBracket(unit, notice.matrixBrackets, notice.unitTypes);
        if (match.kind === 'miss') {
          if (match.reason === 'NOT_IN_TABLE') {
            typeOf.set(key, { unitType: unit.unitType, unitTypeId: unit.unitTypeId?.toLowerCase() ?? null });
            note('outsideTable', key, holder.citizenId, unit);
            continue;
          }
          return refuse(match.reason === 'NO_AREA' ? 'NO_AREA' : 'NO_BRACKET', unit);
        }
        unitAmount = match.bracket.amount;
        line.bracketCode = match.bracket.code;
        line.bracketLabel = match.bracket.labelAr;
      }
      priced.push({ key, citizenId: holder.citizenId, unit, unitAmount, part, line });
    }
    return { kind: 'priced', claims: priced };
  }
}

/** What a charge was raised on, as the bill's line shows it. */
function lineOf(unit: BillableUnit, basis: FeeBasis): FeeAssessmentLine {
  return {
    propertyNumber: unit.propertyNumber,
    propertyType: unit.propertyType,
    unitType: unit.unitType,
    unitArea: basis === 'PER_UNIT' ? null : unit.unitArea,
    ...(unit.unitCode ? { unitCode: unit.unitCode } : {}),
    ...(unit.occupancyType === 'OWNER' && unit.ownerShare
      ? {
          ownerShare: {
            mode: unit.ownerShare.mode as 'EQUAL' | 'BY_SHARES' | 'RESPONSIBLE_OWNER',
            numerator: unit.ownerShare.numerator,
            denominator: unit.ownerShare.denominator,
          },
        }
      : {}),
    ...(unitLevels(unit) > 1 ? { levels: unitLevels(unit) } : {}),
    ...(unit.unitId ? { unitId: unit.unitId } : {}),
  };
}

/** Why a unit in a FLAT notice's scope does not make its holder liable. */
type FlatLetOff =
  | 'exempt'
  | 'uninhabitable'
  | 'underReview'
  | 'outOfScope'
  | 'notBorne'
  | 'coOwnerPaid'
  | 'outsidePlace'
  | 'notChosen'
  | 'unconfirmedType'
  | 'notTicked';

/**
 * A FLAT notice aimed at a type, a property kind or a payer (BF-21, D5 of
 * 2026-12-01): a person owes it once if they **bear at least one unit in
 * scope** by the payer table (BF-20), else nothing. The rule `planCharges` and
 * «فواتير تأثّرت بتصحيحات» (`flatCategoryCharge`) both read.
 *
 * A unit in scope bears when it matches the notice's categories, is not
 * «معفاة من الرسوم» nor «غير صالحة للسكن», its state is one the notice charges,
 * this card's role is the payer of that state under the bearer, and this owner's
 * part is above 0 (another co-owner, the responsible one, pays). Co-owners each
 * owe it once (the decision of 2026-10-08). A flat amount is a person's charge,
 * so a records-disagree review does not hold it (as before); vacancy relief
 * nobody proved for the year is held under an occupancy fee, as the rated
 * planner holds it (BF-2A).
 */
export function flatBearing(
  entries: readonly BillablePropertyEntry[],
  notice: {
    targetCategory?: string;
    targetCategories?: readonly string[];
    unitTypes?: UnitTypeTargets;
    /** The units one person is charged for (BF-25). */
    unitIds?: readonly string[];
    /** The place the notice is aimed at (BF-26). */
    places?: Place;
    bearer?: FeeBearer;
    unitStates?: readonly string[];
  },
  citizenId = '',
): { bearing: BillableUnit[]; letOff: Array<{ reason: FlatLetOff; key: string; unit: BillableUnit }> } {
  const categories = categoriesOf(notice);
  const bearer = notice.bearer ?? 'OCCUPANT';
  const states = chargedUnitStates({ bearer, unitStates: notice.unitStates });
  const bearing: BillableUnit[] = [];
  const letOff: Array<{ reason: FlatLetOff; key: string; unit: BillableUnit }> = [];
  const seenKeys = new Set<string>();
  let index = 0;
  for (const unit of entries.flatMap(billableUnits)) {
    const key = keyOf(unit, citizenId, index++);
    if (seenKeys.has(key)) continue;
    const aimedAt = untargeted(unit, notice, categories);
    if (aimedAt) {
      seenKeys.add(key);
      letOff.push({ reason: aimedAt, key, unit });
      continue;
    }
    seenKeys.add(key);
    const state = feeUnitState(unit);
    const reason: FlatLetOff | null = unit.exempt
      ? 'exempt'
      : unit.uninhabitable
        ? 'uninhabitable'
        : bearer === 'OCCUPANT' && unit.reliefUnproven && !states.includes(state)
          ? 'underReview'
          : !states.includes(state)
            ? 'outOfScope'
            : unitPayer(state, bearer) !== payerRoleOfCard(unit.occupancyType)
              ? 'notBorne'
              : partOf(unit).numerator === 0
                ? 'coOwnerPaid'
                : null;
    if (reason) letOff.push({ reason, key, unit });
    else bearing.push(unit);
  }
  return { bearing, letOff };
}

/**
 * A unit's claims split by largest remainder (D16, finding 14): each part is
 * floored to the pound, and the pounds that make the total up — the whole times
 * the sum of the parts present, rounded — go one by one to the largest
 * remainders, ties to the smaller citizen id.
 */
function splitByLargestRemainder(claims: readonly Claim[]): PlannedCharge[] {
  const whole = claims[0]!.unitAmount;
  const shares = claims.map((claim) => {
    const exact = whole * claim.part.numerator;
    const floor = Math.floor(exact / claim.part.denominator);
    return { claim, floor, remainder: (exact - floor * claim.part.denominator) / claim.part.denominator };
  });
  const leftover = Math.round(shares.reduce((sum, share) => sum + share.remainder, 0));
  const order = [...shares].sort(
    (a, b) => b.remainder - a.remainder || (a.claim.citizenId < b.claim.citizenId ? -1 : a.claim.citizenId > b.claim.citizenId ? 1 : 0),
  );
  const extra = new Set(order.slice(0, leftover).map((share) => share.claim));
  return shares.map(({ claim, floor }) => ({
    unitKey: claim.key,
    unitId: claim.unit.unitId ?? null,
    propertyEntryId: claim.unit.propertyEntryId ?? null,
    buildingUnitId: claim.unit.buildingUnitId ?? null,
    liableCitizenId: claim.citizenId,
    part: claim.part,
    amount: floor + (extra.has(claim) ? 1 : 0),
    unitAmount: whole,
    line: claim.line,
    role: payerRoleOfCard(claim.unit.occupancyType),
    state: feeUnitState(claim.unit),
  }));
}

/** Each person once: a caller that lists someone twice is not a reason to charge them twice. */
function uniqueHolders(holders: readonly ChargeHolder[]): ChargeHolder[] {
  const byId = new Map<string, ChargeHolder>();
  for (const holder of holders) if (!byId.has(holder.citizenId)) byId.set(holder.citizenId, holder);
  return [...byId.values()];
}

function emptyNotes(): Record<keyof ChargePlanCounts, Set<string>> {
  return {
    exempt: new Set(),
    uninhabitable: new Set(),
    underReview: new Set(),
    outOfScope: new Set(),
    notBorne: new Set(),
    coOwnerPaid: new Set(),
    alreadyCharged: new Set(),
    outsideTable: new Set(),
    conflicting: new Set(),
    notTicked: new Set(),
    unconfirmedType: new Set(),
    outsidePlace: new Set(),
    notChosen: new Set(),
  };
}

/** The counts, each unit once; a unit someone in the run bears is not counted as borne by nobody. */
function countsOf(seen: Record<keyof ChargePlanCounts, Set<string>>, borne: ReadonlySet<string>): ChargePlanCounts {
  return {
    exempt: seen.exempt.size,
    uninhabitable: seen.uninhabitable.size,
    underReview: seen.underReview.size,
    outOfScope: seen.outOfScope.size,
    notBorne: [...seen.notBorne].filter((key) => !borne.has(key)).length,
    coOwnerPaid: seen.coOwnerPaid.size,
    alreadyCharged: seen.alreadyCharged.size,
    outsideTable: seen.outsideTable.size,
    conflicting: seen.conflicting.size,
    notTicked: seen.notTicked.size,
    unconfirmedType: seen.unconfirmedType.size,
    outsidePlace: seen.outsidePlace.size,
    notChosen: seen.notChosen.size,
  };
}
