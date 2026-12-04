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
  type FeeUnassessableReason,
  type LevelFactors,
} from '@mechanization/shared-schemas';
import {
  billableUnits,
  isUnsurveyed,
  type BillablePropertyEntry,
  type BillableUnit,
} from '../../../domain/entities/billable-unit';
import { unassessableUnit, type UnassessableUnit } from './tiered-area';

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
  targetCategories?: readonly string[];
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
}

/** One charge: a unit (or nobody's unit, under FLAT), the person liable, their part and its amount. */
export interface PlannedCharge {
  /** Null for a person-level charge (FLAT). */
  unitKey: string | null;
  unitId: string | null;
  liableCitizenId: string;
  /** Their part of the unit (D16); 1/1 when they bear it alone. */
  part: { numerator: number; denominator: number };
  /** The part's amount, whole pounds, after the largest-remainder split. */
  amount: number;
  /** The unit's whole amount before the split (the FLAT amount for a person-level charge). */
  unitAmount: number;
  /** What the charge was raised on; null for a person-level charge. */
  line: FeeAssessmentLine | null;
}

export interface PlannedRefusal {
  citizenId: string;
  code: FeeUnassessableReason;
  unit?: UnassessableUnit;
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
}

export interface ChargePlan {
  charges: PlannedCharge[];
  refusals: PlannedRefusal[];
  counts: ChargePlanCounts;
}

const PROPERTY_TYPE_CATEGORIES = new Set(['BUILDING', 'HOUSE', 'LAND', 'TENT']);

function categoriesOf(notice: ChargePlanNotice): readonly string[] | undefined {
  return notice.targetCategories ?? (notice.targetCategory ? [notice.targetCategory] : undefined);
}

/** `assessCitizen`'s `unitMatches`: a category names a نوع العقار or a نوع الوحدة. */
function unitMatches(unit: BillableUnit, categories: readonly string[] | undefined): boolean {
  if (!categories) return true;
  return categories.some((category) =>
    PROPERTY_TYPE_CATEGORIES.has(category) ? unit.propertyType === category : unit.unitType === category,
  );
}

/** `assessCitizen`'s `unsurveyedCanMatter`: only a notice an unsurveyed building could hold units of. */
function unsurveyedCanMatter(categories: readonly string[] | undefined): boolean {
  if (!categories) return true;
  return categories.some((category) =>
    PROPERTY_TYPE_CATEGORIES.has(category) ? category === 'BUILDING' : category !== 'INDEPENDENT_HOUSE',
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
  const categories = categoriesOf(notice);
  const bearer = notice.bearer ?? 'OCCUPANT';
  const states = chargedUnitStates({ bearer, unitStates: notice.unitStates });

  const seen = {
    exempt: new Set<string>(),
    uninhabitable: new Set<string>(),
    underReview: new Set<string>(),
    outOfScope: new Set<string>(),
    notBorne: new Set<string>(),
    coOwnerPaid: new Set<string>(),
    alreadyCharged: new Set<string>(),
    outsideTable: new Set<string>(),
    conflicting: new Set<string>(),
  };
  const charges: PlannedCharge[] = [];
  const refusals: PlannedRefusal[] = [];
  const holders = uniqueHolders(input.holders);

  if (notice.basis === 'FLAT') {
    for (const holder of holders) {
      const charged = flatCharged(holder, categories, seen);
      if (!charged) continue;
      const amount = Math.round(notice.amount);
      charges.push({
        unitKey: null,
        unitId: null,
        liableCitizenId: holder.citizenId,
        part: { numerator: 1, denominator: 1 },
        amount,
        unitAmount: amount,
        line: null,
      });
    }
    return { charges, refusals, counts: countsOf(seen, new Set()) };
  }

  const claims: Claim[] = [];
  const borne = new Set<string>();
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
      seen.conflicting.add(key);
      continue;
    }
    charges.push(...splitByLargestRemainder(list));
  }
  return { charges, refusals, counts: countsOf(seen, borne) };

  /** One person's units, filtered, deduplicated and priced; or the refusal that stops their charges. */
  function priceHolder(holder: ChargeHolder): Priced {
    const refuse = (code: FeeUnassessableReason, unit?: BillableUnit): Priced => ({
      kind: 'refused',
      refusal: { citizenId: holder.citizenId, code, ...(unit ? { unit: unassessableUnit(unit) } : {}) },
    });

    const unsurveyed = unsurveyedCanMatter(categories) ? holder.entries.find(isUnsurveyed) : undefined;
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
      if (!unitMatches(unit, categories)) continue;
      if (unit.exempt) {
        seen.exempt.add(key);
        continue;
      }
      const reliefHeld = Boolean(unit.reliefUnproven) && !states.includes(feeUnitState(unit));
      if (bearer === 'OCCUPANT' && (unit.underReview || reliefHeld)) {
        seen.underReview.add(key);
        continue;
      }
      if (unit.uninhabitable) {
        seen.uninhabitable.add(key);
        continue;
      }
      if (!states.includes(feeUnitState(unit))) {
        seen.outOfScope.add(key);
        continue;
      }
      if (unitPayer(feeUnitState(unit), bearer) !== payerRoleOfCard(unit.occupancyType)) {
        seen.notBorne.add(key);
        continue;
      }
      // Finding 7: the same unit on two of this person's cards is one charge.
      if (mine.has(key)) continue;
      mine.add(key);
      borne.add(key);
      if (alreadyCharged.has(key)) {
        seen.alreadyCharged.add(key);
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
        seen.coOwnerPaid.add(key);
        continue;
      }
      const line: FeeAssessmentLine = {
        propertyNumber: unit.propertyNumber,
        propertyType: unit.propertyType,
        unitType: unit.unitType,
        unitArea: notice.basis === 'PER_UNIT' ? null : unit.unitArea,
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
        const match = matchBracket(unit, notice.matrixBrackets);
        if (match.kind === 'miss') {
          if (match.reason === 'NOT_IN_TABLE') {
            seen.outsideTable.add(key);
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

/**
 * A FLAT notice: the person is charged unless every matching unit is let off —
 * exempt, uninhabitable, or another co-owner's to pay (`flatCategoryCharge`).
 * A notice with no category charges everyone it reaches.
 */
function flatCharged(
  holder: ChargeHolder,
  categories: readonly string[] | undefined,
  seen: { exempt: Set<string>; uninhabitable: Set<string>; coOwnerPaid: Set<string> },
): boolean {
  if (!categories) return true;
  const matching = holder.entries
    .flatMap(billableUnits)
    .map((unit, index) => ({ unit, key: keyOf(unit, holder.citizenId, index) }))
    .filter(({ unit }) => unitMatches(unit, categories));
  const letOff = (unit: BillableUnit) => unit.exempt || unit.uninhabitable || partOf(unit).numerator === 0;
  if (matching.length === 0 || !matching.every(({ unit }) => letOff(unit))) return true;
  for (const { unit, key } of matching) {
    if (unit.exempt) seen.exempt.add(key);
    else if (unit.uninhabitable) seen.uninhabitable.add(key);
    else seen.coOwnerPaid.add(key);
  }
  return false;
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
    liableCitizenId: claim.citizenId,
    part: claim.part,
    amount: floor + (extra.has(claim) ? 1 : 0),
    unitAmount: whole,
    line: claim.line,
  }));
}

/** Each person once: a caller that lists someone twice is not a reason to charge them twice. */
function uniqueHolders(holders: readonly ChargeHolder[]): ChargeHolder[] {
  const byId = new Map<string, ChargeHolder>();
  for (const holder of holders) if (!byId.has(holder.citizenId)) byId.set(holder.citizenId, holder);
  return [...byId.values()];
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
  };
}
