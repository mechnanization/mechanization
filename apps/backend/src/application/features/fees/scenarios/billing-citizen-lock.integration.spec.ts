import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import type { EventEmitter2 } from '@nestjs/event-emitter';
import { PrismaClient as TenantPrismaClient } from '../../../../generated/tenant-client';
import { TenantContextService } from '../../../../infrastructure/context/tenant-context.service';
import { migrateTenantSchema } from '../../../../infrastructure/prisma/tenant-migrator';
import { tenantTestClient } from '../../../../infrastructure/prisma/tenant-test-client';
import { PrismaAuditRepository } from '../../../../infrastructure/repositories/audit.repository';
import { AuditService } from '../../audit/audit.service';
import { CitizenMergeService } from '../../citizens/citizen-merge.service';
import { TreasuryLedgerService } from '../../treasury/treasury-ledger.service';
import { feeServices, feeServicesInTenantScope, type FeeServices } from '../fee-services.testing';
import { PaymentLedgerService } from '../payment-ledger.service';
import { throwawayDatabaseUrl } from './throwaway-database.testing';

/**
 * Bill issuance against an archive and «دمج ملفين» (review of 2026-12-10, BF-12): `writeCharges` reads the people it
 * bills and writes their bills in one transaction, and a merge may commit between the two. It holds each billed
 * person's row (`FOR SHARE`) from the read to the commit, and the merge takes the notices it rewrites before the
 * people's rows, the order a recurring run takes them in. Three cases, each decided by the order the locks fall in:
 *
 * 1. a merge (its row lock and the archive of the absorbed file) holds the person while the bill is written: the bill is
 *    not written, and nothing is left on the absorbed file;
 * 2. a bill written first holds the merge until it commits, and the merge then refuses a preview made before it or
 *    moves the bill with the rest, never leaving it behind;
 * 3. a notice aimed at the absorbed person, locked by a run before it reaches the people's rows while a merge is
 *    taking the same two kinds of lock: no deadlock, whichever commits first.
 *
 * Runs only against a throwaway Postgres 17 (`throwawayDatabaseUrl`). Synthetic people only.
 */
const TEST_DATABASE_URL = throwawayDatabaseUrl();
const SCHEMA = 'tenant_billing_citizen_lock_spec';
const describeIfDb = TEST_DATABASE_URL ? describe : describe.skip;

jest.setTimeout(120_000);
const SETUP_TIMEOUT_MS = 300_000;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describeIfDb('billing against an archive and a merge', () => {
  let ddl: Client;
  let side: Client;
  let db: TenantPrismaClient;
  let context: TenantContextService;
  let services: FeeServices;
  let merges: CitizenMergeService;
  let adminId: string;
  const scope = () => ({ tenantId: 'tenant-lock', tenantSlug: 'lock', schemaName: SCHEMA, prisma: db });
  const within = <T>(work: () => Promise<T>): Promise<T> => context.run(scope(), work);
  const actor = () => ({ id: adminId, role: 'SUPER_ADMIN' as const });

  beforeAll(async () => {
    ddl = new Client({ connectionString: TEST_DATABASE_URL });
    await ddl.connect();
    await ddl.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await migrateTenantSchema(ddl, SCHEMA);
    side = new Client({ connectionString: TEST_DATABASE_URL });
    await side.connect();
    db = tenantTestClient(TEST_DATABASE_URL!, SCHEMA);
    context = new TenantContextService();

    const auditService = new AuditService(new PrismaAuditRepository(context), context, {} as never, {} as never);
    const payments = new PaymentLedgerService(context, auditService, new TreasuryLedgerService(context));
    const cache = {
      get: jest.fn().mockResolvedValue(null),
      set: jest.fn().mockResolvedValue(undefined),
      invalidatePrefix: jest.fn().mockResolvedValue(undefined),
    } as never;
    const events = { emit: jest.fn() } as unknown as EventEmitter2;
    services = feeServicesInTenantScope(feeServices(context, events, {} as never, cache, payments, auditService), context, scope());
    merges = new CitizenMergeService(context, events, auditService);
    await db.systemSettings.create({ data: { baseCurrency: 'LBP' } });
    adminId = randomUUID();
    await db.user.create({
      data: { id: adminId, kind: 'STAFF', tenantSlug: 'lock', email: `${adminId}@lock.gov.lb`, firstName: 'مدير', lastName: 'موظف', role: 'SUPER_ADMIN' },
    });
  }, SETUP_TIMEOUT_MS);

  afterAll(async () => {
    await side?.end();
    await db?.$disconnect();
    await ddl?.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await ddl?.end();
  }, SETUP_TIMEOUT_MS);

  /** The one man, filed twice: the kept file and the one a merge would absorb. */
  async function twoFiles() {
    const make = async (over: Record<string, unknown>) => {
      const id = randomUUID();
      await db.user.create({
        data: {
          id,
          kind: 'CITIZEN',
          tenantSlug: 'lock',
          firstName: 'حسين',
          middleName: 'علي',
          lastName: 'وطفى',
          phone: '+96176000001',
          referenceNumber: `LCK-2612-${randomUUID().slice(0, 6).toUpperCase()}`,
          ...over,
        },
      });
      return id;
    };
    return { keepId: await make({ motherName: null }), absorbId: await make({ motherName: 'كاملة كنعان' }) };
  }

  /** A yearly flat fee aimed at one person, as a notice row the run would read. */
  const noticeFor = (citizenId: string) =>
    db.feeNotice.create({
      data: {
        title: 'رسم فردي',
        amount: 50_000,
        basis: 'FLAT',
        frequency: 'ANNUALLY',
        targetType: 'INDIVIDUAL_CITIZEN',
        targetCitizenId: citizenId,
        dueDate: new Date('2026-03-31T00:00:00.000Z'),
        isActive: true,
      },
      select: { id: true },
    });

  const writeFor = async (noticeId: string, citizenId: string, tx: unknown) => {
    const plan = await services.feeNotices.planNotice({ amount: 50_000, basis: 'FLAT' }, [citizenId], '2027-01-01');
    expect(plan.bills.map((bill) => bill.citizenId)).toEqual([citizenId]);
    return services.feeNotices.writeCharges(tx as never, {
      notice: { id: noticeId, feeTypeId: null, title: 'رسم فردي', amount: 50_000, basis: 'FLAT', lateFeeApplies: true, latePenaltyPercent: 2 },
      dueDate: new Date('2027-03-31T00:00:00.000Z'),
      periodKey: '2027',
      issuedById: null,
      kind: 'PERIODIC',
      bills: plan.bills,
    });
  };

  const mergeIt = async (keepId: string, absorbId: string) => {
    const preview = await within(() => merges.preview({ keepId, absorbId }));
    return within(() =>
      merges.merge({
        keepId,
        absorbId,
        reason: 'الشخص نفسه — الاسم واسم الأم والهاتف متطابقة',
        expected: { keep: preview.keep.version, absorb: preview.absorb.version },
        tenantSlug: 'lock',
        actor: actor(),
      }),
    );
  };

  it('a merge that holds the person while the bill is written leaves nothing on the absorbed file', async () => {
    const { keepId, absorbId } = await twoFiles();
    const notice = await noticeFor(absorbId);
    // The merge as it stands at its commit: both rows locked, the absorbed file archived — not yet committed.
    await side.query('BEGIN');
    await side.query(`SELECT id FROM "${SCHEMA}".users WHERE id IN ($1::uuid, $2::uuid) ORDER BY id FOR UPDATE`, [keepId, absorbId]);
    await side.query(`UPDATE "${SCHEMA}".users SET "isActive" = false WHERE id = $1::uuid`, [absorbId]);

    // The run reads the person while he still looks open to everybody else, then writes.
    let settled = false;
    const writing = db
      .$transaction((tx) => writeFor(notice.id, absorbId, tx), { timeout: 30_000, maxWait: 30_000 })
      .finally(() => {
        settled = true;
      });
    await sleep(500);
    expect(settled).toBe(false); // it waits for the merge's row, instead of writing under it
    await side.query('COMMIT');

    expect(await writing).toEqual({ bills: 0, charges: 0, units: 0 });
    expect(await db.citizenPayment.count({ where: { citizenId: absorbId } })).toBe(0);
    await db.feeNotice.update({ where: { id: notice.id }, data: { isActive: false } });
  });

  it('a bill written first holds the merge until it commits; the merge then moves it or refuses the stale preview, never strands it', async () => {
    const { keepId, absorbId } = await twoFiles();
    const notice = await noticeFor(absorbId);
    const preview = await within(() => merges.preview({ keepId, absorbId }));

    let written!: () => void;
    const inserted = new Promise<void>((resolve) => {
      written = resolve;
    });
    let release!: () => void;
    const hold = new Promise<void>((resolve) => {
      release = resolve;
    });
    const billing = db.$transaction(
      async (tx) => {
        const done = await writeFor(notice.id, absorbId, tx);
        written();
        await hold; // the transaction stays open with the bill inserted
        return done;
      },
      { timeout: 30_000, maxWait: 30_000 },
    );
    await inserted;

    let merged = false;
    const merging = within(() =>
      merges.merge({
        keepId,
        absorbId,
        reason: 'الشخص نفسه — الاسم واسم الأم والهاتف متطابقة',
        expected: { keep: preview.keep.version, absorb: preview.absorb.version },
        tenantSlug: 'lock',
        actor: actor(),
      }),
    ).then(
      () => 'MERGED',
      (error: { code?: string; response?: { code?: string } }) => error.code ?? error.response?.code ?? String(error),
    ).finally(() => {
      merged = true;
    });
    await sleep(500);
    expect(merged).toBe(false); // the merge waits for the bill's transaction
    release();
    expect(await billing).toMatchObject({ bills: 1 });
    // The preview was made before the bill: the merge refuses it, and nothing is lost.
    expect(await merging).toBe('MERGE_PREVIEW_STALE');
    expect(await db.citizenPayment.count({ where: { citizenId: absorbId } })).toBe(1);

    // Previewed again, the merge carries the bill with the rest.
    await mergeIt(keepId, absorbId);
    expect(await db.citizenPayment.count({ where: { citizenId: absorbId } })).toBe(0);
    expect(await db.citizenPayment.count({ where: { citizenId: keepId } })).toBe(1);
    await db.feeNotice.update({ where: { id: notice.id }, data: { isActive: false } });
  });

  it('a notice aimed at the absorbed person, locked by the run before the people, and a merge: no deadlock', async () => {
    const { keepId, absorbId } = await twoFiles();
    const notice = await noticeFor(absorbId);
    const preview = await within(() => merges.preview({ keepId, absorbId }));

    // The run's order: the notice's row first.
    let locked!: (pid: number) => void;
    const lockTaken = new Promise<number>((resolve) => {
      locked = resolve;
    });
    let release!: () => void;
    const hold = new Promise<void>((resolve) => {
      release = resolve;
    });
    const billing = db.$transaction(
      async (tx) => {
        await tx.$queryRawUnsafe(`SELECT id FROM "${SCHEMA}".fee_notices WHERE id = '${notice.id}'::uuid FOR UPDATE`);
        const [connection] = await tx.$queryRaw<Array<{ pid: number }>>`SELECT pg_backend_pid() AS pid`;
        locked(connection!.pid);
        await hold;
        // ... and then the people it bills.
        return writeFor(notice.id, absorbId, tx);
      },
      { timeout: 30_000, maxWait: 30_000 },
    );
    const billingPid = await lockTaken;

    const merging = within(() =>
      merges.merge({
        keepId,
        absorbId,
        reason: 'الشخص نفسه — الاسم واسم الأم والهاتف متطابقة',
        expected: { keep: preview.keep.version, absorb: preview.absorb.version },
        tenantSlug: 'lock',
        actor: actor(),
      }),
    );
    const outcomes = Promise.allSettled([billing, merging]);
    try {
      const deadline = Date.now() + 10_000;
      for (;;) {
        const waiting = await ddl.query(
          'SELECT 1 FROM pg_stat_activity WHERE $1 = ANY(pg_blocking_pids(pid))',
          [billingPid],
        );
        if (waiting.rowCount) break;
        if (Date.now() > deadline) throw new Error('the merge never queued behind the notice lock');
      }
    } finally {
      release();
      await outcomes;
    }
    const [billed, outcome] = await outcomes;

    expect(billed).toMatchObject({ status: 'fulfilled', value: { bills: 1 } });
    const onAbsorbed = await db.citizenPayment.count({ where: { citizenId: absorbId } });
    const onKept = await db.citizenPayment.count({ where: { citizenId: keepId } });
    if (outcome.status === 'fulfilled') {
      expect([onAbsorbed, onKept]).toEqual([0, 1]);
    } else {
      expect(outcome.reason).toMatchObject({ code: 'MERGE_PREVIEW_STALE' });
      expect([onAbsorbed, onKept]).toEqual([1, 0]);
    }
    await db.feeNotice.update({ where: { id: notice.id }, data: { isActive: false } });
  });
});
