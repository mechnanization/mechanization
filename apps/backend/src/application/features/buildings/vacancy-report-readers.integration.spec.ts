import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import { municipalToday } from '@mechanization/shared-schemas';
import { PrismaClient as TenantPrismaClient } from '../../../generated/tenant-client';
import { migrateTenantSchema } from '../../../infrastructure/prisma/tenant-migrator';
import { tenantSchemaRef } from '../../../infrastructure/prisma/tenant-schema-ref';
import { tenantTestClient } from '../../../infrastructure/prisma/tenant-test-client';
import { vacanciesToConfirm } from './census-worklists';
import { unitsUnderReview } from './unit-status';

/**
 * The readers of a vacancy report awaiting the office's confirmation (D-5,
 * FX-23): billing's rule (`unitsUnderReview` → `unprovenVacancy`) and its SQL
 * twin («شغور بحاجة إلى تأكيد», `unconfirmedVacancyScope`) must name the same
 * flats, and a report must never read as relief or as a lapsed confirmation.
 *
 * Set `TEST_DATABASE_URL` to run it (Postgres 17). Never point it at staging.
 */
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const SCHEMA = 'tenant_vacancy_report_readers_spec';
const describeIfDb = TEST_DATABASE_URL ? describe : describe.skip;

jest.setTimeout(60_000);
const SETUP_TIMEOUT_MS = 240_000;

describeIfDb('vacancy reports awaiting confirmation, as billing and the worklist read them (D-5)', () => {
  let ddl: Client;
  let db: TenantPrismaClient;
  const today = municipalToday();
  const year = Number(today.slice(0, 4));
  const units: Record<string, string> = {};
  let reporterId: string;
  let sequence = 0;

  const person = async (kind: 'STAFF' | 'CITIZEN', firstName: string, lastName: string) => {
    const id = randomUUID();
    await db.user.create({
      data: {
        id,
        kind,
        tenantSlug: 'vr',
        email: `${id}@vr.gov.lb`,
        firstName,
        lastName,
        ...(kind === 'STAFF' ? { role: 'FIELD_INSPECTOR' as never } : {}),
      },
    });
    return id;
  };

  beforeAll(async () => {
    ddl = new Client({ connectionString: TEST_DATABASE_URL });
    await ddl.connect();
    await ddl.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await migrateTenantSchema(ddl, SCHEMA);
    db = tenantTestClient(TEST_DATABASE_URL!, SCHEMA);

    reporterId = await person('STAFF', 'مراقب', 'ميداني');
    const tenantId = await person('CITIZEN', 'مستأجر', 'مسجَّل');
    const { id: buildingId } = await db.building.create({
      data: { parcelNumber: '941', codeSuffix: 'A', code: 'V-941-A', structureType: 'RESIDENTIAL_BUILDING' },
      select: { id: true },
    });

    const flat = async (key: string, unitStatus: string, vacancy?: { observedAt: Date; report: boolean }) => {
      sequence += 1;
      const { id } = await db.unit.create({
        data: { buildingId, floor: 1, sequence, unitCode: `01${String(sequence).padStart(2, '0')}`, unitType: 'APARTMENT', unitStatus: unitStatus as never },
        select: { id: true },
      });
      units[key] = id;
      if (vacancy) {
        await db.unitVacancyConfirmation.create({
          data: {
            unitId: id,
            observedAt: vacancy.observedAt,
            confirmedById: reporterId,
            awaitingConfirmation: vacancy.report,
            previousUnitStatus: 'VACANT',
          },
        });
      }
      return id;
    };
    const thisYear = new Date(Date.UTC(year, 0, 5, 9));
    const lastYear = new Date(Date.UTC(year - 1, 5, 1, 9));

    await flat('reportThisYear', 'VACANT', { observedAt: thisYear, report: true });
    await flat('reportLastYear', 'VACANT', { observedAt: lastYear, report: true });
    await flat('confirmedThisYear', 'VACANT', { observedAt: thisYear, report: false });
    await flat('confirmedLastYear', 'VACANT', { observedAt: lastYear, report: false });
    await flat('ownersWordAlone', 'VACANT');
    await flat('livedIn', 'OWNER_OCCUPIED');
    const occupied = await flat('reportWithTenant', 'VACANT', { observedAt: thisYear, report: true });
    await db.unitOccupancy.create({ data: { unitId: occupied, citizenId: tenantId, role: 'TENANT' } });
  }, SETUP_TIMEOUT_MS);

  afterAll(async () => {
    await db?.$disconnect();
    await ddl?.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await ddl?.end();
  }, SETUP_TIMEOUT_MS);

  const keyOf = (unitId: string) => Object.keys(units).find((key) => units[key] === unitId) ?? unitId;
  const worklist = () => vacanciesToConfirm(db as never, tenantSchemaRef(SCHEMA), { limit: 100, offset: 0 });

  it('holds a report in any year and a lapsed confirmation, and lets off only a confirmation of this year', async () => {
    const review = await unitsUnderReview(db as never, undefined, { judgedOn: today });
    const held = Object.fromEntries([...review.values()].filter((unit) => unit.unprovenVacancy).map((unit) => [keyOf(unit.unitId), unit.unprovenVacancy]));

    expect(held).toEqual({
      reportThisYear: { status: 'VACANT', confirmedYear: null, awaitingConfirmation: true },
      reportLastYear: { status: 'VACANT', confirmedYear: null, awaitingConfirmation: true },
      confirmedLastYear: { status: 'VACANT', confirmedYear: year - 1, awaitingConfirmation: false },
      ownersWordAlone: { status: 'VACANT', confirmedYear: null, awaitingConfirmation: false },
      reportWithTenant: { status: 'VACANT', confirmedYear: null, awaitingConfirmation: true },
    });
  });

  it('names the same flats in the worklist as billing holds, but for a conflict, which goes to «تعارض» instead', async () => {
    const review = await unitsUnderReview(db as never, undefined, { judgedOn: today });
    const billing = [...review.values()]
      .filter((unit) => unit.unprovenVacancy && unit.conflicts.length === 0)
      .map((unit) => keyOf(unit.unitId))
      .sort();
    const listed = (await worklist()).items.map((row) => keyOf(row.unitId)).sort();

    expect(listed).toEqual(billing);
    // A report on a flat a tenant lives in is held as a conflict (VACANCY_WITH_OCCUPANT), never offered for confirmation.
    expect(review.get(units.reportWithTenant!)?.conflicts).toEqual([{ kind: 'VACANCY_WITH_OCCUPANT' }]);
    expect(listed).not.toContain('reportWithTenant');
  });

  it('shows a report with its reporter and date, never as lapsed; lapsed first, then reports, then nothing on record', async () => {
    const page = await worklist();
    const rows = Object.fromEntries(page.items.map((row) => [keyOf(row.unitId), row]));

    expect(page.items.map((row) => keyOf(row.unitId))).toEqual(['confirmedLastYear', 'reportThisYear', 'reportLastYear', 'ownersWordAlone']);
    expect(page).toMatchObject({ total: 4, lapsed: 1, awaiting: 2 });
    expect(rows.reportThisYear).toMatchObject({
      unitStatus: 'VACANT',
      awaitingConfirmation: true,
      reportedOn: `${year}-01-05`,
      lapsedOn: null,
      officerId: reporterId,
      officerName: 'مراقب ميداني',
    });
    expect(rows.reportLastYear).toMatchObject({ awaitingConfirmation: true, reportedOn: `${year - 1}-06-01`, lapsedOn: null });
    expect(rows.confirmedLastYear).toMatchObject({ awaitingConfirmation: false, reportedOn: null, lapsedOn: `${year - 1}-06-01` });
    expect(rows.ownersWordAlone).toMatchObject({ awaitingConfirmation: false, reportedOn: null, lapsedOn: null });
  });
});
