import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import { heatmapQuerySchema, municipalToday, type Heatmap } from '@mechanization/shared-schemas';
import { TenantContextService } from '../../../../infrastructure/context/tenant-context.service';
import { tenantTestClient } from '../../../../infrastructure/prisma/tenant-test-client';
import { DashboardFixture } from '../dashboard-stats/dashboard-fixture.testing';
import { HeatmapService } from './heatmap.service';

/**
 * The heat map against a real Postgres (DR-17; docs/dashboard-statistics.md). The squares
 * and their limit are heatmap-grid.spec.ts's; here, what each unit adds and where it stands.
 *
 * The town: a pinned building of 5 units (4 flats, a shop) on a parcel whose own point is
 * far away; an unpinned one of 4 (3 shops, a flat), so placed by its parcel; a flat placed
 * by nothing; and a demolished building, not counted.
 */
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const describeIfDb = TEST_DATABASE_URL ? describe : describe.skip;

const SCHEMA = 'tenant_heatmap_spec';
const PIN = { latitude: 33.25, longitude: 35.27 };
const PARCEL = { latitude: 33.26, longitude: 35.27 };
const FAR = { latitude: 33.3, longitude: 35.3 };
const PAST = '2026-01-31';
const FUTURE = '2099-01-31';

describeIfDb('the heat map', () => {
  jest.setTimeout(180_000);

  let client: Client;
  let fixture: DashboardFixture;
  let prisma: ReturnType<typeof tenantTestClient>;
  const context = new TenantContextService();
  const service = new HeatmapService(context);
  const ask = (query: Record<string, unknown>): Promise<Heatmap> =>
    context.run({ tenantId: 't', tenantSlug: 't', schemaName: SCHEMA, prisma }, () => service.read(heatmapQuerySchema.parse(query)));

  let shopType: string;
  let flatType: string;
  let customShop: string;

  beforeAll(async () => {
    client = new Client({ connectionString: TEST_DATABASE_URL });
    await client.connect();
    fixture = new DashboardFixture(client, SCHEMA, municipalToday());
    await fixture.migrate();
    prisma = tenantTestClient(TEST_DATABASE_URL!, SCHEMA);
    await client.query('SET session_replication_role = replica');
    await seed();
    await client.query('SET session_replication_role = DEFAULT');
  });

  afterAll(async () => {
    await prisma?.$disconnect();
    await fixture?.drop();
    await client?.end();
  });

  async function seed() {
    const systemType = async (baseType: string) =>
      (await client.query<{ id: string }>('SELECT id FROM unit_types WHERE "isSystem" AND "baseType" = $1::"UnitType"', [baseType])).rows[0]!.id;
    shopType = await systemType('SHOP');
    flatType = await systemType('APARTMENT');
    customShop = await fixture.put('unit_types', { nameAr: 'مطعم تجريبي', baseType: 'SHOP', isSystem: false });

    await fixture.put('parcels', { parcelNumber: '1', ...FAR });
    await fixture.put('parcels', { parcelNumber: '2', ...PARCEL });
    const pinned = await fixture.building('A', PIN);
    // Half a pin is no pin: its parcel places it.
    const onParcel = await fixture.building('A', { parcelNumber: '2', code: '2-A', latitude: FAR.latitude });
    const nowhere = await fixture.building('A', { parcelNumber: '3', code: '3-A' });
    const demolished = await fixture.building('D', { ...PIN, lifecycleStatus: 'DEMOLISHED' });

    const surveyed = { surveyStatus: 'COMPLETE' };
    const home = await fixture.unit(pinned, 'OWNER_OCCUPIED', surveyed);
    const let_ = await fixture.unit(pinned, 'RENTED', surveyed);
    const unrecorded = await fixture.unit(pinned, null, { surveyStatus: 'VACANT_CONFIRMED' });
    const empty = await fixture.unit(pinned, 'VACANT');
    const shop = await fixture.unit(pinned, 'OWNER_OCCUPIED', { unitType: 'SHOP', unitTypeId: customShop });
    const secondHome = await fixture.unit(onParcel, 'RENTED', surveyed);
    for (let i = 0; i < 3; i += 1) await fixture.unit(onParcel, 'RENTED', { unitType: 'SHOP' });
    await fixture.unit(nowhere, 'VACANT');
    const gone = await fixture.unit(demolished, 'OWNER_OCCUPIED', surveyed);

    const household = (members: number | null, row: Record<string, unknown> = {}) =>
      fixture.put('users', { tenantSlug: 'x', kind: 'CITIZEN', residence: 'RESIDENT', firstName: 'أسرة', lastName: 'تجريبية', actualHouseholdMembers: members, ...row });
    const spell = (unitId: string, citizenId: string, role: string, row: Record<string, unknown> = {}) =>
      fixture.put('unit_occupancies', { unitId, citizenId, role, ...row });

    // Two homes: the owner-occupied one, though the tenancy is later.
    const twoHomes = await household(4);
    await spell(home, twoHomes, 'OWNER', { fromDate: '2020-01-01' });
    await spell(secondHome, twoHomes, 'TENANT', { fromDate: '2025-01-01' });
    await spell(let_, await household(5), 'TENANT');
    // The status was never recorded, so the owner is read as living there.
    await spell(unrecorded, await household(2), 'OWNER');
    // No home on the census: lets one flat, keeps another empty, works in a shop, left one, and lived in a demolished one.
    const landlord = await household(3);
    await spell(let_, landlord, 'OWNER');
    await spell(empty, landlord, 'OWNER');
    await spell(shop, landlord, 'OWNER');
    await spell(home, landlord, 'TENANT', { fromDate: '2019-01-01', toDate: '2019-12-31' });
    await spell(gone, landlord, 'OWNER');
    // Nobody's people: a file merged away, somebody living elsewhere, a household whose size was never asked.
    const merged = await household(7);
    await spell(home, merged, 'TENANT');
    await fixture.put('citizen_merges', { survivorId: twoHomes, absorbedId: merged, reason: 'x', footprint: '{}' });
    await spell(home, await household(6, { residence: 'NON_RESIDENT_OWNER' }), 'OWNER');
    await spell(home, await household(null), 'FREE_OCCUPANT');

    await seedBills(twoHomes, { home, let_, secondHome });
  }

  async function seedBills(citizenId: string, unit: Record<'home' | 'let_' | 'secondHome', string>) {
    const bill = (amount: number, row: Record<string, unknown> = {}) =>
      fixture.put('citizen_payments', { citizenId, title: 'رسم', amount, dueDate: PAST, paymentStatus: 'UNPAID', ...row });
    const charge = (billId: string, amount: number, unitId: string | null, row: Record<string, unknown> = {}) =>
      fixture.put('fee_charges', {
        billId,
        amount,
        unitId,
        unitKey: unitId && `unit:${unitId}`,
        kind: 'DIRECT',
        periodKey: 'ONCE',
        liableCitizenId: citizenId,
        ...row,
      });

    // 100 charged and 40 paid, with a late penalty of 10 that names no unit of its own.
    const partPaid = await bill(110, { paidAmount: 40 });
    const fee = await charge(partPaid, 100, unit.home);
    await fixture.put('payment_allocations', { chargeId: fee, amount: 40, paymentTransactionId: randomUUID() });
    await charge(partPaid, 10, null, { kind: 'LATE_PENALTY', penaltyOfChargeId: fee });
    // An old debt: the unit is on its line.
    const line = await fixture.arrearsLine(randomUUID(), 2020, 200, { unitId: unit.let_, unitCode: '2' });
    await charge(await bill(200, { arrearsLineId: line }), 200, null);
    // A person's, on no unit; and one a hidden square holds.
    await charge(await bill(50), 50, null);
    await charge(await bill(30), 30, unit.secondHome);
    // Not overdue, paid, cancelled, and in another currency.
    await charge(await bill(1000, { dueDate: FUTURE }), 1000, unit.home);
    await charge(await bill(1000, { paidAmount: 1000, paymentStatus: 'PAID' }), 1000, unit.home, { status: 'PAID' });
    await charge(
      await bill(1000, { paymentStatus: 'CANCELLED', cancelledAt: PAST, cancelledById: randomUUID(), cancellationReason: 'x' }),
      1000,
      unit.home,
      { status: 'CANCELLED' },
    );
    await charge(await bill(5, { currency: 'USD' }), 5, unit.home, { currency: 'USD' });
  }

  /** The whole answer, so a field added to it, an id or a parcel number included, fails here. */
  const town = { minUnits: 5, hiddenUnits: 4, unlocatedUnits: 1, valueWithoutUnit: 0, currency: null, otherCurrencies: [] };
  const atPin = (value: number, units = 5) => ({ latitude: expect.closeTo(PIN.latitude, 2), longitude: expect.closeTo(PIN.longitude, 2), value, units });

  it('counts units where their building is pinned, not where its parcel is, and hides the square of 4', async () => {
    expect(await ask({ layer: 'units' })).toEqual({ ...town, squares: [atPin(5)] });
  });

  it('drops the square of 5 too when the reader raises the minimum', async () => {
    expect(await ask({ layer: 'units', min: '6' })).toEqual({ ...town, minUnits: 6, hiddenUnits: 9, squares: [] });
  });

  it('puts each household once, at the home it lives in, and says how many people have none', async () => {
    expect(await ask({ layer: 'people' })).toEqual({ ...town, valueWithoutUnit: 3, squares: [atPin(4 + 5 + 2)] });
  });

  it('sums what is still owed on overdue bills in one currency, and says what stands on no unit', async () => {
    expect(await ask({ layer: 'arrears' })).toEqual({
      ...town,
      currency: 'LBP',
      valueWithoutUnit: 50,
      otherCurrencies: [{ currency: 'USD', overdue: 5 }],
      squares: [atPin(60 + 10 + 200)],
    });
  });

  it('gives the share of units surveyed', async () => {
    expect(await ask({ layer: 'survey' })).toEqual({ ...town, squares: [atPin(0.6)] });
  });

  it('shows every square for business types alone, placing an unpinned building by its parcel', async () => {
    expect(await ask({ layer: 'units', unitTypeIds: shopType })).toEqual({
      ...town,
      minUnits: null,
      hiddenUnits: 0,
      unlocatedUnits: 0,
      squares: [{ latitude: expect.closeTo(PARCEL.latitude, 2), longitude: expect.closeTo(PARCEL.longitude, 2), value: 3, units: 3 }],
    });
    // The custom type is its own, not its base's.
    expect((await ask({ layer: 'units', unitTypeIds: customShop })).squares).toEqual([atPin(1, 1)]);
  });

  it('keeps the limit when a dwelling type is among them, and on every other layer', async () => {
    expect(await ask({ layer: 'units', unitTypeIds: `${shopType},${flatType}` })).toEqual({ ...town, hiddenUnits: 8, squares: [] });
    expect(await ask({ layer: 'arrears', unitTypeIds: shopType })).toMatchObject({ minUnits: 5, hiddenUnits: 3, squares: [] });
  });

  it('does not let the types chosen move what stands on no unit', async () => {
    expect((await ask({ layer: 'people', unitTypeIds: shopType })).valueWithoutUnit).toBe(3);
    expect((await ask({ layer: 'arrears', unitTypeIds: shopType })).valueWithoutUnit).toBe(50);
  });

  it('refuses a type the municipality does not have', async () => {
    await expect(ask({ layer: 'units', unitTypeIds: `${shopType},${randomUUID()}` })).rejects.toMatchObject({ code: 'UNIT_TYPE_NOT_FOUND' });
  });
});
