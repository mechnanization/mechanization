import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { municipalPeriod } from '@mechanization/shared-schemas';
import { PrismaClient as TenantPrismaClient } from '../../../generated/tenant-client';
import { migrateTenantSchema } from '../../../infrastructure/prisma/tenant-migrator';
import { tenantTestClient } from '../../../infrastructure/prisma/tenant-test-client';
import { TenantContextService } from '../../../infrastructure/context/tenant-context.service';
import { feeServices, feeServicesInTenantScope, type FeeServices } from './fee-services.testing';
import type { FeeNoticesService } from './fee-notices.service';
import { PrismaAuditRepository } from '../../../infrastructure/repositories/audit.repository';
import { AuditService } from '../audit/audit.service';
import { RedisCacheService } from '../../../infrastructure/cache/redis-cache.service';
import type { WhishGateway } from '../../../domain/interfaces/whish-gateway.interface';
import { FeesService } from './fees.service';
import { PaymentLedgerService } from './payment-ledger.service';

/**
 * «INV-2610-0001» on the bills themselves, against real Postgres.
 *
 * `document-number.integration.spec.ts` proves the counter. This proves the
 * half that only exists as SQL: the `UPDATE … FROM ordered, assigned` that puts
 * the drawn block onto the rows `createMany` just wrote. Every test in the
 * project would pass with that statement matching nothing at all and every bill
 * left unnumbered, which is exactly the failure it has to rule out.
 */
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const SCHEMA = 'tenant_invoice_numbering_spec';
const describeIfDb = TEST_DATABASE_URL ? describe : describe.skip;

jest.setTimeout(60_000);
const SETUP_TIMEOUT_MS = 240_000;

describeIfDb('invoice numbering', () => {
  let ddl: Client;
  let db: TenantPrismaClient;
  /**
   * Every notice still active. These cases issue several fees of one basis and
   * target on purpose, each its own, so each confirms the others as different
   * fees, as a clerk must since the duplicate guard (finding F11).
   */
  const otherFees = async () =>
    (await db.feeNotice.findMany({ where: { isActive: true }, select: { id: true } })).map((notice) => notice.id);
  let fees: FeesService;
  let feeNotices: FeeNoticesService;
  let clerkId: string;

  const actor = () => ({ id: clerkId, role: 'SUPER_ADMIN' as const });
  const period = municipalPeriod();

  /** A citizen who can be billed a flat fee. */
  const citizen = async (name: string): Promise<string> => {
    const id = randomUUID();
    await db.user.create({
      data: { id, kind: 'CITIZEN', tenantSlug: 'numbering', firstName: name, lastName: 'الحاج' },
    });
    return id;
  };

  const numbersFor = async (noticeId: string): Promise<Array<string | null>> => {
    const rows = await db.citizenPayment.findMany({
      where: { feeNoticeId: noticeId },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: { invoiceNumber: true },
    });
    return rows.map((row) => row.invoiceNumber);
  };

  /**
   * The service as one municipality's requests reach it, over `client`: every
   * call inside a real tenant scope (`inTenantScope`), since issuing runs in
   * `runInTenantTransaction` (audit ARCH-01), which re-enters it.
   */
  const scopeContext = new TenantContextService();
  const feesOver = (client: TenantPrismaClient): FeeServices =>
    feeServicesInTenantScope(feeServices(
      scopeContext,
      { emit: jest.fn() } as unknown as EventEmitter2,
      {} as WhishGateway,
      {
        get: jest.fn().mockResolvedValue(null),
        set: jest.fn().mockResolvedValue(undefined),
        invalidatePrefix: jest.fn().mockResolvedValue(undefined),
      } as unknown as RedisCacheService,
      {} as PaymentLedgerService,
      {} as never,
    ), scopeContext, { tenantId: 'tenant-1', tenantSlug: 'numbering', schemaName: SCHEMA, prisma: client });

  beforeAll(async () => {
    ddl = new Client({ connectionString: TEST_DATABASE_URL });
    await ddl.connect();
    await ddl.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await migrateTenantSchema(ddl, SCHEMA);

    db = tenantTestClient(TEST_DATABASE_URL!, SCHEMA);
    ({ fees, feeNotices } = feesOver(db));

    clerkId = randomUUID();
    await db.user.create({
      data: {
        id: clerkId,
        kind: 'STAFF',
        tenantSlug: 'numbering',
        email: `clerk-${clerkId}@numbering.gov.lb`,
        firstName: 'موظف',
        lastName: 'الجباية',
        role: 'SUPER_ADMIN',
      },
    });
  }, SETUP_TIMEOUT_MS);

  afterAll(async () => {
    await db?.$disconnect();
    await ddl?.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await ddl?.end();
  }, SETUP_TIMEOUT_MS);

  it('numbers every bill a notice raises, in the order they were created', async () => {
    await Promise.all([citizen('أحمد'), citizen('ليلى'), citizen('سمير')]);

    const issued = await feeNotices.issue(
      {
        title: 'رسم النفايات',
        amount: 50_000,
        basis: 'FLAT',
        bearer: 'OWNER',
        frequency: 'ONCE',
        targetType: 'ALL_CITIZENS',
        dueDate: '2026-12-31',
      } as never,
      actor(),
    );

    const numbers = await numbersFor(issued.noticeId);
    expect(numbers).toHaveLength(issued.issued);
    expect(numbers.every((number) => number !== null)).toBe(true);
    // Contiguous, in creation order, all in this month's book.
    expect(numbers).toEqual(
      numbers.map((_, index) => `INV-${period}-${String(index + 1).padStart(4, '0')}`),
    );
  });

  it('carries on from where the last notice stopped', async () => {
    const before = await numbersFor(
      (
        await db.feeNotice.findFirstOrThrow({ orderBy: { createdAt: 'asc' }, select: { id: true } })
      ).id,
    );
    const highest = Number(before[before.length - 1]!.slice(-4));

    const issued = await feeNotices.issue(
      {
        title: 'رسم اللافتات',
        amount: 20_000,
        basis: 'FLAT',
        bearer: 'OWNER',
        frequency: 'ONCE',
        targetType: 'ALL_CITIZENS',
        dueDate: '2026-12-31',
        acknowledgedDuplicates: await otherFees(),
      } as never,
      actor(),
    );

    const numbers = await numbersFor(issued.noticeId);
    expect(numbers[0]).toBe(`INV-${period}-${String(highest + 1).padStart(4, '0')}`);
  });

  /*
    The guard `numberInvoices` takes `since` for. A bill raised before this
    change has no number and must keep none: handing it one now would put a
    document in front of an auditor under a number it was never issued with.
  */
  it('leaves a bill raised before the run unnumbered', async () => {
    const legacyCitizen = await citizen('خالد');
    const notice = await db.feeNotice.findFirstOrThrow({
      orderBy: { createdAt: 'desc' },
      select: { id: true, title: true, dueDate: true },
    });

    // A row of the shape 0079 inherited: same notice, same period, no number.
    const legacy = await db.citizenPayment.create({
      data: {
        citizenId: legacyCitizen,
        feeNoticeId: notice.id,
        title: notice.title,
        amount: 1,
        dueDate: notice.dueDate,
        periodKey: 'ONCE',
        createdAt: new Date('2026-01-01T00:00:00.000Z'),
      },
      select: { id: true },
    });

    await feeNotices.issue(
      {
        title: 'رسم ثالث',
        amount: 10_000,
        basis: 'FLAT',
        bearer: 'OWNER',
        frequency: 'ONCE',
        targetType: 'ALL_CITIZENS',
        dueDate: '2026-12-31',
        acknowledgedDuplicates: await otherFees(),
      } as never,
      actor(),
    );

    const after = await db.citizenPayment.findUniqueOrThrow({
      where: { id: legacy.id },
      select: { invoiceNumber: true },
    });
    expect(after.invoiceNumber).toBeNull();
  });

  it('numbers a one-off charge raised straight against a citizen', async () => {
    const id = await citizen('نادية');

    // A one-off charge writes its Tier 1 row in its own transaction (finance audit B4): a real tenant scope.
    const context = new TenantContextService();
    const charging = new FeesService(
      context,
      { emit: jest.fn() } as unknown as EventEmitter2,
      {
        get: jest.fn().mockResolvedValue(null),
        set: jest.fn().mockResolvedValue(undefined),
        invalidatePrefix: jest.fn().mockResolvedValue(undefined),
      } as unknown as RedisCacheService,
      {} as PaymentLedgerService,
      new AuditService(new PrismaAuditRepository(context), context, {} as never, {} as never),
    );
    const created = await context.run(
      { tenantId: 'tenant-1', tenantSlug: 'numbering', schemaName: SCHEMA, prisma: db },
      () =>
        charging.chargeIndividual({
          citizenId: id,
          title: 'رسم إشغال رصيف',
          amount: 75_000,
          dueDate: '2026-12-31',
          actor: actor(),
        }),
    );
    // «تكليف مباشر» is one person-level DIRECT charge on its bill, naming no source and no property (BF-14).
    const charges = await db.feeCharge.findMany({ where: { billId: created.id } });
    expect(charges).toHaveLength(1);
    expect(charges[0]).toMatchObject({ kind: 'DIRECT', status: 'OPEN', periodKey: 'ONCE', line: { source: 'DIRECT', reference: null, units: [] } });
    expect(Number(charges[0]!.amount)).toBe(75_000);

    const bill = await db.citizenPayment.findUniqueOrThrow({
      where: { id: created.id },
      select: { invoiceNumber: true },
    });
    expect(bill.invoiceNumber).toMatch(new RegExp(`^INV-${period}-\\d{4}$`));
  });

  /*
    An archived file takes no new fees — what archiving promises. A group notice
    skips it; «تكليف مباشر» and a notice aimed at the one person used to raise
    the bill (the direct charge) or call the file «غير موجود» (the notice).
  */
  it('raises no new fee on an archived file, by either path, and says why', async () => {
    const id = await citizen('مؤرشف');
    await db.user.update({ where: { id }, data: { isActive: false } });

    await expect(
      fees.chargeIndividual({ citizenId: id, title: 'رسم إشغال رصيف', amount: 75_000, dueDate: '2026-12-31', actor: actor() }),
    ).rejects.toMatchObject({ code: 'FEE_CITIZEN_ARCHIVED' });
    await expect(
      feeNotices.issue(
        {
          title: 'رسم فردي',
          amount: 20_000,
          basis: 'FLAT',
          bearer: 'OWNER',
          frequency: 'ONCE',
          targetType: 'INDIVIDUAL_CITIZEN',
          targetCitizenId: id,
          dueDate: '2026-12-31',
        } as never,
        actor(),
      ),
    ).rejects.toMatchObject({ code: 'FEE_CITIZEN_ARCHIVED' });

    expect(await db.citizenPayment.count({ where: { citizenId: id } })).toBe(0);
  });

  it('never gives two bills the same number', async () => {
    const rows = await db.citizenPayment.findMany({
      where: { invoiceNumber: { not: null } },
      select: { invoiceNumber: true },
    });
    const numbers = rows.map((row) => row.invoiceNumber!);

    expect(numbers.length).toBeGreaterThan(3);
    expect(new Set(numbers).size).toBe(numbers.length);
  });

  /*
    `createdAt` is a zoneless column, and the run's start reaches the statement
    as `timestamptz`. Compared as they were, the column went through the
    session's zone: right on a UTC database, and nothing matched — the issue
    rolled back — on one whose clock is set to Beirut. Only this client's
    sessions are moved, so the other suites sharing the database are not.
  */
  it('numbers the bills on a database whose clock is set to Beirut', async () => {
    const url = new URL(TEST_DATABASE_URL!);
    url.searchParams.set('options', '-c TimeZone=Asia/Beirut');
    const beirut = tenantTestClient(url.toString(), SCHEMA);
    try {
      const [session] = await beirut.$queryRaw<Array<{ tz: string }>>`SELECT current_setting('TimeZone') AS tz`;
      expect(session?.tz).toBe('Asia/Beirut');

      const issued = await feesOver(beirut).feeNotices.issue(
        {
          title: 'رسم الصرف الصحي',
          amount: 30_000,
          basis: 'FLAT',
          bearer: 'OWNER',
          frequency: 'ONCE',
          targetType: 'ALL_CITIZENS',
          dueDate: '2026-12-31',
          acknowledgedDuplicates: await otherFees(),
        } as never,
        actor(),
      );

      expect(issued.issued).toBeGreaterThan(0);
      expect(await numbersFor(issued.noticeId)).not.toContain(null);
    } finally {
      await beirut.$disconnect();
    }
  });

  /*
    The ceiling the first version hit: the numbers went into the statement as
    two bind variables per bill, a statement takes at most 32,767, and a
    town-wide notice of 16,384 bills or more rolled back whole — every month,
    for a recurring one. One `text[]` parameter has no such ceiling. Last in the
    file: it adds sixteen thousand citizens the tests above do not expect.
  */
  it('numbers a town-wide notice of more than 16,384 bills', async () => {
    const town = 16_500;
    for (let start = 0; start < town; start += 2_000) {
      await db.user.createMany({
        data: Array.from({ length: Math.min(2_000, town - start) }, (_, index) => ({
          id: randomUUID(),
          kind: 'CITIZEN' as const,
          tenantSlug: 'numbering',
          firstName: `مواطن ${start + index}`,
          lastName: 'البلدة',
        })),
      });
    }

    const issued = await feeNotices.issue(
      {
        title: 'رسم البلدة',
        amount: 10_000,
        basis: 'FLAT',
        bearer: 'OWNER',
        frequency: 'ONCE',
        targetType: 'ALL_CITIZENS',
        dueDate: '2026-12-31',
        acknowledgedDuplicates: await otherFees(),
      } as never,
      actor(),
    );

    expect(issued.issued).toBeGreaterThan(16_384);
    expect(await db.citizenPayment.count({ where: { feeNoticeId: issued.noticeId, invoiceNumber: null } })).toBe(0);
  }, 300_000);
});
