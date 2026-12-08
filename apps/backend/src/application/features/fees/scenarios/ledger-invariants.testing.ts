import type { PrismaClient as TenantPrismaClient } from '../../../../generated/tenant-client';
import type { CitizenProfileService } from '../../reporting/citizen-profile.service';
import type { ReportingService } from '../../reporting/reporting.service';
import type { FeesService } from '../fees.service';

/**
 * BF-70's invariants, checked after every step of a scenario (D3-491 "Invariants after every step"), as breaches a
 * person can read. Every figure is in cents, so a rounding drift of one piastre is a breach too.
 *
 *  1. No unit charged twice per fee type per period (D14): the standing fee charges of one unit, one key (the fee
 *     type, else the notice) and one period add up to exactly one whole unit —
 *  2. which also says co-owners' parts add up to the whole (D16).
 *  3. A bill's allocations add up to its paid amount, and its amount to its standing charges (BF-13).
 *  4. Every screen's "owed" is the open charges (BF-14): the citizen file, the portal, the fee screen's headline and
 *     the dashboard.
 *
 * The truth is read from `fee_charges` and `payment_allocations` alone; a bill without charges (before 0129) owes
 * what is left on it. Synthetic people only.
 */
const cents = (value: unknown) => Math.round(Number(value) * 100);

interface ChargeRow {
  billId: string;
  kind: string;
  status: string;
  amount: unknown;
  unitKey: string | null;
  feeTypeId: string | null;
  feeNoticeId: string | null;
  periodKey: string;
  partNumerator: number;
  partDenominator: number;
  allocations: Array<{ amount: unknown }>;
}

export interface Truth {
  bills: Array<{ id: string; citizenId: string | null; amount: unknown; paidAmount: unknown; writeOffAmount: unknown; paymentStatus: string }>;
  charges: ChargeRow[];
  /** What each bill owes, by its charges. */
  owes: Map<string, number>;
  /** What each person owes, by the charges of their own bills. */
  owedBy: Map<string, number>;
}

const allocated = (charge: ChargeRow) => charge.allocations.reduce((sum, allocation) => sum + cents(allocation.amount), 0);
const owedOn = (charge: ChargeRow) => (charge.status === 'OPEN' ? cents(charge.amount) - allocated(charge) : 0);

export async function truthOf(db: TenantPrismaClient): Promise<Truth> {
  const bills = await db.citizenPayment.findMany({
    select: { id: true, citizenId: true, amount: true, paidAmount: true, writeOffAmount: true, paymentStatus: true },
  });
  const charges = (await db.feeCharge.findMany({
    select: {
      billId: true,
      kind: true,
      status: true,
      amount: true,
      unitKey: true,
      feeTypeId: true,
      feeNoticeId: true,
      periodKey: true,
      partNumerator: true,
      partDenominator: true,
      allocations: { select: { amount: true } },
    },
  })) as ChargeRow[];
  const byBill = new Map<string, ChargeRow[]>();
  for (const charge of charges) byBill.set(charge.billId, [...(byBill.get(charge.billId) ?? []), charge]);
  const owes = new Map<string, number>();
  const owedBy = new Map<string, number>();
  for (const bill of bills) {
    const own = byBill.get(bill.id) ?? [];
    const live = !['PAID', 'CANCELLED', 'WRITTEN_OFF'].includes(bill.paymentStatus);
    const owed = own.length > 0 ? own.reduce((sum, charge) => sum + owedOn(charge), 0) : live ? cents(bill.amount) - cents(bill.paidAmount) : 0;
    owes.set(bill.id, owed);
    if (bill.citizenId) owedBy.set(bill.citizenId, (owedBy.get(bill.citizenId) ?? 0) + owed);
  }
  return { bills, charges, owes, owedBy };
}

/** Invariants 1–3, from the rows alone. */
export async function ledgerBreaches(db: TenantPrismaClient): Promise<string[]> {
  const { bills, charges } = await truthOf(db);
  const breaches: string[] = [];

  // 1 and 2: a unit's standing fee charges, per key and period, are one whole unit.
  const parts = new Map<string, number>();
  for (const charge of charges) {
    if (charge.unitKey === null || charge.status === 'CANCELLED') continue;
    if (charge.kind !== 'PERIODIC' && charge.kind !== 'SUPPLEMENTARY') continue;
    const key = `${charge.unitKey} × ${charge.feeTypeId ? `type ${charge.feeTypeId}` : `notice ${charge.feeNoticeId}`} × ${charge.periodKey}`;
    parts.set(key, (parts.get(key) ?? 0) + charge.partNumerator / charge.partDenominator);
  }
  for (const [key, sum] of parts) {
    if (Math.abs(sum - 1) > 1e-9) breaches.push(`${key}: charged ${sum} of the unit, not once and whole`);
  }

  // 3: a bill and its charges agree.
  const byBill = new Map<string, ChargeRow[]>();
  for (const charge of charges) byBill.set(charge.billId, [...(byBill.get(charge.billId) ?? []), charge]);
  for (const bill of bills) {
    const own = byBill.get(bill.id);
    if (!own) continue;
    const paid = own.reduce((sum, charge) => sum + allocated(charge), 0);
    if (paid !== cents(bill.paidAmount)) breaches.push(`bill ${bill.id}: allocated ${paid} ≠ paid ${cents(bill.paidAmount)}`);
    if (bill.paymentStatus === 'CANCELLED') continue;
    // A written-off charge stands for what was paid on it; the rest was forgiven and is not billed.
    const billed = own.reduce(
      (sum, charge) => sum + (charge.status === 'WRITTEN_OFF' ? allocated(charge) : charge.status === 'CANCELLED' ? 0 : cents(charge.amount)),
      0,
    );
    const forgiven = bill.paymentStatus === 'WRITTEN_OFF' ? cents(bill.writeOffAmount ?? 0) : 0;
    if (billed + forgiven !== cents(bill.amount)) breaches.push(`bill ${bill.id}: charges ${billed} + forgiven ${forgiven} ≠ amount ${cents(bill.amount)}`);
  }
  return breaches.sort();
}

export interface Readers {
  db: TenantPrismaClient;
  fees: Pick<FeesService, 'listForCitizen' | 'summary'>;
  profiles: Pick<CitizenProfileService, 'getCitizenProfile'>;
  reporting: Pick<ReportingService, 'getAnalytics'>;
  /** Runs a read in the tenant's scope. */
  within: <T>(work: () => Promise<T>) => Promise<T>;
  /** A readable name for a citizen id in a breach. */
  name?: (citizenId: string) => string;
}

/** Invariant 4: every screen's "owed" is the open charges, person by person and in total. */
export async function owedBreaches(readers: Readers): Promise<string[]> {
  const { db, fees, profiles, reporting, within } = readers;
  const name = readers.name ?? ((id: string) => id);
  const { owedBy, owes } = await truthOf(db);
  const breaches: string[] = [];
  for (const [citizenId, want] of owedBy) {
    const profile = await within(() => profiles.getCitizenProfile(citizenId));
    const file = cents(profile?.fees.outstandingTotal ?? 0);
    if (file !== want) breaches.push(`${name(citizenId)}: the file says ${file}, the charges ${want}`);
    const portal = await within(() => fees.listForCitizen(citizenId));
    const listed = portal.reduce((sum, bill) => sum + cents(bill.remaining), 0);
    if (listed !== want) breaches.push(`${name(citizenId)}: the portal says ${listed}, the charges ${want}`);
  }
  const total = [...owes.values()].reduce((sum, owed) => sum + owed, 0);
  const summary = cents((await within(() => fees.summary())).unpaidTotal);
  const dashboard = cents((await within(() => reporting.getAnalytics())).outstandingTotal);
  if (summary !== total) breaches.push(`the fee screen says ${summary} owed, the charges ${total}`);
  if (dashboard !== total) breaches.push(`the dashboard says ${dashboard} owed, the charges ${total}`);
  return breaches.sort();
}
