import { z } from 'zod';
import { typeError } from './type-error';
import { normalizeDigits, uuid } from './primitives';
import { propertyNumberField } from './property.schema';
import {
  CITIZEN_RESIDENCE,
  OWNER_BILLING_MODE,
  UNIT_STATUS,
  UNIT_TYPE,
  UNOCCUPIED_UNIT_STATUS,
  type UnitStatus,
} from './enums';
import { ADJUSTMENT_REASON_MIN, municipalToday } from './cash-policy';
import { hasAtMostTwoDecimals } from './money-amount';
import { canSpanLevels, levelFactorsSchema, unitLevels, unitLevelsField } from './unit-levels';

/**
 * Fees, and the per-citizen invoices they produce.
 *
 * The money type is the thing to get right here. Amounts are Lebanese pounds,
 * where a routine municipal fee is six or seven digits — `500000` is an
 * ordinary garbage charge. They travel as **integers**: LBP has no minor unit
 * in practice, and a float would eventually render someone's bill as
 * 499999.99999.
 */

/**
 * A page of `GET /fees/notices`: the default and the most one request may ask
 * for (PAG-04). Ours. «إشعارات الرسوم» asks for the most until it pages on the
 * server (PAG-05), and says «عرض N من M» when there are more.
 */
export const FEE_NOTICES_PAGE_DEFAULT = 50;
export const FEE_NOTICES_PAGE_MAX = 200;
/** The preview's list of payers (BF-33): a page of the people the notice would bill, never all of them at once. */
export const FEE_PREVIEW_PAYERS_PAGE_DEFAULT = 25;
export const FEE_PREVIEW_PAYERS_PAGE_MAX = 100;
/** The most people one export of the payers list may hold (BF-33a): four times the 5,000 households measured; more is refused, never cut. */
export const FEE_PREVIEW_PAYERS_EXPORT_MAX = 20_000;

export const FEE_FREQUENCY = ['ONCE', 'MONTHLY', 'HALF_YEARLY', 'ANNUALLY'] as const;
const feeFrequencySchema = z.enum(FEE_FREQUENCY, {
  error: 'دورية الرسم مطلوبة',
});
export type FeeFrequency = (typeof FEE_FREQUENCY)[number];

/**
 * The currencies a Lebanese municipality quotes in.
 *
 * Here rather than in the frontend so the settings form and the endpoint that
 * validates it cannot drift — a currency the form offers and the schema rejects
 * is a save that fails with a validation error naming a field the user chose
 * from a list we gave them.
 */
export const CURRENCY_CODES = ['LBP', 'USD', 'EUR'] as const;
export type CurrencyCode = (typeof CURRENCY_CODES)[number];

const FEE_TARGET_TYPE = [
  'ALL_CITIZENS',
  'BUILDING_CATEGORY',
  'INDIVIDUAL_CITIZEN',
] as const;
const feeTargetTypeSchema = z.enum(FEE_TARGET_TYPE, {
  error: 'الفئة المستهدفة مطلوبة',
});

/**
 * `CANCELLED` (migration 0090): a bill the manager withdrew before any money was
 * taken on it — issued twice, or by mistake. It owes nothing and takes nothing;
 * the row stays, with who cancelled it and why (`cancelBillSchema`).
 *
 * `WRITTEN_OFF` (migration 0107, «شطب»): what was left on a bill is forgiven by a
 * council decision. It owes nothing more; the row keeps who, how much, why and
 * on which decision (`writeOffBillSchema`, docs/old-debts-plan.md). Every read
 * that treats "not PAID" as owed must leave it out, as it leaves out CANCELLED.
 */
export const PAYMENT_STATUS = ['UNPAID', 'PENDING_REVIEW', 'PAID', 'OVERDUE', 'CANCELLED', 'WRITTEN_OFF'] as const;
export type PaymentStatus = (typeof PAYMENT_STATUS)[number];

/**
 * A bill that owes nothing more, whatever its amounts say: cancelled (0090) or
 * written off (0107). On a written-off bill `amount − paidAmount` is the sum
 * forgiven, never a sum owed, so a reader that subtracts asks this first.
 */
export function billOwesNothing(paymentStatus: string): boolean {
  return paymentStatus === 'CANCELLED' || paymentStatus === 'WRITTEN_OFF';
}

/** What is still owed on a bill: 0 on a cancelled or written-off one, never below 0. */
export function billRemaining(bill: { paymentStatus: string; amount: number; paidAmount: number }): number {
  return billOwesNothing(bill.paymentStatus) ? 0 : Math.max(bill.amount - bill.paidAmount, 0);
}

/**
 * «متأخرة»: the municipal day (`municipalToday(now)`) is after the due day (BF-43,
 * audit finding 16).
 *
 * A bill's due date is a **calendar day**, not an instant. Every writer stores it as
 * 00:00 UTC of that day (`new Date('YYYY-MM-DD')`, an old debt's
 * `${day}T00:00:00.000Z`, a request bill's municipal day), so the day is the stored
 * instant's UTC date (`calendarDayOf`). Compared with the clock instead, a bill read
 * «متأخرة» from 02:00 or 03:00 Beirut time on its own due day, and the recurring
 * run, which raises a period's bills at 02:00 UTC on the 1st, gave a bill due on the
 * 1st that was overdue at birth. It is the day the art. 109 late penalty counts from.
 *
 * Due today
 * is never overdue, in winter or summer time; due yesterday it is. The SQL twin is
 * the backend's `overdueSql` (`"dueDate" < $day::date`) and the Prisma filter
 * `dueDate: { lt: dueDayStart(day) }`: change them together.
 */
export function isOverdueOn(dueDate: Date, day: string): boolean {
  return dueDate.getTime() < dueDayStart(day).getTime();
}

/** How a due day is stored: 00:00 UTC of it. A bill due before this instant is overdue on `day`. */
export function dueDayStart(day: string): Date {
  return new Date(`${day}T00:00:00.000Z`);
}

export const PAYMENT_METHOD = ['CASH', 'WHISH_MONEY', 'COLLECTOR'] as const;
export const paymentMethodSchema = z.enum(PAYMENT_METHOD);
export type PaymentMethod = (typeof PAYMENT_METHOD)[number];

/**
 * What `targetCategory` may hold when targeting a building category.
 *
 * Drawn from the property taxonomy the registry already uses rather than free
 * text: a fee aimed at "المحلات التجارية" has to resolve to rows the database
 * can actually find, and `PropertyType`/`UnitType` are what those rows carry.
 */
export const FEE_TARGET_CATEGORY = [
  'BUILDING',
  'HOUSE',
  'LAND',
  'TENT',
  'APARTMENT',
  'INDEPENDENT_HOUSE',
  'CLINIC',
  'OFFICE',
  'SHOP',
  'WAREHOUSE',
  /* Mirrors `UNIT_TYPE.GARAGE`. The two lists have to move together:
     `matchesCategory` compares a category to `unit.unitType` directly, so a
     unit type with no category here is one no per-category fee can reach. */
  'GARAGE',
  /*
    `UNIT_TYPE.PILOTIS` is deliberately **not** here, and this note exists
    because the comment above says the two lists have to move together.

    They do, for every value that names premises. A طابق أعمدة names none: it
    is the open level a block stands on, it can hold no occupant (see
    `isStructuralUnitType`), and a fee is owed by somebody for something. Adding
    it would create a category that resolves to rows no notice can lawfully be
    addressed to — the failure mode being a municipality that aims a fee at
    «طوابق الأعمدة», matches every pilotis in town, and finds no one to bill.

    So the invariant is narrower than «every unit type appears here»: every
    *occupiable* unit type does. A new structural type belongs in
    `STRUCTURAL_UNIT_TYPE` and out of this list, for the same reason.
  */
] as const;
const feeTargetCategorySchema = z.enum(FEE_TARGET_CATEGORY);
export type FeeTargetCategory = (typeof FEE_TARGET_CATEGORY)[number];

/**
 * What the notice's amount is *per*.
 *
 * The register has always been able to say that a citizen owns six shops; the
 * biller could not, and charged the same for six as for one. `amount` was the
 * whole invoice, so the only question asked of a citizen's holdings was a
 * boolean — do they have at least one of these — and a rate schedule that
 * distinguishes a kiosk from a warehouse had no way to express itself.
 *
 * `FLAT` is that original behaviour, unchanged and still the default: one
 * notice, one amount, one invoice per citizen. The other two make `amount` a
 * *rate* and let the register decide the total:
 *
 *  - `PER_UNIT` — the rate times how many matching units the citizen holds.
 *  - `PER_AREA` — the rate times their total area in square metres.
 *
 * `TIERED_AREA` (0098) has no rate at all: the notice carries a table of area
 * brackets the assessment committee set («A» up to 100 m², «B» from 100 to
 * 150 m², …, `feeMatrixSchema`), and each unit is charged the bracket its area
 * falls in. `amount` is 0 under it. A unit two or more citizens are charged for
 * is billed once, in full, as a shared unit bill (decision D5,
 * docs/fees-system-rearchitecture-specification.md).
 *
 * Which of these is right is a municipal decision with a legal basis
 * behind it, not an engineering one, which is why none of them is imposed and
 * why every notice written before this existed keeps billing exactly as it did.
 */
export const FEE_BASIS = ['FLAT', 'PER_UNIT', 'PER_AREA', 'TIERED_AREA'] as const;
const feeBasisSchema = z.enum(FEE_BASIS).default('FLAT');
export type FeeBasis = (typeof FEE_BASIS)[number];

/**
 * Who a fee is levied on — الرسم على الشاغل أم على المالك.
 *
 * This replaced a boolean called `chargesUnoccupied`, and the replacement is
 * the point rather than a rename. That flag asked "does this notice charge
 * empty units?", which is a symptom of the real question and cannot answer its
 * companion: whether a landlord is billed for the flats other people live in.
 * Both fall out of one fact about the fee, and Lebanese practice states it
 * plainly — a شاغرة unit is relieved of رسوم الإشغال والنفايات and still owes
 * الرسوم التأسيسية كالأرصفة والمجاري. Those are not one fee with an exception;
 * they are two fees with different bearers.
 *
 *  - `OCCUPANT` — رسم النظافة, القيمة التأجيرية, and the annual رسم صيانة
 *    المجارير والأرصفة. Falls on whoever is actually
 *    in the unit. An owner pays for what they live in; a مستأجر and a شاغل
 *    بتسامح pay for what they occupy; a flat the owner has let is billed to
 *    its tenant on the tenant's own card, not twice; an empty or unfinished
 *    unit is billed to nobody.
 *  - `OWNER` — the one-off رسم إنشاء المجارير والأرصفة and the rest of the
 *    الرسوم التأسيسية.
 *    Falls on the deed holder for everything they own, whether it is occupied,
 *    let, empty or still being built. Tenants owe none of it.
 *
 * **Maintenance is not construction.** Law 60/1988 splits the pavement and
 * sewer fee in two: Art. 78 charges the *construction* fee to the owner who
 * applies for a building permit, once; Art. 79 charges the annual
 * *maintenance* fee (1.5% of the rental value) to the occupant, «أيا كانت صفته»,
 * collected with the rental-value fee — and, per جمعية العمل البلدي's reading
 * of the same law, not owed for a vacant building. An annual الأرصفة notice set
 * to `OWNER` would bill absent owners for empty flats against the text of the
 * law. This docblock and the labels used to call الأرصفة والمجاري owner-borne
 * without the distinction; see `feeBearerHint`.
 *
 * There is deliberately no third value meaning "charge everyone who holds it".
 * That was the behaviour before this existed, and it is not a policy any
 * municipality would choose: it bills the landlord and the tenant for the same
 * flat, which is double taxation of one unit. It survived only because the
 * register could not tell the two apart.
 *
 * `OCCUPANT` is the default because it is both the commoner case and, on a
 * register where nobody has recorded حالة الوحدة yet, byte-for-byte the old
 * behaviour: an unmarked unit reads as occupied by its owner, so the owner is
 * billed for all of them and each tenant for their own — exactly what happened
 * before. The correction switches itself on as landlords actually mark units
 * مؤجرة, which is the only honest mechanism available. See §12.
 */
export const FEE_BEARER = ['OCCUPANT', 'OWNER'] as const;
const feeBearerSchema = z.enum(FEE_BEARER).default('OCCUPANT');
export type FeeBearer = (typeof FEE_BEARER)[number];

/**
 * «من يشمل الإشعار» (0100; the user's decision, 2026-10-26) — the filters a
 * notice applies on top of its bearer and its target type, asked in this order:
 *
 *  1. **حالة الوحدة** — which of the six `UNIT_STATUS` values it charges. A unit
 *     with no recorded status counts as `OWNER_OCCUPIED`, as it always has; a
 *     tenant's or a شاغل بتسامح's own card counts as `RENTED` or
 *     `FREE_OCCUPIED` (`feeUnitState`). Who pays for a unit in scope is still
 *     the bearer rule: under `OCCUPANT` the one inside, under `OWNER` the deed
 *     holder — and a شاغرة or قيد الإنجاز unit has nobody inside, so ticking
 *     either under `OCCUPANT` charges its owner.
 *  2. **نوع الإقامة** — which kinds of file (`CITIZEN_RESIDENCE`) it reaches.
 *  3. **نوع العقار / الوحدة** — several `FEE_TARGET_CATEGORY` values at once.
 *
 * Absent is the behaviour before any of this: the statuses the bearer has
 * always charged (`defaultUnitStates`), every kind of file, the one category
 * `targetCategory` names. Ignored under FLAT, as the bearer is: a flat amount is
 * a person's charge, not a unit's, so only the residence and the categories
 * narrow it.
 *
 * Departing from what the law charges is allowed, with a warning the clerk
 * confirms before issuing (`feeScopeWarnings`): Law 60/1988 does not levy
 * القيمة التأجيرية or النظافة on an empty unit, and exempts no status the
 * bearer charges and no file by where its holder lives.
 */
const FEE_SCOPE_WARNING = [
  /** شاغرة or قيد الإنجاز ticked under OCCUPANT: an occupancy fee on a unit nobody occupies. */
  'UNOCCUPIED_CHARGED',
  /** A status the bearer charges left unticked: less is collected than the law levies. */
  'STATE_LEFT_OUT',
  /** A kind of file left unticked: the law does not exempt by where a person lives. */
  'RESIDENCE_LEFT_OUT',
] as const;
export type FeeScopeWarning = (typeof FEE_SCOPE_WARNING)[number];

/**
 * The حالة الوحدة values a notice charges when it names none — what each
 * bearer has always charged: an occupancy fee every occupied unit, an
 * owner-borne fee every unit whatever its state.
 */
export function defaultUnitStates(bearer: FeeBearer): UnitStatus[] {
  return bearer === 'OWNER'
    ? [...UNIT_STATUS]
    : UNIT_STATUS.filter((state) => !(UNOCCUPIED_UNIT_STATUS as readonly string[]).includes(state));
}

/**
 * The state a unit is judged by under a notice's «حالة الوحدة» filter: a
 * tenant's or a شاغل بتسامح's own card is the occupancy it records, an owner's
 * card the status it carries, and no recorded status is «مشغولة من المالك» —
 * a unit nobody was asked about is billed (`isUnoccupied`).
 */
export function feeUnitState(unit: { occupancyType: string; unitStatus: string | null }): string {
  if (unit.occupancyType === 'TENANT') return 'RENTED';
  if (unit.occupancyType === 'FREE_OCCUPANT') return 'FREE_OCCUPIED';
  return unit.unitStatus ?? 'OWNER_OCCUPIED';
}

/**
 * Whether a notice's «حالة الوحدة» decides anything (BF-77). Every rate-based basis reads it. A FLAT notice charges a
 * person, and reads it only when it is aimed at units — a kind, a type, a place or chosen units — where the payer
 * table decides which of the person's units make them liable (BF-21); a FLAT notice to everyone has no unit to judge.
 */
export function feeStatesApply(notice: {
  basis: FeeBasis;
  targetType?: string;
  targetCategory?: string;
  targetCategories?: readonly string[];
  unitTypeIds?: readonly string[];
  unitIds?: readonly string[];
  zoneIds?: readonly string[];
  propertyNumbers?: readonly string[];
}): boolean {
  if (notice.basis !== 'FLAT') return true;
  if (notice.targetType === 'ALL_CITIZENS') return false;
  return Boolean(
    notice.targetCategory ||
      notice.targetCategories?.length ||
      notice.unitTypeIds?.length ||
      notice.unitIds?.length ||
      notice.zoneIds?.length ||
      notice.propertyNumbers?.length,
  );
}

/**
 * What the clerk must confirm before a notice with this scope is issued, in the
 * order the step asks: none for a notice that charges what the law charges.
 * The statuses are read where they decide something (`feeStatesApply`): not under a FLAT notice to everyone.
 */
export function feeScopeWarnings(notice: {
  basis: FeeBasis;
  bearer: FeeBearer;
  unitStates?: readonly string[];
  residences?: readonly string[];
  targetType?: string;
  targetCategory?: string;
  targetCategories?: readonly string[];
  unitTypeIds?: readonly string[];
  unitIds?: readonly string[];
  zoneIds?: readonly string[];
  propertyNumbers?: readonly string[];
}): FeeScopeWarning[] {
  const warnings: FeeScopeWarning[] = [];
  if (feeStatesApply(notice) && notice.unitStates) {
    const states = notice.unitStates;
    if (notice.bearer === 'OCCUPANT' && UNOCCUPIED_UNIT_STATUS.some((state) => states.includes(state))) {
      warnings.push('UNOCCUPIED_CHARGED');
    }
    if (defaultUnitStates(notice.bearer).some((state) => !states.includes(state))) {
      warnings.push('STATE_LEFT_OUT');
    }
  }
  if (notice.residences && CITIZEN_RESIDENCE.some((kind) => !notice.residences!.includes(kind))) {
    warnings.push('RESIDENCE_LEFT_OUT');
  }
  return warnings;
}

/**
 * «من يدفع» — the payer table (BF-20, decision D3 of 2026-12-01;
 * docs/billing-charges-plan.md §4). One rule for who pays each unit state,
 * read by the server's assessment (`bearsFee`, `inScope`), the wizard's boxes
 * and the preview, so a change to one cannot drift from the others.
 *
 * Who pays a unit is a role on it, not a person: the owner (in parts, among
 * co-owners), the tenant, or the شاغل بتسامح. A card carries its holder's role
 * (`payerRoleOfCard`), and a card bears a unit's fee when its role is the
 * unit's payer.
 */
export const FEE_PAYER_ROLE = ['owner', 'tenant', 'freeOccupant'] as const;
export type FeePayerRole = (typeof FEE_PAYER_ROLE)[number];
/** A payer, or nobody: a state the notice does not charge. */
export type FeePayer = FeePayerRole | 'nobody';

/**
 * Who pays a unit in this state when it is charged. Under `OWNER` the owner,
 * whatever the state. Under `OCCUPANT` whoever is inside: the tenant of a
 * مؤجرة unit, the شاغل بتسامح of a مشغولة بتسامح one, and the owner of the rest
 * — of the one he lives in, of a مسكن موسمي whose owner is billed while away
 * (`OWNER_BILLED_WHILE_ABSENT`), and of a شاغرة or قيد الإنجاز unit a notice
 * charges deliberately (`UNOCCUPIED_CHARGED`), since nobody else is there.
 */
export function unitPayer(state: string, bearer: FeeBearer): FeePayerRole {
  if (bearer === 'OWNER') return 'owner';
  if (state === 'RENTED') return 'tenant';
  if (state === 'FREE_OCCUPIED') return 'freeOccupant';
  return 'owner';
}

/** The states a notice charges: those it names, or its bearer's own (`defaultUnitStates`). */
export function chargedUnitStates(scope: { bearer: FeeBearer; unitStates?: readonly string[] | null }): readonly string[] {
  return scope.unitStates ?? defaultUnitStates(scope.bearer);
}

/** The payer table's cell: who pays a unit in this state under this notice, or nobody. */
export function payerOf(
  state: string,
  scope: { bearer: FeeBearer; unitStates?: readonly string[] | null },
): FeePayer {
  return chargedUnitStates(scope).includes(state) ? unitPayer(state, scope.bearer) : 'nobody';
}

/** The role a card gives its holder on its units (`OCCUPANCY_TYPE`). */
export function payerRoleOfCard(occupancyType: string): FeePayerRole {
  if (occupancyType === 'TENANT') return 'tenant';
  if (occupancyType === 'FREE_OCCUPANT') return 'freeOccupant';
  return 'owner';
}

/**
 * The presets of «من يدفع»: each a bearer and the states it charges, the same
 * pair the earlier controls stored, so a notice issued through a preset is
 * stored exactly as the same choice was before (the stored scope holds only
 * what departs from the bearer's defaults; `storedScope` in the backend).
 *
 *  - `ACTUAL_OCCUPANT` «الشاغل الفعلي» — the default for an occupancy fee.
 *  - `OWNER` «المالك» — every unit, whatever its state, to its owner.
 *  - `TENANTS_ONLY` «المستأجرون فقط» — مؤجرة units, to their tenants.
 *  - `FREE_OCCUPANTS_ONLY` «الشاغلون بتسامح فقط».
 *  - `VACANT_UNITS` «الوحدات الشاغرة» — شاغرة and قيد الإنجاز, to their owners.
 *
 * Any other pair is a custom choice (`payerPresetOf` null), made box by box.
 */
export const FEE_PAYER_PRESET = ['ACTUAL_OCCUPANT', 'OWNER', 'TENANTS_ONLY', 'FREE_OCCUPANTS_ONLY', 'VACANT_UNITS'] as const;
export type FeePayerPreset = (typeof FEE_PAYER_PRESET)[number];

export const FEE_PAYER_PRESETS: Readonly<Record<FeePayerPreset, { bearer: FeeBearer; unitStates: readonly UnitStatus[] }>> = {
  ACTUAL_OCCUPANT: { bearer: 'OCCUPANT', unitStates: defaultUnitStates('OCCUPANT') },
  OWNER: { bearer: 'OWNER', unitStates: defaultUnitStates('OWNER') },
  TENANTS_ONLY: { bearer: 'OCCUPANT', unitStates: ['RENTED'] },
  FREE_OCCUPANTS_ONLY: { bearer: 'OCCUPANT', unitStates: ['FREE_OCCUPIED'] },
  VACANT_UNITS: { bearer: 'OWNER', unitStates: [...UNOCCUPIED_UNIT_STATUS] },
};

/** The preset a bearer and its states are, or null for a custom choice. Absent states are the bearer's own. */
export function payerPresetOf(bearer: FeeBearer, unitStates?: readonly string[] | null): FeePayerPreset | null {
  const states = chargedUnitStates({ bearer, unitStates });
  return (
    FEE_PAYER_PRESET.find((preset) => {
      const candidate = FEE_PAYER_PRESETS[preset];
      return (
        candidate.bearer === bearer &&
        candidate.unitStates.length === states.length &&
        candidate.unitStates.every((state) => states.includes(state))
      );
    }) ?? null
  );
}

/** A list of distinct enum values, at least one. */
function distinctChoice<T extends readonly [string, ...string[]]>(values: T, required: string) {
  return z
    .array(z.enum(values), typeError({ invalid: required }))
    .min(1, required)
    .refine((chosen) => new Set(chosen).size === chosen.length, 'قيمة مكرّرة في الاختيار');
}

/** The most unit types one notice may name: the municipality's list is a handful of rows, and 27 are the default. */
export const FEE_NOTICE_UNIT_TYPES_MAX = 60;

/** A list of distinct unit type ids (`unit_types`), at least one: «نوع الوحدة» as the manager's list has it (BF-24, D1). */
function distinctUnitTypeIds(required: string) {
  return z
    .array(uuid, typeError({ invalid: required }))
    .min(1, required)
    .max(FEE_NOTICE_UNIT_TYPES_MAX, 'أنواع وحدات كثيرة في إشعار واحد')
    .refine((chosen) => new Set(chosen.map((id) => id.toLowerCase())).size === chosen.length, 'قيمة مكرّرة في الاختيار');
}

/** The most units one notice to one person may name (BF-25). */
export const FEE_NOTICE_UNITS_MAX = 100;

/** The most sectors, and the most pasted أرقام عقارات, one notice may name (BF-26). */
export const FEE_NOTICE_ZONES_MAX = 100;
export const FEE_NOTICE_PARCELS_MAX = 1000;

/** A list of distinct sector ids (`zones`), at least one (BF-26, D12). */
function distinctZoneIds(required: string) {
  return z
    .array(uuid, typeError({ invalid: required }))
    .min(1, required)
    .max(FEE_NOTICE_ZONES_MAX, 'قطاعات كثيرة في إشعار واحد')
    .refine((chosen) => new Set(chosen.map((id) => id.toLowerCase())).size === chosen.length, 'قيمة مكرّرة في الاختيار');
}

/** A pasted list of أرقام عقارات, each saved trimmed and in Latin digits, none repeated (BF-26). */
function distinctPropertyNumbers(required: string) {
  return z
    .array(propertyNumberField, typeError({ invalid: required }))
    .min(1, required)
    .max(FEE_NOTICE_PARCELS_MAX, 'أرقام عقارات كثيرة في إشعار واحد')
    .refine((chosen) => new Set(chosen).size === chosen.length, 'قيمة مكرّرة في الاختيار');
}

/** A list of distinct unit ids: the units one person is charged for, chosen one by one (BF-25). */
function distinctUnitIds(required: string) {
  return z
    .array(uuid, typeError({ invalid: required }))
    .min(1, required)
    .max(FEE_NOTICE_UNITS_MAX, 'وحدات كثيرة في إشعار واحد')
    .refine((chosen) => new Set(chosen.map((id) => id.toLowerCase())).size === chosen.length, 'قيمة مكرّرة في الاختيار');
}

/**
 * The notice's scope as stored (`fee_notices.scope`, 0100), read back by the
 * biller through this schema as the bracket table is through `feeMatrixSchema`.
 * Each key absent is its default; see `FEE_SCOPE_WARNING` above.
 *
 * **Strict: a key it does not know fails the read** (BF-02, review R19). A plain
 * object drops unknown keys, so a build older than the one that stored a new
 * filter (`unitTypeIds`, `zoneIds`, …) would read a recurring notice on «مسجد» as
 * a notice on everything and bill the town unfiltered every night. Refused, the
 * notice fails its run, named, and bills nobody. This reader therefore ships to
 * production before any build writes a new key (`docs/billing-charges-plan.md`).
 * The request schemas borrow its fields through `.shape` and are not strict.
 */
export const feeNoticeScopeSchema = z.strictObject({
  categories: distinctChoice(FEE_TARGET_CATEGORY, 'اختر نوعاً واحداً على الأقل').optional(),
  /**
   * «نوع الوحدة» by id (BF-24, D1): units of exactly these types, beside any `categories`. A unit's type is the census
   * unit's, else its card line's or card's, else its base's system type, so a system type also reaches the card-only
   * units of its base. A key the readers of before BF-24 do not know: this schema is strict (BF-02), so they refuse the
   * notice and bill nobody rather than reading it as «everything».
   */
  unitTypeIds: distinctUnitTypeIds('اختر نوع وحدة واحداً على الأقل').optional(),
  /**
   * The units one person is charged for, chosen one by one (BF-25), only on a notice to one citizen: of the units that
   * person holds, these and no others. A census unit's id, a card line's or, for a card with no line, the card's. A key
   * the readers of before BF-25 do not know: this schema is strict (BF-02), so they refuse the notice and bill nobody.
   */
  unitIds: distinctUnitIds('اختر وحدة واحدة على الأقل').optional(),
  /**
   * The place a notice is aimed at (BF-26, D12): sectors (`zones`) and/or a pasted list of أرقام عقارات. Together they are
   * one place, the parcels the sectors list plus those typed; a unit is in it when its building's parcel (a card-only unit's:
   * its card's رقم العقار) is. Unlike the categories and types, which are a union, the place **intersects** them and the
   * states: «محل» in this sector. A sector is read as it stands each period, so one that gains a parcel is billed for it
   * from the next. Keys the readers of before BF-26 do not know: this schema is strict (BF-02).
   */
  zoneIds: distinctZoneIds('اختر قطاعاً واحداً على الأقل').optional(),
  propertyNumbers: distinctPropertyNumbers('أدخل رقم عقار واحداً على الأقل').optional(),
  unitStates: distinctChoice(UNIT_STATUS, 'اختر حالة واحدة على الأقل').optional(),
  residences: distinctChoice(CITIZEN_RESIDENCE, 'اختر نوع إقامة واحداً على الأقل').optional(),
  acknowledgedWarnings: z.array(z.enum(FEE_SCOPE_WARNING)).optional(),
});
export type FeeNoticeScope = z.infer<typeof feeNoticeScopeSchema>;

/**
 * How one citizen's invoice was arrived at.
 *
 * Stored on the payment rather than recomputed on demand, because the register
 * moves: a citizen who sells a shop the week after being billed would, on a
 * recomputed breakdown, see an invoice whose lines no longer add up to the
 * amount they are being asked to pay. What a bill says about itself has to
 * stay true to the moment it was raised — that is the whole difference between
 * a receipt and a report.
 *
 * It is also the answer to the only question that matters at the counter,
 * which nobody could answer before: «ليش عليّ هالمبلغ؟»
 */
const feeAssessmentLineSchema = z.object({
  /** رقم العقار the unit sits on, when it has one. */
  propertyNumber: z.string().nullable(),
  propertyType: z.string(),
  unitType: z.string().nullable(),
  /** Square metres, when established. Null under a PER_UNIT basis. */
  unitArea: z.number().nullable(),
  /**
   * The census unit's code («0201»), when the line is a flat the census
   * holds. Absent on every bill raised before co-owner billing (0075).
   */
  unitCode: z.string().nullable().optional(),
  /**
   * The part of a co-owned flat this bill charges («توزيع الرسم على
   * المالكين», `ownerShareOf`): the line's area, or its one unit, is
   * multiplied by numerator/denominator. Absent on a flat billed whole.
   */
  ownerShare: z
    .object({
      mode: z.enum(OWNER_BILLING_MODE),
      numerator: z.number().int().min(0),
      denominator: z.number().int().min(1),
    })
    .nullable()
    .optional(),
  /**
   * The unit's levels when it spans more than one — a «دوبلكس» is 2
   * (`Unit.levels`, 0095). Absent on a one-level unit and on every bill
   * raised before 0095.
   */
  levels: z.number().int().min(2).optional(),
  /**
   * How many roofs this unit counted for under PER_UNIT when that is not 1 — a
   * duplex flat at the municipality's factor (1.8 by default), a house at one
   * roof per storey (decision D28). `chargedUnits` is the sum of these.
   */
  levelFactor: z.number().positive().optional(),
  /**
   * Under TIERED_AREA, the bracket this unit's area fell in — its code («B») and
   * label as the notice's table had them when the bill was raised. Absent under
   * every other basis.
   */
  bracketCode: z.string().optional(),
  bracketLabel: z.string().optional(),
  /**
   * Under TIERED_AREA, the census unit the line charges, when it has one. A
   * period's recurring run reads it back to keep a unit already billed in that
   * period off every later bill of the period (decision D8, 2026-10-26): a code
   * like «0201» repeats in every building, so only the id can say "this flat".
   * Absent on a card-only unit and under every other basis.
   */
  unitId: z.string().optional(),
});

export const feeAssessmentSchema = z.object({
  basis: z.enum(FEE_BASIS),
  /** The rate `amount` held on the notice, before multiplication. */
  rate: z.number(),
  /** Units counted, under PER_UNIT. */
  unitCount: z.number(),
  /** Square metres summed, under PER_AREA. */
  totalArea: z.number(),
  /**
   * Units the citizen holds that this notice did not charge them for.
   *
   * One number covering every reason the bearer rule can decline a unit — let
   * to a tenant who is billed for it themselves, empty, still being built, or
   * (under an owner-borne fee) not theirs at all. They are deliberately not
   * broken out: what the person holding the invoice needs to know is that the
   * count on the bill is smaller than the count in the register and that this
   * was on purpose. *Why* each one was dropped is a question for the property
   * card, which is where the answer is recorded and can be corrected.
   *
   * Stored so the exclusion is visible on the bill itself. An invoice that
   * silently omits three flats reads as an invoice for a smaller building, and
   * neither the resident who thinks they were charged for them nor the clerk
   * checking the round can tell the difference. «٦ محل × ١٠٠٬٠٠٠ (٣ وحدات غير
   * محتسبة)» is a sentence both of them can argue with.
   *
   * Defaulted for every assessment stored before any of this existed.
   */
  excludedUnitCount: z.number().default(0),
  /**
   * Flats whose occupancy fee this bill holds because their records disagree
   * and are under review — a «تعارض في حالة الوحدة» (`settleUnitStatus`). Not
   * charged to anybody until the disagreement is settled (the user's decision,
   * 2026-09-30), and counted here so the bill says so rather than reading as a
   * smaller holding. Owner-borne fees are never held: they follow the deed.
   */
  heldUnitCount: z.number().default(0),
  /**
   * Flats this bill charges nothing for because their current damage reading
   * says nobody can live in them — «غير صالحة للسكن» (`isUninhabitableReading`).
   * Exempt from every rate-based fee, owner-borne ones included, until a
   * re-inspection reads them habitable (the user's decisions of 2026-10-05 and
   * 2026-10-07: «not habitable → exempt»), and counted here so the bill says
   * so. Counted apart from `heldUnitCount`: the clerk settles a review in the
   * register and an uninhabitable flat in the field.
   */
  uninhabitableUnitCount: z.number().default(0),
  /**
   * Co-owned flats charged on this bill at this owner's part rather than whole
   * («توزيع الرسم على المالكين», migration 0075). Their lines carry the
   * fraction; `totalArea` (PER_AREA) and `chargedUnits` (PER_UNIT) are already
   * the shared figures the rate multiplies.
   */
  sharedUnitCount: z.number().default(0),
  /**
   * Co-owned flats this owner holds but another owner pays for — the
   * responsible owner named on the flat. Not charged here, and counted so the
   * bill says so rather than reading as a smaller holding.
   */
  coOwnerPaidUnitCount: z.number().default(0),
  /**
   * Units this bill charges nothing for because they are «معفاة من الرسوم» —
   * the mosque on a waqf parcel, a public building (migration 0077). Every
   * rate-based fee, whoever bears it, and counted so the bill says so.
   */
  exemptUnitCount: z.number().default(0),
  /**
   * Units whose حالة الوحدة the notice does not charge («من يشمل الإشعار»,
   * 0100): a شاغرة flat under an occupancy fee, or any status the clerk left
   * unticked. Counted apart from `excludedUnitCount`, which is a unit in scope
   * that another person pays for. Absent on every bill raised before 0100,
   * where an empty unit was counted in `excludedUnitCount`.
   */
  outOfScopeUnitCount: z.number().default(0),
  /**
   * The unit count the rate multiplies under PER_UNIT when it is not simply the
   * number of units: a co-owned flat charged at a part — 2.25 for two whole
   * shops and a quarter of a third — or a unit on several levels weighed in
   * roofs (a duplex at 1.8, `levelFactor`). Absent when every charged unit
   * counts exactly one, where it equals `unitCount`.
   */
  chargedUnits: z.number().optional(),
  /**
   * TIERED_AREA only (decision D5). On a shared unit bill, how many registered
   * citizens may pay it — the number, never the names (open question O2). On a
   * citizen's own bill, how many of their units went to shared unit bills
   * instead, so the bill says so rather than reading as a smaller holding.
   */
  sharedBillDebtorCount: z.number().int().min(2).optional(),
  sharedBillUnitCount: z.number().int().min(1).optional(),
  /**
   * TIERED_AREA only. Units this person holds that the notice's table does not
   * price at all — a type no bracket names, or a card with no unit type (أرض,
   * خيمة) — so not charged by this notice and counted, not refused (decision
   * D11, 2026-10-26).
   */
  outsideTableUnitCount: z.number().int().min(1).optional(),
  /**
   * TIERED_AREA only. Shared units left off this bill and billed to nobody
   * because their holders' records put them in different brackets
   * (`splitSharedUnitBills`), so the bill says so rather than reading as a
   * smaller holding.
   */
  sharedConflictUnitCount: z.number().int().min(1).optional(),
  /**
   * TIERED_AREA only. Units already on another bill of this notice for this
   * period — a holder recorded after the period was billed — so not billed again
   * (decision D8, 2026-10-26: a period's bill stands; a change of holders counts
   * from the next period).
   */
  billedElsewhereUnitCount: z.number().int().min(1).optional(),
  lines: z.array(feeAssessmentLineSchema),
});

export type FeeAssessmentLine = z.infer<typeof feeAssessmentLineSchema>;

/**
 * An accountant's review of a bill a correction affected («فواتير تأثّرت
 * بتصحيحات»). The bill is never changed; this records that it was looked at,
 * at which figure, and what was decided.
 */
export const billBasisReviewSchema = z.object({
  note: z
    .string(typeError({ required: 'اكتب ما قرّرته' }))
    .trim()
    .min(3, 'اكتب ما قرّرته')
    .max(1000, 'الملاحظة طويلة جداً'),
  /** Today's figure as the screen showed it. Refused if it has moved since. */
  figure: z.string().min(1).max(64),
});
export type BillBasisReview = z.infer<typeof billBasisReviewSchema>;
export type FeeAssessment = z.infer<typeof feeAssessmentSchema>;

/** LBP, whole pounds. The ceiling is a typo guard, not a policy limit. */
const lbpAmount = z.coerce
  .number(typeError({ required: 'المبلغ مطلوب', invalid: 'المبلغ يجب أن يكون رقماً' }))
  .int('المبلغ يجب أن يكون رقماً صحيحاً بالليرة')
  .positive('المبلغ يجب أن يكون أكبر من صفر')
  .max(1_000_000_000, 'المبلغ كبير جداً — يرجى المراجعة');

/** Square metres as the census records them: not negative, two decimals at most (`units.unitArea`, DECIMAL(12,2)). */
const bracketArea = z
  .number(typeError({ invalid: 'المساحة يجب أن تكون رقماً' }))
  .nonnegative('المساحة لا تكون سالبة')
  .max(1_000_000, 'المساحة كبيرة جداً — يرجى المراجعة')
  .refine(hasAtMostTwoDecimals, 'المساحة بخانتين عشريتين على الأكثر');

/**
 * One row of a TIERED_AREA notice's table: «الفئة B — من 100 إلى 150 م² —
 * 1,500,000 ل.ل», for the unit types and level count it names (decisions D1
 * and D7, docs/fees-system-rearchitecture-specification.md).
 *
 * The range includes `minArea` and stops short of `maxArea`, so 100 m² sits in
 * exactly one of `[50, 100)` and `[100, 150)`, and an area of 100.5 m² cannot
 * fall between two brackets. `maxArea` null is no ceiling: the top bracket.
 *
 * `levels` picks the table: 1 for a one-level unit, 2 for a «دوبلكس», 3 for a
 * «تريبلكس» (`Unit.levels`, 0095). Only a dwelling spans levels, so a bracket
 * for more than one level names dwelling types only. The duplex and triplex
 * brackets replace the roof factor (`levelFactors`), which TIERED_AREA does not
 * read. Amounts are whole pounds, like every notice amount.
 *
 * **What a bracket prices.** `unitTypes` names **bases** («محل», «مكتب»): every unit of that base, the municipality's types
 * on it included, and one added later. `unitTypeIds` names the municipality's **own types** («مطعم», «مسجد»): units of
 * exactly that type, priced apart from their base (per-type brackets, decided 2026-12-08: a restaurant and a mosque are not a shop and
 * an office). A bracket names either or both, at least one. A unit follows the scale of its own type when some bracket
 * names that type, else the scale of its base, else it is outside the table (`matchBracket`).
 */
export const feeMatrixBracketSchema = z
  .object({
    code: z
      .string(typeError({ required: 'رمز الفئة مطلوب' }))
      .trim()
      .min(1, 'رمز الفئة مطلوب')
      .max(10, 'رمز الفئة طويل جداً'),
    labelAr: z
      .string(typeError({ required: 'اسم الفئة مطلوب' }))
      .trim()
      .min(1, 'اسم الفئة مطلوب')
      .max(80, 'اسم الفئة طويل جداً'),
    unitTypes: z
      .array(z.enum(UNIT_TYPE), typeError({ required: 'اختر نوع الوحدة' }))
      .refine((types) => new Set(types).size === types.length, 'نوع الوحدة مكرّر في الفئة'),
    /** The municipality's types by id (`unit_types`), absent for none. Whether each exists is the server's to check. */
    unitTypeIds: z
      .array(uuid, typeError({ invalid: 'اختر نوع الوحدة' }))
      .max(FEE_NOTICE_UNIT_TYPES_MAX, 'أنواع وحدات كثيرة في فئة واحدة')
      .refine((ids) => new Set(ids.map((id) => id.toLowerCase())).size === ids.length, 'نوع الوحدة مكرّر في الفئة')
      .optional(),
    levels: unitLevelsField.default(1),
    minArea: bracketArea,
    maxArea: bracketArea.nullable(),
    amount: lbpAmount,
  })
  .refine((bracket) => bracket.maxArea === null || bracket.maxArea > bracket.minArea, {
    path: ['maxArea'],
    message: 'الحد الأعلى للمساحة يجب أن يكون أكبر من الحد الأدنى',
  })
  .refine((bracket) => bracket.unitTypes.length + (bracket.unitTypeIds?.length ?? 0) > 0, {
    path: ['unitTypes'],
    message: 'اختر نوعاً واحداً على الأقل من الوحدات',
  })
  // A named base is judged here; a named type by its base, which this package does not know: the server and the screen do.
  .refine((bracket) => bracket.levels === 1 || bracket.unitTypes.every(canSpanLevels), {
    path: ['levels'],
    message: 'المسكن وحده يمتد على أكثر من طابق: اختر شقة أو منزلاً مستقلاً',
  });
export type FeeMatrixBracket = z.infer<typeof feeMatrixBracketSchema>;

/** The most rows one table may hold. A sanity bound: nine categories over three level counts is 27. */
const FEE_MATRIX_MAX_BRACKETS = 100;

/**
 * A TIERED_AREA notice's whole table.
 *
 * Each (unit type, level count) a bracket names is its own scale, and on each
 * scale the brackets, sorted by `minArea`, run one into the next: no two
 * overlap, none leaves a gap, and only the last may be open-ended. A scale need
 * not start at 0: a unit smaller than its first bracket is reported, not priced
 * by guess. Codes are unique across the table, since a bill names its bracket
 * by code.
 */
export const feeMatrixSchema = z
  .array(feeMatrixBracketSchema, typeError({ required: 'جدول الفئات مطلوب' }))
  .min(1, 'أضف فئة واحدة على الأقل')
  .max(FEE_MATRIX_MAX_BRACKETS, `الجدول لا يتجاوز ${FEE_MATRIX_MAX_BRACKETS} فئة`)
  .superRefine((brackets, ctx) => {
    const seenCodes = new Map<string, number>();
    brackets.forEach((bracket, index) => {
      const first = seenCodes.get(bracket.code);
      if (first !== undefined) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: [index, 'code'],
          message: `الرمز «${bracket.code}» مستعمل لفئة أخرى`,
        });
      } else {
        seenCodes.set(bracket.code, index);
      }
    });

    for (const scale of bracketScales(brackets)) {
      for (let i = 1; i < scale.length; i += 1) {
        const previous = scale[i - 1]!;
        const current = scale[i]!;
        const ceiling = previous.bracket.maxArea;
        if (ceiling === null || current.bracket.minArea < ceiling) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: [current.index, 'minArea'],
            message: `الفئة «${current.bracket.code}» تتداخل مع الفئة «${previous.bracket.code}» في المساحة`,
          });
        } else if (current.bracket.minArea > ceiling) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: [current.index, 'minArea'],
            message: `بين الفئة «${previous.bracket.code}» والفئة «${current.bracket.code}» مساحات لا تقع في أي فئة`,
          });
        }
      }
    }
  });

/** What `bracketScales` and `matchBracket` read of a bracket: the bases and the municipality's types it names. */
type BracketTypes = Pick<FeeMatrixBracket, 'unitTypes'> & { unitTypeIds?: readonly string[] };

/**
 * The table split into its scales: one per (unit type, level count) a bracket
 * names, each sorted by `minArea`, every row with its index in the table.
 * A bracket naming three unit types sits on three scales. A base and a
 * municipality type are different scales even when the type sits on that base:
 * the type's own table does not have to agree with its base's.
 */
export function bracketScales<B extends BracketTypes & Pick<FeeMatrixBracket, 'levels' | 'minArea'>>(
  brackets: readonly B[],
): Array<Array<{ bracket: B; index: number }>> {
  const scales = new Map<string, Array<{ bracket: B; index: number }>>();
  brackets.forEach((bracket, index) => {
    const named = [
      ...bracket.unitTypes.map((unitType) => `base:${unitType}`),
      ...(bracket.unitTypeIds ?? []).map((id) => `type:${id.toLowerCase()}`),
    ];
    for (const token of named) {
      const key = `${token}:${bracket.levels}`;
      const scale = scales.get(key) ?? [];
      scale.push({ bracket, index });
      scales.set(key, scale);
    }
  });
  return [...scales.values()].map((scale) =>
    scale.sort((a, b) => a.bracket.minArea - b.bracket.minArea || a.index - b.index),
  );
}

/**
 * Why a unit has no bracket:
 *
 *  - `NOT_IN_TABLE`: no bracket names its type, or its base, at any level count, or it has no
 *    unit type at all (a أرض or خيمة card). The table does not price it, so the
 *    notice does not charge it: the biller counts it as outside the table
 *    (decision D11, 2026-10-26), it does not refuse the citizen over it.
 *  - `NO_AREA`: its type is in the table and it has no recorded area.
 *  - `NO_BRACKET`: its type is in the table, but no bracket covers its level
 *    count (D1) or its area (a scale need not start at 0).
 *
 * The last two are gaps in the record or the table, never priced by guess.
 */
type BracketMiss = 'NOT_IN_TABLE' | 'NO_AREA' | 'NO_BRACKET';

/**
 * The bracket one unit falls in, or why it falls in none.
 *
 * The scale is the unit's own type and level count (D1, D7; `scaleOf` says which type: its own, else its base); on it, the
 * bracket whose range holds the area, `minArea` included and `maxArea` not.
 * A table that passed `feeMatrixSchema` holds at most one such bracket. A unit
 * the table does not price, or one with no area, is a miss and is never priced
 * by guess: the biller reports it, and the drawer says so.
 */
/**
 * An area a fee can be priced by: a finite number above 0 (BF-61, audit finding 15).
 * Null is a unit nobody measured, and so is 0 — the forms refuse it, but an import
 * or a data repair can store it, and 0 fell in the first bracket of a scale that
 * starts at 0 and was free under PER_AREA. Both are `NO_AREA`, refused, wherever a
 * fee reads an area: `matchBracket` and `assessCitizen`'s PER_AREA check.
 */
export function hasMeasuredArea(area: number | null | undefined): area is number {
  return area !== null && area !== undefined && Number.isFinite(area) && area > 0;
}

/**
 * Which scale a unit is priced on (per-type brackets): its own type's when some bracket names that type by id, else its base's, else
 * none. A unit's type is its own id, or — where nobody gave it one (a card-only shop) — the municipality's system type of
 * its base (`types.systemIdByBase`, read by the caller), so a bracket on the system type «محل» still reaches it. A type no
 * bracket names falls to its base's brackets, and one that names neither is outside the table. Once a bracket names the
 * unit's type, the base's brackets are not read for it: a level count or an area its own table lacks is `NO_BRACKET`, not a
 * quiet fall back to a price the type was taken out of.
 */
function scaleOf<B extends BracketTypes>(
  unit: { unitType: string | null; unitTypeId?: string | null },
  brackets: readonly B[],
  types?: { systemIdByBase: ReadonlyMap<string, string> },
): B[] {
  const ownId = (unit.unitTypeId ?? (unit.unitType ? types?.systemIdByBase.get(unit.unitType) : undefined))?.toLowerCase();
  if (ownId) {
    const byType = brackets.filter((row) => row.unitTypeIds?.some((id) => id.toLowerCase() === ownId));
    if (byType.length > 0) return byType;
  }
  const unitType = unit.unitType;
  return unitType === null ? [] : brackets.filter((row) => (row.unitTypes as readonly string[]).includes(unitType));
}

export function matchBracket<B extends BracketTypes & Pick<FeeMatrixBracket, 'levels' | 'minArea' | 'maxArea'>>(
  unit: { unitType: string | null; unitTypeId?: string | null; unitArea: number | null; levels?: number | null },
  brackets: readonly B[],
  /** The municipality's system type of each base, for a unit with no type of its own. Absent: units are read by base. */
  types?: { systemIdByBase: ReadonlyMap<string, string> },
): { kind: 'matched'; bracket: B } | { kind: 'miss'; reason: BracketMiss } {
  const scale = scaleOf(unit, brackets, types);
  if (scale.length === 0) return { kind: 'miss', reason: 'NOT_IN_TABLE' };
  if (!hasMeasuredArea(unit.unitArea)) return { kind: 'miss', reason: 'NO_AREA' };
  const area = unit.unitArea;
  const levels = unitLevels(unit);
  const bracket = scale.find(
    (row) => row.levels === levels && area >= row.minArea && (row.maxArea === null || area < row.maxArea),
  );
  return bracket ? { kind: 'matched', bracket } : { kind: 'miss', reason: 'NO_BRACKET' };
}

/**
 * A notice amount: whole pounds and not negative here, because a TIERED_AREA
 * notice's amount is 0 — the brackets carry the money. Under every other basis
 * the refinement below asks for more than zero, with the words `lbpAmount`
 * uses.
 */
const noticeAmount = z.coerce
  .number(typeError({ required: 'المبلغ مطلوب', invalid: 'المبلغ يجب أن يكون رقماً' }))
  .int('المبلغ يجب أن يكون رقماً صحيحاً بالليرة')
  .nonnegative('المبلغ يجب أن يكون أكبر من صفر')
  .max(1_000_000_000, 'المبلغ كبير جداً — يرجى المراجعة');

/**
 * Art. 109's late penalty: the rate a billing starts from while the municipality has set none (0134's column
 * default), and the bounds a rate is held to — above 0, at most 100, two decimals at most, as 0134's CHECKs
 * hold `latePenaltyPercent` on the settings, the notice and the bill.
 */
export const LATE_PENALTY_PERCENT_DEFAULT = 2;
const LATE_PENALTY_PERCENT_MAX = 100;

/** «نسبة غرامة التأخير الشهرية»: % a month, on a billing and in the settings (0134, decided 2026-12-09). */
export const latePenaltyPercentSchema = z
  .number(typeError({ required: 'أدخل نسبة غرامة التأخير', invalid: 'أدخل نسبة غرامة التأخير' }))
  .positive('نسبة غرامة التأخير يجب أن تكون أكبر من صفر')
  .max(LATE_PENALTY_PERCENT_MAX, 'نسبة غرامة التأخير لا تتجاوز 100')
  .refine(hasAtMostTwoDecimals, 'خانتان عشريتان على الأكثر');

/**
 * Whether a billing draws art. 109's penalty, and at what rate (0134, BF-89, decided 2026-12-09): a fee notice
 * and «تكليف مباشر» each say it at issue, and it is fixed there. Absent, `lateFeeApplies` is the fee type's switch
 * (true for a typeless notice and for a one-off charge) and the rate is the municipality's setting. A type whose
 * switch is off refuses `true` (`FEE_LATE_PENALTY_TYPE_OFF`). The rate is read only when the penalty applies.
 */
const latePenaltyChoice = {
  lateFeeApplies: z.boolean().optional(),
  latePenaltyPercent: latePenaltyPercentSchema.optional(),
};

/**
 * What a notice says, before the wizard's retry key: shared by issuing it
 * (`createFeeNoticeSchema`) and previewing it (`feeNoticePreviewSchema`), so
 * the preview reads exactly what the issue would.
 */
const feeNoticeFields = z.object({
  title: z
    .string(typeError({ required: 'اسم الرسم مطلوب' }))
    .trim()
    .min(3, 'اسم الرسم قصير جداً')
    .max(120, 'اسم الرسم طويل جداً'),
  /** The whole bill under FLAT, the rate under PER_UNIT and PER_AREA, 0 under TIERED_AREA. */
  amount: noticeAmount,
  /** What `amount` is per — see `FEE_BASIS`. Absent means the original flat charge. */
  basis: feeBasisSchema,
  /** The bracket table, under TIERED_AREA and only then (CHECK fee_notices_matrix_brackets_basis). */
  matrixBrackets: feeMatrixSchema.optional(),
  /**
   * Who owes this fee — see `FEE_BEARER`.
   *
   * Under FLAT it is read only when the notice is aimed at a category: the
   * amount falls once on each person who bears a unit of it by the payer table
   * (BF-21). A FLAT notice to everyone ignores it rather than refusing it: a
   * notice switched from PER_UNIT to FLAT and back should not lose the setting.
   */
  bearer: feeBearerSchema,
  frequency: feeFrequencySchema,
  targetType: feeTargetTypeSchema,
  targetCategory: feeTargetCategorySchema.optional(),
  /**
   * Several categories at once, under BUILDING_CATEGORY, in place of
   * `targetCategory` («من يشمل الإشعار», 0100). Never both.
   */
  targetCategories: feeNoticeScopeSchema.shape.categories,
  /**
   * «نوع الوحدة» by id, under BUILDING_CATEGORY, beside `targetCategory` or `targetCategories` or alone (BF-24): a unit
   * is charged when any category or any of these types names it.
   */
  unitTypeIds: feeNoticeScopeSchema.shape.unitTypeIds,
  /**
   * The units one person is charged for (BF-25), under INDIVIDUAL_CITIZEN only: of what that person holds, these units.
   * Beside `targetCategories` and `unitTypeIds`, which narrow the same person's units by kind, a unit is charged when it
   * is among these and of those kinds.
   */
  unitIds: feeNoticeScopeSchema.shape.unitIds,
  /** The place (BF-26): sectors and/or a pasted list of أرقام عقارات, under BUILDING_CATEGORY. It intersects the rest. */
  zoneIds: feeNoticeScopeSchema.shape.zoneIds,
  propertyNumbers: feeNoticeScopeSchema.shape.propertyNumbers,
  /** The حالة الوحدة values it charges; absent is the bearer's own (`defaultUnitStates`). See `FEE_SCOPE_WARNING`. */
  unitStates: feeNoticeScopeSchema.shape.unitStates,
  /** The kinds of file it reaches; absent is every kind. Not read for one named citizen. */
  residences: feeNoticeScopeSchema.shape.residences,
  /** The warnings the clerk confirmed (`feeScopeWarnings`); the issue refuses a scope with one unconfirmed. */
  acknowledgedWarnings: feeNoticeScopeSchema.shape.acknowledgedWarnings,
  targetCitizenId: uuid.optional(),
  /**
   * «نوع الرسم» (0127, BF-29): a unit is charged once per fee type per period,
   * whichever notice of the type reaches it first (D6, S5). Absent on every
   * notice issued before it, which bills once per notice as before.
   */
  feeTypeId: uuid.optional(),
  /** Art. 109 on this notice's bills (0134): see `latePenaltyChoice`. */
  ...latePenaltyChoice,
  dueDate: z
    .string(typeError({ required: 'تاريخ الاستحقاق مطلوب' }))
    .min(1, 'تاريخ الاستحقاق مطلوب'),
  instructions: z.string().trim().max(1000).optional(),
});

/**
 * The rules across a notice's fields. The three target types each require
 * different companions — an "individual" fee with no citizen attached would
 * fan out to nobody and look like a silent failure — and the basis decides
 * between an amount and a bracket table, never both.
 *
 * A category belongs to a notice aimed at one and to no other (decision D13,
 * 2026-10-26). The assessment filters every unit by it, so a category sent
 * with «جميع المواطنين» quietly charged that category alone: the issue wizard
 * kept its default «محل تجاري» on every target and sent it, and a per-unit
 * notice to all citizens billed their shops and nothing else. Refused here, on
 * the server, so no caller can do it again.
 */
function refineFeeNotice(data: z.infer<typeof feeNoticeFields>, ctx: z.RefinementCtx): void {
  if (
    data.targetType === 'BUILDING_CATEGORY' &&
    !data.targetCategory &&
    !data.targetCategories &&
    !data.unitTypeIds &&
    !data.zoneIds &&
    !data.propertyNumbers
  ) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['targetCategory'],
      message: 'اختر فئة العقارات المستهدفة',
    });
  }
  if (data.targetCategory && data.targetCategories) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['targetCategories'],
      message: 'أرسل فئة واحدة أو قائمة فئات، لا الاثنتين',
    });
  }
  /*
    One named person may be charged for some of what they hold (BF-25): their shops, or the two units chosen. A category
    or a list of types then narrows that person's units; it names nobody else. Every other target refuses them.
  */
  const narrowsOnePerson = data.targetType === 'BUILDING_CATEGORY' || data.targetType === 'INDIVIDUAL_CITIZEN';
  if (data.targetCategories && !narrowsOnePerson) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['targetCategories'],
      message: 'قائمة الفئات لإشعار موجّه إلى فئات عقارية أو إلى مواطن بعينه وحده',
    });
  }
  if (data.unitTypeIds && !narrowsOnePerson) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['unitTypeIds'],
      message: 'قائمة أنواع الوحدات لإشعار موجّه إلى فئات عقارية أو إلى مواطن بعينه وحده',
    });
  }
  if (data.targetType !== 'BUILDING_CATEGORY' && data.targetType !== 'INDIVIDUAL_CITIZEN' && data.targetCategory) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['targetCategory'],
      message: 'الفئة للرسم الموجّه إلى فئة عقارات أو إلى مواطن بعينه وحده',
    });
  }
  for (const key of ['zoneIds', 'propertyNumbers'] as const) {
    if (data[key] && data.targetType !== 'BUILDING_CATEGORY') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [key],
        message: 'تحديد المكان لإشعار موجّه إلى فئات عقارية وحده',
      });
    }
  }
  if (data.unitIds && data.targetType !== 'INDIVIDUAL_CITIZEN') {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['unitIds'],
      message: 'اختيار الوحدات لإشعار موجّه إلى مواطن بعينه وحده',
    });
  }
  if (data.targetType === 'INDIVIDUAL_CITIZEN' && !data.targetCitizenId) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['targetCitizenId'],
      message: 'اختر المواطن المستهدف',
    });
  }
  if (data.basis === 'TIERED_AREA') {
    if (!data.matrixBrackets) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['matrixBrackets'],
        message: 'أدخل جدول الفئات',
      });
    }
    if (data.amount !== 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['amount'],
        message: 'المبلغ يُحدَّد من جدول الفئات: اتركه صفراً',
      });
    }
  } else {
    if (data.matrixBrackets) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['matrixBrackets'],
        message: 'جدول الفئات للرسم حسب فئة المساحة وحده',
      });
    }
    if (data.amount === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['amount'],
        message: 'المبلغ يجب أن يكون أكبر من صفر',
      });
    }
  }
}

/** Issuing a fee: what the notice says, and the wizard's retry key. */
export const createFeeNoticeSchema = feeNoticeFields
  .extend({
    /**
     * The wizard's id for this issue (migration 0091). A notice bills everyone
     * it targets, so a retry after a lost answer must answer with the first
     * notice rather than bill the town a second time. Required: a press with no
     * key is the one case the server could not tell from a new notice.
     */
    clientRequestId: uuid,
    /**
     * The active notices the clerk was shown as duplicates of this one
     * (`FeeNoticeDuplicate`, from the preview) and chose to issue beside. The
     * server refuses with `FEE_NOTICE_DUPLICATE` while any duplicate it finds is
     * not named here, so a notice issued by someone else after the preview is
     * never confirmed by a box ticked before it existed (finding F11).
     */
    acknowledgedDuplicates: z.array(uuid).max(50).optional(),
  })
  .superRefine(refineFeeNotice)
  .superRefine((data, ctx) => {
    // Issued only once every warning its scope raises was confirmed; the preview asks nothing of it.
    const unconfirmed = feeScopeWarnings(data).filter((warning) => !data.acknowledgedWarnings?.includes(warning));
    if (unconfirmed.length > 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['acknowledgedWarnings'],
        message: 'أكّد التنبيهات على نطاق الإشعار قبل إصداره',
      });
    }
  });

export type CreateFeeNotice = z.infer<typeof createFeeNoticeSchema>;

/**
 * «معاينة قبل الإصدار»: the same notice, asked what it would bill without
 * billing anyone. No retry key, because nothing is written.
 */
export const feeNoticePreviewSchema = feeNoticeFields.superRefine(refineFeeNotice);
export type FeeNoticePreviewInput = z.infer<typeof feeNoticePreviewSchema>;

/**
 * Why a citizen a notice targets cannot be assessed, as a code the screen
 * words and says what to do about (2026-10-27; the server's sentence alone
 * named neither the unit's type, area nor levels, nor the fix, and read in
 * Arabic on an English screen):
 *
 *  - `UNSURVEYED` — a building on their card whose units were never counted;
 *  - `NO_AREA` — a unit charged by area with none recorded;
 *  - `NO_BRACKET` — a unit of a type the table prices, whose level count or
 *    area no bracket covers (`matchBracket`'s miss of the same name). A type
 *    the table never names is not this: it is outside the notice, counted and
 *    not charged (`NOT_IN_TABLE`, decision D11);
 *  - `SHARES_MISSING` — a unit divided «حسب الأسهم» with a co-owner's أسهم
 *    unrecorded;
 *  - `NO_LEVEL_FACTOR` — a unit on more levels than الإعدادات has a roof factor for.
 */
export const FEE_UNASSESSABLE_REASON = [
  'UNSURVEYED',
  'NO_AREA',
  'NO_BRACKET',
  'SHARES_MISSING',
  'NO_LEVEL_FACTOR',
] as const;
export type FeeUnassessableReason = (typeof FEE_UNASSESSABLE_REASON)[number];

/**
 * One citizen the notice cannot assess. `reason` is the server's own sentence,
 * kept for its logs and older readers; `code` and `unit` are what a screen
 * reads — the unit that stopped the assessment, as the register holds it (the
 * building, under `UNSURVEYED`, with no unit of its own).
 */
export const feeUnassessableSchema = z.object({
  citizenId: z.string(),
  name: z.string(),
  reason: z.string(),
  code: z.enum(FEE_UNASSESSABLE_REASON).optional(),
  unit: z
    .object({
      unitCode: z.string().nullable(),
      propertyNumber: z.string().nullable(),
      unitType: z.string().nullable(),
      unitArea: z.number().nullable(),
      levels: z.number().int().positive(),
    })
    .optional(),
});
export type FeeUnassessable = z.infer<typeof feeUnassessableSchema>;

/**
 * An active notice that would bill the same people for the same thing in the
 * same period as the one being issued (finding F11 of the 2026-11-14 billing
 * audit): two issuers, or one in two tabs, each with their own retry key,
 * raised two full sets of bills.
 *
 * The same basis, the same target (one category in common under
 * BUILDING_CATEGORY, the same citizen under INDIVIDUAL_CITIZEN) and the same
 * frequency; and the same period — a recurring notice that holds a bill, not
 * cancelled, in the new notice's first period, or a one-off notice due in the
 * same month. Who bears it is not compared: two fees with the same basis and
 * target are told apart by the clerk, which is why this is confirmed and not
 * refused outright. `billCount` is that period's bills.
 */
export const feeNoticeDuplicateSchema = z.object({
  id: z.string(),
  title: z.string(),
  amount: z.number(),
  basis: feeBasisSchema,
  bearer: feeBearerSchema,
  frequency: feeFrequencySchema,
  dueDate: z.string(),
  issuedAt: z.string(),
  billCount: z.number().int().nonnegative(),
  /**
   * This build cannot read the notice's stored filters (a newer build stored
   * them, then was rolled back; BF-02, BF-73), so whom it reaches is unknown and
   * it is listed as a possible duplicate rather than passed over.
   */
  scopeUnreadable: z.boolean(),
});
export type FeeNoticeDuplicate = z.infer<typeof feeNoticeDuplicateSchema>;

/**
 * Why someone a notice reaches would owe nothing (BF-33), one per person: the first that applies, in this order.
 * `UNASSESSABLE` is a person the issue would skip (their record is missing a figure); the rest are the planner's own
 * reasons for leaving a unit uncharged, and `NOTHING_HELD` is a person with no unit to charge at all.
 */
export const FEE_NOT_BILLED_REASON = [
  'UNASSESSABLE',
  'ALREADY_CHARGED',
  'CO_OWNER_PAID',
  'EXEMPT',
  'UNDER_REVIEW',
  'OUT_OF_SCOPE',
  'NOT_BORNE',
  'OUTSIDE_TABLE',
  'CONFLICT',
  // The filters' own (BF-33): units a person holds that the notice does not aim at.
  'NOT_TICKED',
  'UNCONFIRMED_TYPE',
  'OUTSIDE_PLACE',
  'NOT_CHOSEN',
  'NOTHING_HELD',
] as const;
export type FeeNotBilledReason = (typeof FEE_NOT_BILLED_REASON)[number];

/**
 * Who pays a unit, as the preview tells it: the payer table's three roles, and «مالك وحدة شاغرة» for an owner whose
 * unit is empty or still being built (an occupancy fee that lands on the owner is a different conversation from the
 * rent-roll one).
 */
export const FEE_PAYER_ROLE_KIND = ['owner', 'tenant', 'freeOccupant', 'ownerOfEmpty'] as const;
export type FeePayerRoleKind = (typeof FEE_PAYER_ROLE_KIND)[number];

/** A row of a breakdown: the units charged (each once) and the money, under one key. A null key is «غير محدد». */
const feePreviewBreakdownRowSchema = z.object({
  key: z.string().nullable(),
  /** The key in words, when the key is a code: a zone's name (BF-33). Absent where the key is its own words. */
  label: z.string().optional(),
  units: z.number().int().nonnegative(),
  amount: z.number().nonnegative(),
});

/**
 * The people a notice reaches, and what becomes of them (BF-33, E1). `reached` is who the filters select; `charged`
 * is who gets a bill; `notBilled` is the difference, split by reason; `onlyAsCoOwner` are people whose every charge
 * is a part of a unit someone else holds a share of.
 */
export const feePreviewPeopleSchema = z.object({
  reached: z.number().int().nonnegative(),
  charged: z.number().int().nonnegative(),
  notBilled: z.number().int().nonnegative(),
  onlyAsCoOwner: z.number().int().nonnegative(),
  notBilledByReason: z.array(z.object({ reason: z.enum(FEE_NOT_BILLED_REASON), count: z.number().int().min(1) })),
});

/**
 * What the charges come to, grouped four ways (BF-33). Each unit counts once under a key; a co-owned unit's parts
 * add to its amount. Empty under FLAT, whose charge is a person's and has no unit to group.
 */
export const feePreviewBreakdownsSchema = z.object({
  byRole: z.array(feePreviewBreakdownRowSchema),
  byUnitType: z.array(feePreviewBreakdownRowSchema),
  byPropertyKind: z.array(feePreviewBreakdownRowSchema),
  byState: z.array(feePreviewBreakdownRowSchema),
  /** By the zone the unit's رقم العقار belongs to (`key` the zone's code, `label` its name); null for a parcel in no zone. */
  byZone: z.array(feePreviewBreakdownRowSchema),
});
export type FeePreviewBreakdownRow = z.infer<typeof feePreviewBreakdownRowSchema>;

/**
 * Why a unit is left uncharged by a notice (BF-33): the planner's reasons for a unit, as the preview lists them, each
 * unit once under a reason. A unit can be under two (a tenant's card of a unit its owner pays), once in each list.
 */
export const FEE_UNIT_LEFT_OUT_REASON = [
  'EXEMPT',
  'UNINHABITABLE',
  'UNDER_REVIEW',
  'OUT_OF_SCOPE',
  'NOT_BORNE',
  'CO_OWNER_PAID',
  'ALREADY_CHARGED',
  'OUTSIDE_TABLE',
  'CONFLICT',
  /** A kind or a type the clerk did not tick (BF-33). */
  'NOT_TICKED',
  /**
   * A unit nobody gave a type that may be one the clerk ticked: it is read as its base's system type, so a notice on a
   * custom type of that base does not charge it («نوع غير مؤكد», BF-33).
   */
  'UNCONFIRMED_TYPE',
  /** Outside the sectors and parcels the notice is aimed at (BF-26). */
  'OUTSIDE_PLACE',
  /** One of a person's units the notice to him did not choose (BF-25). */
  'NOT_CHOSEN',
] as const;
export type FeeUnitLeftOutReason = (typeof FEE_UNIT_LEFT_OUT_REASON)[number];

/** How many units are left out under each reason, from the same list the paged call reads, so the two agree. */
export const feePreviewLeftOutCountSchema = z.object({
  reason: z.enum(FEE_UNIT_LEFT_OUT_REASON),
  units: z.number().int().min(1),
});

/** `POST fees/notices/preview/left-out`: the notice, a reason, and a page of the units left out under it. */
export const feePreviewLeftOutQuerySchema = z.object({
  notice: feeNoticePreviewSchema,
  reason: z.enum(FEE_UNIT_LEFT_OUT_REASON),
  /** Part of the unit's code or its رقم العقار. */
  search: z.string().trim().max(40).optional(),
  limit: z.coerce.number().int().min(1).max(FEE_PREVIEW_PAYERS_PAGE_MAX).default(FEE_PREVIEW_PAYERS_PAGE_DEFAULT),
  offset: z.coerce.number().int().min(0).max(1_000_000).default(0),
});
export type FeePreviewLeftOutQuery = z.infer<typeof feePreviewLeftOutQuerySchema>;

/** One unit the notice leaves out, and how many people hold it. No name: a unit is not a person. */
export interface FeePreviewLeftOutRow {
  unitCode: string | null;
  propertyNumber: string | null;
  unitType: string | null;
  propertyType: string | null;
  area: number | null;
  state: string | null;
  /** The people who hold it and were left out for this reason. */
  holders: number;
}
export interface FeePreviewLeftOutPage {
  items: FeePreviewLeftOutRow[];
  total: number;
}

/** `POST fees/notices/preview/payers`: the notice as the preview takes it, and a page of the people it would bill. */
export const feePreviewPayersQuerySchema = z.object({
  notice: feeNoticePreviewSchema,
  /** A part of the name; the Arabic spellings are folded together. */
  search: z.string().trim().max(100).optional(),
  limit: z.coerce.number().int().min(1).max(FEE_PREVIEW_PAYERS_PAGE_MAX).default(FEE_PREVIEW_PAYERS_PAGE_DEFAULT),
  offset: z.coerce.number().int().min(0).max(1_000_000).default(0),
});
export type FeePreviewPayersQuery = z.infer<typeof feePreviewPayersQuerySchema>;

/** `POST fees/notices/preview/payers/export` (BF-33a): the same notice and search, and every person it would bill in one answer. */
export const feePreviewPayersExportSchema = z.object({
  notice: feeNoticePreviewSchema,
  search: z.string().trim().max(100).optional(),
});
export type FeePreviewPayersExportQuery = z.infer<typeof feePreviewPayersExportSchema>;

/** `POST fees/notices/preview/payers/:citizenId`: the same notice, to read one person's charges unit by unit. */
export const feePreviewPayerChargesSchema = z.object({ notice: feeNoticePreviewSchema });
export type FeePreviewPayerChargesInput = z.infer<typeof feePreviewPayerChargesSchema>;

/** One person the notice would bill: how many units, how much, and in which roles. A staff read; no رقم مرجعي. */
export interface FeePreviewPayerRow {
  citizenId: string;
  name: string;
  units: number;
  amount: number;
  roles: FeePayerRoleKind[];
}
export interface FeePreviewPayersPage {
  items: FeePreviewPayerRow[];
  /** Everyone the search matches, not the page. */
  total: number;
}

/** Every person the search matches, in the list's order; at most `FEE_PREVIEW_PAYERS_EXPORT_MAX`, else the server refuses. */
export interface FeePreviewPayersExport {
  items: FeePreviewPayerRow[];
  total: number;
}

/** One charge of one person: the unit, the part, the money, and why it is theirs (the role and the unit's state). */
export interface FeePreviewChargeRow {
  unitCode: string | null;
  propertyNumber: string | null;
  propertyType: string | null;
  unitType: string | null;
  area: number | null;
  bracketCode: string | null;
  bracketLabel: string | null;
  part: { numerator: number; denominator: number };
  amount: number;
  role: FeePayerRoleKind | null;
  state: string | null;
}

/**
 * One of the units a person holds, as the step «على من» lists them for choosing (BF-25, BF-32): what a notice to that person
 * may name in `unitIds`. `id` is the id the notice carries: the census unit's, else its card line's, else its card's. The
 * capacity is the card's role (`FEE_PAYER_ROLE`'s own words) and `state` the unit's حالة الوحدة as a notice reads it
 * (`feeUnitState`). Names nobody: it is one person's own file, read by those who may issue a fee.
 */
export const feeCitizenUnitSchema = z.object({
  id: z.string(),
  unitCode: z.string().nullable(),
  propertyNumber: z.string().nullable(),
  propertyType: z.string(),
  unitType: z.string().nullable(),
  unitTypeId: z.string().nullable(),
  area: z.number().nullable(),
  capacity: z.string(),
  state: z.string(),
});
export type FeeCitizenUnit = z.infer<typeof feeCitizenUnitSchema>;

/**
 * What the preview answers: what issuing this notice now would bill, read by
 * the same path the issue takes (`FeeNoticesService.planNotice`) and written nowhere.
 *
 * `expectedRevenue` is the citizens' own bills plus the shared unit bills, in
 * whole pounds. `brackets` is empty under every basis but TIERED_AREA, where it
 * counts each unit once, a shared one included, in the table's own order. The
 * `notCharged` counts are each unit once across the run, as the issue counts
 * them. `unassessable` names the citizens the issue would skip and why
 * (`feeUnassessableSchema`) — a staff read, as the issue's own answer is.
 * `conflicts` are units shared by citizens whose records put them in different
 * brackets, billed to nobody (`splitSharedUnitBills`); the people are counted,
 * not named.
 */
export const feeNoticePreviewResultSchema = z.object({
  targetedCitizens: z.number().int().nonnegative(),
  /** Citizens who would get a bill of their own. */
  billedCitizens: z.number().int().nonnegative(),
  /** Units billed once to everyone charged for them (TIERED_AREA, D5). */
  sharedBills: z.number().int().nonnegative(),
  /**
   * The units the notice charges, each once however many people pay a part of it (BF-34: the screen does no arithmetic of its
   * own). Null under FLAT, whose charge is a person's and has no unit to count, and from a server that does not send it.
   */
  chargedUnits: z.number().int().nonnegative().nullable().default(null),
  expectedRevenue: z.number().nonnegative(),
  currency: z.string(),
  brackets: z.array(
    z.object({
      code: z.string(),
      label: z.string(),
      unitCount: z.number().int().nonnegative(),
      subtotal: z.number().nonnegative(),
    }),
  ),
  notCharged: z.object({
    /** Not this person's to pay under the bearer rule: let, empty, still being built. */
    excludedUnits: z.number().int().nonnegative(),
    heldUnits: z.number().int().nonnegative(),
    uninhabitableUnits: z.number().int().nonnegative(),
    feeExemptUnits: z.number().int().nonnegative(),
    coOwnerPaidUnits: z.number().int().nonnegative(),
    /** Units whose حالة الوحدة the notice does not charge, each once (0100). */
    outOfScopeUnits: z.number().int().nonnegative(),
    /** The same, by state: «شاغرة: 12». A state with none is absent. */
    // `partialRecord`: zod 4's `record` over an enum key demands every state.
    outOfScopeByState: z.partialRecord(z.enum(UNIT_STATUS), z.number().int().positive()),
    /** Files the residence filter left out that the notice would otherwise reach (0100). */
    residenceLeftOut: z.number().int().nonnegative(),
    /**
     * أرقام عقارات the clerk pasted that no building and no card has (BF-26): reported, never refused, since a typo and a
     * parcel not yet surveyed look alike. Empty for a notice that pasted none.
     */
    parcelsWithNothing: z.array(z.string()).default([]),
    /** Under TIERED_AREA, units the table does not price at all (D11). Each unit once. */
    outsideTableUnits: z.number().int().nonnegative(),
    /**
     * Already charged for this period: by another notice of the same fee type
     * («محتسبة في إشعار آخر من النوع نفسه», BF-29), or by this notice earlier in
     * the period (D14). Each unit once.
     */
    alreadyChargedUnits: z.number().int().nonnegative().default(0),
  }),
  /** The notices of the same fee type that already charged units this one reaches, and how many (BF-29). */
  chargedElsewhere: z
    .array(z.object({ noticeId: z.string(), title: z.string(), unitCount: z.number().int().min(1) }))
    .default([]),
  /**
   * The same units by type — `null` for a card with no unit type (أرض, خيمة) —
   * so a type the clerk forgot to put in the table shows before «إصدار», not
   * after. Empty under every other basis.
   */
  outsideTable: z.array(
    z.object({
      unitType: z.string().nullable(),
      /** The unit's own type, when the municipality's list has one for it: a restaurant, a mosque (per-type brackets). Absent on an older server. */
      unitTypeId: z.string().nullable().optional(),
      count: z.number().int().min(1),
    }),
  ),
  unassessable: z.array(feeUnassessableSchema),
  /** Who is reached, who is billed, and why the rest are not (BF-33). */
  people: feePreviewPeopleSchema,
  /** The charges grouped by payer role, unit type, property kind, state and zone (BF-33). */
  breakdowns: feePreviewBreakdownsSchema,
  /** The units left out, by reason, each once: the headings of the lists `POST fees/notices/preview/left-out` pages. */
  leftOut: z.array(feePreviewLeftOutCountSchema),
  conflicts: z.array(
    z.object({
      unitId: z.string(),
      unitCode: z.string().nullable(),
      propertyNumber: z.string().nullable(),
      citizenCount: z.number().int().min(2),
      bracketCodes: z.array(z.string()),
    }),
  ),
  /** Active notices this one would duplicate (`feeNoticeDuplicateSchema`); the issue needs each confirmed. */
  duplicates: z.array(feeNoticeDuplicateSchema),
});
export type FeeNoticePreviewResult = z.infer<typeof feeNoticePreviewResultSchema>;

/**
 * A shared unit bill as a staff list shows it (0099, D5): the unit it is for
 * and how many registered citizens may pay it. Lists that name a bill's citizen
 * carry this instead, with the citizen fields null, because a shared bill has
 * no one citizen. The debtors are counted, never named (open question O2).
 */
export interface SharedUnitBillView {
  unitId: string;
  /** «0201», formatted from the unit's floor and sequence as the receipt prints it. */
  unitCode: string;
  buildingCode: string;
  debtorCount: number;
}

/**
 * An urgent-payment ceiling as the settings form sends it: greater than zero,
 * at most two decimals and inside the DECIMAL(14,2) column (a CHECK in 0083
 * refuses zero or less), `null` for none.
 */
const urgentCeiling = z
  .number(typeError({ invalid: 'السقف رقم' }))
  .finite('السقف رقم')
  .positive('السقف أكبر من صفر')
  .max(999_999_999_999, 'السقف كبير جداً')
  .refine(hasAtMostTwoDecimals, 'خانتان عشريتان على الأكثر')
  .nullable()
  .optional();

/**
 * What a citizen reads of the municipality's settings (`GET fees/settings`):
 * how to pay — the Whish number, and where and when the cash office is open,
 * which the portal's pay dialog prints — and nothing else.
 *
 * An allowlist, not a list of what to strip (task S13 of the 2026-11-14
 * security audit, N-6): the route used to send a citizen the whole record
 * less the treasury's own limits, so every field added to the settings since
 * — the letterhead, the levels table, the numbering, the backup schedule —
 * reached the portal unless someone remembered to strip it. A field joins
 * this list when a portal screen reads it, in the same change.
 */
export const CITIZEN_SETTINGS_FIELDS = ['whishMoneyNumber', 'cashOfficeAddress', 'cashOfficeHours'] as const;
export type CitizenSettingsField = (typeof CITIZEN_SETTINGS_FIELDS)[number];

/** The municipality-wide settings a clerk edits without a deploy. */
export const systemSettingsSchema = z.object({
  /**
   * Lebanese mobile, same shape as everywhere else in the system — but stored
   * as typed rather than normalised to E.164, because this string is printed
   * for a citizen to copy into the Whish app by hand.
   */
  whishMoneyNumber: z
    .string()
    .trim()
    .max(30, 'الرقم طويل جداً')
    .optional()
    .or(z.literal('')),
  cashOfficeHours: z.string().trim().max(200).optional().or(z.literal('')),
  cashOfficeAddress: z.string().trim().max(300).optional().or(z.literal('')),

  /** The municipality's public number, printed on receipts. */
  contactPhone: z.string().trim().max(30, 'الرقم طويل جداً').optional().or(z.literal('')),

  /**
   * The office WhatsApp account.
   *
   * Stored as typed rather than normalised to E.164 for the same reason as
   * `whishMoneyNumber`: it is printed for a human to read and dial, and
   * rewriting `03 123456` into `+96170123456` makes it unrecognisable to the
   * person who gave it to you. The `wa.me` link builder normalises its own
   * copy at the point of use.
   */
  whatsappNumber: z.string().trim().max(30, 'الرقم طويل جداً').optional().or(z.literal('')),

  // ── Municipality profile ──────────────────────────────────────────────
  nameAr: z.string().trim().max(120, 'الاسم طويل جداً').optional().or(z.literal('')),
  nameEn: z.string().trim().max(120, 'الاسم طويل جداً').optional().or(z.literal('')),
  /**
   * Not `z.string().email()`. Clearing the field posts `''`, which a strict
   * email check rejects — so an administrator could set an address but never
   * remove one. The empty case is allowed through and normalised to NULL
   * server-side; a non-empty value still has to look like an address.
   */
  contactEmail: z
    .string()
    .trim()
    .max(200)
    .email('البريد الإلكتروني غير صالح')
    .optional()
    .or(z.literal('')),
  website: z.string().trim().max(200).url('الرابط غير صالح').optional().or(z.literal('')),
  governorate: z.string().trim().max(120).optional().or(z.literal('')),
  district: z.string().trim().max(120).optional().or(z.literal('')),
  town: z.string().trim().max(120).optional().or(z.literal('')),

  /**
   * تاريخ ورقم قرار المجلس البلدي adopting the building-numbering scheme.
   *
   * Optional, and §7 Q1 is why: naming public roads needs a council decree
   * (Decreto-Law 118/1977), but internal cadastral indexing and parcel-linked
   * building numbering is an administrative and fiscal survey power the
   * municipality already holds. So a notice is valid without this — it cites
   * the municipal survey authority instead — and carries more weight with it.
   * Free text, because it references somebody else's document.
   */
  councilDecisionRef: z.string().trim().max(200).optional().or(z.literal('')),

  /**
   * The crest as a data URI.
   *
   * The prefix is checked rather than assumed: this string is written into an
   * `<img src>`, and `javascript:` and `data:text/html` are both things a
   * browser will happily execute from there. Restricting the scheme to the
   * three raster/vector image types the upload control offers is what keeps a
   * settings field from becoming a stored-XSS vector for every staff member
   * who opens the page afterwards.
   *
   * 700 KB of base64 ≈ 512 KB of file, matching the client-side cap.
   */
  logoDataUri: z
    .string()
    .trim()
    .max(700_000, 'حجم الصورة كبير جداً')
    .regex(/^data:image\/(png|jpeg|svg\+xml);base64,[A-Za-z0-9+/]+=*$/, 'الصورة غير صالحة')
    .optional()
    .or(z.literal('')),

  // ── Finance defaults ──────────────────────────────────────────────────
  defaultFeeFrequency: feeFrequencySchema.optional(),
  defaultDueDays: z.number().int().min(0).max(365, 'المهلة يجب أن تكون بين 0 و365 يوماً').optional(),
  priceDisplay: z.enum(['compact', 'exact']).optional(),
  defaultRatePercent: z
    .number()
    .min(0, 'النسبة يجب أن تكون بين 0 و100')
    .max(100, 'النسبة يجب أن تكون بين 0 و100')
    .optional(),
  baseCurrency: z.enum(CURRENCY_CODES).optional(),
  /** `null` clears it — which is different from omitting it, i.e. leave as is. */
  secondaryCurrency: z.enum(CURRENCY_CODES).nullable().optional(),
  exchangeRate: z
    .number()
    .positive('سعر الصرف يجب أن يكون أكبر من صفر')
    .max(1_000_000_000)
    .nullable()
    .optional(),
  /** How far an exchange may stray from `exchangeRate` before it needs a reason (0084). */
  exchangeRateTolerancePercent: z
    .number()
    .min(0, 'النسبة يجب أن تكون بين 0 و100')
    .max(100, 'النسبة يجب أن تكون بين 0 و100')
    .optional(),
  /** Above this, on an exchange's non-base side, it is reviewed whatever its rate (0084). */
  largeExchangeThreshold: z
    .number()
    .positive('الحد يجب أن يكون أكبر من صفر')
    .max(999_999_999_999)
    .optional(),
  /**
   * «نسبة غرامة التأخير الشهرية» (art. 109, 0134): the rate a new billing starts from. A bill keeps the rate it was
   * issued with, so moving this reaches only what is issued after. The manager's alone, as the exchange rule is
   * (`LATE_PENALTY_RATE_MANAGER_ONLY`).
   */
  latePenaltyPercent: latePenaltyPercentSchema.optional(),

  /**
   * «سقف الدفع العاجل»: the most an accountant may pay, per voucher, before the
   * manager's payment order (decree 5595/1982 art. 35; docs/finance.md §5.1,
   * decision D6). One per currency; anything above it goes to the manager as a
   * request. `null` clears it — no ceiling — and omitting it leaves it as it is.
   * Salaries are not held to it: art. 35 names them. The manager's alone to
   * change (`URGENT_EXPENSE_CEILING_FORBIDDEN`), though the route admits the
   * accountant for the rest of the settings.
   */
  urgentExpenseCeilingLbp: urgentCeiling,
  urgentExpenseCeilingUsd: urgentCeiling,
  /**
   * «سقف صرف الرواتب» (migration 0091, the owner's decision of 2026-10-12): the
   * most an accountant may pay one staff member as a month's salary on the art.
   * 35 path, per currency; above it the manager pays it, or it goes as a
   * request. `null` clears it (no ceiling). The manager's alone, like the
   * urgent ceiling (`URGENT_EXPENSE_CEILING_FORBIDDEN`).
   */
  salaryUrgentCeilingLbp: urgentCeiling,
  salaryUrgentCeilingUsd: urgentCeiling,

  /**
   * «معامل السقوف» (migration 0095, decision D28): what a flat on N levels
   * weighs in roofs under a per-unit notice — `{"2": 1.8}` makes a duplex 1.8
   * roofs. Replaced whole when sent. A level count left out of the table is not
   * priced, and a citizen holding such a flat is reported unassessable.
   */
  levelFactors: levelFactorsSchema.optional(),

  /*
    `numberingSequences` and `backupSchedule` were retired (DEAD-12 and
    DEAD-10, decisions U-14 and U-11 of 2026-11-29): nothing had read the
    first since 0079 (every number is `allocateDocumentNumbers`' fixed
    `DOCUMENT_PREFIX`), and no scheduler ever read the second. Their columns
    stay until a later contract release drops them; a body that still sends
    either has it stripped by this object, never written.
  */
});

export type SystemSettingsInput = z.infer<typeof systemSettingsSchema>;

/**
 * A citizen declaring they have paid.
 *
 * This never marks a payment PAID — it moves it to PENDING_REVIEW. Nothing the
 * citizen submits can be verified by this system: the Whish reference is a
 * string they read off their own receipt, and only a clerk holding the
 * municipality's account statement can confirm the money arrived.
 */
export const declarePaymentSchema = z.object({
  /**
   * A Whish Money transfer only, made in the citizen's own app to the
   * municipality's number — the one claim a clerk can check against the
   * statement (open-decisions §21, «Kept»).
   *
   * Not CASH: cash is paid at the office, and «طريقة الدفع» says so as an
   * instruction, not a claim. A cash "declaration" moved the bill to
   * PENDING_REVIEW with no money taken, and a bill in review is not settled at
   * the counter until a clerk rejects the claim (review of PR #122; the server
   * refuses it too, `PAYMENT_DECLARATION_WHISH_ONLY`). Not COLLECTOR either: a
   * citizen who hands notes to a محصّل has nothing to quote, and the collector's
   * own entry is what records that money.
   */
  method: z.literal('WHISH_MONEY', {
    error: 'يُبلَّغ هنا عن تحويل Whish Money وحده؛ الدفع النقدي في صندوق البلدية',
  }),
  whishTransactionRef: z
    .string(typeError({ required: 'أدخل رقم عملية التحويل' }))
    .trim()
    .min(4, 'رقم العملية قصير جداً')
    .max(60, 'رقم العملية طويل جداً'),
});

export type DeclarePayment = z.infer<typeof declarePaymentSchema>;

/**
 * A one-off charge an administrator raises against a single citizen.
 *
 * Separate from `createFeeNoticeSchema` because it is a different act: no
 * rule, no recurrence, nothing to re-issue next month — just this person owes
 * this amount.
 */
export const chargeCitizenSchema = z.object({
  citizenId: uuid,
  title: z
    .string(typeError({ required: 'اسم الرسم مطلوب' }))
    .trim()
    .min(3, 'اسم الرسم قصير جداً')
    .max(120),
  amount: lbpAmount,
  dueDate: z.string(typeError({ required: 'تاريخ الاستحقاق مطلوب' })).min(1),
  /** Art. 109 on this bill (0134): see `latePenaltyChoice`; a charge has no type, so absent is «applies». */
  ...latePenaltyChoice,
  /**
   * One id per press of «تكليف» (0102). A retry after a lost answer sends the
   * same id and is answered with the bill the first press raised; before it,
   * a second press billed the citizen twice. Required: a press with no key is
   * the one case the server cannot tell from a second charge. Bound to the act
   * — the citizen, the title, the amount and the due date — so a key sent with
   * any of them changed is refused (`FEE_CHARGE_REQUEST_REUSED`).
   */
  clientRequestId: uuid,
});

export type ChargeCitizen = z.infer<typeof chargeCitizenSchema>;

/**
 * A clerk recording money handed over in person.
 *
 * Skips PENDING_REVIEW entirely — see `FeesService.settleInPerson`.
 */
export const noticeActiveSchema = z.object({ isActive: z.boolean() });

export const settlePaymentSchema = z
  .object({
    method: paymentMethodSchema.default('CASH'),
  /**
   * How much was actually handed over.
   *
   * Optional, and omitting it means "the whole outstanding balance" — the
   * common case at the counter, and the behaviour before partial payments
   * existed, so an older client keeps working unchanged. A value below the
   * balance is a partial; above it is refused server-side rather than banked
   * as credit, because nothing here can carry an overpayment forward.
   */
    amount: z.coerce
      .number(typeError({ invalid: 'المبلغ يجب أن يكون رقماً' }))
      .positive('المبلغ يجب أن يكون أكبر من صفر')
      .max(1_000_000_000_000, 'المبلغ كبير جداً')
      .optional(),
    note: z.string().trim().max(500).optional(),
    /**
     * The transfer's own number, when the clerk is recording a Whish payment
     * rather than cash.
     *
     * Cash needs nothing of the sort — the money is in the drawer and the وصل
     * is the record. A transfer is only auditable through its reference, which
     * is why `declarePaymentSchema` already demands one from the citizen; the
     * rule is repeated here rather than relaxed, because a clerk banking a
     * transfer they cannot cite is the same gap seen from the other side.
     */
    whishTransactionRef: z.string().trim().max(80).optional(),
    /**
     * The محصّل who took the money, when the method is COLLECTOR.
     *
     * Required for that method and refused for the others, by the same logic
     * as the Whish reference above: each method has exactly one fact that makes
     * it auditable, and a collection nobody is named for is indistinguishable
     * from counter cash — which is the distinction COLLECTOR was added to draw.
     */
    collectedById: uuid.optional(),
    /**
     * On a shared unit bill (0099, D5), which of its debtors paid: the server
     * requires it there (`SHARED_BILL_PAYER_REQUIRED`), checks it is one of the
     * bill's debtors. On a citizen's own bill it names someone else who paid
     * it (D15, BF-13: an owner settling a tenant's charge), never the bill's
     * own citizen (`PAYMENT_PAYER_IS_BILL_CITIZEN`). Kept on the receipt's
     * transaction; the charge stays the liable person's.
     */
    paidByCitizenId: uuid.optional(),
    /**
     * The day the money was taken, when it was not today — a payment written
     * up the morning after, or a collector's round entered at the end of the
     * week. Never after today on the municipality's own calendar. Omitted
     * means now. How far back, by whom and with what reason is the server's
     * rule (`cash-policy.ts`), because it depends on the role and the bill.
     */
    paidOn: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'تاريخ الدفع غير صالح')
      // A day that exists: «2026-02-30» parses — as 2 March — so it must also come back unchanged.
      .refine(
        (day) => {
          const parsed = new Date(`${day}T00:00:00Z`);
          return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === day;
        },
        'تاريخ الدفع غير صالح',
      )
      // Beirut's today, per parse — not UTC's, which is a day behind after midnight.
      .refine((day) => day <= municipalToday(), 'تاريخ الدفع في المستقبل')
      .optional(),
    /**
     * Why this payment departs from the ordinary: a rate other than the
     * municipality's own, or a date before today. Required by the server in
     * either case, kept on the ledger row and in the audit trail.
     */
    adjustmentReason: z
      .string()
      .trim()
      .min(ADJUSTMENT_REASON_MIN, 'اكتب السبب بوضوح')
      .max(300)
      .optional(),
    /**
     * One id per press of «سجّل الدفعة», generated by the page. A retry after a
     * lost response sends the same id and gets the first receipt back instead
     * of a second payment. Required since 2026-11-15 (finding F18 of the billing
     * audit): a press with no key is the one case the server cannot tell from a
     * second payment. Bound by the server to the act — the bill, the method, the
     * collector, the reference, the sum or the notes, the payer of a shared
     * bill and the day.
     */
    clientRequestId: uuid,
    /**
     * What the screen showed the clerk, in the bill's currency: the credit the
     * payment puts on the bill and the change handed back (0 when none). The
     * server works both out again under the bill's lock and refuses the press
     * (`PAYMENT_FIGURES_CHANGED`) when they differ — another desk took part of
     * the bill meanwhile, or the official rate moved — as `expectedDue` does for
     * a settlement of several bills (finding F18).
     */
    expected: z.object({
      credit: z.number().min(0).max(999_999_999_999),
      change: z.number().min(0).max(999_999_999_999),
    }),
    /**
     * The notes handed over — «20$ و200,000 ليرة» — and, for the foreign part,
     * the rate. Omitting `exchangeRate` means the municipality's own rate from
     * الإعدادات; sending a different one is an override (finance roles, with a
     * reason).
     *
     * When present the server works the credit out from it (`local` +
     * `foreign` × rate, less any change handed back) and `amount` must be left
     * out: two figures for one payment is one too many to trust. Cash only — a
     * Whish transfer or a collector's round arrives as one sum in one currency.
     */
    tendered: z
      .object({
        // Bounded by the column (DECIMAL(14,2)), so an absurd figure is a 422, not a 500.
        local: z.coerce.number().min(0, 'المبلغ لا يمكن أن يكون سالباً').max(999_999_999_999).default(0),
        foreign: z.coerce.number().min(0, 'المبلغ لا يمكن أن يكون سالباً').max(1_000_000_000).default(0),
        // Never ليرة: the rate is ليرة per one foreign unit, and ليرة as the
        // «foreign» part of a dollar bill would store a rate that rounds to 0.
        foreignCurrency: z.enum(['USD', 'EUR']).default('USD'),
        exchangeRate: z.coerce
          .number(typeError({ invalid: 'سعر الصرف يجب أن يكون رقماً' }))
          .positive('سعر الصرف يجب أن يكون أكبر من صفر')
          .max(1_000_000_000)
          .optional(),
      })
      .superRefine((tender, ctx) => {
        if (tender.local <= 0 && tender.foreign <= 0) {
          ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['local'], message: 'أدخل المبلغ المستلم' });
        }
      })
      .optional(),
  })
  .superRefine((data, ctx) => {
    if (data.tendered && data.method !== 'CASH') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['tendered'],
        message: 'الدفع بعملتين متاح للدفع النقدي فقط',
      });
    }
    if (data.tendered && data.amount !== undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['amount'],
        message: 'يُحتسب المبلغ من العملتين — لا تُرسله مرتين',
      });
    }
    if (data.method === 'WHISH_MONEY' && !data.whishTransactionRef) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['whishTransactionRef'],
        message: 'أدخل رقم عملية التحويل',
      });
    }
    if (data.method === 'COLLECTOR' && !data.collectedById) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['collectedById'],
        message: 'اختر المحصّل الذي استلم المبلغ',
      });
    }
  });

export type SettlePayment = z.infer<typeof settlePaymentSchema>;

/** A clerk's verdict on a declared payment. */
export const reviewPaymentSchema = z
  .object({
    confirmed: z.boolean(),
    note: z.string().trim().max(500).optional(),
  })
  .superRefine((data, ctx) => {
    // Sending a payment back to UNPAID without saying why leaves the citizen
    // with a bill they thought they had settled and no way to find out.
    if (!data.confirmed && !data.note) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['note'],
        message: 'اذكر سبب رفض الدفعة',
      });
    }
  });

export type ReviewPayment = z.infer<typeof reviewPaymentSchema>;

/**
 * Reversing one recorded movement in the payment ledger.
 *
 * The note is required, unlike on most corrections here: a reversal takes money
 * back off a citizen's record after a receipt has been issued for it, and
 * "why" is the first thing anyone reading the ledger afterwards will ask. The
 * ledger is append-only, so this note is the only place that answer can live.
 */
export const reverseTransactionSchema = z.object({
  note: z.string().trim().min(3, 'اذكر سبب عكس الحركة').max(500),
});

export type ReverseTransaction = z.infer<typeof reverseTransactionSchema>;

/**
 * «إلغاء الفاتورة» — the manager withdraws a bill nothing has been paid on
 * (a notice issued twice, a charge raised in error). The reason is required for
 * the same reason a reversal's is: the bill stays on the citizen's record,
 * struck through, and this is the only place "why" can live.
 */
export const cancelBillSchema = z.object({
  reason: z.string().trim().min(ADJUSTMENT_REASON_MIN, 'اذكر سبب إلغاء الفاتورة').max(500),
});

export type CancelBill = z.infer<typeof cancelBillSchema>;

/**
 * A billing period as `periodKeyFor` writes it: «2026-07», «2026-H2», «2026»,
 * or «ONCE» for a one-off notice.
 */
const periodKeySchema = z
  .string()
  .regex(/^(ONCE|\d{4}(-(0[1-9]|1[0-2]|H[12]))?)$/, 'فترة غير صالحة');

/**
 * «إلغاء الإشعار» (decisions D6 and D12): the bills of the periods the manager
 * names, each as «إلغاء الفاتورة» would, with the same required reason. The
 * periods are named, never implied: cancelling a period's correct bills to stop
 * a fee would be waiving revenue the law does not let a municipality waive, so
 * stopping is its own switch (`PATCH fees/notices/:id/active`) and cancels nothing.
 */
export const cancelNoticeSchema = cancelBillSchema.extend({
  periodKeys: z
    .array(periodKeySchema, typeError({ required: 'اختر فترة واحدة على الأقل' }))
    .min(1, 'اختر فترة واحدة على الأقل')
    .max(240)
    .refine((keys) => new Set(keys).size === keys.length, 'فترة مكرّرة'),
});

export type CancelNotice = z.infer<typeof cancelNoticeSchema>;

/** One period of a notice as «إلغاء الإشعار» shows it before the press (`GET fees/notices/:id/periods`). */
export interface FeeNoticePeriodSummary {
  periodKey: string;
  /** Every bill of the period, cancelled ones included. */
  bills: number;
  /** What the cancel would cancel: nothing paid on it, no claim waiting, not cancelled or written off. */
  cancellable: number;
  cancellableAmount: number;
  /** What it would leave, and why. */
  withPayments: number;
  underReview: number;
  alreadyCancelled: number;
  /** Written off («شطب», 0107): forgiven, never cancelled. */
  writtenOff: number;
  currency: string;
}

/**
 * Citizen sign-in by رقم مرجعي.
 *
 * The phone is required alongside it, not optional. A reference number is
 * printed on a receipt and quoted at a counter — treating it as a lone
 * credential would make every citizen record readable by anyone who saw a
 * slip of paper. Two facts that must agree is the weakest defensible bar.
 */
export const referenceLoginSchema = z.object({
  referenceNumber: z
    .string(typeError({ required: 'الرقم المرجعي مطلوب' }))
    .trim()
    .min(4, 'الرقم المرجعي غير صالح')
    .max(40)
    .transform((value) => value.toUpperCase()),
  phone: z.string(typeError({ required: 'رقم الهاتف مطلوب' })).trim().min(6, 'رقم الهاتف غير صالح'),
});

export type ReferenceLogin = z.infer<typeof referenceLoginSchema>;

/**
 * Citizen sign-in by رقم مرجعي **alone**, for the municipality's front door.
 *
 * A deliberate, documented relaxation of the rule above, made at the
 * municipality's request: the portal's landing page asks for one thing, the
 * number printed on the citizen's own paperwork, because the population it
 * serves does not reliably reach a second factor — the household phone is
 * shared, off, or out of credit, and an SMS code that never arrives is a door
 * that never opens.
 *
 * What makes it defensible rather than merely convenient:
 *
 *  - The suffix is six characters from a 32-symbol alphabet — 2³⁰, about 1.07
 *    billion — so guessing one at the rate limit below would take millennia.
 *    The reference is not a weak secret; it is a *disclosed* one.
 *  - The real exposure is therefore a reference someone **sees**: a receipt
 *    left on a counter, a number read aloud. That is a physical-custody risk
 *    the municipality accepts, not a cryptographic one.
 *  - The format is validated before any lookup, so a malformed guess costs a
 *    regex rather than a query.
 *
 * `referenceLoginSchema` is left exactly as it was. The payments portal keeps
 * asking for both, so this relaxation reaches only the route that opted into it.
 */
export const referenceOnlyLoginSchema = z.object({
  referenceNumber: z
    .string(typeError({ required: 'الرقم المرجعي مطلوب' }))
    .trim()
    // Spaces and lowercase are what a citizen actually types off a slip; the
    // domain's `ReferenceNumber.parse` normalises the same way.
    .transform((value) => value.toUpperCase().replace(/\s/g, ''))
    .pipe(
      z
        .string()
        .regex(
          /^[A-Z]{3}-\d{4}-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/,
          'الرقم المرجعي غير صالح — مثال: BZR-2608-5HLQBM',
        ),
    ),
});

export type ReferenceOnlyLogin = z.infer<typeof referenceOnlyLoginSchema>;

/**
 * «ما المستحق على العقار» — what is still owed on one رقم العقار, before a
 * براءة ذمّة (the user's guidance of 2026-10-07: a debt attaches to the
 * property, whoever the owner of record is now). Read-only; it issues no
 * certificate.
 */
export const parcelDuesQuerySchema = z.object({
  /*
    Latin digits whatever was typed: an Arabic keyboard gives «٤٢٠», and the
    bill lines hold «420» — read as typed, the answer would be a false «لا شيء
    مستحق» on the one check a clearance rests on.
  */
  propertyNumber: z
    .string(typeError({ required: 'رقم العقار مطلوب' }))
    .trim()
    .min(1, 'رقم العقار مطلوب')
    .max(40)
    .transform((value) => normalizeDigits(value)),
});
export type ParcelDuesQuery = z.infer<typeof parcelDuesQuerySchema>;

/** A charge's kind (0129, 0130): `FeeChargeKind`. */
export type FeeChargeKindValue = 'PERIODIC' | 'SUPPLEMENTARY' | 'DIRECT' | 'FINE' | 'LATE_PENALTY';
/** A charge's status (0129): `FeeChargeStatus`. */
export type FeeChargeStatusValue = 'OPEN' | 'PAID' | 'CANCELLED' | 'WRITTEN_OFF';

/**
 * One line of a bill: a charge (0129), as every reader of a bill shows it (BF-14). A bill
 * raised before 0129, an «ARR-» bill and a request's fee have none, and are read by their
 * `assessment` as before. Names nobody: the liable person is the bill's citizen.
 */
export interface BillChargeLine {
  chargeId: string;
  kind: FeeChargeKindValue;
  status: FeeChargeStatusValue;
  periodKey: string;
  /** The unit charged, as the charge recorded it; null on a person-level charge, and on a penalty or fine with no line. */
  unitCode: string | null;
  propertyNumber: string | null;
  /** A person-level charge (a FLAT fee): the units that made the person liable. Empty otherwise. */
  units: Array<{ propertyNumber: string | null; unitCode: string | null }>;
  /** The liable person's part of the unit (D16): 1/1 when they bear it alone. */
  part: { numerator: number; denominator: number };
  /** On a late penalty, the charge it is the penalty of (on this bill). */
  penaltyOfChargeId: string | null;
  /**
   * On a late penalty, how it was reached (art. 109, BF-44), worked out when the bill is read
   * by the same rule the nightly job runs: the months that counted, the percent each adds,
   * the last day without a penalty, and whether it has stopped growing (the charge it
   * penalises is paid, written off or cancelled). Null on any other line.
   */
  penalty: { months: number; ratePercent: number; deadline: string; frozen: boolean } | null;
  amount: number;
  /** What payments settled on it (its allocations, BF-13). */
  paid: number;
  /** `amount - paid` on an OPEN charge, 0 on any other. */
  owed: number;
}

/**
 * «ديون على الوحدة من مالك سابق» (D15, BF-14): an unpaid charge on a flat this person
 * owns now, owed by somebody who no longer holds it. Never this person's debt — the
 * charge stays the liable person's — but payable by him, recorded as the payer.
 */
export interface PriorHolderDebt {
  chargeId: string;
  kind: FeeChargeKindValue;
  periodKey: string;
  billId: string;
  invoiceNumber: string | null;
  title: string;
  unitId: string;
  unitCode: string | null;
  propertyNumber: string | null;
  owed: number;
  currency: string;
  /** Who owes it. Staff only: the portal never names another person (O2), and gets null. */
  liable: { id: string; name: string } | null;
}

/**
 * One open charge (0129) on this parcel, as «براءة ذمة» names it (BF-14). Its liable
 * person is the bill's citizen.
 */
export interface ParcelDuesCharge {
  chargeId: string;
  kind: FeeChargeKindValue;
  periodKey: string;
  /** The census unit's full code where the charge names one; null on a person-level charge. */
  unitCode: string | null;
  /**
   * A person-level charge (a FLAT fee) whose units include this parcel: counted here in
   * full, since it is not the parcel's in any smaller part.
   */
  personLevel: boolean;
  /** What is still owed on it: its amount less what payments settled. */
  owed: number;
}

/** One open bill, and the part of what remains on it that is this parcel's. */
export interface ParcelDuesBill {
  paymentId: string;
  /** Null on a shared unit bill (0099), which has no one citizen: see `sharedDebtorCount`. */
  citizenId: string | null;
  /** «ورثة المرحوم …» for an estate. Null on a shared unit bill. */
  citizenName: string | null;
  /** On a shared unit bill, how many registered citizens may pay it; null on a citizen's own bill. */
  sharedDebtorCount: number | null;
  title: string;
  dueDate: string;
  paymentStatus: 'UNPAID' | 'OVERDUE' | 'PENDING_REVIEW';
  /** What is still unpaid on the whole bill. */
  remaining: number;
  /**
   * This parcel's part of `remaining`. On a bill with charges (BF-14) it is exact: what
   * its open charges on the parcel still owe. On a bill from before charges, by the
   * bill's own lines (area or units, and owners' parts).
   */
  onParcel: number;
  /** The census units on this parcel the bill charged for, where it names them. */
  unitCodes: string[];
  /** Every open charge on the bill (or, before charges, every line) is on this parcel. */
  wholeBill: boolean;
  /** The bill's open charges on this parcel; empty on a bill from before charges. */
  charges: ParcelDuesCharge[];
}

export interface ParcelDues {
  propertyNumber: string;
  /** Sum of `onParcel` — what is owed on the parcel by its bills' own lines. */
  total: number;
  bills: ParcelDuesBill[];
  /**
   * Open bills of the people on this parcel that name no unit — a flat amount,
   * or a bill from before itemised billing. Shown apart: they are the holders'
   * debts, not demonstrably the parcel's.
   */
  unlinked: Array<Omit<ParcelDuesBill, 'onParcel' | 'unitCodes' | 'wholeBill' | 'charges'>>;
  unlinkedTotal: number;
  /**
   * Credits on the files of the people these bills are on (0131, BF-74), per currency: money the municipality holds
   * for them, usable against their bills at the counter. Never subtracted from `total`, and never a reason to refuse
   * «براءة ذمة». Empty when none of them holds one.
   */
  openCredits: Array<{ citizenId: string; citizenName: string; currency: string; balance: number }>;
}
