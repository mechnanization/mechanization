import { Client } from 'pg';
import { municipalToday } from '@mechanization/shared-schemas';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { PrismaClient as TenantPrismaClient } from '../../../generated/tenant-client';
import { TenantContextService } from '../../../infrastructure/context/tenant-context.service';
import { migrateTenantSchema } from '../../../infrastructure/prisma/tenant-migrator';
import { tenantTestClient } from '../../../infrastructure/prisma/tenant-test-client';
import type { RedisCacheService } from '../../../infrastructure/cache/redis-cache.service';
import type { WhishGateway } from '../../../domain/interfaces/whish-gateway.interface';
import type { AuditService } from '../audit/audit.service';
import type { PaymentLedgerService } from '../fees/payment-ledger.service';
import { feeServices } from '../fees/fee-services.testing';
import { DataQualityService } from './data-quality.service';

/**
 * «شغور بحاجة إلى تأكيد» in «ملاحظات الجودة» (BF-2A, D8): one finding per
 * building with flats whose vacancy relief nobody confirmed this calendar year,
 * counting them and the lapsed ones, and none for a building whose flats are
 * all confirmed this year or lived in.
 *
 * Set `TEST_DATABASE_URL` to run it (Postgres 17). Never point it at staging.
 */
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const SCHEMA = 'tenant_vacancies_to_confirm_spec';
const describeIfDb = TEST_DATABASE_URL ? describe : describe.skip;

jest.setTimeout(60_000);
const SETUP_TIMEOUT_MS = 240_000;

describeIfDb('vacancies to confirm, in «ملاحظات الجودة»', () => {
  let ddl: Client;
  let db: TenantPrismaClient;
  let context: TenantContextService;
  let quality: DataQualityService;
  let held: string;
  let settled: string;

  const scoped = <T>(work: () => Promise<T>): Promise<T> =>
    context.run({ tenantId: 'spec', tenantSlug: 'vacancies', schemaName: SCHEMA, prisma: db }, work);
  const year = Number(municipalToday().slice(0, 4));

  beforeAll(async () => {
    ddl = new Client({ connectionString: TEST_DATABASE_URL });
    await ddl.connect();
    await ddl.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await migrateTenantSchema(ddl, SCHEMA);
    db = tenantTestClient(TEST_DATABASE_URL!, SCHEMA);
    context = new TenantContextService();
    const emitter = { emit: jest.fn() } as unknown as EventEmitter2;
    const { fees } = feeServices(
      context,
      emitter,
      {} as WhishGateway,
      {
        get: jest.fn().mockResolvedValue(null),
        set: jest.fn().mockResolvedValue(undefined),
        invalidatePrefix: jest.fn().mockResolvedValue(undefined),
      } as unknown as RedisCacheService,
      {} as PaymentLedgerService,
      { recordInTransaction: jest.fn(), record: jest.fn() } as unknown as AuditService,
    );
    quality = new DataQualityService(
      context,
      { proposals: jest.fn().mockResolvedValue({ total: 0, items: [] }) } as never,
      emitter,
      { get: jest.fn().mockResolvedValue(null), set: jest.fn(), invalidatePrefix: jest.fn() } as never,
      { getOrThrow: () => 0 } as never,
      fees,
    );

    const building = (parcelNumber: string) =>
      db.building.create({
        data: { parcelNumber, codeSuffix: 'A', code: `V-${parcelNumber}-A`, structureType: 'RESIDENTIAL_BUILDING' },
        select: { id: true },
      });
    const flat = (buildingId: string, sequence: number, unitStatus: string) =>
      db.unit.create({
        data: { buildingId, floor: 1, sequence, unitCode: `010${sequence}`, unitType: 'APARTMENT', unitStatus: unitStatus as never },
        select: { id: true },
      });
    const confirm = (unitId: string, observedAt: Date) =>
      db.unitVacancyConfirmation.create({ data: { unitId, observedAt, previousUnitStatus: 'VACANT' } });

    held = (await building('701')).id;
    // Lapsed: confirmed last year.
    await confirm((await flat(held, 1, 'VACANT')).id, new Date(Date.UTC(year - 1, 5, 1, 9)));
    // The owner's word alone, and «قيد الإنجاز» with it.
    await flat(held, 2, 'VACANT');
    await flat(held, 3, 'UNDER_CONSTRUCTION');
    // Lived in: not a claim.
    await flat(held, 4, 'OWNER_OCCUPIED');
    // An inspector's report this year (D-5): waiting for the office, not lapsed.
    await db.unitVacancyConfirmation.create({
      data: { unitId: (await flat(held, 5, 'VACANT')).id, observedAt: new Date(Date.UTC(year, 0, 5, 9)), awaitingConfirmation: true, previousUnitStatus: 'VACANT' },
    });

    settled = (await building('702')).id;
    await confirm((await flat(settled, 1, 'VACANT')).id, new Date(Date.UTC(year, 0, 5, 9)));
  }, SETUP_TIMEOUT_MS);

  afterAll(async () => {
    await db?.$disconnect();
    await ddl?.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await ddl?.end();
  }, SETUP_TIMEOUT_MS);

  it('names each building once, with how many flats wait, how many lapsed and how many are reports, and never one confirmed this year', async () => {
    const findings = (await scoped(() => quality.findings())).items.filter((finding) => finding.kind === 'VACANCIES_TO_CONFIRM');

    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({
      subjectKey: `${held}:${year}`,
      severity: 'MEDIUM',
      dismissable: false,
      subjects: [expect.objectContaining({ kind: 'building', id: held })],
    });
    expect(findings[0]!.detail).toContain(`4 وحدة`);
    expect(findings[0]!.detail).toContain(`منها 1 انتهى تأكيدها`);
    expect(findings[0]!.detail).toContain(`1 أبلغ مراقب عن شغورها بانتظار تأكيد البلدية`);
    expect(findings.some((finding) => finding.subjects.some((subject) => subject.id === settled))).toBe(false);
  });
});
