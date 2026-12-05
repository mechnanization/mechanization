import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import { PrismaClient as TenantPrismaClient } from '../../../generated/tenant-client';
import { migrateTenantSchema } from '../../../infrastructure/prisma/tenant-migrator';
import { tenantTestClient } from '../../../infrastructure/prisma/tenant-test-client';
import { TenantContextService } from '../../../infrastructure/context/tenant-context.service';
import { PrismaAuditRepository } from '../../../infrastructure/repositories/audit.repository';
import { AuditService } from '../audit/audit.service';
import { TreasuryLedgerService } from '../treasury/treasury-ledger.service';
import { PaymentLedgerService } from './payment-ledger.service';
import { ParcelDuesService } from './parcel-dues.service';

/**
 * «ما المستحق على العقار» against a real tenant schema: the JSONB containment
 * that finds a bill by its lines, the estate's name on it, and the holders'
 * bills that name no unit. Synthetic people only.
 *
 * Set `TEST_DATABASE_URL` to run it (Postgres 17). Never point it at staging.
 */
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const SCHEMA = 'tenant_parcel_dues_spec';
const describeIfDb = TEST_DATABASE_URL ? describe : describe.skip;

jest.setTimeout(60_000);
const SETUP_TIMEOUT_MS = 240_000;

describeIfDb('what is owed on a parcel', () => {
  let ddl: Client;
  let db: TenantPrismaClient;
  let context: TenantContextService;
  let dues: ParcelDuesService;
  let payments: PaymentLedgerService;
  let clerk: string;

  const within = <T>(work: () => Promise<T>): Promise<T> =>
    context.run({ tenantId: 'tenant-pd', tenantSlug: 'pd', schemaName: SCHEMA, prisma: db }, work);

  beforeAll(async () => {
    ddl = new Client({ connectionString: TEST_DATABASE_URL });
    await ddl.connect();
    await ddl.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await migrateTenantSchema(ddl, SCHEMA);
    db = tenantTestClient(TEST_DATABASE_URL!, SCHEMA);
    context = new TenantContextService();
    dues = new ParcelDuesService(context);
    const auditService = new AuditService(new PrismaAuditRepository(context), context, {} as never, {} as never);
    payments = new PaymentLedgerService(context, auditService, new TreasuryLedgerService(context));
    clerk = randomUUID();
    await db.user.create({
      data: {
        id: clerk,
        kind: 'STAFF',
        tenantSlug: 'pd',
        email: `clerk-${clerk}@pd.gov.lb`,
        firstName: 'محاسب',
        lastName: 'البلدية',
        role: 'SUPER_ADMIN',
      },
    });
    await db.systemSettings.create({ data: { baseCurrency: 'LBP' } });
  }, SETUP_TIMEOUT_MS);

  afterAll(async () => {
    await db?.$disconnect();
    await ddl?.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await ddl?.end();
  }, SETUP_TIMEOUT_MS);

  const person = async (firstName: string, lastName: string, residence = 'RESIDENT') => {
    const id = randomUUID();
    await db.user.create({
      data: { id, kind: 'CITIZEN', tenantSlug: 'pd', firstName, lastName, residence: residence as never },
    });
    return id;
  };
  const bill = (citizenId: string, amount: number, assessment: unknown, paid = 0, status = 'UNPAID') =>
    db.citizenPayment.create({
      data: {
        citizenId,
        title: `رسم ${randomUUID().slice(0, 6)}`,
        amount,
        paidAmount: paid,
        dueDate: new Date('2030-12-31'),
        paymentStatus: status as never,
        assessment: assessment as never,
      },
    });
  const lines = (...entries: Array<[string, number | null, string?]>) => ({
    basis: 'PER_AREA',
    rate: 1000,
    unitCount: entries.length,
    totalArea: 0,
    excludedUnitCount: 0,
    heldUnitCount: 0,
    uninhabitableUnitCount: 0,
    lines: entries.map(([propertyNumber, unitArea, unitCode]) => ({
      propertyNumber,
      propertyType: 'BUILDING',
      unitType: 'APARTMENT',
      unitArea,
      ...(unitCode ? { unitCode } : {}),
    })),
  });

  it('lists every open bill with a line on the parcel — the estate’s too — and its part of what remains', async () => {
    const parcel = `7${randomUUID().slice(0, 5)}`;
    const estate = await person('حسن', 'تجربة', 'ESTATE');
    const tenant = await person('سامي', 'تجربة');
    const elsewhere = await person('ليلى', 'تجربة');

    const whole = await bill(estate, 200_000, lines([parcel, 200, '0101']), 50_000);
    const split = await bill(tenant, 100_000, lines([parcel, 75, '0202'], ['99', 25]));
    await bill(tenant, 80_000, lines([parcel, 80]), 80_000, 'PAID');
    await bill(elsewhere, 60_000, lines(['99', 60]));

    const result = await within(() => dues.dues(parcel));
    expect(result.bills.map((entry) => entry.paymentId).sort()).toEqual([whole.id, split.id].sort());
    const byId = new Map(result.bills.map((entry) => [entry.paymentId, entry]));
    expect(byId.get(whole.id)).toMatchObject({
      citizenName: 'ورثة المرحوم حسن تجربة',
      remaining: 150_000,
      onParcel: 150_000,
      unitCodes: ['0101'],
      wholeBill: true,
    });
    expect(byId.get(split.id)).toMatchObject({ remaining: 100_000, onParcel: 75_000, wholeBill: false });
    expect(result.total).toBe(225_000);
  });

  it('lists apart the open bills of the people on the parcel that name no unit', async () => {
    const parcel = `8${randomUUID().slice(0, 5)}`;
    const owner = await person('علي', 'تجربة');
    const registration = await db.registration.create({
      data: { citizenId: owner, referenceNumber: `PD-${randomUUID()}` },
    });
    await db.propertyEntry.create({
      data: { registrationId: registration.id, occupancyType: 'OWNER', propertyType: 'LAND', propertyNumber: parcel },
    });
    const flat = await bill(owner, 30_000, null);

    const result = await within(() => dues.dues(parcel));
    expect(result.bills).toEqual([]);
    expect(result.unlinked).toEqual([expect.objectContaining({ paymentId: flat.id, remaining: 30_000 })]);
    expect(result.unlinkedTotal).toBe(30_000);
  });

  it('finds a parcel typed in Arabic digits on the card and its bill lines, asked in Latin digits', async () => {
    const latin = String(10_000 + Math.floor(Math.random() * 80_000));
    const arabic = latin.replace(/[0-9]/g, (d) => String.fromCharCode(0x0660 + Number(d)));
    const owner = await person('منى', 'تجربة');
    const registration = await db.registration.create({
      data: { citizenId: owner, referenceNumber: `PD-${randomUUID()}` },
    });
    await db.propertyEntry.create({
      data: { registrationId: registration.id, occupancyType: 'OWNER', propertyType: 'LAND', propertyNumber: arabic },
    });
    const onLine = await bill(owner, 40_000, lines([arabic, 40, '0101']));
    const flat = await bill(owner, 10_000, null);

    // The schema has already turned «٤٢٠» into 420 by the time the service is asked.
    const result = await within(() => dues.dues(latin));
    expect(result.bills).toEqual([expect.objectContaining({ paymentId: onLine.id, onParcel: 40_000, unitCodes: ['0101'] })]);
    expect(result.unlinked).toEqual([expect.objectContaining({ paymentId: flat.id })]);
  });

  describe('a bill with charges is read by them (BF-14)', () => {
    type Charge = { amount: number; line: unknown; penaltyOf?: number; unitKey?: string | null };
    const unitLine = (propertyNumber: string, unitCode: string) => ({
      propertyNumber,
      propertyType: 'BUILDING',
      unitType: 'APARTMENT',
      unitArea: null,
      unitCode,
    });
    /** A bill whose amount is the sum of its charges, its lines TIERED (no amount, no area), as BF-12 writes one. */
    const charged = async (citizenId: string, specs: Charge[], assessment: unknown = null) => {
      const amount = specs.reduce((sum, spec) => sum + spec.amount, 0);
      const created = await bill(citizenId, amount, assessment);
      const chargeIds: string[] = [];
      for (const [index, spec] of specs.entries()) {
        const penaltyOf = spec.penaltyOf === undefined ? null : chargeIds[spec.penaltyOf]!;
        const { id } = await db.feeCharge.create({
          data: {
            kind: penaltyOf ? 'LATE_PENALTY' : 'DIRECT',
            periodKey: '2027',
            unitKey: spec.unitKey === undefined ? `line:${randomUUID()}` : spec.unitKey,
            liableCitizenId: citizenId,
            amount: spec.amount,
            billId: created.id,
            line: spec.line as never,
            penaltyOfChargeId: penaltyOf,
            raisedAt: new Date(Date.UTC(2027, 0, 1, 8, index)),
          },
          select: { id: true },
        });
        chargeIds.push(id);
      }
      return { billId: created.id, chargeIds };
    };
    const pay = (billId: string, amount: number) =>
      within(() =>
        payments.record({
          audit: (movement) => ({
            actorId: clerk,
            actorType: 'STAFF',
            action: 'PAYMENT_CONFIRMED',
            entityType: 'Payment',
            entityId: billId,
            after: { receiptNumber: movement.receiptNumber },
          }),
          paymentId: billId,
          amount,
          method: 'CASH',
          recordedById: clerk,
        }),
      );
    const tiered = (...entries: Array<[string, string]>) => ({
      ...lines(),
      basis: 'TIERED_AREA',
      lines: entries.map(([propertyNumber, unitCode]) => unitLine(propertyNumber, unitCode)),
    });

    it('gives each parcel exactly what its charges owe, not a share of the bill by its lines', async () => {
      const [a, b] = [`5${randomUUID().slice(0, 5)}`, `6${randomUUID().slice(0, 5)}`];
      const owner = await person('رامي', 'تجربة');
      // Split by lines, this bill read 200,000 on each parcel.
      const { billId, chargeIds } = await charged(
        owner,
        [
          { amount: 300_000, line: unitLine(a, '0101') },
          { amount: 100_000, line: unitLine(b, '0201') },
        ],
        tiered([a, '0101'], [b, '0201']),
      );

      const onA = await within(() => dues.dues(a));
      expect(onA.total).toBe(300_000);
      expect(onA.bills).toEqual([
        expect.objectContaining({
          paymentId: billId,
          remaining: 400_000,
          onParcel: 300_000,
          unitCodes: ['0101'],
          wholeBill: false,
          charges: [{ chargeId: chargeIds[0], kind: 'DIRECT', periodKey: '2027', unitCode: '0101', personLevel: false, owed: 300_000 }],
        }),
      ]);
      expect((await within(() => dues.dues(b))).total).toBe(100_000);

      // Paid in the charges' own order: the first charge in full, 50,000 of the second.
      await pay(billId, 350_000);
      const paidA = await within(() => dues.dues(a));
      expect(paidA).toMatchObject({ total: 0, bills: [], unlinked: [] });
      expect(await within(() => dues.dues(b))).toMatchObject({
        total: 50_000,
        bills: [expect.objectContaining({ paymentId: billId, remaining: 50_000, onParcel: 50_000, wholeBill: true })],
      });
    });

    it('lists a person-level charge on each of its parcels in full, once, never also as unlinked', async () => {
      const [a, b] = [`3${randomUUID().slice(0, 5)}`, `4${randomUUID().slice(0, 5)}`];
      const owner = await person('نادر', 'تجربة');
      const registration = await db.registration.create({ data: { citizenId: owner, referenceNumber: `PD-${randomUUID()}` } });
      await db.propertyEntry.create({
        data: { registrationId: registration.id, occupancyType: 'OWNER', propertyType: 'BUILDING', propertyNumber: a },
      });
      // A FLAT charge: no unit key, its units under `line.units`, and a bill with no lines.
      const { billId } = await charged(owner, [
        { amount: 25_000, unitKey: null, line: { units: [unitLine(a, '0101'), unitLine(b, '0201')] } },
      ]);

      for (const parcel of [a, b]) {
        const result = await within(() => dues.dues(parcel));
        expect(result.bills).toEqual([
          expect.objectContaining({ paymentId: billId, onParcel: 25_000, charges: [expect.objectContaining({ personLevel: true })] }),
        ]);
        expect(result.unlinked).toEqual([]);
      }
    });

    it('keeps a late penalty on the parcel after its charge is paid', async () => {
      const parcel = `2${randomUUID().slice(0, 5)}`;
      const owner = await person('هدى', 'تجربة');
      const { billId, chargeIds } = await charged(
        owner,
        [
          { amount: 100_000, line: unitLine(parcel, '0101') },
          { amount: 10_000, line: null, unitKey: null, penaltyOf: 0 },
        ],
        tiered([parcel, '0101']),
      );
      // Fees before penalties (S3): the fee is paid, the penalty still owed.
      await pay(billId, 100_000);
      expect(await within(() => dues.dues(parcel))).toMatchObject({
        total: 10_000,
        bills: [
          expect.objectContaining({
            onParcel: 10_000,
            charges: [expect.objectContaining({ chargeId: chargeIds[1], kind: 'LATE_PENALTY', unitCode: '0101', owed: 10_000 })],
          }),
        ],
      });
    });
  });
});
