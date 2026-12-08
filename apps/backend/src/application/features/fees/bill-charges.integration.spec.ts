import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import { FEATURE_KEYS } from '@mechanization/shared-schemas';
import { PrismaClient as TenantPrismaClient } from '../../../generated/tenant-client';
import { migrateTenantSchema } from '../../../infrastructure/prisma/tenant-migrator';
import { tenantTestClient } from '../../../infrastructure/prisma/tenant-test-client';
import { TenantContextService } from '../../../infrastructure/context/tenant-context.service';
import { PrismaAuditRepository } from '../../../infrastructure/repositories/audit.repository';
import { CitizenController } from '../../../presentation/controllers/citizen.controller';
import { AuditService } from '../audit/audit.service';
import { CitizenProfileService } from '../reporting/citizen-profile.service';
import { TreasuryLedgerService } from '../treasury/treasury-ledger.service';
import { FeesService } from './fees.service';
import { PaymentLedgerService } from './payment-ledger.service';

/**
 * BF-14 part 2 against a real tenant schema: every bill view carries its charge lines, and a unit's
 * owner sees «ديون على الوحدة من مالك سابق» — named for staff, unnamed on the portal (O2).
 * docs/billing-charges-plan.md §3.1. Synthetic people only.
 *
 * Set `TEST_DATABASE_URL` to run it (Postgres 17). Never point it at staging.
 */
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const SCHEMA = 'tenant_bill_charges_spec';
const describeIfDb = TEST_DATABASE_URL ? describe : describe.skip;

jest.setTimeout(60_000);
const SETUP_TIMEOUT_MS = 240_000;

describeIfDb('a bill’s charges, and a previous holder’s debts on a unit (BF-14)', () => {
  let ddl: Client;
  let db: TenantPrismaClient;
  let context: TenantContextService;
  let payments: PaymentLedgerService;
  let profiles: CitizenProfileService;
  let fees: FeesService;
  let clerk: string;

  const within = <T>(work: () => Promise<T>): Promise<T> =>
    context.run({ tenantId: 'tenant-bc', tenantSlug: 'bc', schemaName: SCHEMA, prisma: db }, work);

  // The town: one building on parcel P, flat 0101 (sold by Samir to Nadim, co-owned with Rana) and flat 0201
  // (Nadim's, let to Hala, who left owing, then to Fadi).
  const parcel = `9${randomUUID().slice(0, 5)}`;
  const people = {} as Record<'samir' | 'nadim' | 'rana' | 'hala' | 'fadi', string>;
  const units = {} as Record<'flat3' | 'flat5', string>;
  const charges = {} as Record<
    'samir2026' | 'samir2027' | 'samirPenalty' | 'rana2027' | 'hala2027' | 'fadi2027' | 'nadim2027',
    string
  >;
  let samirBill: string;

  const person = async (firstName: string) => {
    const id = randomUUID();
    await db.user.create({ data: { id, kind: 'CITIZEN', tenantSlug: 'bc', firstName, lastName: 'تجربة' } });
    return id;
  };
  const spell = (unitId: string, citizenId: string, role: string, ended = false) =>
    db.unitOccupancy.create({
      data: {
        unitId,
        citizenId,
        role: role as never,
        ...(ended ? { toDate: new Date('2027-05-01'), endReason: 'OWNERSHIP_TRANSFERRED' as never } : {}),
      },
    });
  const unitLine = (unitCode: string) => ({ propertyNumber: parcel, propertyType: 'BUILDING', unitType: 'APARTMENT', unitArea: null, unitCode });
  /** One bill for a person, its amount the sum of its charges, as BF-12 writes one. */
  const charged = async (
    citizenId: string,
    specs: Array<{ periodKey: string; amount: number; unitId: string | null; unitCode: string | null; penaltyOf?: number }>,
  ) => {
    const bill = await db.citizenPayment.create({
      data: {
        citizenId,
        title: `رسم ${randomUUID().slice(0, 6)}`,
        amount: specs.reduce((sum, spec) => sum + spec.amount, 0),
        dueDate: new Date('2030-12-31'),
      },
    });
    const ids: string[] = [];
    for (const [index, spec] of specs.entries()) {
      const penaltyOf = spec.penaltyOf === undefined ? null : ids[spec.penaltyOf]!;
      const { id } = await db.feeCharge.create({
        data: {
          kind: penaltyOf ? 'LATE_PENALTY' : 'DIRECT',
          periodKey: spec.periodKey,
          unitKey: spec.unitId ? `unit:${spec.unitId}` : null,
          unitId: spec.unitId,
          liableCitizenId: citizenId,
          amount: spec.amount,
          billId: bill.id,
          line: spec.unitCode ? (unitLine(spec.unitCode) as never) : undefined,
          penaltyOfChargeId: penaltyOf,
          raisedAt: new Date(Date.UTC(2027, 0, 1, 8, index)),
        },
        select: { id: true },
      });
      ids.push(id);
    }
    return { billId: bill.id, ids };
  };

  beforeAll(async () => {
    ddl = new Client({ connectionString: TEST_DATABASE_URL });
    await ddl.connect();
    await ddl.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await migrateTenantSchema(ddl, SCHEMA);
    db = tenantTestClient(TEST_DATABASE_URL!, SCHEMA);
    context = new TenantContextService();
    const auditService = new AuditService(new PrismaAuditRepository(context), context, {} as never, {} as never);
    payments = new PaymentLedgerService(context, auditService, new TreasuryLedgerService(context));
    // No cache: every read is computed.
    profiles = new CitizenProfileService(
      context,
      { get: async () => null, set: async () => undefined } as never,
      { getOrThrow: () => 60 } as never,
    );
    // Only the two bill reads are asked of it, and they read nothing but the tenant client.
    fees = new FeesService(context, {} as never, {} as never, payments, auditService);
    clerk = randomUUID();
    await db.user.create({
      data: { id: clerk, kind: 'STAFF', tenantSlug: 'bc', email: `clerk-${clerk}@bc.gov.lb`, firstName: 'محاسب', lastName: 'البلدية', role: 'SUPER_ADMIN' },
    });
    await db.systemSettings.create({ data: { baseCurrency: 'LBP' } });

    for (const name of ['samir', 'nadim', 'rana', 'hala', 'fadi'] as const) people[name] = await person(name === 'samir' ? 'سمير' : name === 'hala' ? 'هالة' : name);
    const building = await db.building.create({
      data: { parcelNumber: parcel, codeSuffix: 'A', code: `A1-${parcel}-A`, structureType: 'MIXED_USE' as never, floorsCount: 2, createdById: clerk },
    });
    const unit = (unitCode: string, floor: number) =>
      db.unit.create({
        data: {
          buildingId: building.id,
          unitCode,
          floor,
          sequence: 1,
          unitType: 'APARTMENT' as never,
          unitArea: 100,
          unitStatus: 'OWNER_OCCUPIED' as never,
          surveyStatus: 'COMPLETE' as never,
        },
        select: { id: true },
      });
    units.flat3 = (await unit('0101', 1)).id;
    units.flat5 = (await unit('0201', 2)).id;

    // Flat 0101: Samir sold it to Nadim without a clearance; Rana still co-owns it.
    await spell(units.flat3, people.samir, 'OWNER', true);
    await spell(units.flat3, people.nadim, 'OWNER');
    await spell(units.flat3, people.rana, 'OWNER');
    // Flat 0201: Nadim owns it; Hala rented it and left; Fadi rents it now.
    await spell(units.flat5, people.nadim, 'OWNER');
    await spell(units.flat5, people.hala, 'TENANT', true);
    await spell(units.flat5, people.fadi, 'TENANT');

    const samir = await charged(people.samir, [
      { periodKey: '2026', amount: 30_000, unitId: units.flat3, unitCode: '0101' },
      { periodKey: '2027', amount: 100_000, unitId: units.flat3, unitCode: '0101' },
      // A late penalty carries no unit of its own; it stands on its charge's.
      { periodKey: '2027', amount: 10_000, unitId: null, unitCode: null, penaltyOf: 1 },
    ]);
    samirBill = samir.billId;
    [charges.samir2026, charges.samir2027, charges.samirPenalty] = samir.ids as [string, string, string];
    const single = async (citizenId: string, amount: number, unitId: string, unitCode: string) =>
      (await charged(citizenId, [{ periodKey: '2027', amount, unitId, unitCode }])).ids[0]!;
    const rana2027 = await single(people.rana, 50_000, units.flat3, '0101');
    const nadim2027 = await single(people.nadim, 50_000, units.flat3, '0101');
    const hala2027 = await single(people.hala, 40_000, units.flat5, '0201');
    const fadi2027 = await single(people.fadi, 40_000, units.flat5, '0201');
    Object.assign(charges, { rana2027, nadim2027, hala2027, fadi2027 });

    // Samir pays 30,000 at the counter: the oldest period first (S3), so 2026 is settled.
    await within(() =>
      payments.record({
        audit: (movement) => ({
          actorId: clerk,
          actorType: 'STAFF',
          action: 'PAYMENT_CONFIRMED',
          entityType: 'Payment',
          entityId: samirBill,
          after: { receiptNumber: movement.receiptNumber },
        }),
        paymentId: samirBill,
        amount: 30_000,
        method: 'CASH',
        recordedById: clerk,
      }),
    );
  }, SETUP_TIMEOUT_MS);

  afterAll(async () => {
    await db?.$disconnect();
    await ddl?.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await ddl?.end();
  }, SETUP_TIMEOUT_MS);

  it('carries each charge on the bill, with what was paid on it and what it still owes', async () => {
    const expected = [
      { chargeId: charges.samir2026, kind: 'DIRECT', status: 'PAID', periodKey: '2026', unitCode: '0101', propertyNumber: parcel, amount: 30_000, paid: 30_000, owed: 0 },
      { chargeId: charges.samir2027, kind: 'DIRECT', status: 'OPEN', periodKey: '2027', unitCode: '0101', amount: 100_000, paid: 0, owed: 100_000 },
      // The penalty takes its charge's unit.
      { chargeId: charges.samirPenalty, kind: 'LATE_PENALTY', status: 'OPEN', unitCode: '0101', propertyNumber: parcel, penaltyOfChargeId: charges.samir2027, owed: 10_000 },
    ].map((line) => expect.objectContaining(line));

    const profile = await within(() => profiles.getCitizenProfile(people.samir));
    expect(profile!.payments.find((payment) => payment.id === samirBill)!.charges).toEqual(expected);
    // The portal's list and the staff bill page read the same lines.
    expect((await within(() => fees.listForCitizen(people.samir))).find((bill) => bill.id === samirBill)!.charges).toEqual(expected);
    expect((await within(() => fees.getPaymentById(samirBill))).charges).toEqual(expected);
    // The registers' page carries them too (BF-14), the same lines as the bill's own read, so a row can open onto them.
    const register = await within(() => fees.listAllPayments({ citizenId: people.samir }));
    expect(register.items.find((bill) => bill.id === samirBill)!.charges).toEqual(expected);
  });

  it('shows the owner what earlier holders still owe on the units they own, and whose it is', async () => {
    const profile = await within(() => profiles.getCitizenProfile(people.nadim));
    const debts = profile!.priorHolderDebts;
    expect(debts.map((debt) => debt.chargeId).sort()).toEqual([charges.samir2027, charges.samirPenalty, charges.hala2027].sort());
    expect(debts.find((debt) => debt.chargeId === charges.samir2027)).toEqual({
      chargeId: charges.samir2027,
      kind: 'DIRECT',
      periodKey: '2027',
      billId: samirBill,
      invoiceNumber: null,
      title: expect.any(String),
      unitId: units.flat3,
      unitCode: '0101',
      propertyNumber: parcel,
      owed: 100_000,
      currency: 'LBP',
      liable: { id: people.samir, name: 'سمير تجربة' },
    });
    expect(debts.find((debt) => debt.chargeId === charges.samirPenalty)).toMatchObject({ unitId: units.flat3, owed: 10_000 });
    expect(debts.find((debt) => debt.chargeId === charges.hala2027)).toMatchObject({
      unitCode: '0201',
      liable: { id: people.hala, name: 'هالة تجربة' },
    });
    // Never in what Nadim himself owes.
    expect(profile!.fees.outstandingTotal).toBe(50_000);
  });

  it('leaves out a co-owner or tenant still on the unit, and every debt on a unit the reader does not own', async () => {
    const nadim = await within(() => profiles.getCitizenProfile(people.nadim));
    const ids = nadim!.priorHolderDebts.map((debt) => debt.chargeId);
    for (const kept of [charges.rana2027, charges.fadi2027, charges.nadim2027, charges.samir2026]) expect(ids).not.toContain(kept);
    // Rana co-owns flat 0101 with Nadim: Samir's debt there is hers to see too; Hala's on 0201 is not.
    const rana = await within(() => profiles.getCitizenProfile(people.rana));
    expect(rana!.priorHolderDebts.map((debt) => debt.chargeId).sort()).toEqual([charges.samir2027, charges.samirPenalty].sort());
    // A tenant owns nothing: no list.
    expect((await within(() => profiles.getCitizenProfile(people.fadi)))!.priorHolderDebts).toEqual([]);
  });

  it('names nobody on the portal (O2)', async () => {
    const controller = new CitizenController(
      {} as never,
      profiles,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    );
    const summary = await within(() => controller.mySummary({ sub: people.nadim } as never, [...FEATURE_KEYS]));
    expect(summary.priorHolderDebts).toHaveLength(3);
    for (const debt of summary.priorHolderDebts) expect(debt.liable).toBeNull();
    const sent = JSON.stringify(summary.priorHolderDebts);
    expect(sent).not.toContain('سمير');
    expect(sent).not.toContain(people.samir);
    expect(sent).not.toContain(people.hala);
  });
});
