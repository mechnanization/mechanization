import { randomUUID } from 'node:crypto';
import { feeScopeWarnings, unitPayer, type CreateFeeNotice, type FeeMatrixBracket } from '@mechanization/shared-schemas';
import type { PrismaClient as TenantPrismaClient } from '../../../../generated/tenant-client';
import type { FeeNoticesService } from '../fee-notices.service';
import { periodKeyFor } from '../fees.service';
import type { RecurringBillingService } from '../recurring-billing.service';
import { lineKeyOf, type HouseholdKey, type Town, type UnitFacts, type UnitKey } from './town.testing';

/**
 * `expectBills`: a notice must bill exactly these people these amounts, the same
 * way three times over — the preview, the issue, and the recurring run for the
 * next period — and every bill must keep the billing invariants (BF-03).
 *
 * Each notice is first due `FIRST_DUE`, annual unless the spec says otherwise; the run is asked for the period
 * holding `RUN_AT` (2027, 2027-04, 2027-H1). A one-off notice (`ONCE`) has one period for ever: the run writes
 * nothing for it, and that is what is checked. The notice is stopped afterwards, so the next scenario's run bills
 * nothing of it.
 */
const FIRST_DUE = '2026-03-31';
const RUN_AT = new Date('2027-04-15T09:00:00.000Z');

export interface Harness {
  db: TenantPrismaClient;
  feeNotices: FeeNoticesService;
  recurringBilling: RecurringBillingService;
  town: Town;
}

export interface NoticeSpec {
  title?: string;
  basis: 'FLAT' | 'PER_UNIT' | 'PER_AREA' | 'TIERED_AREA';
  bearer: 'OCCUPANT' | 'OWNER';
  amount: number;
  targetType: 'ALL_CITIZENS' | 'BUILDING_CATEGORY' | 'INDIVIDUAL_CITIZEN';
  targetCategories?: string[];
  targetCitizen?: HouseholdKey;
  /** «نوع الوحدة» by id (BF-24): `town.unitType(…)`. */
  unitTypeIds?: string[];
  /** The place (BF-26): sectors by id (`town.zone(…)`) and pasted أرقام عقارات. */
  zoneIds?: string[];
  propertyNumbers?: string[];
  /** One person's chosen units (BF-25), by the town's unit keys; only with INDIVIDUAL_CITIZEN. */
  units?: UnitKey[];
  unitStates?: string[];
  residences?: string[];
  matrixBrackets?: FeeMatrixBracket[];
  /** ANNUALLY when absent. */
  frequency?: 'ONCE' | 'MONTHLY' | 'HALF_YEARLY' | 'ANNUALLY';
  /** «نوع الرسم» (BF-28): its frequency must be the notice's (`FEE_TYPE_FREQUENCY_MISMATCH`). */
  feeTypeId?: string;
}

export interface Expected {
  /** Each person's own bill. A household left out is billed nothing. */
  own: Record<HouseholdKey, number>;
  /** Each shared unit bill (TIERED_AREA, D5 of 2026-10-23): the unit, its amount, who may pay it. */
  shared?: Record<UnitKey, { amount: number; debtors: HouseholdKey[] }>;
  /** Who the preview lists as «تعذّر احتساب رسمهم». */
  unassessable?: HouseholdKey[];
}

interface BillRow {
  citizenId: string | null;
  unitId: string | null;
  amount: unknown;
  assessment: unknown;
  debtors: Array<{ citizenId: string }>;
}

interface Line {
  propertyNumber: string | null;
  propertyType: string;
  unitCode?: string | null;
  unitId?: string;
  ownerShare?: { mode: string; numerator: number; denominator: number } | null;
}

export async function expectBills(
  harness: Harness,
  spec: NoticeSpec,
  expected: Expected,
): Promise<{ noticeId: string }> {
  const { db, feeNotices, recurringBilling, town } = harness;
  const frequency = spec.frequency ?? 'ANNUALLY';
  const firstPeriod = periodKeyFor(frequency, new Date(`${FIRST_DUE}T00:00:00.000Z`));
  const nextPeriod = periodKeyFor(frequency, RUN_AT);
  const input = {
    title: spec.title ?? `رسم ${randomUUID().slice(0, 8)}`,
    amount: spec.amount,
    basis: spec.basis,
    bearer: spec.bearer,
    frequency,
    ...(spec.feeTypeId ? { feeTypeId: spec.feeTypeId } : {}),
    targetType: spec.targetType,
    ...(spec.targetCategories ? { targetCategories: spec.targetCategories } : {}),
    ...(spec.targetCitizen ? { targetCitizenId: town.citizen(spec.targetCitizen) } : {}),
    ...(spec.unitTypeIds ? { unitTypeIds: spec.unitTypeIds } : {}),
    ...(spec.zoneIds ? { zoneIds: spec.zoneIds } : {}),
    ...(spec.propertyNumbers ? { propertyNumbers: spec.propertyNumbers } : {}),
    ...(spec.units ? { unitIds: spec.units.map((key) => town.unit(key)) } : {}),
    ...(spec.unitStates ? { unitStates: spec.unitStates } : {}),
    ...(spec.residences ? { residences: spec.residences } : {}),
    ...(spec.matrixBrackets ? { matrixBrackets: spec.matrixBrackets } : {}),
    // What the clerk confirms on the scope step; a scenario that ticks a state the law does not charge confirms it.
    acknowledgedWarnings: feeScopeWarnings({
      basis: spec.basis,
      bearer: spec.bearer,
      unitStates: spec.unitStates,
      residences: spec.residences,
    }),
    dueDate: FIRST_DUE,
  } as unknown as CreateFeeNotice;

  const preview = await feeNotices.previewNotice(input);
  const issued = await feeNotices.issue({ ...input, clientRequestId: randomUUID() }, { id: town.clerkId, role: 'SUPER_ADMIN' });
  const firstBills = await billsOf(db, issued.noticeId, firstPeriod);
  await recurringBilling.runRecurringBilling(RUN_AT);
  const nextBills = await billsOf(db, issued.noticeId, nextPeriod);
  await db.feeNotice.update({ where: { id: issued.noticeId }, data: { isActive: false } });

  const want = { own: sorted(expected.own), shared: sorted(expected.shared ?? {}) };
  expect({ issue: shape(firstBills, town), run: shape(nextBills, town) }).toEqual({ issue: want, run: want });
  if (frequency === 'ONCE') {
    // One period for ever: the run skipped the notice and wrote nothing of it.
    expect(await db.citizenPayment.count({ where: { feeNoticeId: issued.noticeId } })).toBe(firstBills.length);
  }

  // The preview said what the issue then did.
  const own = firstBills.filter((bill) => bill.citizenId !== null);
  expect({
    billedCitizens: preview.billedCitizens,
    sharedBills: preview.sharedBills,
    expectedRevenue: preview.expectedRevenue,
    unassessable: preview.unassessable.map((entry) => town.household(entry.citizenId)).sort(),
  }).toEqual({
    billedCitizens: own.length,
    sharedBills: firstBills.length - own.length,
    expectedRevenue: firstBills.reduce((sum, bill) => sum + Number(bill.amount), 0),
    unassessable: [...(expected.unassessable ?? [])].sort(),
  });

  if (spec.basis !== 'FLAT') {
    const wholeTown = spec.targetType !== 'INDIVIDUAL_CITIZEN';
    expect(invariantBreaches(firstBills, town, spec.bearer, wholeTown)).toEqual([]);
    expect(invariantBreaches(nextBills, town, spec.bearer, wholeTown)).toEqual([]);
  }
  return { noticeId: issued.noticeId };
}

/**
 * The billing invariants, as breaches a person can read:
 *  1. no unit charged in full more than once per notice and period;
 *  2. co-owners' parts add up to the whole unit (on a notice that reaches them all);
 *  3. whoever is charged for a unit holds the role the payer table names for
 *     its state under the bearer (`unitPayer`, BF-20) — the occupant under
 *     OCCUPANT (the owner of a flat nobody else occupies), the owner under OWNER.
 */
export function invariantBreaches(
  bills: readonly BillRow[],
  town: Town,
  bearer: 'OCCUPANT' | 'OWNER',
  wholeTown: boolean,
): string[] {
  const breaches: string[] = [];
  const byUnitId = new Map(town.facts.filter((fact) => fact.unitId).map((fact) => [fact.unitId!, fact]));
  const byLineKey = new Map(town.facts.map((fact) => [fact.lineKey, fact]));
  const charges = new Map<UnitKey, Array<{ who: string; part: number | null }>>();
  const record = (fact: UnitFacts, who: string, part: number | null) =>
    charges.set(fact.key, [...(charges.get(fact.key) ?? []), { who, part }]);

  for (const bill of bills) {
    if (bill.citizenId === null) {
      const fact = bill.unitId ? byUnitId.get(bill.unitId) : undefined;
      if (!fact) breaches.push(`a shared bill names a unit the town does not hold (${bill.unitId})`);
      else record(fact, 'shared', null);
      continue;
    }
    const who = town.household(bill.citizenId);
    const lines = ((bill.assessment as { lines?: Line[] } | null)?.lines ?? []) as Line[];
    for (const line of lines) {
      const fact = (line.unitId ? byUnitId.get(line.unitId) : undefined) ?? byLineKey.get(lineKeyOf(line));
      if (!fact) {
        breaches.push(`${who} is billed for ${lineKeyOf(line)}, which the town does not hold`);
        continue;
      }
      const part = line.ownerShare ? line.ownerShare.numerator / line.ownerShare.denominator : null;
      record(fact, who, part);

      // The payer table's cell (BF-20): who pays a unit in this state under this bearer.
      const occupant = fact.occupants[0]?.role;
      const state = occupant === 'TENANT' ? 'RENTED' : occupant === 'FREE_OCCUPANT' ? 'FREE_OCCUPIED' : fact.status;
      const role = unitPayer(state, bearer);
      const payer =
        role === 'owner'
          ? fact.owners.some((holder) => holder.citizenId === bill.citizenId)
          : fact.occupants.some(
              (held) => held.citizenId === bill.citizenId && held.role === (role === 'tenant' ? 'TENANT' : 'FREE_OCCUPANT'),
            );
      if (!payer) breaches.push(`${who} is billed for ${fact.key}, whose payer under ${bearer} is the ${role}`);
    }
  }

  for (const [unit, seen] of charges) {
    const whole = seen.filter((charge) => charge.part === null);
    if (whole.length > 1 || (whole.length === 1 && seen.length > 1)) {
      breaches.push(`${unit} is charged ${seen.length} times (${seen.map((charge) => charge.who).join(', ')})`);
    } else if (wholeTown && whole.length === 0) {
      const sum = seen.reduce((total, charge) => total + (charge.part ?? 0), 0);
      if (Math.abs(sum - 1) > 1e-9) breaches.push(`${unit}: the co-owners' parts add up to ${sum}, not the whole`);
    }
  }
  return breaches.sort();
}

async function billsOf(db: TenantPrismaClient, noticeId: string, periodKey: string): Promise<BillRow[]> {
  return db.citizenPayment.findMany({
    where: { feeNoticeId: noticeId, periodKey, paymentStatus: { not: 'CANCELLED' } },
    select: { citizenId: true, unitId: true, amount: true, assessment: true, debtors: { select: { citizenId: true } } },
  });
}

function shape(bills: readonly BillRow[], town: Town) {
  const unitKey = new Map(town.facts.filter((fact) => fact.unitId).map((fact) => [fact.unitId!, fact.key]));
  const own: Record<string, number> = {};
  const shared: Record<string, { amount: number; debtors: string[] }> = {};
  for (const bill of bills) {
    if (bill.citizenId !== null) own[town.household(bill.citizenId)] = Number(bill.amount);
    else
      shared[unitKey.get(bill.unitId ?? '') ?? `unit ${bill.unitId}`] = {
        amount: Number(bill.amount),
        debtors: bill.debtors.map((debtor) => town.household(debtor.citizenId)).sort(),
      };
  }
  return { own: sorted(own), shared: sorted(shared) };
}

/** A record with its keys in order, so a diff reads household by household. */
function sorted<T>(record: Record<string, T>): Record<string, T> {
  return Object.fromEntries(Object.entries(record).sort(([a], [b]) => a.localeCompare(b)));
}
