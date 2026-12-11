import { randomUUID } from 'node:crypto';
import type { PrismaClient as TenantPrismaClient } from '../../../../generated/tenant-client';

/**
 * «بلدة الاختبار» — the synthetic town every billing scenario runs against (BF-03).
 *
 * About forty named households, each one a case the billing rules must get right:
 * an owner in his own flat, an owner who lets, a free occupant, a seasonal home,
 * vacant units with and without «تأكيد الشغور», a unit under construction, co-owners
 * by every method, a duplex, a house with and without its census unit, land, a
 * tent, an unsurveyed building, an exempt mosque, an uninhabitable flat, a flat
 * under review, real unit types (school, pharmacy, mosque) and a card-only shop,
 * a tenant who left, a flat sold, an estate, an institution, a non-resident owner,
 * an archived and a merged file, and two parcels in two zones. Synthetic data only:
 * no name, number or place here belongs to anyone.
 *
 * The rows are written the way the register writes them (a registration with its
 * cards and card lines linked to census units, the census OWNER/TENANT spells,
 * the unit's own status), so billing reads them through its real queries. Every
 * unit also carries its **facts** — who owns it in what part, who occupies it, its
 * state — which `expect-bills.testing.ts` checks every bill against.
 *
 * Adding a household: README.md beside this file.
 */

export type HouseholdKey = string;
export type UnitKey = string;

export interface Household {
  key: HouseholdKey;
  firstName: string;
  lastName: string;
  residence?: 'RESIDENT' | 'NON_RESIDENT_OWNER' | 'ESTATE' | 'INSTITUTION';
  /** Archived after it was filed: an archived file takes no new fees. */
  archived?: boolean;
  /** Merged into another household's file (the key of the file that stays). */
  mergedInto?: HouseholdKey;
}

/** A census unit and its truth. `status` is what the census and the cards agree on. */
interface TownUnit {
  key: UnitKey;
  unitType: 'APARTMENT' | 'SHOP' | 'OFFICE' | 'INDEPENDENT_HOUSE' | 'CLINIC' | 'WAREHOUSE' | 'GARAGE';
  /** A default unit type by its drawing key (`unit_type_entries.figureKey`): the unit is written with its base. */
  figure?: 'SCHOOL' | 'PHARMACY' | 'MOSQUE';
  area: number;
  levels?: number;
  status: 'OWNER_OCCUPIED' | 'RENTED' | 'FREE_OCCUPIED' | 'SEASONAL' | 'VACANT' | 'UNDER_CONSTRUCTION';
  owners: Array<{ household: HouseholdKey; shares?: number }>;
  ownerBillingMode?: 'EQUAL' | 'BY_SHARES' | 'RESPONSIBLE_OWNER';
  /** The responsible owner under RESPONSIBLE_OWNER. */
  responsible?: HouseholdKey;
  /** Live occupancy spells other than the owners'. */
  occupants?: Array<{ household: HouseholdKey; role: 'TENANT' | 'FREE_OCCUPANT' }>;
  /** Spells that ended: a tenant who left, the seller of a flat. Their cards are ended too. */
  former?: Array<{ household: HouseholdKey; role: 'OWNER' | 'TENANT' }>;
  /**
   * «تأكيد الشغور» on record: `true` observed on `VACANCY_OBSERVED`, in the
   * year the town's notices bill; an ISO instant to date it (a lapsed one, or
   * one at the edge of a year, BF-2A).
   */
  vacancyConfirmed?: boolean | string;
  /**
   * A vacancy report awaiting the office's confirmation (D-5): an inspector's
   * «شاغرة», dated like `vacancyConfirmed`. It settles the flat empty and proves
   * no relief in any year. Not with `vacancyConfirmed`: one row stands per unit.
   */
  vacancyReported?: boolean | string;
  /** «معفاة من الرسوم». */
  exempt?: 'PLACE_OF_WORSHIP' | 'PUBLIC_FACILITY';
  /** A current damage reading saying «غير صالحة للسكن». */
  uninhabitable?: boolean;
  /**
   * What the owner's own card says when it disagrees with the census — the
   * register's way into «يتطلب مراجعة» (a flat «مؤجرة» with no tenant).
   */
  ownerCardSays?: 'RENTED';
}

export interface TownBuilding {
  key: string;
  parcel: string;
  zone: 'Z1' | 'Z2';
  structureType: 'RESIDENTIAL_BUILDING' | 'COMMERCIAL_CENTER' | 'INDEPENDENT_HOUSE';
  units: TownUnit[];
}

/** A holding known only from a card: no census row behind it. */
export interface CardOnlyHolding {
  key: UnitKey;
  household: HouseholdKey;
  propertyType: 'HOUSE' | 'LAND' | 'TENT' | 'BUILDING';
  parcel: string;
  zone: 'Z1' | 'Z2';
  /** The card's own unit type (a HOUSE card's dwelling, a BUILDING card's one line). */
  unitType: 'INDEPENDENT_HOUSE' | 'SHOP' | null;
  area: number;
  /** A BUILDING card on a building the census has not counted: no units at all. */
  unsurveyed?: boolean;
  /**
   * What the card says of it. Absent: «مشغولة من المالك» on a HOUSE card, nothing
   * on the rest. «شاغرة» on a card no census unit backs claims relief nothing
   * can prove (BF-2A).
   */
  status?: 'VACANT' | 'UNDER_CONSTRUCTION';
}

const HOUSEHOLDS: Household[] = [
  { key: 'H01', firstName: 'سامر', lastName: 'الخطيب' },
  { key: 'H02', firstName: 'نادر', lastName: 'الحلبي' },
  { key: 'H03', firstName: 'رامي', lastName: 'عيسى' },
  { key: 'H04', firstName: 'وليد', lastName: 'منصور' },
  { key: 'H05', firstName: 'هدى', lastName: 'منصور' },
  { key: 'H06', firstName: 'جورج', lastName: 'نخلة' },
  { key: 'H07', firstName: 'فادي', lastName: 'حداد' },
  { key: 'H08', firstName: 'زياد', lastName: 'عون' },
  { key: 'H09', firstName: 'كمال', lastName: 'شمس' },
  { key: 'H10', firstName: 'باسل', lastName: 'ضاهر' },
  { key: 'H11', firstName: 'علي', lastName: 'ناصر' },
  { key: 'H12', firstName: 'حسن', lastName: 'ناصر' },
  { key: 'H13', firstName: 'مريم', lastName: 'سليمان' },
  { key: 'H14', firstName: 'لينا', lastName: 'سليمان' },
  { key: 'H15', firstName: 'خليل', lastName: 'بزي' },
  { key: 'H16', firstName: 'محمود', lastName: 'بزي' },
  { key: 'H17', firstName: 'عباس', lastName: 'فرحات' },
  { key: 'H18', firstName: 'طارق', lastName: 'زين' },
  { key: 'H19', firstName: 'نبيل', lastName: 'قانصو' },
  { key: 'H20', firstName: 'يوسف', lastName: 'قانصو' },
  { key: 'H21', firstName: 'إيلي', lastName: 'خوري' },
  { key: 'H22', firstName: 'سليم', lastName: 'حرب' },
  { key: 'H23', firstName: 'غسان', lastName: 'بدران' },
  { key: 'H24', firstName: 'أمل', lastName: 'شرف' },
  { key: 'H25', firstName: 'فؤاد', lastName: 'شرف' },
  { key: 'H26', firstName: 'ربيع', lastName: 'عطوي' },
  { key: 'H27', firstName: 'مدرسة النور', lastName: 'الخاصة', residence: 'INSTITUTION' },
  { key: 'H28', firstName: 'صيدلية', lastName: 'الشفاء', residence: 'RESIDENT' },
  { key: 'H29', firstName: 'رنا', lastName: 'مكي' },
  { key: 'H30', firstName: 'وقف مسجد', lastName: 'الإمام', residence: 'INSTITUTION' },
  { key: 'H31', firstName: 'أحمد', lastName: 'سرور', residence: 'ESTATE' },
  { key: 'H32', firstName: 'جمال', lastName: 'طه' },
  { key: 'H33', firstName: 'نزيه', lastName: 'مراد', residence: 'NON_RESIDENT_OWNER' },
  { key: 'H34', firstName: 'شوقي', lastName: 'رعد' },
  { key: 'H35', firstName: 'هاني', lastName: 'سكر' },
  { key: 'H36', firstName: 'عفيف', lastName: 'زعيتر' },
  { key: 'H37', firstName: 'سعاد', lastName: 'حمود' },
  { key: 'H38', firstName: 'بلال', lastName: 'شعيب' },
  { key: 'H39', firstName: 'مازن', lastName: 'دبوق' },
  { key: 'H40', firstName: 'وفاء', lastName: 'نعمة', archived: true },
  { key: 'H41', firstName: 'سامر', lastName: 'الخطيب', mergedInto: 'H01' },
];

const BUILDINGS: TownBuilding[] = [
  {
    key: 'B1',
    parcel: '101',
    zone: 'Z1',
    structureType: 'RESIDENTIAL_BUILDING',
    units: [
      { key: 'b1-01', unitType: 'APARTMENT', area: 120, status: 'OWNER_OCCUPIED', owners: [{ household: 'H01' }] },
      {
        key: 'b1-02',
        unitType: 'APARTMENT',
        area: 100,
        status: 'RENTED',
        owners: [{ household: 'H02' }],
        occupants: [{ household: 'H03', role: 'TENANT' }],
      },
      {
        key: 'b1-03',
        unitType: 'APARTMENT',
        area: 90,
        status: 'FREE_OCCUPIED',
        owners: [{ household: 'H04' }],
        occupants: [{ household: 'H05', role: 'FREE_OCCUPANT' }],
      },
      { key: 'b1-04', unitType: 'APARTMENT', area: 110, status: 'SEASONAL', owners: [{ household: 'H06' }] },
      {
        key: 'b1-05',
        unitType: 'APARTMENT',
        area: 95,
        status: 'VACANT',
        owners: [{ household: 'H07' }],
        vacancyConfirmed: true,
      },
      { key: 'b1-06', unitType: 'APARTMENT', area: 95, status: 'VACANT', owners: [{ household: 'H08' }] },
      { key: 'b1-07', unitType: 'APARTMENT', area: 130, status: 'UNDER_CONSTRUCTION', owners: [{ household: 'H09' }] },
      { key: 'b1-08', unitType: 'APARTMENT', area: 150, levels: 2, status: 'OWNER_OCCUPIED', owners: [{ household: 'H10' }] },
      {
        key: 'b1-09',
        unitType: 'APARTMENT',
        area: 100,
        status: 'OWNER_OCCUPIED',
        owners: [{ household: 'H11' }, { household: 'H12' }],
        ownerBillingMode: 'EQUAL',
      },
      {
        key: 'b1-10',
        unitType: 'APARTMENT',
        area: 100,
        status: 'OWNER_OCCUPIED',
        owners: [
          { household: 'H13', shares: 1800 },
          { household: 'H14', shares: 600 },
        ],
        ownerBillingMode: 'BY_SHARES',
      },
      {
        key: 'b1-11',
        unitType: 'APARTMENT',
        area: 100,
        status: 'OWNER_OCCUPIED',
        owners: [{ household: 'H15' }, { household: 'H16' }],
        ownerBillingMode: 'RESPONSIBLE_OWNER',
        responsible: 'H15',
      },
      {
        key: 'b1-12',
        unitType: 'APARTMENT',
        area: 80,
        status: 'OWNER_OCCUPIED',
        owners: [{ household: 'H17' }],
        uninhabitable: true,
      },
      {
        key: 'b1-13',
        unitType: 'APARTMENT',
        area: 85,
        status: 'OWNER_OCCUPIED',
        owners: [{ household: 'H18' }],
        ownerCardSays: 'RENTED',
      },
      {
        key: 'b1-15',
        unitType: 'APARTMENT',
        area: 100,
        status: 'OWNER_OCCUPIED',
        owners: [{ household: 'H23' }],
        former: [{ household: 'H22', role: 'OWNER' }],
      },
      {
        key: 'b1-16',
        unitType: 'APARTMENT',
        area: 100,
        status: 'VACANT',
        owners: [{ household: 'H25' }],
        former: [{ household: 'H24', role: 'TENANT' }],
      },
    ],
  },
  {
    key: 'B2',
    parcel: '202',
    zone: 'Z1',
    structureType: 'COMMERCIAL_CENTER',
    units: [
      { key: 'b2-shop', unitType: 'SHOP', area: 40, status: 'OWNER_OCCUPIED', owners: [{ household: 'H26' }] },
      {
        key: 'b2-school',
        unitType: 'OFFICE',
        figure: 'SCHOOL',
        area: 300,
        status: 'OWNER_OCCUPIED',
        owners: [{ household: 'H27' }],
      },
      {
        key: 'b2-pharmacy',
        unitType: 'SHOP',
        figure: 'PHARMACY',
        area: 50,
        status: 'RENTED',
        owners: [{ household: 'H28' }],
        occupants: [{ household: 'H29', role: 'TENANT' }],
      },
      {
        key: 'b2-mosque',
        unitType: 'OFFICE',
        figure: 'MOSQUE',
        area: 200,
        status: 'OWNER_OCCUPIED',
        owners: [{ household: 'H30' }],
        exempt: 'PLACE_OF_WORSHIP',
      },
    ],
  },
  {
    key: 'B3',
    parcel: '303',
    zone: 'Z2',
    structureType: 'RESIDENTIAL_BUILDING',
    units: [
      {
        key: 'b3-01',
        unitType: 'APARTMENT',
        area: 100,
        status: 'RENTED',
        owners: [{ household: 'H31' }],
        occupants: [{ household: 'H32', role: 'TENANT' }],
      },
      { key: 'b3-02', unitType: 'APARTMENT', area: 100, status: 'SEASONAL', owners: [{ household: 'H33' }] },
      { key: 'b3-03', unitType: 'APARTMENT', area: 100, status: 'OWNER_OCCUPIED', owners: [{ household: 'H40' }] },
    ],
  },
  {
    key: 'B4',
    parcel: '404',
    zone: 'Z2',
    structureType: 'INDEPENDENT_HOUSE',
    units: [
      { key: 'b4-house', unitType: 'INDEPENDENT_HOUSE', area: 180, status: 'OWNER_OCCUPIED', owners: [{ household: 'H34' }] },
    ],
  },
];

const CARD_ONLY: CardOnlyHolding[] = [
  { key: 'house-405', household: 'H35', propertyType: 'HOUSE', parcel: '405', zone: 'Z2', unitType: 'INDEPENDENT_HOUSE', area: 150 },
  { key: 'land-406', household: 'H36', propertyType: 'LAND', parcel: '406', zone: 'Z2', unitType: null, area: 800 },
  { key: 'tent-407', household: 'H37', propertyType: 'TENT', parcel: '407', zone: 'Z2', unitType: null, area: 20 },
  {
    key: 'unsurveyed-408',
    household: 'H38',
    propertyType: 'BUILDING',
    parcel: '408',
    zone: 'Z1',
    unitType: null,
    area: 0,
    unsurveyed: true,
  },
  { key: 'card-shop-409', household: 'H39', propertyType: 'BUILDING', parcel: '409', zone: 'Z1', unitType: 'SHOP', area: 30 },
];

/** What the harness knows about each unit, keyed the way a bill's lines name it. */
export interface UnitFacts {
  key: UnitKey;
  /** `unitId` for a census unit; null for a card-only holding. */
  unitId: string | null;
  /** How a line on a bill names it when it carries no `unitId`. */
  lineKey: string;
  status: string;
  owners: Array<{ citizenId: string; shares: number | null }>;
  /** Everyone with a live TENANT or FREE_OCCUPANT spell: normally one, two in a case that tests it. */
  occupants: Array<{ citizenId: string; role: 'TENANT' | 'FREE_OCCUPANT' }>;
}

export interface Town {
  citizen(key: HouseholdKey): string;
  /** The household a citizen id belongs to, for readable diffs. */
  household(citizenId: string): HouseholdKey;
  unit(key: UnitKey): string;
  /** A sector's id by its code (`Z1`, `Z2`): what a notice aimed at a place names (BF-26). */
  zone(code: 'Z1' | 'Z2'): string;
  /**
   * A unit type's id (BF-24): a default type by its drawing key (`PHARMACY`), or the system type of a base
   * (`{ base: 'SHOP' }`, «محل»), which a unit nobody typed is read as.
   */
  unitType(type: NonNullable<TownUnit['figure']> | { base: TownUnit['unitType'] }): string;
  facts: UnitFacts[];
  clerkId: string;
}

/** How a bill's line names a unit with no `unitId`: its card's رقم العقار and the unit's code, or its kind. */
export function lineKeyOf(line: { propertyNumber: string | null; propertyType: string; unitCode?: string | null }): string {
  return line.unitCode ? `${line.propertyNumber}#${line.unitCode}` : `${line.propertyType}:${line.propertyNumber}`;
}

/** What the writers share: the ids handed out so far, and the facts gathered. */
interface TownContext {
  db: TenantPrismaClient;
  tenantSlug: string;
  clerkId: string;
  ids: Map<HouseholdKey, string>;
  registrations: Map<HouseholdKey, string>;
  unitIds: Map<UnitKey, string>;
  facts: UnitFacts[];
  unitTypeEntries: Array<{ id: string; figureKey: string | null; baseType: string; isSystem: boolean }>;
  zoneIds: Map<'Z1' | 'Z2', string>;
}

const contexts = new WeakMap<Town, TownContext>();
const FILED = new Date('2025-06-01T08:00:00.000Z');
/**
 * When a `vacancyConfirmed: true` flat was found empty: in 2026, the year the
 * town's notices bill, since a confirmation counts for its calendar year alone
 * (BF-2A, D8).
 */
const VACANCY_OBSERVED = new Date('2026-01-10T08:00:00.000Z');
const ENDED = new Date('2025-09-01T08:00:00.000Z');

/**
 * Writes the town into the schema `db` is pinned to. One registration per
 * household, filed before the first notice, so every card is current.
 */
export async function buildTown(db: TenantPrismaClient, tenantSlug: string): Promise<Town> {
  const clerkId = randomUUID();
  await db.user.create({
    data: {
      id: clerkId,
      kind: 'STAFF',
      tenantSlug,
      email: `clerk-${clerkId}@town.test`,
      firstName: 'موظف',
      lastName: 'الجباية',
      role: 'SUPER_ADMIN',
    },
  });
  const ctx: TownContext = {
    db,
    tenantSlug,
    clerkId,
    ids: new Map(),
    registrations: new Map(),
    unitIds: new Map(),
    facts: [],
    unitTypeEntries: await db.unitTypeEntry.findMany({
      select: { id: true, figureKey: true, baseType: true, isSystem: true },
    }),
    zoneIds: new Map(),
  };

  // Zones list their parcels (`zones.parcelNumbers`), as the map writes them.
  for (const zone of ['Z1', 'Z2'] as const) {
    const parcels = [
      ...BUILDINGS.filter((building) => building.zone === zone).map((building) => building.parcel),
      ...CARD_ONLY.filter((holding) => holding.zone === zone).map((holding) => holding.parcel),
    ];
    const row = await db.zone.create({
      data: { name: `قطاع ${zone}`, code: zone, color: '#2563eb', parcelNumbers: parcels },
      select: { id: true },
    });
    ctx.zoneIds.set(zone, row.id);
  }

  const town: Town = {
    citizen: (key) => {
      const id = ctx.ids.get(key);
      if (!id) throw new Error(`No household ${key} in the town`);
      return id;
    },
    household: (citizenId) => [...ctx.ids].find(([, id]) => id === citizenId)?.[0] ?? citizenId,
    unit: (key) => {
      const id = ctx.unitIds.get(key);
      if (!id) throw new Error(`No census unit ${key} in the town`);
      return id;
    },
    zone: (code) => {
      const id = ctx.zoneIds.get(code);
      if (!id) throw new Error(`No sector ${code} in the town`);
      return id;
    },
    unitType: (type) => {
      const entry =
        typeof type === 'string'
          ? ctx.unitTypeEntries.find((row) => row.figureKey === type)
          : ctx.unitTypeEntries.find((row) => row.isSystem && row.baseType === type.base);
      if (!entry) throw new Error(`No unit type ${JSON.stringify(type)}: has migration 0111 run?`);
      return entry.id;
    },
    facts: ctx.facts,
    clerkId,
  };
  contexts.set(town, ctx);
  await extendTown(town, { households: HOUSEHOLDS, buildings: BUILDINGS, cardOnly: CARD_ONLY });
  return town;
}

/**
 * Adds households and buildings to a town already written — how a scenario
 * brings in a case of its own (two tenants in one flat) without changing what
 * the whole-town scenarios expect. Same writers, same facts.
 */
export async function extendTown(
  town: Town,
  more: { households?: Household[]; buildings?: TownBuilding[]; cardOnly?: CardOnlyHolding[] },
): Promise<void> {
  const ctx = contexts.get(town);
  if (!ctx) throw new Error('Not a town built by buildTown');
  const { db } = ctx;
  const households = more.households ?? [];

  for (const household of households) ctx.ids.set(household.key, randomUUID());
  await db.user.createMany({
    data: households.map((household) => ({
      id: town.citizen(household.key),
      kind: 'CITIZEN' as const,
      tenantSlug: ctx.tenantSlug,
      firstName: household.firstName,
      lastName: household.lastName,
      residence: household.residence ?? 'RESIDENT',
    })),
  });
  for (const household of households) {
    const registration = await db.registration.create({
      data: {
        citizenId: town.citizen(household.key),
        referenceNumber: `TOWN-${household.key}-${randomUUID().slice(0, 8)}`,
        status: 'APPROVED',
        submittedAt: FILED,
      },
      select: { id: true },
    });
    ctx.registrations.set(household.key, registration.id);
  }

  for (const building of more.buildings ?? []) await writeBuilding(ctx, town, building);
  for (const holding of more.cardOnly ?? []) await writeCardOnly(ctx, town, holding);

  // The file closed after filing, as the register closes it.
  for (const household of households) {
    if (!household.archived && !household.mergedInto) continue;
    await db.user.update({ where: { id: town.citizen(household.key) }, data: { isActive: false } });
    if (household.mergedInto) {
      await db.citizenMerge.create({
        data: {
          survivorId: town.citizen(household.mergedInto),
          absorbedId: town.citizen(household.key),
          reason: 'ملف مكرَّر للشخص نفسه',
          footprint: {},
          mergedById: ctx.clerkId,
        },
      });
    }
  }
}

/** A census building, its units, their spells and every holder's card. */
async function writeBuilding(ctx: TownContext, town: Town, building: TownBuilding): Promise<void> {
  const { db } = ctx;
  const house = building.structureType === 'INDEPENDENT_HOUSE';
  const row = await db.building.create({
    data: {
      parcelNumber: building.parcel,
      codeSuffix: 'A',
      code: `T-${building.parcel}-A`,
      structureType: building.structureType,
      unitsTotal: building.units.length,
      unitsSurveyed: building.units.length,
    },
    select: { id: true },
  });

  let sequence = 0;
  for (const unit of building.units) {
    sequence += 1;
    const unitCode = `01${String(sequence).padStart(2, '0')}`;
    const typed = unit.figure ? ctx.unitTypeEntries.find((entry) => entry.figureKey === unit.figure) : null;
    if (unit.figure && !typed) throw new Error(`No default unit type with figure ${unit.figure}: has migration 0111 run?`);
    const baseType = (typed?.baseType ?? unit.unitType) as never;
    const created = await db.unit.create({
      data: {
        buildingId: row.id,
        floor: 1,
        sequence,
        unitCode,
        unitType: baseType,
        unitTypeId: typed?.id ?? null,
        unitArea: unit.area,
        levels: unit.levels ?? 1,
        unitStatus: unit.status,
        surveyStatus: 'COMPLETE',
        ownerBillingMode: unit.ownerBillingMode ?? null,
        responsibleOwnerId: unit.responsible ? town.citizen(unit.responsible) : null,
        ...(unit.exempt ? { feeExemption: unit.exempt, feeExemptedAt: FILED, feeExemptedById: ctx.clerkId } : {}),
      },
      select: { id: true },
    });
    ctx.unitIds.set(unit.key, created.id);

    const spells = [
      ...unit.owners.map((owner) => ({ household: owner.household, role: 'OWNER' as const, shares: owner.shares ?? null, ended: false })),
      ...(unit.occupants ?? []).map((occupant) => ({ ...occupant, shares: null, ended: false })),
      ...(unit.former ?? []).map((former) => ({ ...former, shares: null, ended: true })),
    ];
    for (const spell of spells) {
      const endReason = spell.ended ? (spell.role === 'OWNER' ? 'OWNERSHIP_TRANSFERRED' : 'MOVED_OUT') : null;
      await db.unitOccupancy.create({
        data: {
          unitId: created.id,
          citizenId: town.citizen(spell.household),
          role: spell.role,
          shares: spell.shares,
          fromDate: FILED,
          toDate: spell.ended ? ENDED : null,
          endReason,
          registrationId: ctx.registrations.get(spell.household)!,
        },
      });
      // The holder's card: a «منزل» card on a house, else a «مبنى» card with one line for this unit.
      const ownerLine = spell.role === 'OWNER';
      await db.propertyEntry.create({
        data: {
          registrationId: ctx.registrations.get(spell.household)!,
          occupancyType: spell.role,
          propertyType: house ? 'HOUSE' : 'BUILDING',
          propertyNumber: building.parcel,
          buildingId: row.id,
          shares: spell.shares,
          ...(house ? { unitType: unit.unitType, unitArea: unit.area, unitStatus: ownerLine ? unit.status : null } : {}),
          endedAt: spell.ended ? ENDED : null,
          endReason,
          units: house
            ? undefined
            : {
                create: {
                  unitType: baseType,
                  floor: '1',
                  unitArea: unit.area,
                  // An owner's card states the unit's status; a tenant's card does not.
                  unitStatus: ownerLine ? (unit.ownerCardSays ?? unit.status) : null,
                  unitId: created.id,
                  endedAt: spell.ended ? ENDED : null,
                },
              },
        },
      });
    }

    const vacancy = unit.vacancyConfirmed || unit.vacancyReported;
    if (unit.vacancyConfirmed && unit.vacancyReported) throw new Error(`${unit.key}: a vacancy is confirmed or reported, not both`);
    if (vacancy) {
      await db.unitVacancyConfirmation.create({
        data: {
          unitId: created.id,
          observedAt: typeof vacancy === 'string' ? new Date(vacancy) : VACANCY_OBSERVED,
          confirmedById: ctx.clerkId,
          awaitingConfirmation: Boolean(unit.vacancyReported),
          previousUnitStatus: 'VACANT',
        },
      });
    }
    if (unit.uninhabitable) {
      await db.damageAssessment.create({
        // «غير صالحة للسكن» is the answer, not the level (0071 retired the level UNINHABITABLE).
        data: { unitId: created.id, level: 'RESTRICTED_USE', habitable: false, assessedAt: FILED, assessedById: ctx.clerkId },
      });
    }

    ctx.facts.push({
      key: unit.key,
      unitId: created.id,
      lineKey: `${building.parcel}#${unitCode}`,
      status: unit.status,
      owners: unit.owners.map((owner) => ({ citizenId: town.citizen(owner.household), shares: owner.shares ?? null })),
      occupants: (unit.occupants ?? []).map((occupant) => ({ citizenId: town.citizen(occupant.household), role: occupant.role })),
    });
  }
}

/** A holding known only from its card. */
async function writeCardOnly(ctx: TownContext, town: Town, holding: CardOnlyHolding): Promise<void> {
  const { db } = ctx;
  let buildingId: string | null = null;
  if (holding.unsurveyed) {
    // A building the census has created but whose units nobody has counted yet.
    buildingId = (
      await db.building.create({
        data: { parcelNumber: holding.parcel, codeSuffix: 'A', code: `T-${holding.parcel}-A`, structureType: 'RESIDENTIAL_BUILDING' },
        select: { id: true },
      })
    ).id;
  }
  const lines = holding.propertyType === 'BUILDING' && !holding.unsurveyed;
  await db.propertyEntry.create({
    data: {
      registrationId: ctx.registrations.get(holding.household)!,
      occupancyType: 'OWNER',
      propertyType: holding.propertyType,
      propertyNumber: holding.parcel,
      buildingId,
      ...(lines ? {} : { unitType: holding.unitType, unitArea: holding.unsurveyed ? null : holding.area }),
      unitStatus: lines ? null : (holding.status ?? (holding.propertyType === 'HOUSE' ? 'OWNER_OCCUPIED' : null)),
      units: lines
        ? { create: { unitType: holding.unitType as never, floor: '0', unitArea: holding.area, unitStatus: holding.status ?? 'OWNER_OCCUPIED' } }
        : undefined,
    },
  });
  ctx.facts.push({
    key: holding.key,
    unitId: null,
    lineKey: `${holding.propertyType}:${holding.parcel}`,
    status: holding.status ?? 'OWNER_OCCUPIED',
    owners: [{ citizenId: town.citizen(holding.household), shares: null }],
    occupants: [],
  });
}
