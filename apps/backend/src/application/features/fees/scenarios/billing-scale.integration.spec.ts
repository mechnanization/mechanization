import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { Client } from 'pg';
import type { EventEmitter2 } from '@nestjs/event-emitter';
import { feeScopeWarnings, type CreateFeeNotice } from '@mechanization/shared-schemas';
import { PrismaClient as TenantPrismaClient } from '../../../../generated/tenant-client';
import { TenantContextService } from '../../../../infrastructure/context/tenant-context.service';
import { migrateTenantSchema } from '../../../../infrastructure/prisma/tenant-migrator';
import { tenantTestClient } from '../../../../infrastructure/prisma/tenant-test-client';
import type { AuditService } from '../../audit/audit.service';
import type { PaymentLedgerService } from '../payment-ledger.service';
import { feeServices, feeServicesInTenantScope, type FeeServices } from '../fee-services.testing';
import { ledgerBreaches } from './ledger-invariants.testing';
import { throwawayDatabaseUrl } from './throwaway-database.testing';

/**
 * BF-70 «Scale» (D3-491): a town of 5,000 households, each owning and living in one flat, five flats to a building,
 * and one annual PER_UNIT notice on built property taken through the preview, the issue and the recurring run, each
 * timed. Every household is billed once each period, and the ledger invariants hold.
 *
 * The plan names no time budget (docs/billing-charges-plan.md §12 records what was measured). The ceiling here is a
 * loose guard against a regression by an order of magnitude, `BILLING_SCALE_CEILING_MS` (120 s a step by default),
 * not a budget. Seeded in bulk (`createMany`), synthetic people only.
 *
 * Opt-in, being slow: runs only when `BILLING_SCALE` is set (the number of households, e.g. `BILLING_SCALE=5000`),
 * and only against a throwaway Postgres 17 (`throwawayDatabaseUrl`).
 */
const TEST_DATABASE_URL = throwawayDatabaseUrl();
const HOUSEHOLDS = Number(process.env.BILLING_SCALE ?? 0);
const CEILING_MS = Number(process.env.BILLING_SCALE_CEILING_MS ?? 120_000);
const SCHEMA = 'tenant_billing_scale_spec';
const describeIfScale = TEST_DATABASE_URL && HOUSEHOLDS > 0 ? describe : describe.skip;

jest.setTimeout(900_000);
const FLATS_PER_BUILDING = 5;
const FILED = new Date('2025-06-01T08:00:00.000Z');

describeIfScale(`a town of ${HOUSEHOLDS} households: the preview, the issue and the run, timed (BF-70 «Scale»)`, () => {
  let ddl: Client;
  let db: TenantPrismaClient;
  let services: FeeServices;
  let clerkId: string;
  const timings: Record<string, number> = {};

  const timed = async <T>(step: string, work: () => Promise<T>): Promise<T> => {
    const start = performance.now();
    const result = await work();
    timings[step] = Math.round(performance.now() - start);
    return result;
  };

  beforeAll(async () => {
    ddl = new Client({ connectionString: TEST_DATABASE_URL });
    await ddl.connect();
    await ddl.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await migrateTenantSchema(ddl, SCHEMA);
    db = tenantTestClient(TEST_DATABASE_URL!, SCHEMA);
    const context = new TenantContextService();
    const scope = { tenantId: 'tenant-scale', tenantSlug: 'scale', schemaName: SCHEMA, prisma: db };
    services = feeServicesInTenantScope(
      feeServices(
        context,
        { emit: jest.fn() } as unknown as EventEmitter2,
        {} as never,
        {
          get: jest.fn().mockResolvedValue(null),
          set: jest.fn().mockResolvedValue(undefined),
          invalidatePrefix: jest.fn().mockResolvedValue(undefined),
        } as never,
        {} as PaymentLedgerService,
        { recordInTransaction: jest.fn(), record: jest.fn() } as unknown as AuditService,
      ),
      context,
      scope,
    );
    await db.systemSettings.create({ data: { baseCurrency: 'LBP' } });
    clerkId = randomUUID();
    await db.user.create({
      data: { id: clerkId, kind: 'STAFF', tenantSlug: 'scale', email: `clerk-${clerkId}@scale.test`, firstName: 'موظف', lastName: 'الجباية', role: 'SUPER_ADMIN' },
    });

    // The town, in bulk: households, their filings, buildings, flats, spells, cards and card lines.
    const people = Array.from({ length: HOUSEHOLDS }, (_, index) => ({
      citizenId: randomUUID(),
      registrationId: randomUUID(),
      cardId: randomUUID(),
      unitId: randomUUID(),
      index,
    }));
    const buildings = Array.from({ length: Math.ceil(HOUSEHOLDS / FLATS_PER_BUILDING) }, (_, index) => ({
      id: randomUUID(),
      parcel: String(10_000 + index),
    }));
    const buildingOf = (index: number) => buildings[Math.floor(index / FLATS_PER_BUILDING)]!;
    const chunked = async <T>(rows: T[], write: (chunk: T[]) => Promise<unknown>) => {
      for (let start = 0; start < rows.length; start += 1_000) await write(rows.slice(start, start + 1_000));
    };

    await timed('seed', async () => {
      await chunked(people, (chunk) =>
        db.user.createMany({
          data: chunk.map((person) => ({
            id: person.citizenId,
            kind: 'CITIZEN' as const,
            tenantSlug: 'scale',
            firstName: 'مكلّف',
            lastName: `رقم ${person.index + 1}`,
            residence: 'RESIDENT' as const,
          })),
        }),
      );
      await chunked(people, (chunk) =>
        db.registration.createMany({
          data: chunk.map((person) => ({
            id: person.registrationId,
            citizenId: person.citizenId,
            referenceNumber: `SCALE-${person.index}`,
            status: 'APPROVED' as const,
            submittedAt: FILED,
          })),
        }),
      );
      await chunked(buildings, (chunk) =>
        db.building.createMany({
          data: chunk.map((building) => ({
            id: building.id,
            parcelNumber: building.parcel,
            codeSuffix: 'A',
            code: `S-${building.parcel}-A`,
            structureType: 'RESIDENTIAL_BUILDING' as const,
            unitsTotal: FLATS_PER_BUILDING,
            unitsSurveyed: FLATS_PER_BUILDING,
          })),
        }),
      );
      await chunked(people, (chunk) =>
        db.unit.createMany({
          data: chunk.map((person) => {
            const sequence = (person.index % FLATS_PER_BUILDING) + 1;
            return {
              id: person.unitId,
              buildingId: buildingOf(person.index).id,
              floor: sequence,
              sequence,
              unitCode: `0${sequence}01`,
              unitType: 'APARTMENT' as const,
              unitArea: 80 + (person.index % 5) * 10,
              levels: 1,
              unitStatus: 'OWNER_OCCUPIED' as const,
              surveyStatus: 'COMPLETE' as const,
            };
          }),
        }),
      );
      await chunked(people, (chunk) =>
        db.unitOccupancy.createMany({
          data: chunk.map((person) => ({
            unitId: person.unitId,
            citizenId: person.citizenId,
            role: 'OWNER' as const,
            fromDate: FILED,
            registrationId: person.registrationId,
          })),
        }),
      );
      await chunked(people, (chunk) =>
        db.propertyEntry.createMany({
          data: chunk.map((person) => ({
            id: person.cardId,
            registrationId: person.registrationId,
            occupancyType: 'OWNER' as const,
            propertyType: 'BUILDING' as const,
            propertyNumber: buildingOf(person.index).parcel,
            buildingId: buildingOf(person.index).id,
          })),
        }),
      );
      await chunked(people, (chunk) =>
        db.buildingUnit.createMany({
          data: chunk.map((person) => ({
            propertyEntryId: person.cardId,
            unitType: 'APARTMENT' as const,
            floor: String((person.index % FLATS_PER_BUILDING) + 1),
            unitArea: 80 + (person.index % 5) * 10,
            unitStatus: 'OWNER_OCCUPIED' as const,
            unitId: person.unitId,
          })),
        }),
      );
    });
  }, 900_000);

  afterAll(async () => {
    console.log(`BF-70 scale, ${HOUSEHOLDS} households (ms): ${JSON.stringify(timings)}`);
    await db?.$disconnect();
    await ddl?.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await ddl?.end();
  }, 900_000);

  it('previews, issues and runs the notice for every household once, each step under the ceiling', async () => {
    const input = {
      title: 'رسم سنوي على كل شقة',
      amount: 100_000,
      basis: 'PER_UNIT',
      bearer: 'OCCUPANT',
      frequency: 'ANNUALLY',
      targetType: 'BUILDING_CATEGORY',
      targetCategories: ['BUILDING'],
      acknowledgedWarnings: feeScopeWarnings({ basis: 'PER_UNIT', bearer: 'OCCUPANT' }),
      dueDate: '2026-03-31',
    } as unknown as CreateFeeNotice;

    const preview = await timed('preview', () => services.feeNotices.previewNotice(input));
    const issued = await timed('issue', () => services.feeNotices.issue({ ...input, clientRequestId: randomUUID() }, { id: clerkId, role: 'SUPER_ADMIN' }));
    await timed('run', () => services.recurringBilling.runRecurringBilling(new Date('2027-04-15T09:00:00.000Z')));

    const billed = async (periodKey: string) => db.citizenPayment.count({ where: { feeNoticeId: issued.noticeId, periodKey } });
    expect({
      previewed: preview.billedCitizens,
      revenue: preview.expectedRevenue,
      issued: await billed('2026'),
      run: await billed('2027'),
    }).toEqual({ previewed: HOUSEHOLDS, revenue: HOUSEHOLDS * 100_000, issued: HOUSEHOLDS, run: HOUSEHOLDS });
    expect(await ledgerBreaches(db)).toEqual([]);
    for (const step of ['preview', 'issue', 'run']) expect({ step, ms: timings[step]! < CEILING_MS }).toEqual({ step, ms: true });
  });
});
