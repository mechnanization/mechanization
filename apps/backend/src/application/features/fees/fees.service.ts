import {
  billRemaining,
  citizenDisplayName,
  dueDayStart,
  hasMeasuredArea,
  isOverdueOn,
  DEFAULT_EXCHANGE_TOLERANCE_PERCENT,
  DEFAULT_LARGE_EXCHANGE_THRESHOLD,
  LATE_PENALTY_PERCENT_DEFAULT,
  chargedUnitStates,
  claimsVacancyRelief,
  feeNoticeScopeSchema,
  feeUnitState,
  type FeeCitizenUnit,
  payerRoleOfCard,
  unitPayer,
  isFeeExemptOn,
  judgeExchange,
  NON_PERSON_RESIDENCE,
  shareWeight,
} from '@mechanization/shared-schemas';
import { Injectable, Logger } from '@nestjs/common';
import { Prisma, type $Enums } from '../../../generated/tenant-client';
import { EventEmitter2 } from '@nestjs/event-emitter';
import type {
  BillArrearsView,
  BillChargeLine,
  BillFineView,
  DeclarePayment,
  FeeAssessment,
  FeeBasis,
  FeeBearer,
  FeeMatrixBracket,
  FeeNoticeScope,
  FeeUnassessableReason,
  PaymentMethod,
  SharedUnitBillView,
  SystemSettingsInput,
} from '@mechanization/shared-schemas';
import {
  BACKDATE_WINDOW_DAYS,
  canOverrideCashRules,
  daysBetween,
  municipalToday,
  ownerShareOf,
  readLevelFactors,
  roofWeight,
  roundRate,
  TREASURY_ADMIN_ROLES,
  DEFAULT_LEVEL_FACTORS,
  type LevelFactors,
} from '@mechanization/shared-schemas';
import {
  billableUnits,
  isUnsurveyed,
  parcelOf,
  type BillablePropertyEntry,
  type BillableUnit,
} from '../../../domain/entities/billable-unit';
import { TenantContextService } from '../../../infrastructure/context/tenant-context.service';
import { readInTenantSnapshot, runInTenantTransaction } from '../../../infrastructure/context/tenant-transaction';
import { withConnectionRetry } from '../../../infrastructure/prisma/with-connection-retry';
import { tenantSchemaRef } from '../../../infrastructure/prisma/tenant-schema-ref';
import { unitsUnderReview } from '../buildings/unit-status';
import { uninhabitableUnitIds } from '../buildings/habitability';
import { billingDayOfPeriod } from '../buildings/fee-exemption';
import { checkResponsibleOwners, ownerBillingRules } from '../buildings/owner-billing';
import { assertNotMergedAway } from '../citizens/merged-away';
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from '../../common/exceptions';
import { exchangeRuleChangeAllowed } from '../treasury/transfers.plan';
import { raiseOneOffBill } from './one-off-bill';
import { latePenaltyTermsOf } from './late-penalty-terms';
import { chooseableUnitIds, flatBearing, unitChosen, type ChargeHolder } from './charge-plan';
import { inPlace, parcelSpellings, placeOf, type Place } from './place-targets';
import { billsOwedBy, responsibleDebtorId, SHARED_BILL_INCLUDE, sharedUnitView } from './shared-bill-view';
import {
  priceTieredUnits,
  tieredAssessment,
  unassessableUnit,
  type OutsideUnit,
  type TieredCitizen,
  type TieredUnit,
  type Unassessable,
  type UnassessableDetail,
  type UnassessableUnit,
} from './tiered-area';
import { likePattern, searchTokens } from '../../../domain/value-objects/search-terms';
import { citizenSearchText } from '../../common/citizen-search';
import { RedisCacheService } from '../../../infrastructure/cache/redis-cache.service';
import { counterCredit, PaymentLedgerService, type Tender } from './payment-ledger.service';
import { creditsWallets, documentOccurredAt } from '../treasury/treasury.plan';
import { assertLiveCollector } from './live-collector';
import { AuditService, type AuditEntryInput } from '../audit/audit.service';
import { writeOffView } from './bill-write-off';
import { ARREARS_LINE_SELECT, arrearsView } from './bill-arrears';
import { BILL_CHARGES_SELECT, billChargeLines, readPublicHolidays } from './bill-charges';
import { VIOLATION_FINE_SELECT, fineView } from './bill-fine';
import { APP_CONFIG } from '../../common/app.config';
import { StaffActor } from '../../common/actor';
import { EVENTS, publish } from '../../common/events';
import { indexTypeTargets, isUnitTypeId, NO_UNIT_TYPES, unitHasType, type UnitTypeTargets } from './unit-type-targets';
import { NEWEST_FILING_FIRST } from '../../../infrastructure/prisma/newest-filing';

/**
 * A shared unit bill (0099) is paid at the office, by any of its debtors, named
 * at the counter. Not online and not by a citizen's claim: a claim is confirmed
 * later by a clerk (`review`), and the bill has nowhere to keep which debtor
 * made it, while the ledger takes money on a shared bill only with its payer
 * named (`recordIn`). A claim that could never be confirmed would hold the bill
 * in review until a clerk rejected it.
 */
export function assertNotSharedOnline(payment: { unitId: string | null }): void {
  if (payment.unitId) {
    throw new ConflictError({
      code: 'SHARED_BILL_PAY_AT_OFFICE',
      message: 'A shared unit bill is paid at the municipality’s office, by any of its debtors.',
    });
  }
}

/**
 * Who a bill is for, as the staff lists show it: its citizen, or — on a shared
 * unit bill (0099, D5), which has none — the unit and how many may pay it, with
 * the citizen fields null.
 */
function billHolder(row: {
  citizen:
    | (Parameters<typeof citizenDisplayName>[0] & { id: string; phone: string | null; referenceNumber: string | null })
    | null;
} & Parameters<typeof sharedUnitView>[0]) {
  return {
    citizenId: row.citizen?.id ?? null,
    // «ورثة المرحوم …» for an estate (0076): the heirs owe, not the deceased.
    citizenName: row.citizen ? citizenDisplayName(row.citizen, { middleName: false }) : null,
    citizenPhone: row.citizen?.phone ?? null,
    citizenReference: row.citizen?.referenceNumber ?? null,
    sharedUnit: sharedUnitView(row),
  };
}

/** Property categories that live on `PropertyEntry.propertyType`. */
const PROPERTY_TYPE_CATEGORIES = new Set(['BUILDING', 'HOUSE', 'LAND', 'TENT']);

/**
 * How many citizens one assessment round-trip reads at a time.
 *
 * Bounds the result set and the bind list on an ALL_CITIZENS run, which is the
 * only place this query sees the whole register at once. Large enough that a
 * municipality of ordinary size still assesses in a handful of queries.
 */
const ASSESSMENT_BATCH_SIZE = 500;

/** One citizen's bill under this notice, and how it was arrived at. */
export interface CitizenAssessment {
  citizenId: string;
  amount: number;
  /** Null under a flat charge, which needs no explanation beyond its amount. */
  assessment: FeeAssessment | null;
  /** The flats held under review on this bill — for counting each once across a run. Not stored. */
  heldUnitIds?: string[];
  /** The flats held as «غير صالحة للسكن» on this bill, for the same reason. Not stored. */
  uninhabitableUnitIds?: string[];
  /** The units «معفاة من الرسوم» on this bill, for the same reason. Not stored. */
  exemptUnitIds?: string[];
  /** The co-owned flats another owner pays for, for the same reason. Not stored. */
  coOwnerPaidUnitIds?: string[];
  /** The units whose حالة الوحدة the notice does not charge, with that state, for counting each once by state. Not stored. */
  outOfScopeUnits?: OutOfScopeUnit[];
  /** Under TIERED_AREA, each unit priced, so the run can bill the shared ones once (`splitSharedUnitBills`). Not stored. */
  tieredUnits?: readonly TieredUnit[];
  /** Under TIERED_AREA, the units the table does not price (D11), for counting each once across a run. Not stored. */
  outsideUnits?: readonly OutsideUnit[];
}

/** A unit a notice's «حالة الوحدة» filter left out (0100): its census id when it has one, and its state. */
export interface OutOfScopeUnit {
  unitId: string | null;
  state: string;
}

/**
 * The filters a notice applies on top of its bearer and target type
 * («من يشمل الإشعار», 0100), as the biller reads them: each absent is the
 * behaviour before them — every category the target type names, the statuses
 * the bearer has always charged, every kind of file.
 */
interface NoticeScope {
  categories?: readonly string[];
  /** «نوع الوحدة» by id (BF-24), beside `categories`. */
  unitTypeIds?: readonly string[];
  /** The units one person is charged for (BF-25), on a notice to one citizen. */
  unitIds?: readonly string[];
  /** The place (BF-26): sectors and/or pasted أرقام عقارات, which intersect the categories and types. */
  zoneIds?: readonly string[];
  propertyNumbers?: readonly string[];
  unitStates?: readonly string[];
  residences?: readonly string[];
}

/**
 * A stored notice's scope: its one `targetCategory` or its list, and the
 * filters kept in `fee_notices.scope`, read back through the schema that let
 * them in. A stored scope that does not parse — a key this build does not know,
 * written by a newer one (BF-02), or a value out of shape — fails that notice's
 * read with `FEE_NOTICE_SCOPE_UNREADABLE`, naming the notice, rather than
 * billing it unfiltered. The recurring run records it FAILED under that code.
 */
export function scopeOf(notice: StoredNoticeScope): ReadNoticeScope {
  const stored: FeeNoticeScope = notice.scope == null ? {} : readStoredScope(notice.id, notice.scope);
  return scopeFrom(notice, stored);
}

/** What `scopeOf` reads a notice from. */
export interface StoredNoticeScope {
  id: string;
  targetCategory: string | null;
  scope: unknown;
}

/** A notice's scope as `scopeOf` answers it. */
export type ReadNoticeScope = NoticeScope & { acknowledgedWarnings?: readonly string[] };

/**
 * `scopeOf` for the readers that list notices rather than bill by them (BF-73):
 * `null` where `scopeOf` refuses, so one notice a newer build stored cannot
 * fail «إشعارات الرسوم», the duplicate check of every similar notice, or
 * «فواتير تأثّرت بتصحيحات». Each caller says what `null` means to it; none may
 * read it as «no filter». Whatever bills (the issue, the preview's own scope,
 * the recurring run) keeps the strict `scopeOf`.
 */
export function readableScopeOf(notice: StoredNoticeScope): ReadNoticeScope | null {
  if (notice.scope == null) return scopeFrom(notice, {});
  const parsed = feeNoticeScopeSchema.safeParse(notice.scope);
  return parsed.success ? scopeFrom(notice, parsed.data) : null;
}

function scopeFrom(notice: StoredNoticeScope, stored: FeeNoticeScope): ReadNoticeScope {
  return {
    categories: stored.categories ?? (notice.targetCategory ? [notice.targetCategory] : undefined),
    unitTypeIds: stored.unitTypeIds,
    unitIds: stored.unitIds,
    zoneIds: stored.zoneIds,
    propertyNumbers: stored.propertyNumbers,
    unitStates: stored.unitStates,
    residences: stored.residences,
    acknowledgedWarnings: stored.acknowledgedWarnings,
  };
}

/**
 * `fee_notices.scope` through the strict schema, or a coded refusal. The keys
 * and the issue codes go in the message (they are column names and zod codes,
 * never row content); the values never do.
 */
function readStoredScope(noticeId: string, scope: unknown): FeeNoticeScope {
  const parsed = feeNoticeScopeSchema.safeParse(scope);
  if (parsed.success) return parsed.data;
  const unknownKeys = parsed.error.issues.flatMap((issue) => (issue.code === 'unrecognized_keys' ? issue.keys : []));
  const issues = parsed.error.issues.map((issue) => `${issue.path.map(String).join('.') || '(scope)'}:${issue.code}`);
  throw new ConflictError({
    code: 'FEE_NOTICE_SCOPE_UNREADABLE',
    message: `Fee notice ${noticeId}: its stored scope cannot be read by this build (${issues.join(', ')}); nobody is billed by it`,
    params: { noticeId, keys: unknownKeys.join(', ') },
  });
}

/**
 * What a notice aims at: its list of categories, or its one `targetCategory`, and, since BF-24, the unit types it names by id
 * (a uuid, never a category value, so one list holds both and every reader of it that only asks «is it aimed at anything»
 * keeps working); none at all for every unit.
 */
export function categoriesOf(input: { targetCategory?: string; targetCategories?: readonly string[]; unitTypeIds?: readonly string[] }) {
  const categories = input.targetCategories ?? (input.targetCategory ? [input.targetCategory] : undefined);
  if (!input.unitTypeIds?.length) return categories;
  return [...(categories ?? []), ...input.unitTypeIds.map((id) => id.toLowerCase())];
}

/** A stored scope's targets, as `categoriesOf` lists a request's: its categories and its unit types by id. */
export function scopeTargets(scope: Pick<NoticeScope, 'categories' | 'unitTypeIds'>): readonly string[] | undefined {
  return categoriesOf({ targetCategories: scope.categories, unitTypeIds: scope.unitTypeIds });
}

/** What one citizen holds today, as billing reads it. See `FeesService.holdingsOf`. */
export interface CitizenHoldings {
  citizenId: string;
  name: string;
  /** The latest registration's current cards, occupancies attached. */
  entries: BillablePropertyEntry[];
  /** Where those holdings sit — how a change on a unit is traced to a bill. */
  buildingIds: string[];
  unitCodes: string[];
}

/** Someone the notice targets whose holdings cannot be measured (`feeUnassessableSchema`). */
export interface UnassessableCitizen {
  citizenId: string;
  name: string;
  reason: string;
  code: FeeUnassessableReason;
  unit?: UnassessableUnit;
}

/**
 * Whether a unit is one of the things this notice charges for.
 *
 * A category names either a نوع العقار (the whole card) or a نوع الوحدة (one
 * unit inside it), which is why the check has to look at both depths. A notice
 * with no category at all — ALL_CITIZENS, or one aimed at a single citizen —
 * charges for everything the citizen holds. A notice with several (0100)
 * charges a unit any one of them names.
 */
function unitMatches(unit: BillableUnit, categories?: readonly string[], types: UnitTypeTargets = NO_UNIT_TYPES): boolean {
  if (!categories) return true;
  return categories.some((category) =>
    isUnitTypeId(category)
      ? unitHasType(unit, category, types)
      : PROPERTY_TYPE_CATEGORIES.has(category)
        ? unit.propertyType === category
        : unit.unitType === category,
  );
}

/**
 * Whether this notice's bearer makes *this* person liable for *this* unit.
 *
 * The sibling of `unitMatches` above: that one asks whether the unit is the
 * kind of thing the notice charges for, this one asks whether the citizen
 * holding it is the person who owes for it. Both have to be true.
 *
 * The rule is short and every clause in it is load-bearing:
 *
 *  - **An owner-borne fee** (الأرصفة, المجاري) follows the deed. Every unit on
 *    an OWNER card counts, whatever its state — an empty flat still fronts the
 *    same pavement — and a tenant's card contributes nothing, because a tenant
 *    owns none of what they occupy.
 *
 *  - **An occupant-borne fee** (النظافة, القيمة التأجيرية) follows who is
 *    inside. A مستأجر or a شاغل بتسامح is by definition the occupant of the
 *    card they filed, so it always counts. An owner's unit counts unless they
 *    have said someone else is in it (مؤجرة or مشغولة بتسامح — that person is
 *    billed on their own card, and charging both is the double-count this whole
 *    enum exists to end).
 *
 * Whether a unit nobody is in (شاغرة, قيد الإنجاز) is charged at all is the
 * notice's «حالة الوحدة» filter, asked before this (`inScope`, 0100): an
 * occupancy fee leaves them out unless the clerk ticked them and confirmed the
 * warning, and then the owner — the only person there is — bears it.
 *
 * The rule is the payer table's (`unitPayer`, BF-20), shared with the wizard and
 * the preview: a card bears the unit when its holder's role
 * (`payerRoleOfCard`) is the payer of the unit's state (`feeUnitState`).
 *
 * The owner's exemption reads both occupied-by-others states, not `!== 'RENTED'`, and the
 * difference is not cosmetic. The register has three ways to be the شاغل and
 * had only two ways to say so, so a شاغل بتسامح fell through the comparison:
 * their owner answered «مشغولة من المالك» — the only value left — and paid the
 * occupancy fee on a flat somebody else lived in, while that somebody paid it
 * too. `FREE_OCCUPIED` is the missing value and this is the predicate that
 * reads it. See `OCCUPIED_BY_OTHERS`.
 *
 * Null status counts as charged, as everywhere else: it means the question was
 * never put, not that the flat is empty. That is what makes OCCUPANT safe as a
 * default — on a register with no حالة الوحدة recorded anywhere, this function
 * returns true for every unit and the arithmetic is exactly what it was before
 * the column existed.
 */
function bearsFee(unit: BillableUnit, bearer: FeeBearer): boolean {
  return unitPayer(feeUnitState(unit), bearer) === payerRoleOfCard(unit.occupancyType);
}

/**
 * Whether the notice's «حالة الوحدة» filter charges this unit (0100): its state
 * (`feeUnitState` — no recorded status is «مشغولة من المالك») among the ones
 * ticked, or the bearer's own when none were (`defaultUnitStates`), which is
 * exactly what this function's predecessor in `bearsFee` excluded.
 */
function inScope(unit: BillableUnit, states: readonly string[]): boolean {
  return states.includes(feeUnitState(unit));
}

/**
 * The part of a unit this person is billed for: their share of a co-owned
 * flat on an owner's card (`ownerShareOf`), else the whole of it. 0 means
 * another co-owner — the responsible one under «مالك مسؤول» — pays for it.
 */
function ownerWeight(unit: BillableUnit): number {
  return unit.occupancyType === 'OWNER' ? shareWeight(unit.ownerShare) : 1;
}

/**
 * Whether an unsurveyed building could hold any of what this notice charges for.
 *
 * The refusal below is expensive on purpose — it drops a citizen out of a
 * billing run — so it has to fire only where the missing survey could actually
 * change the number. A building's units are always `propertyType: 'BUILDING'`,
 * so a notice aimed at أرض or خيمة cannot gain or lose a single billable unit
 * from anything found inside one. Blocking there would leave a citizen unbilled
 * for their land because of a building the notice never charged for — the same
 * silent under-collection the refusal exists to prevent, arrived at backwards.
 */
function unsurveyedCanMatter(categories?: readonly string[]): boolean {
  if (!categories) return true;
  // Several categories (0100): it matters if it matters to any one of them.
  return categories.some(unsurveyedCanMatterFor);
}

function unsurveyedCanMatterFor(category: string): boolean {
  // A type by id could name any unit a building holds (BF-24).
  if (isUnitTypeId(category)) return true;
  if (PROPERTY_TYPE_CATEGORIES.has(category)) return category === 'BUILDING';
  /*
    A منزل مستقل is the one unit type a building cannot contain.

    It is what a whole HOUSE card *is* — a standalone dwelling — so surveying a
    building can never turn up another one, and refusing to bill a citizen for
    their house because they also own an unsurveyed building would strand them
    over a number the notice never depended on. That is the same silent
    under-collection this guard exists to prevent, arrived at backwards; see
    the note above about أرض.

    Every other unit-type category — محل, مستودع, مكتب — is exactly what an
    unsurveyed building is most likely to be hiding.
  */
  return category !== 'INDEPENDENT_HOUSE';
}

/**
 * One citizen's bill, from their registered holdings.
 *
 * Refusing to guess is the whole design of this function. There are two ways a
 * rate can be multiplied by a number that is not the truth, and both bill the
 * wrong person the wrong way round:
 *
 *  - A **building nobody surveyed** has no unit rows. Counted as zero, the
 *    largest building in the municipality pays nothing at all, and the fee
 *    schedule ends up most generous to exactly the properties worth the most.
 *  - A unit with **no recorded area** cannot be charged per square metre. Read
 *    as zero it is free; read as some default it is fiction with a number
 *    attached, and the citizen disputing it at the counter would be right.
 *
 * Both stop the assessment for that citizen rather than producing a figure. The
 * caller reports them by name so the municipality chases the survey — which is
 * work someone can actually do — instead of quietly under-collecting, which is
 * work nobody can see.
 *
 * A citizen who simply holds none of what the notice charges for is a different
 * case entirely and not an error: they owe nothing, and are skipped.
 *
 * **Units the citizen does not bear the fee for are subtracted rather than
 * refused** — the one thing here that is quietly dropped instead of stopping
 * the assessment. That is safe because it is not a gap in the register: the
 * notice has said who owes it, and the register has said what this person's
 * relationship to each unit is. Both facts are present; the unit simply is not
 * this person's to pay for. See `bearsFee`.
 */
export function assessCitizen(
  entries: readonly BillablePropertyEntry[],
  notice: {
    amount: number;
    basis: FeeBasis;
    targetCategory?: string;
    /** Several categories (0100), in place of `targetCategory`; unit types by id (BF-24) ride in the same list. */
    targetCategories?: readonly string[];
    /** What a unit type id in `targetCategories` means (`loadUnitTypeTargets`); unread without one. */
    unitTypes?: UnitTypeTargets;
    /** The units one person is charged for (BF-25): of what they hold, these and no others. */
    unitIds?: readonly string[];
    /** The place the notice is aimed at, read by the caller (`resolvePlace`; BF-26). */
    places?: Place;
    /** Who owes it. Absent means `OCCUPANT` — see `FEE_BEARER`. */
    bearer?: FeeBearer;
    /** The حالة الوحدة values it charges (0100). Absent is the bearer's own (`defaultUnitStates`). */
    unitStates?: readonly string[];
    /**
     * «معامل السقوف» — the municipality's table of what a flat on N levels
     * weighs under PER_UNIT (`system_settings.levelFactors`, 0095). Absent is
     * an empty table: one-level units never read it, and a duplex with nothing
     * to price it by is refused, not billed as 1 or 2 by default.
     */
    levelFactors?: LevelFactors;
    /** The bracket table, under TIERED_AREA (`feeMatrixSchema`); unread under every other basis. */
    matrixBrackets?: readonly FeeMatrixBracket[];
  },
):
  | {
      kind: 'assessed';
      amount: number;
      assessment: FeeAssessment;
      heldUnitIds?: string[];
      uninhabitableUnitIds?: string[];
      exemptUnitIds?: string[];
      coOwnerPaidUnitIds?: string[];
      outOfScopeUnits?: OutOfScopeUnit[];
      /** Under TIERED_AREA, each unit priced, for the run to find the shared ones. Not stored. */
      tieredUnits?: TieredUnit[];
      /** Under TIERED_AREA, the units the table does not price (D11), for counting each once. Not stored. */
      outsideUnits?: OutsideUnit[];
    }
  | (Unassessable & {
      /**
       * Under TIERED_AREA, the units that could still be priced: the citizen
       * gets no bill of their own, but stays a debtor on a unit they share (D10).
       */
      tieredUnits?: TieredUnit[];
    }) {
  /*
    A flat charge never asks the register anything.

    It is the notice's own amount, for everyone it targets, and it is checked
    first so that neither guard below can refuse it. Ordering matters: `issue`
    short-circuits FLAT before it reaches here, so a FLAT notice reaching this
    function through any other caller would otherwise have been dropped for a
    citizen whose building was never surveyed — refusing to compute a number
    that does not depend on the survey at all.
  */
  if (notice.basis === 'FLAT') {
    return {
      kind: 'assessed',
      amount: Math.round(notice.amount),
      assessment: {
        basis: 'FLAT',
        rate: notice.amount,
        unitCount: 0,
        totalArea: 0,
        excludedUnitCount: 0,
        heldUnitCount: 0,
        uninhabitableUnitCount: 0,
        sharedUnitCount: 0,
        coOwnerPaidUnitCount: 0,
        exemptUnitCount: 0,
        outOfScopeUnitCount: 0,
        lines: [],
      },
    };
  }

  const categories = categoriesOf(notice);
  const unsurveyed = unsurveyedCanMatter(categories)
    ? entries.find((entry) => isUnsurveyed(entry) && inPlace(notice.places, parcelOf(entry)))
    : undefined;
  const unsurveyedDetail: UnassessableDetail | null = unsurveyed
    ? {
        reason: `مبنى على العقار ${unsurveyed.propertyNumber ?? '—'} لم تُجرد وحداته بعد`,
        code: 'UNSURVEYED',
        // The building itself: no unit of it was ever counted.
        unit: { unitCode: null, propertyNumber: unsurveyed.propertyNumber, unitType: null, unitArea: null, levels: 1 },
      }
    : null;
  /*
    Under TIERED_AREA the citizen's own bill is withheld all the same, below,
    but the units that can be priced still are: a flat they share is billed with
    them among its debtors (decision D10, 2026-10-26). An unsurveyed building
    changes nothing about another flat's bracket.
  */
  if (unsurveyedDetail && notice.basis !== 'TIERED_AREA') {
    return { kind: 'unassessable', ...unsurveyedDetail };
  }

  const matching = entries
    .flatMap(billableUnits)
    .filter(
      (unit) =>
        unitMatches(unit, categories, notice.unitTypes) &&
        unitChosen(unit, notice.unitIds) &&
        inPlace(notice.places, unit.parcelNumber),
    );
  /*
    «معفاة من الرسوم» comes off first, under every notice and whoever bears it
    (migration 0077; the user's decision, 2026-10-07): the mosque on a waqf
    parcel, a public building. Before the review hold and the bearer rule, so
    an exempt unit is reported as exempt and nothing else. Counted, so the bill
    says so rather than reading as a smaller holding.
  */
  const exemptUnits = matching.filter((unit) => unit.exempt);
  const held = matching.filter((unit) => !unit.exempt);

  /*
    Split rather than filtered, so the ones left out can be counted.

    An assessment that quietly omits three flats is indistinguishable from an
    assessment of a smaller building, and the resident who believes they were
    charged for them has nothing to point at. `excludedUnitCount` is what turns
    a dropped unit into a line someone can check — and, when it is wrong,
    dispute against the property card that caused it.
  */
  const bearer = notice.bearer ?? 'OCCUPANT';

  /*
    A flat under review is not charged its occupancy fee — to anybody — until
    its records agree (the user's decision, 2026-09-30).

    «Under review» is `settleUnitStatus` finding a conflict it cannot settle: a
    flat marked «مؤجرة» with no tenant registered, or an owner's card
    contradicting the unit about who pays. Charging on either is a guess about
    who lives there, and the guesses that were being made — the owner exempt,
    or the owner and the tenant both — are the two this whole rule exists to
    stop. Held rather than dropped: counted on the bill (`heldUnitCount`), and
    charged from the next period once the flat is settled. The held period
    itself is not charged by any later run — a period's invoice is written once
    — so recovering it is a deliberate charge, as with any missed period.

    Only the occupancy fee. An owner-borne fee follows the deed, and nobody
    disputes whose deed it is.

    Held *before* the bearer rule, not after it: the owner's exemption on a flat
    marked «مؤجرة» with nobody in it is exactly the guess under review, so
    counting it as an exemption would report as settled what is not.
  */
  const states = chargedUnitStates({ bearer, unitStates: notice.unitStates });
  /*
    Vacancy relief nobody has proven for the year (BF-2A, D8): a «شاغرة» or
    «قيد الإنجاز» flat with no «تأكيد الشغور» observed that year, or a card
    with no census unit to carry one. Held, not let off — but only where this
    notice would let it off: a notice that charges empty flats gives no relief,
    so there is nothing to prove.
  */
  const reliefHeld = (unit: BillableUnit) => Boolean(unit.reliefUnproven) && !inScope(unit, states);
  /** Held under review for this notice — the occupancy fee only, as above. */
  const inReview = (unit: BillableUnit) => bearer === 'OCCUPANT' && (unit.underReview || reliefHeld(unit));
  const reviewing = held.filter(inReview);
  /*
    A flat nobody can live in is charged nothing — to anybody, under any
    rate-based notice — until a re-inspection reads it habitable (the user's
    decisions of 2026-10-05 and 2026-10-07: «غير صالحة للسكن» exempts).

    The rental-value fee is due only for actual occupancy (Law 60/1988 Art.
    11), and the annual maintenance fee follows it (Art. 79); a flat whose
    current damage reading says «غير صالحة للسكن» cannot be occupied in the
    sense either article means. Since 2026-10-07 the owner-borne fees are not
    charged on it either: the user decided «not habitable → exempt», not
    «occupancy fee held». Counted apart from the review hold: the clerk
    settles a review in the register and an uninhabitable flat with a visit.
    A flat that is both, under an occupancy notice, is counted as under
    review — that is the hold someone in the office can lift.

    Not back-billed: a period's invoice is written once, so the months a flat
    was uninhabitable are simply not charged.
  */
  const unlivable = held.filter((unit) => !inReview(unit) && unit.uninhabitable);
  const decided = held.filter((unit) => !inReview(unit) && !unit.uninhabitable);
  /*
    «من يشمل الإشعار» (0100): a unit whose حالة الوحدة the notice does not
    charge is out of it, before anyone is asked to pay for it — under an
    occupancy fee, by default, the empty and unfinished units. Counted apart
    from the bearer rule's exclusions, with each unit's state, so the preview
    can say «12 شاغرة» rather than one number for every reason.
  */
  const scoped = decided.filter((unit) => inScope(unit, states));
  const outOfScope = decided.filter((unit) => !inScope(unit, states));
  const outOfScopeUnits = outOfScope.map((unit) => ({ unitId: unit.unitId ?? null, state: feeUnitState(unit) }));
  const owed = scoped.filter((unit) => bearsFee(unit, bearer));
  const excludedUnitCount = scoped.length - owed.length;
  const outOfScopeUnitCount = outOfScope.length;
  const heldUnitCount = reviewing.length;
  const uninhabitableUnitCount = unlivable.length;
  // Which flats, so a run can count each once — an owner and a tenant hold the same one.
  const heldUnitIds = reviewing.map((unit) => unit.unitId).filter((id): id is string => Boolean(id));
  const uninhabitableUnitIds = unlivable
    .map((unit) => unit.unitId)
    .filter((id): id is string => Boolean(id));
  const exemptUnitIds = exemptUnits.map((unit) => unit.unitId).filter((id): id is string => Boolean(id));

  /*
    TIERED_AREA prices each unit by its bracket and divides nothing (decision
    D5, 2026-10-23): a unit several citizens are charged for is billed once, in
    full, by the run (`splitSharedUnitBills`), so the co-owner methods below —
    a part per owner, the responsible owner — play no part, and neither does a
    missing أسهم. Everything above has already run: exempt, uninhabitable,
    under review and not this person's to pay are off the bill and counted.
  */
  if (notice.basis === 'TIERED_AREA') {
    if (!notice.matrixBrackets) {
      throw new Error('assessCitizen: a TIERED_AREA notice reached assessment without its bracket table');
    }
    const priced = priceTieredUnits(owed, notice.matrixBrackets, notice.unitTypes);
    // The own bill is withheld; the priced units go to the run for the units this citizen shares (D10).
    const withheld = unsurveyedDetail ?? priced.unassessable;
    if (withheld) return { kind: 'unassessable', ...withheld, tieredUnits: priced.units };
    return {
      kind: 'assessed',
      amount: priced.units.reduce((sum, unit) => sum + unit.amount, 0),
      heldUnitIds,
      uninhabitableUnitIds,
      exemptUnitIds,
      coOwnerPaidUnitIds: [],
      outOfScopeUnits,
      tieredUnits: priced.units,
      outsideUnits: priced.outside,
      assessment: tieredAssessment(priced.units, {
        excludedUnitCount,
        heldUnitCount,
        uninhabitableUnitCount,
        exemptUnitCount: exemptUnits.length,
        outOfScopeUnitCount,
        outsideTableUnitCount: priced.outside.length,
      }),
    };
  }

  /*
    A flat several people own is divided between them, not billed to each in
    full («توزيع الرسم على المالكين», the user's decision, 2026-10-07).

    Every co-owner's own file claims the flat, and this function sees one
    citizen at a time — so before this, each was billed for the whole of it:
    four brothers, one shop, four bills for it. `holdingsOf` attaches this
    owner's part (`ownerShareOf`): 1/N by default, their أسهم over everyone's
    under «حسب الأسهم», all or nothing under «مالك مسؤول». Only an owner's
    unit carries one — a tenant pays for what they occupy whatever the deed
    says — and only a unit this owner already owes for reaches here, so the
    bearer rule has decided first that the owners pay at all.

    «حسب الأسهم» with an owner whose أسهم nobody recorded cannot be divided.
    Refused rather than guessed, as a flat with no area is: the officer
    records the أسهم, or chooses another method.
  */
  const undecidable = owed.find((unit) => unit.occupancyType === 'OWNER' && unit.ownerShareUndecidable);
  if (undecidable) {
    return {
      kind: 'unassessable',
      reason: `وحدة ${undecidable.unitCode ?? ''} على العقار ${undecidable.propertyNumber ?? '—'} يتوزّع رسمها «حسب الأسهم» وأسهم أحد مالكيها غير مسجّلة`,
      code: 'SHARES_MISSING',
      unit: unassessableUnit(undecidable),
    };
  }
  // Paid by the responsible owner named on the flat — not this person's to pay.
  const paidByCoOwner = owed.filter((unit) => ownerWeight(unit) === 0);
  const units = owed.filter((unit) => ownerWeight(unit) > 0);
  const shared = units.filter((unit) => unit.occupancyType === 'OWNER' && unit.ownerShare);
  const coOwnerPaidUnitIds = paidByCoOwner
    .map((unit) => unit.unitId)
    .filter((id): id is string => Boolean(id));

  if (notice.basis === 'PER_AREA') {
    /*
      Only the units being charged for need an area.

      A flat this person does not owe for is not a hole in the bill — it
      contributes nothing to it either way — so refusing the whole citizen over
      a missing مساحة there would strand a household for a measurement that
      could not change what they owe by a pound.

      An area of 0 is no measurement either (`hasMeasuredArea`, BF-61): it billed
      the unit nothing instead of refusing it.
    */
    const missing = units.find((unit) => !hasMeasuredArea(unit.unitArea));
    if (missing) {
      return {
        kind: 'unassessable',
        reason: `وحدة على العقار ${missing.propertyNumber ?? '—'} بلا مساحة مسجّلة`,
        code: 'NO_AREA',
        unit: unassessableUnit(missing),
      };
    }
  }

  /*
    A unit on several levels counts in roofs under PER_UNIT («لكل سقف»,
    decision D28, 2026-10-17): a duplex flat at the municipality's factor —
    1.8 where two separate flats stacked on each other are 2 — and a house at
    one roof per storey. Only under PER_UNIT: an area fee charges the area of
    every level, and FLAT returned above.

    A flat whose level count the table does not price is refused, like a flat
    with no area under PER_AREA: billing it as one roof or as N would be a
    number nobody decided.
  */
  const roofs = new Map<BillableUnit, number>();
  if (notice.basis === 'PER_UNIT') {
    const factors = notice.levelFactors ?? {};
    for (const unit of units) {
      const weight = roofWeight(unit, factors);
      if (weight === null) {
        return {
          kind: 'unassessable',
          reason: `وحدة ${unit.unitCode ?? ''} على العقار ${unit.propertyNumber ?? '—'} من ${unit.levels} طوابق، ولا يوجد في الإعدادات معامل سقوف لهذا العدد`,
          code: 'NO_LEVEL_FACTOR',
          unit: unassessableUnit(unit),
        };
      }
      roofs.set(unit, weight);
    }
  }
  const roofsOf = (unit: BillableUnit) => roofs.get(unit) ?? 1;
  const weighedByLevels = units.some((unit) => roofsOf(unit) !== 1);

  // A co-owned flat counts for this owner's part of its area, or of one unit.
  const totalArea = units.reduce((sum, unit) => sum + (unit.unitArea ?? 0) * ownerWeight(unit), 0);
  // Rounded to four places so 1.8 + 1.8 + … stays 5.4 on the bill, not 5.4000000000000004.
  const chargedUnits =
    Math.round(units.reduce((sum, unit) => sum + ownerWeight(unit) * roofsOf(unit), 0) * 10_000) / 10_000;

  // Only the two rate bases reach here; FLAT and TIERED_AREA returned above.
  const multiplier = notice.basis === 'PER_AREA' ? totalArea : chargedUnits;

  return {
    kind: 'assessed',
    /*
      Rounded to the whole pound, because that is what a Lebanese municipal
      receipt is denominated in and `lbpAmount` refuses anything else. Rounding
      here rather than at the database keeps the stored breakdown and the stored
      amount describing the same arithmetic.
    */
    amount: Math.round(notice.amount * multiplier),
    heldUnitIds,
    uninhabitableUnitIds,
    exemptUnitIds,
    coOwnerPaidUnitIds,
    outOfScopeUnits,
    assessment: {
      basis: notice.basis,
      rate: notice.amount,
      unitCount: units.length,
      totalArea,
      excludedUnitCount,
      heldUnitCount,
      uninhabitableUnitCount,
      sharedUnitCount: shared.length,
      coOwnerPaidUnitCount: paidByCoOwner.length,
      exemptUnitCount: exemptUnits.length,
      outOfScopeUnitCount,
      ...((shared.length > 0 || weighedByLevels) && notice.basis === 'PER_UNIT' ? { chargedUnits } : {}),
      lines: units.map((unit) => ({
        propertyNumber: unit.propertyNumber,
        propertyType: unit.propertyType,
        unitType: unit.unitType,
        unitArea: notice.basis === 'PER_AREA' ? unit.unitArea : null,
        ...(unit.unitCode ? { unitCode: unit.unitCode } : {}),
        ...(unit.occupancyType === 'OWNER' && unit.ownerShare
          ? {
              ownerShare: {
                mode: unit.ownerShare.mode as 'EQUAL' | 'BY_SHARES' | 'RESPONSIBLE_OWNER',
                numerator: unit.ownerShare.numerator,
                denominator: unit.ownerShare.denominator,
              },
            }
          : {}),
        ...(unit.levels && unit.levels > 1 ? { levels: unit.levels } : {}),
        ...(roofsOf(unit) !== 1 ? { levelFactor: roofsOf(unit) } : {}),
      })),
    },
  };
}

/**
 * A FLAT notice aimed at a category («رسم المحلات», one amount per shop
 * holder), for one holder (BF-21, D5 of 2026-12-01).
 *
 * The notice's own amount, once, to a person who **bears at least one unit in
 * scope by the payer table** (`flatBearing`): a unit of the category, not
 * «معفاة من الرسوم» (0077) nor «غير صالحة للسكن», in a state the notice
 * charges, whose payer under the bearer is this card's role, and whose part
 * this owner pays (under «مالك مسؤول» only the responsible owner does; under
 * «بالتساوي» and «حسب الأسهم» every co-owner owes the amount once, the user's
 * decision of 2026-10-08). So the owner and the tenant of one shop no longer
 * each pay «رسم المحلات» (audit finding 3b), and a holder with no unit of the
 * category at all owes nothing (finding 3c; `resolveTargets` is a superset).
 *
 * The rule the charge planner reads (`planCharges`), and «فواتير تأثّرت
 * بتصحيحات» with it, so today's figure is the run's. Counted when it lets
 * someone off, so the bill and the summary say how many units were not charged.
 */
export function flatCategoryCharge(
  entries: readonly BillablePropertyEntry[],
  /** One category, or several (0100): a holder of any of them is a holder. */
  notice: {
    amount: number;
    targetCategory?: string;
    targetCategories?: readonly string[];
    /** What a unit type id among `targetCategories` means (BF-24). */
    unitTypes?: UnitTypeTargets;
    /** The units one person is charged for (BF-25). */
    unitIds?: readonly string[];
    /** The place the notice is aimed at (BF-26). */
    places?: Place;
    bearer?: FeeBearer;
    unitStates?: readonly string[];
  },
): {
  amount: number;
  assessment: FeeAssessment | null;
  uninhabitableUnitIds?: string[];
  exemptUnitIds?: string[];
  coOwnerPaidUnitIds?: string[];
} {
  const { bearing, letOff } = flatBearing(entries, notice);
  if (bearing.length > 0) return { amount: notice.amount, assessment: null };

  const of = (reason: string) => letOff.filter((left) => left.reason === reason).map((left) => left.unit);
  const ids = (units: readonly BillableUnit[]) =>
    units.map((unit) => unit.unitId).filter((id): id is string => Boolean(id));
  const exempt = of('exempt');
  const unlivable = of('uninhabitable');
  const paidByCoOwner = of('coOwnerPaid');
  return {
    amount: 0,
    uninhabitableUnitIds: ids(unlivable),
    exemptUnitIds: ids(exempt),
    coOwnerPaidUnitIds: ids(paidByCoOwner),
    assessment: {
      basis: 'FLAT',
      rate: notice.amount,
      unitCount: 0,
      totalArea: 0,
      excludedUnitCount: of('notBorne').length,
      heldUnitCount: of('underReview').length,
      uninhabitableUnitCount: unlivable.length,
      sharedUnitCount: 0,
      coOwnerPaidUnitCount: paidByCoOwner.length,
      exemptUnitCount: exempt.length,
      outOfScopeUnitCount: of('outOfScope').length,
      lines: [],
    },
  };
}

/** A pasted invoice id, in any casing. Used to route a search to `id` equality. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The settings the treasury reads, whose every change the audit row carries with
 * its value before and after (finance audit A1). The rest are named only.
 */
const FINANCE_SETTING_KEYS = [
  'exchangeRate',
  'baseCurrency',
  'secondaryCurrency',
  'urgentExpenseCeilingLbp',
  'urgentExpenseCeilingUsd',
  'salaryUrgentCeilingLbp',
  'salaryUrgentCeilingUsd',
  'exchangeRateTolerancePercent',
  'largeExchangeThreshold',
  // Art. 109's rate a new billing starts from (0134): a bill keeps its own, so only later bills read a change.
  'latePenaltyPercent',
] as const;

/**
 * The day a new notice's first bills judge a unit's fee exemption on (0104): the
 * first day of the period its due date falls in — the period `issue` writes its
 * bills under — or, for a one-off notice, today, the day its bills are raised.
 * The preview asks the same, so the two agree.
 */
export function issueBillingDay(frequency: string, dueDate: string, today: string = municipalToday()): string {
  const due = new Date(dueDate);
  if (Number.isNaN(due.getTime())) return today;
  return billingDayOfPeriod(periodKeyFor(frequency, due), today);
}

/** Days in a UTC month. `day 0` of the next month is the last day of this one. */
function daysInUtcMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
}

/**
 * The year a billing period belongs to. A period key starts with its year (`2026-11`,
 * `2026-H1`, `2026`); a one-off notice's key is `ONCE`, and its year is the due date's.
 * Old debts cover the years before `arrearsCutoffYear`, and a notice must not bill one
 * of them again (docs/old-debts-plan.md §8).
 */
export function periodYearOf(periodKey: string, dueDate: Date): number {
  return periodKey === 'ONCE' ? dueDate.getUTCFullYear() : Number(periodKey.slice(0, 4));
}

/** True when a period of this notice falls before the cutoff; false while no cutoff is set. */
export function periodBeforeCutoff(periodKey: string, dueDate: Date, cutoffYear: number | null): boolean {
  return cutoffYear !== null && periodYearOf(periodKey, dueDate) < cutoffYear;
}

/**
 * Which billing period a date falls in, for a given recurrence.
 *
 * This string is the uniqueness key for an invoice, so its format is load
 * bearing: two dates in the same month must produce byte-identical values or
 * the same citizen gets billed twice for July.
 */
export function periodKeyFor(frequency: string, date: Date): string {
  const year = date.getUTCFullYear();
  switch (frequency) {
    case 'MONTHLY':
      return `${year}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
    case 'HALF_YEARLY':
      return `${year}-H${date.getUTCMonth() < 6 ? 1 : 2}`;
    case 'ANNUALLY':
      return String(year);
    default:
      // A one-off fee has exactly one period, forever.
      return 'ONCE';
  }
}

/**
 * The due date this notice carries in the period containing `now`.
 *
 * Rebuilt from the original's day-of-month, **clamped to the target month**.
 *
 * This used to walk forward one period at a time from the original, and the
 * comment here defended that choice against "rebuilding from the month" on the
 * grounds that `setUTCMonth` turns 31 January into 3 March. That overflow is
 * real — but stepping does not escape it, it *compounds* it, because every step
 * moves the accumulated value rather than the original:
 *
 *     notice due 2026-01-31, MONTHLY
 *       run 2026-02-05  period 2026-02  due 2026-03-03   ← dated outside its own period
 *       run 2026-03-05  period 2026-03  due 2026-03-03   ← February and March share a date
 *       run 2026-04-05  period 2026-04  due 2026-04-03   ← moved to the 3rd, permanently
 *
 * Annual notices were worse: a fee due 29 February walked to 1 March and stayed
 * in March for ever, including in the leap years it should have returned to.
 *
 * Rebuilding is correct as long as it clamps, which `setUTCMonth` does not do —
 * it overflows into the next month instead of stopping at the last valid day.
 * So the day is clamped explicitly: a fee due on the 31st falls due on the 30th
 * in April and on the 28th or 29th in February, and is back on the 31st the
 * next month it exists. A fee due on the 15th is due on the 15th, which is what
 * the old comment wanted and what stepping delivered only for mid-month dates.
 *
 * `runRecurringBilling` skips a notice whose own period is the current one and
 * any notice dated in the future, so `original <= now` whenever this is called.
 */
export function dueDateInCurrentPeriod(original: Date, frequency: string, now: Date): Date {
  // A one-off fee has exactly one period and one due date, forever.
  if (frequency !== 'MONTHLY' && frequency !== 'HALF_YEARLY' && frequency !== 'ANNUALLY') {
    return new Date(original);
  }

  const year = now.getUTCFullYear();
  const month =
    frequency === 'MONTHLY'
      ? now.getUTCMonth()
      : frequency === 'ANNUALLY'
        ? original.getUTCMonth()
        : // The same position within the half it started in: a fee first due in
          // February (month 1 of H1) falls due in August (month 1 of H2).
          (now.getUTCMonth() < 6 ? 0 : 6) + (original.getUTCMonth() % 6);

  return new Date(
    Date.UTC(
      year,
      month,
      Math.min(original.getUTCDate(), daysInUtcMonth(year, month)),
      original.getUTCHours(),
      original.getUTCMinutes(),
      original.getUTCSeconds(),
      original.getUTCMilliseconds(),
    ),
  );
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * A supplementary bill's due date (BF-76, decided by the product owner 2026-12-06): the same grace the
 * period's own bills had, counted from the day it is raised — `raisedOn` plus (the period's due date
 * minus the period's first day) — and never before the period's due date. A unit found billable in
 * November of a year whose bills fell due on 31 March is due 89 days after it is raised (90 in a leap year), not on a
 * 31 March already past, which read «متأخرة» the day it was raised and would have drawn the art. 109
 * late penalty at once (art. 107's two months run from notification, plan §8).
 *
 * Equivalently, the period's due date moved on by the days between the period's first day and
 * `raisedOn`, which keeps its time of day (a due date is a calendar day at 00:00 UTC, BF-43). Pure;
 * `raisedOn` is a municipal day, `YYYY-MM-DD`.
 */
export function supplementaryDueDate(periodDue: Date, periodKey: string, raisedOn: string): Date {
  const start = Date.parse(`${billingDayOfPeriod(periodKey, raisedOn)}T00:00:00.000Z`);
  const raised = Date.parse(`${raisedOn}T00:00:00.000Z`);
  if (Number.isNaN(start) || Number.isNaN(raised)) return new Date(periodDue);
  const days = Math.max(0, Math.round((raised - start) / DAY_MS));
  return new Date(periodDue.getTime() + days * DAY_MS);
}

export interface PaymentSummary {
  id: string;
  title: string;
  amount: number;
  /** Received so far. Below `amount` on a part-settled invoice. */
  paidAmount: number;
  /** `amount - paidAmount`, floored at zero — what is still owed. */
  remaining: number;
  currency: string;
  dueDate: string;
  paymentStatus: string;
  paymentMethod: string | null;
  whishTransactionRef: string | null;
  paidAt: string | null;
  reviewNote: string | null;
  frequency: string | null;
  /**
   * How this amount was arrived at, when it was not simply the notice's own.
   *
   * The answer to the only question anyone actually asks at the counter, and
   * the one nobody could answer before: «ليش عليّ هالمبلغ؟». Null for a flat
   * charge, which explains itself.
   */
  assessment: FeeAssessment | null;
  /**
   * On a shared unit bill (0099, D5) this citizen owes with others: the unit
   * and how many may pay it — never who (open question O2). Null on their own
   * bill. Paid at the office only, until a claim on one can name its claimant.
   */
  sharedUnit: SharedUnitBillView | null;
  /** «ARR-2611-0001» on an old debt (task 10), «INV-…» on a bill the system raised, null before 0079. */
  invoiceNumber: string | null;
  /** The year, the fee and the رقم العقار of an old debt, without the old books' reference; null on any other bill. */
  arrears: BillArrearsView | null;
  /** The bill's charges (0129, BF-14): its units, parts and what each still owes; empty on a bill with none. */
  charges: BillChargeLine[];
  /** «غرامة مخالفة» (BF-41): the fine behind the bill, or null. */
  fine: BillFineView | null;
}

/**
 * Fees, the invoices they generate, and the settings the portal quotes.
 *
 * The one piece of real logic here is `issue`: an administrator writes a rule
 * once ("500,000 LBP, monthly, every resident") and this fans it out into a
 * row per citizen. Everything downstream — the portal's balance, the overdue
 * badge, the clerk's verification queue — reads those rows, never the rule,
 * so a later edit to the rule cannot rewrite a debt someone already settled.
 */
/** The shape `attachOccupancies` needs of a card, and nothing more. */
interface OccupancyClaimable {
  buildingId?: string | null;
  propertyType?: string | null;
  units?: unknown[];
}

/**
 * Hands each building's recorded occupancies to exactly one card.
 *
 * `heldThroughOccupancy` bills a مبنى card that itemises no flats from
 * `UnitOccupancy` — the only per-citizen table that can answer *which* flats
 * this person holds. The list used to be handed to **every** card linked to
 * that building, and nothing deduped it, so a citizen with two such cards on
 * one block and two flats recorded there was assessed for four. Under a
 * PER_UNIT notice that is double the bill, and every row involved is
 * individually valid.
 *
 * `CensusSyncService` dedupes the mirror of this on the write side with a `Map`
 * keyed by unit; this is the read side of the same fact. Two rules:
 *
 * - **Only a مبنى card with no unit rows may consume the list.** That is the
 *   only card `heldThroughOccupancy` answers for, and spending it on a card
 *   that itemises its own flats would leave a later card that needs it with
 *   nothing — under-billing a resident is worse than the double it fixes.
 * - **A منزل card on the same building suppresses it entirely.** That card
 *   already bills the structure's single unit from its own fields, and the
 *   census's single-unit inference has recorded an occupancy on that very flat,
 *   so the list would bill it a second time.
 *
 * Exported for its own tests: half of it is a rule about *which* card, and a
 * rule like that is invisible in an assessment that only ever sees one.
 */
export function attachOccupancies<T extends OccupancyClaimable, U>(
  properties: readonly T[],
  occupanciesByBuilding: Map<string, U[]>,
): Array<T & { occupiedUnits?: U[] }> {
  const suppressed = new Set(
    properties
      .filter((entry) => entry.buildingId && entry.propertyType !== 'BUILDING')
      .map((entry) => entry.buildingId as string),
  );
  const consumed = new Set<string>();

  return properties.map((entry) => {
    const buildingId = entry.buildingId;
    const claimable =
      buildingId != null &&
      entry.propertyType === 'BUILDING' &&
      (entry.units?.length ?? 0) === 0 &&
      !suppressed.has(buildingId) &&
      !consumed.has(buildingId);

    if (claimable) consumed.add(buildingId);

    return {
      ...entry,
      occupiedUnits: claimable ? occupanciesByBuilding.get(buildingId) : undefined,
    };
  });
}

/**
 * The status tab, as a predicate — because «متأخرة» is not a column.
 *
 * `toAdminPaymentItem` renders an UNPAID row past its due date as OVERDUE, and
 * **nothing writes that value**: `PaymentStatus.OVERDUE` exists in the enum
 * and no code path assigns it. So a raw `paymentStatus: 'OVERDUE'` predicate
 * matched nothing, and the tab returned an empty table over a register full of
 * late invoices — while the rows behind it went on displaying «متأخرة».
 *
 * The two have to be translated together, not just OVERDUE:
 *
 *   غير مدفوعة  → UNPAID and not yet due
 *   متأخرة      → UNPAID and past due
 *
 * Partitioning matters more than the new tab. If «غير مدفوعة» kept meaning
 * "every unpaid row", a late invoice would answer to two tabs while its own
 * status cell named only one of them, and the per-tab counts would not add up
 * to a total anybody could check them against.
 *
 * `now` is a parameter rather than read here, so the boundary is fixed by the
 * caller for the whole request — a row must not fall out of «غير مدفوعة» and
 * into «متأخرة» between the count query and the page query — and so this is
 * testable without freezing the clock.
 *
 * Exported for its own tests: the rule is one line of `where`, invisible in an
 * integration suite that has to reach a database to see it at all.
 *
 * The boundary is the start of the municipal day `now` falls on, as a due day is
 * stored (`dueDayStart`), never `now` itself: a bill due today is not overdue
 * today (`isOverdueOn`, BF-43).
 */
export function paymentStatusWhere(
  status: string | undefined,
  now: Date,
): Record<string, unknown> {
  if (!status) return {};
  const today = dueDayStart(municipalToday(now));
  if (status === 'OVERDUE') return { paymentStatus: 'UNPAID', dueDate: { lt: today } };
  if (status === 'UNPAID') return { paymentStatus: 'UNPAID', dueDate: { gte: today } };
  return { paymentStatus: status };
}

@Injectable()
export class FeesService {
  private readonly logger = new Logger(FeesService.name);

  constructor(
    private readonly tenantContext: TenantContextService,
    private readonly events: EventEmitter2,
    private readonly cache: RedisCacheService,
    private readonly ledger: PaymentLedgerService,
    private readonly auditTrail: AuditService,
  ) {}

  private get db() {
    return this.tenantContext.prisma;
  }

  private get S() {
    return tenantSchemaRef(this.tenantContext.schemaName);
  }

  // ───────────────────────────  Settings  ───────────────────────────

  /** Namespaced per tenant so one municipality's entry cannot serve another. */
  private settingsCacheKey(includeLogo: boolean): string {
    return `settings:${this.tenantContext.tenantSlug}:${includeLogo ? 'full' : 'lite'}`;
  }

  /**
   * «معامل السقوف» as billing reads it — the municipality's table of what a flat
   * on N levels weighs under a PER_UNIT notice (0095, decision D28). Through
   * the settings cache, which `updateSettings` drops.
   */
  async levelFactors(): Promise<LevelFactors> {
    return (await this.getSettings()).levelFactors;
  }

  async getSettings(includeLogo = false) {
    /*
     * Cached, because this is the most-read row in the schema.
     *
     * The fees screen, the payments screen, every citizen profile and the
     * citizen-facing pay dialog all read it on load, for a phone number and
     * some opening hours that change a few times a year. Five minutes rather
     * than the dashboard's sixty seconds for the same reason: nothing here is
     * time-sensitive, and `updateSettings` drops the entry anyway, so an edit
     * is visible immediately regardless of the TTL.
     *
     * Keyed on `includeLogo` so the cheap payload and the one carrying the
     * crest cannot be served for one another.
     */
    const key = this.settingsCacheKey(includeLogo);
    const cached = await this.cache.get<Awaited<ReturnType<FeesService['readSettings']>>>(key);
    if (cached) return cached;

    const settings = await this.readSettings(includeLogo);
    await this.cache.set(key, settings, APP_CONFIG.cache.feeSettingsTtlSeconds);
    return settings;
  }

  private async readSettings(includeLogo: boolean) {
    const row = await withConnectionRetry(() =>
      this.db.systemSettings.findFirst({ where: { singleton: true } }),
    );

    return {
      whishMoneyNumber: row?.whishMoneyNumber ?? null,
      cashOfficeHours: row?.cashOfficeHours ?? null,
      cashOfficeAddress: row?.cashOfficeAddress ?? null,
      contactPhone: row?.contactPhone ?? null,
      whatsappNumber: row?.whatsappNumber ?? null,

      nameAr: row?.nameAr ?? null,
      nameEn: row?.nameEn ?? null,
      contactEmail: row?.contactEmail ?? null,
      website: row?.website ?? null,
      governorate: row?.governorate ?? null,
      district: row?.district ?? null,
      town: row?.town ?? null,
      councilDecisionRef: row?.councilDecisionRef ?? null,
      // `undefined` rather than null for a citizen: the key is absent, so a
      // client cannot mistake "not sent to you" for "no logo configured".
      logoDataUri: includeLogo ? (row?.logoDataUri ?? null) : undefined,

      // The defaults here match the column defaults, so a municipality whose
      // settings row predates this migration reads the same as one that has
      // simply never opened the finance section.
      defaultFeeFrequency: row?.defaultFeeFrequency ?? 'ANNUALLY',
      defaultDueDays: row?.defaultDueDays ?? 30,
      priceDisplay: row?.priceDisplay ?? 'compact',
      // Decimal → number at the boundary, for JSON. Anything computing a charge
      // must read the column, not this.
      defaultRatePercent: row ? Number(row.defaultRatePercent) : 0,
      baseCurrency: row?.baseCurrency ?? 'LBP',
      secondaryCurrency: row?.secondaryCurrency ?? null,
      exchangeRate: row?.exchangeRate == null ? null : Number(row.exchangeRate),
      exchangeRateUpdatedAt: row?.exchangeRateUpdatedAt?.toISOString() ?? null,
      // «سقف الدفع العاجل» (docs/finance.md §5.1, D6). Null: no ceiling.
      urgentExpenseCeilingLbp: row?.urgentExpenseCeilingLbp == null ? null : Number(row.urgentExpenseCeilingLbp),
      urgentExpenseCeilingUsd: row?.urgentExpenseCeilingUsd == null ? null : Number(row.urgentExpenseCeilingUsd),
      // «سقف صرف الرواتب» (0091). Null: no ceiling. Stripped for a citizen, like the urgent ceiling.
      salaryUrgentCeilingLbp: row?.salaryUrgentCeilingLbp == null ? null : Number(row.salaryUrgentCeilingLbp),
      salaryUrgentCeilingUsd: row?.salaryUrgentCeilingUsd == null ? null : Number(row.salaryUrgentCeilingUsd),
      exchangeRateTolerancePercent: row ? Number(row.exchangeRateTolerancePercent) : DEFAULT_EXCHANGE_TOLERANCE_PERCENT,
      largeExchangeThreshold: row ? Number(row.largeExchangeThreshold) : DEFAULT_LARGE_EXCHANGE_THRESHOLD,
      // «نسبة غرامة التأخير الشهرية» (0134): what a new billing's rate starts from.
      latePenaltyPercent: row ? Number(row.latePenaltyPercent) : LATE_PENALTY_PERCENT_DEFAULT,

      // «معامل السقوف» (0095). The column default where the row predates it.
      levelFactors: readLevelFactors(row ? row.levelFactors : DEFAULT_LEVEL_FACTORS),

      updatedAt: row?.updatedAt?.toISOString() ?? null,
    };
  }

  async updateSettings(input: SystemSettingsInput, actor: StaffActor) {
    // Empty string means "clear it", which has to reach the database as NULL —
    // otherwise the portal would print an empty Whish number as if it were one.
    // `undefined` means "not sent", which Prisma leaves alone; that difference
    // is what lets one section of the settings screen save without wiping the
    // fields owned by the five it did not render.
    const blankToNull = (value: string | undefined) =>
      value === undefined ? undefined : value.trim() === '' ? null : value.trim();
    const manager = (TREASURY_ADMIN_ROLES as readonly string[]).includes(actor.role);

    /*
      The row exists before the transaction opens, so the lock below always has
      a row to hold: two first saves on a municipality that never saved would
      otherwise both insert, and the loser's unique violation surface raw
      (`TreasuryService.activate` does the same).
    */
    await this.db.$executeRaw`
      INSERT INTO ${this.S}system_settings ("id", "singleton", "updatedAt")
      VALUES (gen_random_uuid(), true, now())
      ON CONFLICT ("singleton") DO NOTHING
    `;

    await runInTenantTransaction(this.tenantContext, async () => {
      const tx = this.db as Prisma.TransactionClient;
      /*
        Locked, so two saves meet one after the other, the refusals below judge
        the values a save is about to replace, and the audit row's «before» is
        what was replaced. A payment reading the rate FOR SHARE waits for this
        save and is judged by the new rate.
      */
      await tx.$queryRaw`SELECT "id" FROM ${this.S}system_settings WHERE "singleton" = true FOR UPDATE`;
      const previous = await tx.systemSettings.findFirst({
        where: { singleton: true },
        select: {
          treasuryGoLiveAt: true,
          exchangeRate: true,
          baseCurrency: true,
          secondaryCurrency: true,
          urgentExpenseCeilingLbp: true,
          urgentExpenseCeilingUsd: true,
          salaryUrgentCeilingLbp: true,
          salaryUrgentCeilingUsd: true,
          exchangeRateTolerancePercent: true,
          largeExchangeThreshold: true,
          latePenaltyPercent: true,
          levelFactors: true,
        },
      });

      /*
        The exchange rule decides which exchanges an auditor reviews, and the
        accountant — who may save this section — books them. Moving it is the
        manager's alone (docs/finance.md §6.3); the same values sent back are fine.
      */
      const allowed = exchangeRuleChangeAllowed({
        role: actor.role,
        current: {
          tolerancePercent: previous
            ? Number(previous.exchangeRateTolerancePercent)
            : DEFAULT_EXCHANGE_TOLERANCE_PERCENT,
          largeThreshold: previous ? Number(previous.largeExchangeThreshold) : DEFAULT_LARGE_EXCHANGE_THRESHOLD,
        },
        requested: {
          tolerancePercent: input.exchangeRateTolerancePercent,
          largeThreshold: input.largeExchangeThreshold,
        },
      });
      if (!allowed) {
        throw new ForbiddenError({
          code: 'EXCHANGE_RULE_MANAGER_ONLY',
          message: 'Only the manager changes the exchange tolerance and the large-exchange threshold.',
        });
      }

      /*
        The official rate and the two currencies are the manager's (finance audit
        A1). Every collector's tender is taken at that rate and every wallet entry
        stamped with it, so the accountant — who books the money — setting it
        could move what the notes settle and the change the safe pays out, with
        each payment then recorded as taken at the official rate. As for the
        ceilings, the same values sent back are not a change and are not written,
        so an accountant's save of the section never puts back what the manager
        changed a moment earlier.

        And once the treasury is live the two currencies are fixed for everyone:
        every wallet holds one of them and the rate is read as ليرة per one unit
        of the second, so swapping them would invert the meaning of every rate
        already stamped.
      */
      const valueChanged = (sent: number | null | undefined, stored: Prisma.Decimal | null | undefined) =>
        sent !== undefined && (stored == null ? sent !== null : sent === null || Number(stored) !== sent);
      const rateChanged = valueChanged(input.exchangeRate, previous?.exchangeRate);
      const baseChanged = input.baseCurrency !== undefined && input.baseCurrency !== (previous?.baseCurrency ?? 'LBP');
      const secondaryChanged =
        input.secondaryCurrency !== undefined && (input.secondaryCurrency ?? null) !== (previous?.secondaryCurrency ?? null);
      if (!manager && (rateChanged || baseChanged || secondaryChanged)) {
        throw new ForbiddenError({
          code: 'FINANCE_SETTINGS_MANAGER_ONLY',
          message: 'Only the manager changes the official exchange rate and the two currencies.',
        });
      }
      if (previous?.treasuryGoLiveAt && (baseChanged || secondaryChanged)) {
        throw new ConflictError({
          code: 'CURRENCIES_LOCKED_AFTER_GO_LIVE',
          message: 'The base and second currencies cannot change once the treasury is live.',
        });
      }

      /*
       * «سقف الدفع العاجل» and «سقف صرف الرواتب» are the manager's (docs/finance.md
       * §5.1, decision D6; the salary ceiling, 2026-10-12). Each is a limit on
       * the accountant's own payments, so he may not move them: a change from
       * anyone outside TREASURY_ADMIN_ROLES is refused, and a form that sends the
       * value it read is not a change, and is not written either.
       */
      if (
        !manager &&
        (valueChanged(input.urgentExpenseCeilingLbp, previous?.urgentExpenseCeilingLbp) ||
          valueChanged(input.urgentExpenseCeilingUsd, previous?.urgentExpenseCeilingUsd) ||
          valueChanged(input.salaryUrgentCeilingLbp, previous?.salaryUrgentCeilingLbp) ||
          valueChanged(input.salaryUrgentCeilingUsd, previous?.salaryUrgentCeilingUsd))
      ) {
        throw new ForbiddenError({
          code: 'URGENT_EXPENSE_CEILING_FORBIDDEN',
          message: 'Only the manager can change the urgent-payment and salary ceilings.',
        });
      }

      /*
        Art. 109's rate (0134) decides what every bill issued after it draws a month late, so it is the manager's, as
        the exchange rule is; the same value sent back by an accountant's save is not a change and is not written.
      */
      if (!manager && valueChanged(input.latePenaltyPercent, previous?.latePenaltyPercent)) {
        throw new ForbiddenError({
          code: 'LATE_PENALTY_RATE_MANAGER_ONLY',
          message: 'Only the manager changes the late-penalty rate.',
        });
      }

      const data = {
        whishMoneyNumber: blankToNull(input.whishMoneyNumber),
        cashOfficeHours: blankToNull(input.cashOfficeHours),
        cashOfficeAddress: blankToNull(input.cashOfficeAddress),
        contactPhone: blankToNull(input.contactPhone),
        whatsappNumber: blankToNull(input.whatsappNumber),

        nameAr: blankToNull(input.nameAr),
        nameEn: blankToNull(input.nameEn),
        contactEmail: blankToNull(input.contactEmail),
        website: blankToNull(input.website),
        governorate: blankToNull(input.governorate),
        district: blankToNull(input.district),
        town: blankToNull(input.town),
        councilDecisionRef: blankToNull(input.councilDecisionRef),
        logoDataUri: blankToNull(input.logoDataUri),

        defaultFeeFrequency: input.defaultFeeFrequency,
        defaultDueDays: input.defaultDueDays,
        priceDisplay: input.priceDisplay,
        defaultRatePercent: input.defaultRatePercent,
        // The manager's, checked above; written only by him.
        baseCurrency: manager ? input.baseCurrency : undefined,
        secondaryCurrency: manager ? input.secondaryCurrency : undefined,
        exchangeRate: manager ? input.exchangeRate : undefined,
        /*
         * Stamped here, not by the client: the timestamp answers "how stale is
         * this rate", and only a rate that actually changes moves it.
         */
        ...(manager && rateChanged ? { exchangeRateUpdatedAt: input.exchangeRate === null ? null : new Date() } : {}),
        urgentExpenseCeilingLbp: manager ? input.urgentExpenseCeilingLbp : undefined,
        urgentExpenseCeilingUsd: manager ? input.urgentExpenseCeilingUsd : undefined,
        salaryUrgentCeilingLbp: manager ? input.salaryUrgentCeilingLbp : undefined,
        salaryUrgentCeilingUsd: manager ? input.salaryUrgentCeilingUsd : undefined,
        // The exchange rule, likewise: checked above, and written only by the manager.
        exchangeRateTolerancePercent: manager ? input.exchangeRateTolerancePercent : undefined,
        largeExchangeThreshold: manager ? input.largeExchangeThreshold : undefined,
        latePenaltyPercent: manager ? input.latePenaltyPercent : undefined,

        // Replaced whole: a level count left out of the table is no longer priced.
        levelFactors: input.levelFactors,

        updatedById: actor.id,
      };

      await tx.systemSettings.update({ where: { singleton: true }, data });

      /*
        Tier 1, in the save's own transaction (finance audit A1): which fields the
        save sent, and for the treasury's — the rate, the currencies, the
        ceilings and the exchange rule — the value before and after, so a rate
        moved for an afternoon and moved back is on the record with both figures.
        Before this the row was written after the commit, named the fields only,
        and could be lost without the change being undone.
      */
      const sent = Object.entries(data)
        .filter(([key, value]) => key !== 'updatedById' && value !== undefined)
        .map(([key]) => key);
      const stored = (value: unknown) => (value instanceof Prisma.Decimal ? value.toNumber() : (value ?? null));
      const financeBefore: Record<string, unknown> = {};
      const financeAfter: Record<string, unknown> = {};
      for (const key of FINANCE_SETTING_KEYS) {
        const next = data[key];
        if (next === undefined) continue;
        const before = stored(previous?.[key]);
        if (before === (next ?? null)) continue;
        financeBefore[key] = before;
        financeAfter[key] = next ?? null;
      }
      /*
        The per-roof factors decide what every multi-level flat is billed, so
        both tables go on the record whenever they differ — compared as JSON,
        since two objects are never `===`.
      */
      if (input.levelFactors !== undefined) {
        const before = readLevelFactors(previous?.levelFactors ?? DEFAULT_LEVEL_FACTORS);
        if (JSON.stringify(before) !== JSON.stringify(input.levelFactors)) {
          financeBefore.levelFactors = before;
          financeAfter.levelFactors = input.levelFactors;
        }
      }
      await this.auditTrail.recordInTransaction({
        actorId: actor.id,
        actorType: 'STAFF',
        actorRole: actor.role,
        action: 'SETTINGS_UPDATED',
        entityType: 'SystemSettings',
        before: financeBefore,
        after: { changed: sent, ...financeAfter },
      });
    });

    /*
     * Dropped after the commit, not left to expire.
     *
     * Both variants go: a clerk who saves and is then shown the value they
     * replaced would reasonably conclude the save failed and do it again. Five
     * minutes of that is worse than no cache at all, which is why the write
     * path owns the invalidation rather than the TTL.
     */
    await this.cache.invalidatePrefix(`settings:${this.tenantContext.tenantSlug}:`);

    return this.getSettings(true);
  }

  /**
   * Everyone a flat charge aimed at this category would reach today.
   *
   * What a FLAT bill «would be now» turns on: its amount never depends on the
   * register, but whether the citizen is on it at all does. The same query a
   * notice is issued with, so the answer cannot drift from it.
   */
  async categoryHolders(
    categories: readonly string[] | undefined,
    residences?: readonly string[],
    /** The place the notice is aimed at (BF-26): who holds anything in it. */
    place?: { zoneIds?: readonly string[]; propertyNumbers?: readonly string[] },
  ): Promise<Set<string>> {
    return new Set(
      await this.resolveTargets({
        targetType: 'BUILDING_CATEGORY',
        targetCategories: categories,
        residences,
        zoneIds: place?.zoneIds,
        propertyNumbers: place?.propertyNumbers,
      }),
    );
  }

  /**
   * The place a notice is aimed at, as a set of parcels (BF-26; `place-targets.ts`): its sectors' lists as they stand now, so
   * a sector that gains a parcel is billed for it from the next period, plus the pasted أرقام عقارات. Undefined when it names
   * none: everywhere. A sector that does not exist is refused `ZONE_NOT_FOUND`, so a recurring notice on a sector since
   * deleted fails its run by that code instead of billing nobody in silence. `lenient` skips the sector instead, for the
   * duplicate guard, which only compares.
   */
  async resolvePlace(
    input: { zoneIds?: readonly string[]; propertyNumbers?: readonly string[] },
    options: { lenient?: boolean } = {},
  ): Promise<Place | undefined> {
    const zoneIds = [...new Set((input.zoneIds ?? []).map((id) => id.toLowerCase()))];
    const pasted = input.propertyNumbers ?? [];
    if (zoneIds.length === 0 && pasted.length === 0) return undefined;
    const zones = zoneIds.length
      ? await this.db.zone.findMany({ where: { id: { in: zoneIds } }, select: { parcelNumbers: true } })
      : [];
    if (!options.lenient && zones.length !== zoneIds.length) {
      throw new NotFoundError({ code: 'ZONE_NOT_FOUND', message: 'A sector the notice names does not exist.' });
    }
    return placeOf(pasted, ...zones.map((zone) => zone.parcelNumbers));
  }

  /**
   * Who holds a unit in a place (BF-26): a card on one of its parcels, or a card on a building there, or an occupancy of a flat
   * of a building there. A superset, as the category branches are; the planner makes the exact call.
   */
  private placeHolderWhere(place: Place): Prisma.UserWhereInput[] {
    const spellings = parcelSpellings(place);
    return [
      {
        registrations: {
          some: {
            properties: {
              some: {
                endedAt: null,
                OR: [{ propertyNumber: { in: spellings } }, { building: { parcelNumber: { in: spellings } } }],
              },
            },
          },
        },
      },
      { unitOccupancies: { some: { toDate: null, unit: { building: { parcelNumber: { in: spellings } } } } } },
    ];
  }

  /**
   * Which citizens a notice applies to.
   *
   * Only active citizens, and for a category only those with a *registered*
   * property of that kind — billing someone for a shop they never registered
   * is the error this whole feature would be judged on.
   */
  async resolveTargets(input: {
    targetType: string;
    targetCategory?: string;
    /** Several categories (0100), in place of `targetCategory`. */
    targetCategories?: readonly string[];
    /** «نوع الوحدة» by id (BF-24), beside the categories. */
    unitTypeIds?: readonly string[];
    /** The place (BF-26): sectors and/or pasted أرقام عقارات; intersects the categories. */
    zoneIds?: readonly string[];
    propertyNumbers?: readonly string[];
    targetCitizenId?: string;
    /** The kinds of file the notice reaches (0100); absent is every kind. Not read for one named citizen. */
    residences?: readonly string[];
    /** The notice's basis — a flat charge falls on people, not on estates or institutions. */
    basis?: string;
  }): Promise<string[]> {
    if (input.targetType === 'INDIVIDUAL_CITIZEN') {
      return [await this.chargeableCitizen(input.targetCitizenId)];
    }

    /*
      «نوع الإقامة» (0100): only the kinds of file the clerk ticked. A FLAT
      notice to everyone still never reaches an estate or an institution, ticked
      or not — the rule below — so the two narrow together.
    */
    const residenceWhere = input.residences
      ? [{ residence: { in: [...input.residences] as never[] } }]
      : [];

    if (input.targetType === 'ALL_CITIZENS') {
      const rows = await this.db.user.findMany({
        where: {
          kind: 'CITIZEN',
          isActive: true,
          AND: [
            /*
              A flat charge is one per person, and an estate or an institution
              (0076) is not a person: «ورثة المرحوم …» and «وقف مسجد البلدة» own
              property and are billed for it by the rate-based notices, never per
              head. A rate-based notice still reaches them through what they hold.
            */
            ...(input.basis === 'FLAT' ? [{ residence: { notIn: [...NON_PERSON_RESIDENCE] } }] : []),
            ...residenceWhere,
          ],
        },
        select: { id: true },
      });
      return rows.map((row) => row.id);
    }

    /*
      BUILDING_CATEGORY — the category names either a property type or a unit
      type, and the two live at different depths of the registration tree.

      A unit type is matched in *both* places it can occur, which it was not.
      Looking only inside `units` finds the flats and shops of a building and
      misses every card that carries its own type on the row — which since
      `INDEPENDENT_HOUSE` became derivable is every منزل in the register. The
      effect was a notice aimed at «منازل مستقلة» resolving to nobody and
      reporting that no citizen matched the category, which reads as a
      municipality that has no houses rather than as a query looking in one
      place.
    */
    // Several categories (0100): a holder of any one of them.
    const categories = categoriesOf(input) ?? [];
    const place = await this.resolvePlace(input);
    // The types are read only for a notice that names one: a handful of rows, once.
    const types = categories.some(isUnitTypeId) ? await this.loadUnitTypeTargets() : NO_UNIT_TYPES;
    const rows = await this.db.user.findMany({
      where: {
        kind: 'CITIZEN',
        isActive: true,
        // The place intersects the categories (BF-26): a holder in it, and a holder of the kind.
        AND: [...residenceWhere, ...(place ? [{ OR: this.placeHolderWhere(place) }] : [])],
        // No category is every unit of the place; an empty OR would match nobody.
        ...(categories.length > 0 ? { OR: categories.flatMap((category) => this.categoryHolderWhere(category, types)) } : {}),
      },
      select: { id: true },
    });
    return rows.map((row) => row.id);
  }

  /** The municipality's unit types as targeting reads them (BF-24): a handful of rows. */
  async loadUnitTypeTargets(): Promise<UnitTypeTargets> {
    return indexTypeTargets(await this.db.unitTypeEntry.findMany({ select: { id: true, baseType: true, isSystem: true } }));
  }

  /**
   * Who holds a unit of one type by id (BF-24): its own type on a card, a card line or the census unit, and the units nobody
   * gave a type whose base it is. For a system type those are charged — a notice on «محل» still reaches a card-only shop;
   * for a custom type they are only reached, and the planner leaves them out as «نوع غير مؤكد» (BF-33): the clerk is told
   * that units on that base were never typed, instead of the notice seeming to know nobody. A superset, as the category
   * branches are: the planner makes the exact call.
   */
  private typeHolderWhere(typeId: string, types: UnitTypeTargets): Prisma.UserWhereInput[] {
    const base = types.baseById.get(typeId);
    // An id that names no type has no base to read untyped units by: it reaches nothing of them.
    const withUntyped = base !== undefined;
    const untyped = { unitTypeId: null, unitType: base as never };
    const card = {
      endedAt: null,
      OR: [
        { unitTypeId: typeId },
        { units: { some: { endedAt: null, OR: [{ unitTypeId: typeId }, { unit: { unitTypeId: typeId } }] } } },
        ...(withUntyped
          ? [
              untyped,
              { units: { some: { endedAt: null, ...untyped } } },
              { units: { some: { endedAt: null, unit: untyped } } },
            ]
          : []),
      ],
    };
    const occupancy = { some: { toDate: null, unit: withUntyped ? { OR: [{ unitTypeId: typeId }, untyped] } : { unitTypeId: typeId } } };
    return [{ registrations: { some: { properties: { some: card } } } }, { unitOccupancies: occupancy }];
  }

  /** Who holds one category, on a card or through an occupancy — one `OR` branch each of `resolveTargets`. */
  private categoryHolderWhere(category: string, types: UnitTypeTargets): Prisma.UserWhereInput[] {
    if (isUnitTypeId(category)) return this.typeHolderWhere(category, types);
    // A tenancy that ended (migration 0046) holds nothing to charge for.
    const propertyWhere = PROPERTY_TYPE_CATEGORIES.has(category)
      ? { propertyType: category as never, endedAt: null }
      : {
          endedAt: null,
          OR: [
            { unitType: category as never },
            { units: { some: { unitType: category as never, endedAt: null } } },
            /*
              And the canonical row, since P2-T8 made it the authority.

              Selection and assessment have to look in the same places or they
              disagree in the one direction nobody notices: a shop whose type
              lives only on its linked `Unit` would be counted by
              `assessCitizen` and yet never put its owner on the notice, so the
              register would report that the municipality has no shops while
              happily charging for them the moment someone was targeted another
              way.
            */
            { units: { some: { endedAt: null, unit: { unitType: category as never } } } },
          ],
        };

    /*
      Held on a card, *or* held through an occupancy.

      A citizen whose only محل is a flat the census recorded them in — their card
      itemising nothing — is charged for it by `assessCitizen` and would never
      have been put on the notice by the card query alone.

      Deliberately a superset rather than an exact mirror of the assessment.
      Reproducing "a BUILDING card with no unit rows linked to this building" in
      SQL would be a second copy of a rule that already lives in one place, and
      the two would drift. Over-selecting is free — `assessCitizen` returns
      nothing for a citizen who holds none of what the notice charges for, and
      they are skipped. Under-selecting is the silent one: a resident simply
      never billed, which nothing downstream reports.
    */
    const occupancyWhere = PROPERTY_TYPE_CATEGORIES.has(category)
      ? undefined
      : { some: { toDate: null, unit: { unitType: category as never } } };

    return [
      { registrations: { some: { properties: { some: propertyWhere } } } },
      ...(occupancyWhere ? [{ unitOccupancies: occupancyWhere }] : []),
    ];
  }

  /**
   * The units a person holds that a notice to them may choose (BF-25, BF-32), one row each, as the step «على من» lists them:
   * read through `holdingsOf` like every charge, so a unit shown is a unit that can be charged. A citizen whose file takes no
   * new fees is refused as the notice itself would be (`chargeableCitizen`).
   */
  async chargeableUnitsOf(citizenId: string, exemptOn: string): Promise<FeeCitizenUnit[]> {
    const id = await this.chargeableCitizen(citizenId);
    const rows = new Map<string, FeeCitizenUnit>();
    for await (const batch of this.holdingsOf([id], { exemptOn })) {
      for (const holding of batch) {
        for (const unit of holding.entries.flatMap(billableUnits)) {
          const key = unit.unitId ?? unit.buildingUnitId ?? unit.propertyEntryId;
          if (!key || rows.has(key)) continue;
          rows.set(key, {
            id: key,
            unitCode: unit.unitCode ?? null,
            propertyNumber: unit.parcelNumber ?? unit.propertyNumber,
            propertyType: unit.propertyType,
            unitType: unit.unitType,
            unitTypeId: unit.unitTypeId ?? null,
            area: unit.unitArea,
            capacity: unit.occupancyType,
            state: feeUnitState(unit),
          });
        }
      }
    }
    return [...rows.values()];
  }

  /**
   * Every id a notice to this person could choose a unit by (BF-25): the units he holds a current claim on today, read as
   * billing reads them (`holdingsOf`), by the census unit's id, the card line's and a bare card's. Lower case.
   */
  async unitIdsHeldBy(citizenId: string, exemptOn: string): Promise<Set<string>> {
    const held = new Set<string>();
    for await (const batch of this.holdingsOf([citizenId], { exemptOn })) {
      for (const holding of batch) {
        for (const id of chooseableUnitIds(holding.entries.flatMap(billableUnits))) held.add(id);
      }
    }
    return held;
  }

  /**
   * Who a notice reaches, as the charge planner reads them (BF-12): each
   * target's holdings through `holdingsOf`, the one reading every billing path
   * makes, and their names for «تعذّر احتساب رسمهم». FLAT with no category reads
   * nothing: it charges people, not units, everyone the targets name.
   */
  async chargeHolders(
    citizenIds: readonly string[],
    notice: {
      basis: FeeBasis;
      targetCategory?: string;
      targetCategories?: readonly string[];
      unitTypeIds?: readonly string[];
      unitIds?: readonly string[];
      /** The place (BF-26): a FLAT notice aimed at one reads the register, as one aimed at a category does. */
      places?: Place;
    },
    /** The first day of the period billed: a unit's exemption is judged on it (0104). */
    exemptOn: string,
  ): Promise<{ holders: ChargeHolder[]; names: Map<string, string> }> {
    if (notice.basis === 'FLAT' && !categoriesOf(notice) && !notice.unitIds?.length && !notice.places) {
      return { holders: citizenIds.map((citizenId) => ({ citizenId, entries: [] })), names: new Map() };
    }
    const holders: ChargeHolder[] = [];
    const names = new Map<string, string>();
    for await (const batch of this.holdingsOf(citizenIds, { exemptOn })) {
      for (const holding of batch) {
        holders.push({ citizenId: holding.citizenId, entries: holding.entries });
        names.set(holding.citizenId, holding.name);
      }
    }
    return { holders, names };
  }

  /**
   * What each targeted citizen owes, and who could not be assessed at all.
   *
   * Under `FLAT` this is the behaviour that has always existed, spelled out:
   * everyone the notice targets owes the notice's amount, and there is nothing
   * to explain. The two other bases make `amount` a rate and ask the register
   * how much of the thing being charged for each citizen actually holds.
   *
   * **Which registration counts.** The citizen's latest, not all of them. A
   * citizen may hold several — someone who came back a year later with a
   * second building — and summing every one would bill a household twice for
   * the same flat the day they re-registered it. The edit form already treats
   * the latest registration as the record's current state; billing agrees with
   * it rather than inventing a second answer.
   */
  async assessTargets(
    citizenIds: readonly string[],
    notice: {
      amount: number;
      basis: FeeBasis;
      targetCategory?: string;
      targetCategories?: readonly string[];
      /** The units one person is charged for (BF-25). */
      unitIds?: readonly string[];
      /** The place the notice is aimed at (BF-26). */
      places?: Place;
      bearer?: FeeBearer;
      /** The حالة الوحدة values it charges (0100); unread under FLAT. */
      unitStates?: readonly string[];
      /** Under TIERED_AREA, the bracket table every citizen is priced by. */
      matrixBrackets?: readonly FeeMatrixBracket[];
    },
    /** The first day of the period billed: a unit's exemption is judged on it (0104). */
    exemptOn: string,
  ): Promise<{
    assessed: CitizenAssessment[];
    unassessable: UnassessableCitizen[];
    /**
     * Under TIERED_AREA, the unassessable with the units that could still be
     * priced: no own bill, but a debtor on any unit they share (D10).
     */
    withheld: TieredCitizen[];
  }> {
    const categories = categoriesOf(notice);
    if (notice.basis === 'FLAT' && !categories && !notice.unitIds?.length && !notice.places) {
      return {
        assessed: citizenIds.map((citizenId) => ({
          citizenId,
          amount: notice.amount,
          assessment: null,
        })),
        unassessable: [],
        withheld: [],
      };
    }

    if (notice.basis === 'FLAT') {
      // Per holder — unless all they hold of the categories is charged nothing (`flatCategoryCharge`).
      const assessed: CitizenAssessment[] = [];
      const seen = new Set<string>();
      for await (const batch of this.holdingsOf(citizenIds, { exemptOn })) {
        for (const holding of batch) {
          seen.add(holding.citizenId);
          const charge = flatCategoryCharge(holding.entries, {
            amount: notice.amount,
            targetCategories: categories,
            unitIds: notice.unitIds,
            places: notice.places,
          });
          assessed.push({ citizenId: holding.citizenId, ...charge });
        }
      }
      // Never fewer bills than before: a target the register read did not return is charged as one.
      for (const citizenId of citizenIds) {
        if (!seen.has(citizenId)) assessed.push({ citizenId, amount: notice.amount, assessment: null });
      }
      return { assessed, unassessable: [], withheld: [] };
    }

    const assessed: CitizenAssessment[] = [];
    const unassessable: UnassessableCitizen[] = [];
    const withheld: TieredCitizen[] = [];
    // Read once per run: every citizen of one notice is weighed by the same table.
    const levelFactors = notice.basis === 'PER_UNIT' ? await this.levelFactors() : undefined;

    for await (const batch of this.holdingsOf(citizenIds, { exemptOn })) {
      for (const holding of batch) {
        const outcome = assessCitizen(holding.entries, { ...notice, levelFactors });

        if (outcome.kind === 'unassessable') {
          unassessable.push({
            citizenId: holding.citizenId,
            name: holding.name,
            reason: outcome.reason,
            code: outcome.code,
            ...(outcome.unit ? { unit: outcome.unit } : {}),
          });
          if (outcome.tieredUnits && outcome.tieredUnits.length > 0) {
            withheld.push({ citizenId: holding.citizenId, amount: 0, assessment: null, tieredUnits: outcome.tieredUnits });
          }
          continue;
        }

        assessed.push({
          citizenId: holding.citizenId,
          amount: outcome.amount,
          assessment: outcome.assessment,
          heldUnitIds: outcome.heldUnitIds,
          uninhabitableUnitIds: outcome.uninhabitableUnitIds,
          exemptUnitIds: outcome.exemptUnitIds,
          coOwnerPaidUnitIds: outcome.coOwnerPaidUnitIds,
          outOfScopeUnits: outcome.outOfScopeUnits,
          ...(outcome.tieredUnits ? { tieredUnits: outcome.tieredUnits } : {}),
          ...(outcome.outsideUnits && outcome.outsideUnits.length > 0 ? { outsideUnits: outcome.outsideUnits } : {}),
        });
      }
    }

    return { assessed, unassessable, withheld };
  }

  /**
   * What each citizen holds today, as billing reads it — one batch at a time.
   *
   * The register half of `assessTargets`, apart so that «فواتير تأثّرت
   * بتصحيحات» can ask what a bill *would* be now through exactly the reading a
   * billing run makes. A second copy of this query would be a second answer to
   * «what does this person hold», and the two would drift.
   *
   * Also returns where the holdings sit — the buildings and unit codes — so a
   * change recorded against a unit can be traced back to the bills it moves.
   *
   * A flat billed to one «مالك مسؤول» is split equally instead when that
   * owner's own file no longer claims it (`checkResponsibleOwners`, finding F13
   * of the 2026-11-14 billing audit): otherwise the others paid nothing and he
   * was billed nothing. `checkResponsible: false` skips that one question, for
   * `ownerClaims`, which asks it.
   */
  async *holdingsOf(
    citizenIds: readonly string[],
    /**
     * `exemptOn`: the municipal day a unit's fee exemption is judged on (`isFeeExemptOn`,
     * 0104): the first day of the period being billed (`billingDayOfPeriod`),
     * or today for a reading of the register as it stands. `checkResponsible: false`
     * skips the responsible-owner question, for `ownerClaims`, which asks it.
     */
    options: { exemptOn: string; checkResponsible?: boolean },
  ): AsyncGenerator<CitizenHoldings[]> {
    // One read of each responsible owner's file per call, however many batches name them.
    const claims = new Map<string, Promise<ReadonlySet<string>>>();
    const claimsOf = (citizenId: string) => {
      if (!claims.has(citizenId)) claims.set(citizenId, this.ownerClaims(citizenId));
      return claims.get(citizenId)!;
    };
    /*
      Read in batches rather than one `IN (...)` over the whole register.

      An ALL_CITIZENS notice targets every active citizen, and this is the only
      query in the fee path that pulls their property cards *and* every unit row
      under them. Asked for all of it at once, a municipality of any size builds
      one result set holding its entire property inventory before a single
      invoice is computed — and hands the driver a bind list of the same length.
      Batching bounds both, and costs nothing: the work is a pure fold, so the
      batches never need to meet.
    */
    for (let offset = 0; offset < citizenIds.length; offset += ASSESSMENT_BATCH_SIZE) {
      const batch = citizenIds.slice(offset, offset + ASSESSMENT_BATCH_SIZE);

      const rows = await withConnectionRetry(() =>
        this.db.user.findMany({
          where: { id: { in: [...batch] } },
          select: {
            id: true,
            firstName: true,
            lastName: true,
            residence: true,
            registrations: {
              orderBy: NEWEST_FILING_FIRST,
              take: 1,
              select: {
                properties: {
                  /*
                    Current tenancies and holdings only. A card whose tenancy
                    ended (migration 0046) stays on the file as history, and a
                    former tenant billed for the flat they left is the failure
                    this exists to prevent — the same reason occupancies below
                    are filtered to `toDate: null`.
                  */
                  where: { endedAt: null },
                  select: {
                    // The card and its lines key a unit no census row backs (BF-11, S6).
                    id: true,
                    propertyType: true,
                    propertyNumber: true,
                    unitType: true,
                    // «نوع الوحدة» of a card that itemises no lines: a منزل, an أرض, a خيمة (0128, BF-24).
                    unitTypeId: true,
                    unitArea: true,
                    /*
                      Both halves of the bearer rule, read here rather than
                      joined later. `occupancyType` says whether this citizen
                      owns the card or occupies it; `unitStatus` says, on an
                      owner's card, whether they are the one inside. A card
                      fetched without either would be assessed as an owner
                      living in every unit they hold.
                    */
                    occupancyType: true,
                    unitStatus: true,
                    /*
                      P2-T8 — the authority flip.

                      Each card line now carries the canonical `Unit` it was
                      linked to, where one exists, and `billableUnits` prefers
                      it field by field. The municipality's own row is the
                      better record of a flat: it survives the card being
                      edited, it is what an officer corrects from the matrix,
                      and it is what two cards describing the same flat both
                      point at.

                      The fallback is not transitional. A منزل, an أرض and a
                      خيمة never get a `Unit`, and neither does a building on a
                      parcel nobody has surveyed — a biller that could only read
                      the new tables would stop charging for most of the
                      register.

                      A card with no unit rows of its own is not automatically
                      unassessable any more: `buildingId` plus this citizen's
                      own occupancies (loaded beside the registration below)
                      answer "which flats do they hold here" — which is the
                      question, and the one a building's unit *count* cannot
                      answer. See `heldThroughOccupancy`.
                    */
                    buildingId: true,
                    // The building's رقم العقار: the parcel its units are in, for a notice aimed at a place (BF-26).
                    building: { select: { parcelNumber: true } },
                    units: {
                      where: { endedAt: null },
                      select: {
                        id: true,
                        unitType: true,
                        unitTypeId: true,
                        unitArea: true,
                        unitStatus: true,
                        unit: {
                          select: {
                            id: true,
                            unitType: true,
                            unitTypeId: true,
                            unitArea: true,
                            unitStatus: true,
                            unitCode: true,
                            // «معفاة من الرسوم» (0077) — charged nothing, whoever bears the fee.
                            feeExemption: true,
                            // …until its last day, if it has one (0104, `isFeeExemptOn`).
                            feeExemptionValidUntil: true,
                            // «دوبلكس» (0095) — weighed in roofs under a PER_UNIT notice.
                            levels: true,
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
            /*
              This citizen's current occupancies, for the cards that itemise
              nothing themselves.

              Loaded on the user rather than per property card, and filtered to
              the ones still running: an occupancy that ended is a fact about
              the flat's history, not about what this person holds today, and
              billing a former tenant for a flat they moved out of is the
              clearest possible way to lose a resident's trust.

              One extra join for the whole batch — the same 500-citizen page the
              registrations come from — so this stays the same number of
              queries it was.
            */
            unitOccupancies: {
              where: { toDate: null },
              select: {
                role: true,
                unit: {
                  select: {
                    id: true,
                    buildingId: true,
                    unitType: true,
                    unitTypeId: true,
                    unitArea: true,
                    unitStatus: true,
                    unitCode: true,
                    feeExemption: true,
                    feeExemptionValidUntil: true,
                    levels: true,
                  },
                },
              },
            },
          },
        }),
      );

      /*
        The flats under review among this batch's — the same rule the census
        writes by (`settleUnitStatus`), recomputed rather than read from the case
        list, so a case closed by hand does not release a flat whose records
        still disagree, and a flat fixed from any screen is released without
        anyone closing anything. Scoped to the flats this batch holds (and every
        flat of a structure a منزل card here names, which is how a منزل finds its
        one flat), for the reason the batching above gives.
      */
      const heldHere = new Set<string>();
      for (const row of rows) {
        for (const card of row.registrations[0]?.properties ?? []) {
          for (const line of card.units) if (line.unit?.id) heldHere.add(line.unit.id);
        }
        for (const occupancy of row.unitOccupancies) heldHere.add(occupancy.unit.id);
      }
      /** The one flat of each structure a منزل card here names — what the card bills. */
      const soleUnits = new Map<
        string,
        {
          id: string;
          unitType: string | null;
          unitTypeId: string | null;
          unitArea: unknown;
          unitStatus: string | null;
          unitCode: string;
          feeExemption: string | null;
          feeExemptionValidUntil: Date | null;
          levels: number;
        }
      >();
      const houseBuildings = [
        ...new Set(
          rows.flatMap((row) =>
            (row.registrations[0]?.properties ?? [])
              .filter((card) => card.propertyType === 'HOUSE' && card.units.length === 0 && card.buildingId)
              .map((card) => card.buildingId!),
          ),
        ),
      ];
      if (houseBuildings.length > 0) {
        const houseUnits = await withConnectionRetry(() =>
          this.db.unit.findMany({
            where: { buildingId: { in: houseBuildings } },
            select: {
              id: true,
              buildingId: true,
              // The flat's own type and area win over the card's (audit finding 9, BF-24).
              unitType: true,
              unitTypeId: true,
              unitArea: true,
              unitStatus: true,
              unitCode: true,
              feeExemption: true,
              feeExemptionValidUntil: true,
              levels: true,
            },
          }),
        );
        const perBuilding = new Map<string, typeof houseUnits>();
        for (const unit of houseUnits) {
          heldHere.add(unit.id);
          perBuilding.set(unit.buildingId, [...(perBuilding.get(unit.buildingId) ?? []), unit]);
        }
        for (const [buildingId, units] of perBuilding) if (units.length === 1) soleUnits.set(buildingId, units[0]!);
      }
      const review: Awaited<ReturnType<typeof unitsUnderReview>> =
        heldHere.size === 0
          ? new Map()
          : await withConnectionRetry(() => unitsUnderReview(this.db, [...heldHere], { judgedOn: options.exemptOn }));
      /** Held: the flat's records disagree in a way the rule cannot settle. */
      const underReview = (unitId: string | undefined | null) =>
        Boolean(unitId && (review.get(unitId)?.conflicts.length ?? 0) > 0);
      /** Its vacancy relief is not proven for the billing day's year (BF-2A); `assessCitizen` decides whether that holds it. */
      const reliefUnproven = (unitId: string | undefined | null) => Boolean(unitId && review.get(unitId)?.unprovenVacancy);
      /*
        The flats nobody can live in, by the same reading the screens show
        (`isUninhabitableReading`): recomputed from the damage log every run,
        so a re-inspection that reads a flat habitable releases it from the
        next run on, from whichever screen recorded it.
      */
      const unlivable =
        heldHere.size === 0
          ? new Set<string>()
          : await withConnectionRetry(() => uninhabitableUnitIds(this.db, this.S, [...heldHere]));
      /** Held: the flat's current damage reading says «غير صالحة للسكن». */
      const uninhabitable = (unitId: string | undefined | null) => Boolean(unitId && unlivable.has(unitId));
      /*
        The status the rule decides, where the stored one lags it — a flat with a
        registered tenant still stored as «مشغولة من المالك» is billed as the
        «مؤجرة» it is, so the tenant pays and the owner does not, today, rather
        than after somebody next saves it.
      */
      const settledStatus = (unitId: string | undefined | null, stored: string | null) =>
        unitId && review.has(unitId) ? review.get(unitId)!.status : stored;
      /*
        «توزيع الرسم على المالكين» for the co-owned flats among them — every
        current owner of each, not just this batch's, because one owner's part
        depends on how many others there are and what أسهم they hold.
      */
      const coOwnership =
        heldHere.size === 0
          ? new Map()
          : await withConnectionRetry(() => ownerBillingRules(this.db, [...heldHere]));
      if (options.checkResponsible !== false) await checkResponsibleOwners(coOwnership, claimsOf);
      /** This owner's part of a flat others own too; nothing for a flat they own alone. */
      const ownerShareFor = (
        unitId: string | undefined | null,
        citizenId: string,
      ): { ownerShare?: { mode: string; numerator: number; denominator: number }; ownerShareUndecidable?: boolean } => {
        const rule = unitId ? coOwnership.get(unitId) : undefined;
        if (!rule) return {};
        const outcome = ownerShareOf(rule, citizenId);
        if (outcome.kind === 'SHARE') return { ownerShare: outcome.share };
        if (outcome.kind === 'UNDECIDABLE') return { ownerShareUndecidable: true };
        return {};
      };
      const reviewedSoleUnit = new Set(
        [...review.values()]
          .filter((fact) => fact.soleUnitOfBuilding && fact.conflicts.length > 0)
          .map((fact) => fact.buildingId),
      );

      yield rows.map((row) => {
        /*
          Occupancies attached to the card they belong to.

          Grouped by building so a citizen who holds flats in two of them does
          not have one card's holdings counted against the other. A card with no
          `buildingId` gets nothing, which is correct — there is no building to
          hold flats in.
        */
        const occupanciesByBuilding = new Map<string, Array<{
          role: string;
          unitType: string | null;
          unitTypeId: string | null;
          unitArea: unknown;
          unitStatus: string | null;
          underReview: boolean;
          reliefUnproven: boolean;
          uninhabitable: boolean;
          unitId: string;
          unitCode: string;
          ownerShare?: { mode: string; numerator: number; denominator: number };
          ownerShareUndecidable?: boolean;
          exempt: boolean;
          levels: number;
        }>>();
        for (const occupancy of row.unitOccupancies) {
          const buildingId = occupancy.unit.buildingId;
          const list = occupanciesByBuilding.get(buildingId) ?? [];
          list.push({
            role: occupancy.role,
            unitType: occupancy.unit.unitType,
            unitTypeId: occupancy.unit.unitTypeId,
            unitArea: occupancy.unit.unitArea,
            unitId: occupancy.unit.id,
            unitStatus: settledStatus(occupancy.unit.id, occupancy.unit.unitStatus),
            underReview: underReview(occupancy.unit.id),
            reliefUnproven: reliefUnproven(occupancy.unit.id),
            uninhabitable: uninhabitable(occupancy.unit.id),
            unitCode: occupancy.unit.unitCode,
            exempt: isFeeExemptOn(occupancy.unit, options.exemptOn),
            levels: occupancy.unit.levels,
            ...(occupancy.role === 'OWNER' ? ownerShareFor(occupancy.unit.id, row.id) : {}),
          });
          occupanciesByBuilding.set(buildingId, list);
        }

        /*
          Each building's holdings are counted once, by one card.

          The list used to be handed to *every* card linked to the building, and
          `heldThroughOccupancy` fires for any مبنى card with no unit rows — so a
          citizen with two such cards on one block and two flats recorded there
          was assessed for four. Under a PER_UNIT notice that is simply double
          the bill, and every row involved is individually valid.

          `CensusSyncService` dedupes the mirror of this on the write side with a
          `Map` keyed by unit; this is the read side of the same fact. Two rules:

          - **Only a مبنى card with no unit rows can consume the list**, because
            that is the only card `heldThroughOccupancy` answers for. Spending it
            on a card that itemises its flats would leave a later card that needs
            it with nothing, and under-billing is worse than the double it fixes.
          - **A منزل card linked to the same building suppresses it entirely.**
            That card already bills the structure's single unit from its own
            fields, and `CensusSyncService`'s single-unit inference has recorded
            an occupancy on that very flat — so the list would bill it a second
            time.
        */
        const entries = attachOccupancies(
          (row.registrations[0]?.properties ?? []).map((card) => ({
            ...card,
            // A منزل bills its one flat from its own columns; under review is that flat's.
            underReview:
              card.propertyType === 'HOUSE' &&
              card.units.length === 0 &&
              Boolean(card.buildingId && reviewedSoleUnit.has(card.buildingId)),
            /*
              A card with no census unit that states «شاغرة» or «قيد الإنجاز»
              claims relief nothing can prove: a «تأكيد الشغور» sits on a census
              unit (BF-2A; the user's decision of 2026-12-03). A منزل on a census
              flat is replaced just below by that flat's own answer.
            */
            reliefUnproven: claimsVacancyRelief(card.unitStatus),
            ...(card.propertyType === 'HOUSE' && card.units.length === 0 && card.buildingId && soleUnits.has(card.buildingId)
              ? (() => {
                  const sole = soleUnits.get(card.buildingId!)!;
                  return {
                    soleUnitId: sole.id,
                    soleUnitCode: sole.unitCode,
                    soleUnitType: sole.unitType,
                    soleUnitTypeId: sole.unitTypeId,
                    soleUnitArea: sole.unitArea,
                    exempt: isFeeExemptOn(sole, options.exemptOn),
                    // A house on several storeys is that many roofs (D28).
                    levels: sole.levels,
                    ...(card.occupancyType === 'OWNER' ? ownerShareFor(sole.id, row.id) : {}),
                    uninhabitable: uninhabitable(sole.id),
                    reliefUnproven: reliefUnproven(sole.id),
                    /*
                      A منزل card that states nothing bills by its flat's answer —
                      «مؤجرة» with a tenant registered in it, «شاغرة» under a
                      confirmed vacancy — rather than as "nobody was asked", which
                      charged the owner beside the tenant. A card that states
                      something keeps its own (a disagreement there is a review).
                    */
                    unitStatus: (card.unitStatus ?? settledStatus(sole.id, sole.unitStatus)) as never,
                  };
                })()
              : {}),
            units: card.units.map((line) => ({
              ...line,
              // A line with no census unit: the same unprovable claim as a card's.
              reliefUnproven: !line.unit && claimsVacancyRelief(line.unitStatus),
              unit: line.unit
                ? {
                    ...line.unit,
                    unitStatus: settledStatus(line.unit.id, line.unit.unitStatus) as never,
                    underReview: underReview(line.unit.id),
                    reliefUnproven: reliefUnproven(line.unit.id),
                    uninhabitable: uninhabitable(line.unit.id),
                    exempt: isFeeExemptOn(line.unit, options.exemptOn),
                    ...(card.occupancyType === 'OWNER' ? ownerShareFor(line.unit.id, row.id) : {}),
                  }
                : line.unit,
            })),
          })),
          occupanciesByBuilding,
        );
        const properties = row.registrations[0]?.properties ?? [];
        const buildingIds = new Set<string>();
        const unitCodes = new Set<string>();
        for (const entry of properties) {
          if (entry.buildingId) buildingIds.add(entry.buildingId);
          for (const line of entry.units) if (line.unit?.unitCode) unitCodes.add(line.unit.unitCode);
        }
        for (const occupancy of row.unitOccupancies) {
          buildingIds.add(occupancy.unit.buildingId);
          unitCodes.add(occupancy.unit.unitCode);
        }

        return {
          citizenId: row.id,
          name: citizenDisplayName(row, { middleName: false }),
          entries: entries as unknown as BillablePropertyEntry[],
          buildingIds: [...buildingIds],
          unitCodes: [...unitCodes],
        };
      });
    }
  }

  /**
   * The flats a citizen's own file claims as owner, as billing reads that file
   * — the units a rate-based bill would charge them for as an owner. Asked of a
   * «مالك مسؤول» at billing time (`checkResponsibleOwners`) and when the choice
   * is saved (`OwnerBillingService`), so the two cannot disagree with the bill.
   */
  async ownerClaims(citizenId: string): Promise<Set<string>> {
    const claimed = new Set<string>();
    // Which flats the file claims does not depend on the day exemptions are judged on:
    // `billableUnits` keeps an exempt unit (flagged, not dropped), so today will do.
    for await (const batch of this.holdingsOf([citizenId], { exemptOn: municipalToday(), checkResponsible: false })) {
      for (const holding of batch) {
        for (const unit of holding.entries.flatMap(billableUnits)) {
          if (unit.unitId && unit.occupancyType === 'OWNER') claimed.add(unit.unitId);
        }
      }
    }
    return claimed;
  }

  // ────────────────────────────  Payments  ────────────────────────────

  /** What one citizen owes: their own bills and the shared unit bills they are a debtor on, newest obligation first. */
  async listForCitizen(citizenId: string): Promise<PaymentSummary[]> {
    const holidays = await withConnectionRetry(() => readPublicHolidays(this.db));
    const rows = await withConnectionRetry(() =>
      this.db.citizenPayment.findMany({
        where: billsOwedBy(citizenId),
        orderBy: [{ paymentStatus: 'asc' }, { dueDate: 'asc' }],
        include: {
          feeNotice: { select: { frequency: true } },
          arrearsLine: ARREARS_LINE_SELECT,
          violationFine: VIOLATION_FINE_SELECT,
          ...SHARED_BILL_INCLUDE,
          ...BILL_CHARGES_SELECT,
        },
      }),
    );

    const now = new Date();
    return rows.map((row) => ({
      id: row.id,
      invoiceNumber: row.invoiceNumber,
      title: row.title,
      amount: Number(row.amount),
      paidAmount: Number(row.paidAmount),
      // A cancelled bill (0090) owes nothing.
      remaining: billRemaining({ paymentStatus: row.paymentStatus, amount: Number(row.amount), paidAmount: Number(row.paidAmount) }),
      currency: row.currency,
      dueDate: row.dueDate.toISOString(),
      // OVERDUE is derived on read rather than written by a nightly job: a
      // stored status would be wrong for every hour between the due date
      // passing and the job next running.
      paymentStatus:
        row.paymentStatus === 'UNPAID' && isOverdueOn(row.dueDate, municipalToday(now)) ? 'OVERDUE' : row.paymentStatus,
      paymentMethod: row.paymentMethod,
      whishTransactionRef: row.whishTransactionRef,
      paidAt: row.paidAt?.toISOString() ?? null,
      reviewNote: row.reviewNote,
      frequency: row.feeNotice?.frequency ?? null,
      assessment: (row.assessment as FeeAssessment | null) ?? null,
      sharedUnit: sharedUnitView(row),
      // The portal's own list: the old books' reference stays with the municipality.
      arrears: arrearsView(row, 'CITIZEN'),
      // The citizen's own charges: their units, parts and what each owes (BF-14).
      charges: billChargeLines(row, new Date(), holidays),
      // «غرامة مخالفة» (BF-41): its type and reference, the property it is tied to.
      fine: fineView(row),
    }));
  }

  /**
   * Moves an invoice between statuses, conditionally.
   *
   * The `WHERE` carries the status the caller decided on, so a settlement that
   * commits between the read and this write is not overwritten: the update
   * matches nothing and the caller is refused instead.
   *
   * `PaymentLedgerService` gets the same guarantee a different way — it holds
   * the row with `SELECT … FOR UPDATE` and re-reads every value it decides on
   * under that lock, which is why its own `update` needs no predicate and must
   * not grow one. These paths move no money, so they take the guarantee from
   * the predicate rather than from a lock.
   *
   * Without this, an invoice settled at the counter could be dragged back to
   * PENDING_REVIEW or UNPAID by a citizen's portal click or a late provider
   * callback — leaving `paidAmount == amount` and a real ledger row on a bill
   * the register calls unpaid, which nothing in the system self-corrects.
   */
  private async transition(input: {
    paymentId: string;
    from: $Enums.PaymentStatus | $Enums.PaymentStatus[];
    to: $Enums.PaymentStatus;
    /** Extra predicate the caller already relied on: ownership, a live ref. */
    guard?: Prisma.CitizenPaymentWhereInput;
    // The `Unchecked` variant, because `reviewedById` is a relation scalar and
    // Prisma keeps those out of the plain update-many input — `updateMany` has
    // no `connect`, so the foreign key has to be assignable directly.
    data?: Prisma.CitizenPaymentUncheckedUpdateManyInput;
    /**
     * The audit row for this change — Tier 1 (docs/security.md). Written in the
     * same transaction as the status, so a declaration or a refusal is never
     * on the invoice without its row, nor the row without the change.
     */
    audit: AuditEntryInput;
  }): Promise<void> {
    await runInTenantTransaction(this.tenantContext, async () => {
      const tx = this.db as Prisma.TransactionClient;
      const { count } = await tx.citizenPayment.updateMany({
        where: {
          id: input.paymentId,
          paymentStatus: Array.isArray(input.from) ? { in: input.from } : input.from,
          ...input.guard,
        },
        data: { ...input.data, paymentStatus: input.to },
      });

      if (count === 0) {
        throw new ConflictError({
          code: 'PAYMENT_STATE_CHANGED',
          message: `Payment ${input.paymentId} is no longer in the state this change expected`,
        });
      }

      await this.auditTrail.recordInTransaction(input.audit, tx);
    });
  }

  /**
   * The citizen's claim that they have paid, by Whish Money and with its reference.
   *
   * Moves to PENDING_REVIEW, never to PAID. Nothing here is verifiable by this
   * system — the Whish reference is a string read off the citizen's own
   * receipt — so the money is only confirmed once a clerk has matched it
   * against the municipality's account.
   */
  async declare(input: {
    paymentId: string;
    citizenId: string;
    method: DeclarePayment['method'];
    whishTransactionRef: string;
  }) {
    /*
      A Whish Money transfer with its reference, and nothing else (open-decisions
      §21): cash is paid at the office, an instruction and never a claim. A cash
      "declaration" put the bill in review with no money taken, where the counter
      cannot settle it until a clerk rejects the claim. `declarePaymentSchema`
      refuses it at the route; this holds for any caller, before anything is
      read (review of PR #122).
    */
    if ((input.method as string) !== 'WHISH_MONEY' || !input.whishTransactionRef?.trim()) {
      throw new ValidationError({
        code: 'PAYMENT_DECLARATION_WHISH_ONLY',
        message: 'A citizen reports a Whish Money transfer with its reference only; cash is paid at the office.',
      });
    }
    const payment = await this.db.citizenPayment.findFirst({
      where: { AND: [{ id: input.paymentId }, billsOwedBy(input.citizenId)] },
      select: { id: true, paymentStatus: true, unitId: true },
    });
    if (!payment) throw new NotFoundError({
      code: 'PAYMENT_NOT_FOUND',
      message: `Payment ${input.paymentId} was not found`,
    });
    assertNotSharedOnline(payment);

    // Kept ahead of the write: this is what separates "not yours / no such
    // invoice" from the two specific states a citizen can act on. The
    // predicate below only fires on the genuine race.
    // A bill the manager cancelled (0090) owes nothing and takes no claim.
    if (payment.paymentStatus === 'CANCELLED') {
      throw new ConflictError({
        code: 'PAYMENT_BILL_CANCELLED',
        message: 'This bill has been cancelled; it takes no payment.',
      });
    }
    // Nor does one the council wrote off («شطب», 0107).
    if (payment.paymentStatus === 'WRITTEN_OFF') {
      throw new ConflictError({
        code: 'PAYMENT_BILL_WRITTEN_OFF',
        message: 'What was left on this bill has been written off; it takes no payment.',
      });
    }
    if (payment.paymentStatus === 'PAID') {
      throw new ConflictError({
        code: 'PAYMENT_ALREADY_PAID',
        message: 'This payment has already been settled.',
      });
    }
    if (payment.paymentStatus === 'PENDING_REVIEW') {
      throw new ConflictError({
        code: 'PAYMENT_ALREADY_UNDER_REVIEW',
        message: 'This payment is already under review.',
      });
    }

    await this.transition({
      paymentId: payment.id,
      // OVERDUE is derived on read and never stored, but naming it here means
      // a stored one could not strand a citizen who wants to declare.
      from: ['UNPAID', 'OVERDUE'],
      to: 'PENDING_REVIEW',
      guard: { citizenId: input.citizenId },
      data: {
        paymentMethod: input.method as never,
        whishTransactionRef: input.whishTransactionRef.trim(),
        isSeen: false,
        // Cleared so a previous rejection's note does not sit alongside a
        // fresh claim as though it applied to it.
        reviewNote: null,
      },
      audit: {
        actorId: input.citizenId,
        actorType: 'CITIZEN',
        action: 'PAYMENT_DECLARED',
        entityType: 'Payment',
        entityId: payment.id,
        after: { method: input.method },
      },
    });

    // For the caches that list this invoice; the audit row is already written.
    publish(this.events, EVENTS.PAYMENT_DECLARED, {
      tenantSlug: this.tenantContext.tenantSlug,
      paymentId: payment.id,
      citizenId: input.citizenId,
      method: input.method,
    });

    return { paymentStatus: 'PENDING_REVIEW' as const };
  }

  /** The clerk's verification queue: everything claimed but not yet confirmed. */
  async listPendingReview(unseenOnly: boolean = false) {
    const rows = await withConnectionRetry(() =>
      this.db.citizenPayment.findMany({
        where: {
          paymentStatus: 'PENDING_REVIEW',
          ...(unseenOnly ? { isSeen: false } : {}),
        },
        orderBy: { updatedAt: 'desc' },
        include: {
          citizen: {
            select: { id: true, firstName: true, lastName: true, phone: true, referenceNumber: true, residence: true },
          },
          ...SHARED_BILL_INCLUDE,
        },
      }),
    );

    return rows.map((row) => ({
      id: row.id,
      title: row.title,
      amount: Number(row.amount),
      paidAmount: Number(row.paidAmount),
      // A cancelled bill (0090) owes nothing.
      remaining: billRemaining({ paymentStatus: row.paymentStatus, amount: Number(row.amount), paidAmount: Number(row.paidAmount) }),
      currency: row.currency,
      dueDate: row.dueDate.toISOString(),
      paymentMethod: row.paymentMethod,
      whishTransactionRef: row.whishTransactionRef,
      isSeen: row.isSeen,
      ...billHolder(row),
    }));
  }

  /** Marks a pending payment notification as seen. */
  async markAsSeen(paymentId: string) {
    const payment = await this.db.citizenPayment.findUnique({
      where: { id: paymentId },
      select: { id: true, paymentStatus: true },
    });
    if (!payment) throw new NotFoundError({
      code: 'PAYMENT_NOT_FOUND',
      message: `Payment ${paymentId} was not found`,
    });

    const updated = await withConnectionRetry(() =>
      this.db.citizenPayment.update({
        where: { id: paymentId },
        data: { isSeen: true },
        select: { id: true, isSeen: true },
      }),
    );

    return { id: updated.id, isSeen: updated.isSeen };
  }

  /** Marks all pending payment notifications as seen. */
  async markAllPendingAsSeen() {
    const result = await withConnectionRetry(() =>
      this.db.citizenPayment.updateMany({
        where: { paymentStatus: 'PENDING_REVIEW', isSeen: false },
        data: { isSeen: true },
      }),
    );

    return { updatedCount: result.count };
  }

  /**
   * A clerk confirming the money arrived, or sending the claim back.
   *
   * Confirmation is a *ledger entry*, not a status flip. It used to set
   * `paidAmount = amount` outright, which quietly overwrote any counter cash
   * already recorded against the same invoice and left no record of what the
   * confirmation itself received.
   */
  async review(input: {
    paymentId: string;
    confirmed: boolean;
    note?: string;
    actor: StaffActor;
  }) {
    const payment = await this.db.citizenPayment.findUnique({
      where: { id: input.paymentId },
      select: {
        id: true,
        paymentStatus: true,
        citizenId: true,
        amount: true,
        paidAmount: true,
        paymentMethod: true,
        whishTransactionRef: true,
      },
    });
    if (!payment) throw new NotFoundError({
      code: 'PAYMENT_NOT_FOUND',
      message: `Payment ${input.paymentId} was not found`,
    });

    if (payment.paymentStatus !== 'PENDING_REVIEW') {
      throw new ConflictError({
        code: 'PAYMENT_NO_PENDING_REVIEW',
        message: 'There is no pending payment to review on this record.',
      });
    }

    if (!input.confirmed) {
      /**
       * Back to UNPAID, and the method and reference go with it — they
       * described a transfer the municipality could not find.
       *
       * Nothing is written to the ledger, and `paidAmount` is untouched: a
       * refused *claim* is not a movement of money, and it says nothing about
       * cash already taken at the counter on the same invoice. That history now
       * lives in its own rows, so refusing a claim can no longer disturb it.
       *
       * The status predicate matters most here: the guard above read the row
       * before the clerk decided, and a counter settlement committing in that
       * window would otherwise be overwritten with UNPAID — an invoice marked
       * unpaid, with the cash in the drawer and a printed receipt, and a
       * `reviewNote` that reads as a refusal of money the municipality holds.
       */
      await this.transition({
        paymentId: payment.id,
        from: 'PENDING_REVIEW',
        to: 'UNPAID',
        data: {
          paymentMethod: null,
          whishTransactionRef: null,
          reviewedById: input.actor.id,
          reviewNote: input.note ?? null,
        },
        audit: {
          actorId: input.actor.id,
          actorType: 'STAFF',
          actorRole: input.actor.role,
          action: 'PAYMENT_REJECTED',
          entityType: 'Payment',
          entityId: payment.id,
          after: { citizenId: payment.citizenId, confirmed: false },
        },
      });

      publish(this.events, EVENTS.PAYMENT_REVIEWED, {
        tenantSlug: this.tenantContext.tenantSlug,
        paymentId: payment.id,
        citizenId: payment.citizenId,
        confirmed: false,
        actorId: input.actor.id,
        actorRole: input.actor.role,
      });

      return { paymentStatus: 'UNPAID' as const };
    }

    /*
      A claim that is a Whish checkout set aside as MISMATCHED (0090): the
      provider reported another amount, or the bill moved on while the citizen
      paid. Confirming it would bank the whole balance under the checkout's own
      reference for money nobody has matched to it. The clerk refuses the claim
      and records what the provider shows at the counter, under the provider's
      reference (decision of 2026-10-13).
    */
    if (payment.whishTransactionRef) {
      const checkout = await this.db.whishCheckout.findUnique({
        where: { externalRef: payment.whishTransactionRef },
        select: { paymentId: true, state: true, externalRef: true, providerTxnRef: true },
      });
      if (checkout?.paymentId === payment.id && checkout.state === 'MISMATCHED') {
        throw new ConflictError({
          code: 'PAYMENT_CHECKOUT_MISMATCHED',
          message: 'This Whish payment did not match its checkout and was not banked; refuse the claim and record what Whish shows.',
          params: { reference: checkout.providerTxnRef ?? checkout.externalRef },
        });
      }
    }

    /**
     * The citizen declared a transfer for the whole *outstanding* balance —
     * the portal offers no way to declare part of one — so confirming it
     * receives exactly that, not the invoice's face value. On an invoice
     * already carrying counter cash those are different numbers, and using the
     * face value is what erased the cash.
     */
    const outstanding = Number(payment.amount) - Number(payment.paidAmount);
    if (outstanding <= 0) {
      throw new ConflictError({
        code: 'PAYMENT_NOTHING_OUTSTANDING',
        message: 'Nothing is outstanding on this charge.',
      });
    }

    const settled = await this.ledger.record({
      paymentId: payment.id,
      amount: outstanding,
      method: (payment.paymentMethod ?? 'WHISH_MONEY') as PaymentMethod,
      externalRef: payment.whishTransactionRef,
      recordedById: input.actor.id,
      note: input.note,
      // This is the decision the claim waits for; every other ledger write is refused while it waits.
      resolvesClaim: true,
      audit: (movement) => ({
        actorId: input.actor.id,
        actorType: 'STAFF',
        actorRole: input.actor.role,
        action: 'PAYMENT_CONFIRMED',
        entityType: 'Payment',
        entityId: payment.id,
        after: { citizenId: payment.citizenId, confirmed: true, receiptNumber: movement.receiptNumber },
      }),
    });

    await this.db.citizenPayment.update({
      where: { id: payment.id },
      data: { reviewedById: input.actor.id, reviewNote: input.note ?? null },
    });

    publish(this.events, EVENTS.PAYMENT_REVIEWED, {
      tenantSlug: this.tenantContext.tenantSlug,
      paymentId: payment.id,
      citizenId: payment.citizenId,
      confirmed: true,
      actorId: input.actor.id,
      actorRole: input.actor.role,
      receiptNumber: settled.receiptNumber,
    });

    return { paymentStatus: settled.paymentStatus };
  }

  /**
   * Raises a one-off charge against a single citizen with no notice behind it.
   *
   * Kept separate from `issue` because it is a different act: no rule, no
   * recurrence, nothing to re-run next month.
   */
  /**
   * The one citizen a new fee is raised on — «تكليف مباشر», or a notice aimed
   * at one person — checked the same way for both: on file, not folded into
   * another by «دمج ملفين» (a bill there is one the person never sees), and
   * not archived. An archived file takes no new fees: that is what archiving
   * promises («لا رسوم جديدة»), and the biller and every notice for a group
   * already skip it. Each refusal says which it is.
   */
  /** The person a fee may be raised on: a citizen whose file is open and not folded into another (the notice's, the charge's and a fine's rule). */
  async chargeableCitizen(citizenId: string | undefined): Promise<string> {
    const citizen = await this.db.user.findFirst({
      where: { id: citizenId, kind: 'CITIZEN' },
      select: { id: true, isActive: true },
    });
    if (!citizen) throw new NotFoundError({
      code: 'CITIZEN_NOT_FOUND',
      message: `Citizen ${citizenId ?? ''} was not found`,
    });
    await assertNotMergedAway(this.db, citizen.id);
    if (!citizen.isActive) {
      throw new ConflictError({
        code: 'FEE_CITIZEN_ARCHIVED',
        message: 'This citizen file is archived, and an archived file takes no new fees',
      });
    }
    return citizen.id;
  }

  async chargeIndividual(input: {
    citizenId: string;
    title: string;
    amount: number;
    dueDate: string;
    /** One id per press of «تكليف» (0102); a retry is answered with the first bill. */
    clientRequestId?: string;
    /** Art. 109 on this bill (0134): absent, it applies at the municipality's rate. */
    lateFeeApplies?: boolean;
    latePenaltyPercent?: number;
    actor: StaffActor;
  }) {
    /*
      A retry after a lost answer (0102; docs/security.md, the «تكليف مالي»
      gap): answered with the bill the first press raised, asked here and again
      under the key's lock inside the write. Before this, the second press
      billed the citizen twice. The route's schema requires the key; a caller
      inside the server that sends none charges as before, unguarded.
    */
    if (input.clientRequestId) {
      const earlier = await this.replayCharge(this.db as Prisma.TransactionClient, input);
      if (earlier) return earlier;
    }

    // An archived file takes no new fees (develop, 0a5f6db); `raiseOneOffBill` refuses it too.
    await this.chargeableCitizen(input.citizenId);
    // A charge has no fee type: the penalty applies unless the clerk unticked it, at the setting's rate unless typed.
    const latePenalty = await latePenaltyTermsOf(this.db as Prisma.TransactionClient, input, null);

    /*
      One bill, so the number goes straight into the row rather than through
      `numberInvoices` — there is no notice to scope an after-the-fact update
      by, and nothing here is skipped as a duplicate. The checks, the number and
      the row are `raiseOneOffBill`, which a municipal request also raises its
      fee through, inside its own transaction.

      Tier 1, in the same transaction (finance audit B4): a one-off charge has no
      notice behind it, so until this the bill was the only trace of it and named
      nobody. The row names who raised it (`issuedById`, 0091) and the audit row
      says what and how much; the title is the clerk's own words, not the
      citizen's data.
    */
    const created = await runInTenantTransaction(this.tenantContext, async () => {
      const tx = this.db as Prisma.TransactionClient;
      /*
        Two presses with one key arriving together meet here, one after the
        other; the second finds the first's bill. Schema-scoped and lower-cased,
        as the notice's key is.
      */
      if (input.clientRequestId) {
        const lockKey = `${this.tenantContext.schemaName}:fee-charge:${input.clientRequestId.toLowerCase()}`;
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`;
        const raced = await this.replayCharge(tx, input);
        if (raced) return { id: raced.id, raced };
      }
      const bill = await raiseOneOffBill(tx, this.S, {
        citizenId: input.citizenId,
        title: input.title,
        amount: input.amount,
        dueDate: new Date(input.dueDate),
        issuedById: input.actor.id,
        clientRequestId: input.clientRequestId ?? null,
        latePenalty,
      });
      await this.auditTrail.recordInTransaction({
        actorId: input.actor.id,
        actorType: 'STAFF',
        actorRole: input.actor.role,
        action: 'FEE_INDIVIDUAL_LEVIED',
        entityType: 'Payment',
        entityId: bill.id,
        after: {
          citizenId: input.citizenId,
          invoiceNumber: bill.invoiceNumber,
          title: input.title,
          amount: input.amount,
          currency: bill.currency,
          dueDate: input.dueDate,
          // Art. 109 as fixed on the bill (0134).
          ...latePenalty,
        },
      });
      return { id: bill.id, invoiceNumber: bill.invoiceNumber, raced: null };
    });

    // A press that raced the first one with the same key: answered from it, and nothing written or emitted.
    if (created.raced) return created.raced;

    // For the caches that count bills; the audit row is already written.
    publish(this.events, EVENTS.FEE_ISSUED, {
      tenantSlug: this.tenantContext.tenantSlug,
      noticeId: null,
      title: input.title,
      amount: input.amount,
      targetType: 'INDIVIDUAL_CITIZEN',
      issuedCount: 1,
      actorId: input.actor.id,
      actorRole: input.actor.role,
      alreadyAudited: true,
    });

    return { id: created.id, invoiceNumber: created.invoiceNumber, replayed: false as const };
  }

  /**
   * The bill a retry key already raised, or null (0102).
   *
   * A key names one charge: this citizen, this title, this amount, this due
   * date. The same press again is answered with the first bill, `replayed`, so
   * the dialog says it was already raised instead of a second success; any of
   * them changed under the key is refused (`FEE_CHARGE_REQUEST_REUSED`, naming
   * the first bill), because a key is kept across every edit and an answer of
   * the first bill would tell the clerk the corrected charge was raised. A bill
   * cancelled since is still the one the key raised, and is answered so: a new
   * charge is a new press, with a new key.
   */
  private async replayCharge(
    tx: Prisma.TransactionClient,
    input: {
      clientRequestId?: string;
      citizenId: string;
      title: string;
      amount: number;
      dueDate: string;
      lateFeeApplies?: boolean;
      latePenaltyPercent?: number;
    },
  ): Promise<{ id: string; invoiceNumber: string | null; replayed: true } | null> {
    if (!input.clientRequestId) return null;
    const bill = await tx.citizenPayment.findUnique({
      where: { clientRequestId: input.clientRequestId },
      select: {
        id: true,
        citizenId: true,
        title: true,
        amount: true,
        dueDate: true,
        invoiceNumber: true,
        lateFeeApplies: true,
        latePenaltyPercent: true,
      },
    });
    if (!bill) return null;
    const same =
      bill.citizenId?.toLowerCase() === input.citizenId.toLowerCase() &&
      bill.title === input.title &&
      Number(bill.amount) === input.amount &&
      bill.dueDate.getTime() === new Date(input.dueDate).getTime() &&
      // Art. 109 (0134), compared as sent: an absent choice took its default at the first press.
      (input.lateFeeApplies === undefined || input.lateFeeApplies === bill.lateFeeApplies) &&
      (input.latePenaltyPercent === undefined ||
        !bill.lateFeeApplies ||
        Number(bill.latePenaltyPercent) === input.latePenaltyPercent);
    if (!same) {
      throw new ConflictError({
        code: 'FEE_CHARGE_REQUEST_REUSED',
        message: `This request id already raised another charge (${bill.invoiceNumber ?? bill.id}).`,
        params: { invoiceNumber: bill.invoiceNumber ?? '' },
      });
    }
    return { id: bill.id, invoiceNumber: bill.invoiceNumber, replayed: true };
  }

  /** The include this app always joins onto a `CitizenPayment` for admin use — kept
   *  in one place so `getPaymentById` and `listAllPayments` read the identical shape. */
  private readonly ADMIN_PAYMENT_INCLUDE = {
    citizen: {
      select: { id: true, firstName: true, lastName: true, phone: true, referenceNumber: true, residence: true },
    },
    collectedBy: { select: { firstName: true, lastName: true } },
    feeNotice: { select: { frequency: true } },
    // An old debt's line (task 10): its year, fee and old ledger reference.
    arrearsLine: ARREARS_LINE_SELECT,
    // «غرامة مخالفة» (BF-41).
    violationFine: VIOLATION_FINE_SELECT,
    ...SHARED_BILL_INCLUDE,
    // On a shared unit bill (0099): the debtor who last paid on it, whose file the receipt is reprinted from.
    transactions: {
      where: { paidByCitizenId: { not: null }, reversalOfId: null },
      orderBy: [{ occurredAt: 'desc' }, { createdAt: 'desc' }],
      take: 1,
      select: { paidByCitizenId: true },
    },
  } satisfies Prisma.CitizenPaymentInclude;

  /** One row, in the shape the admin ledger and the settle page both read. */
  private toAdminPaymentItem(
    row: Prisma.CitizenPaymentGetPayload<{ include: FeesService['ADMIN_PAYMENT_INCLUDE'] }>,
    now: Date,
  ) {
    return {
      id: row.id,
      /** «INV-…», or null for a bill raised before migration 0079. */
      invoiceNumber: row.invoiceNumber,
      title: row.title,
      amount: Number(row.amount),
      paidAmount: Number(row.paidAmount),
      // A cancelled bill (0090) owes nothing.
      remaining: billRemaining({ paymentStatus: row.paymentStatus, amount: Number(row.amount), paidAmount: Number(row.paidAmount) }),
      currency: row.currency,
      dueDate: row.dueDate.toISOString(),
      /** When the bill was raised — the tie-break of «oldest first» in a bulk settlement. */
      createdAt: row.createdAt.toISOString(),
      paymentStatus:
        row.paymentStatus === 'UNPAID' && isOverdueOn(row.dueDate, municipalToday(now)) ? 'OVERDUE' : row.paymentStatus,
      paymentMethod: row.paymentMethod,
      whishTransactionRef: row.whishTransactionRef,
      paidAt: row.paidAt?.toISOString() ?? null,
      /** «إلغاء الفاتورة» (0091): when, and why. Null on every bill still standing. */
      cancelledAt: row.cancelledAt?.toISOString() ?? null,
      cancellationReason: row.cancellationReason,
      /** «شطب» (0107): when, how much, why and on which council decision. Null on a bill not written off. */
      writeOff: writeOffView(row),
      /** «متأخرات سنوات سابقة» (task 10): the line behind an «ARR-» bill, with the old ledger reference; null on any other bill. */
      arrears: arrearsView(row, 'STAFF'),
      /** «غرامة مخالفة» (BF-41): the fine behind the bill; null on any other. */
      fine: fineView(row),
      /**
       * Exposed because `paidAt` is not the whole answer.
       *
       * The ledger stamps `paidAt` only when the invoice is *fully* covered
       * (the date of the last money received), so a part-payment — real
       * money, taken at the counter — leaves it null. A transactions screen
       * with a blank date on every partial is worse than useless, so the row
       * carries its last-write time too and the UI falls back to it, labelled
       * as approximate rather than passed off as the moment of payment.
       */
      updatedAt: row.updatedAt.toISOString(),
      /** Set only on a COLLECTOR payment — who is holding the money. */
      collectedByName: row.collectedBy
        ? `${row.collectedBy.firstName} ${row.collectedBy.lastName}`.trim()
        : null,
      frequency: row.feeNotice?.frequency ?? null,
      /**
       * How this amount was arrived at, when it was not simply the notice's own.
       *
       * Carried on the admin row as well as the citizen's, because the ledger
       * and the settle page are where the question is actually asked out loud:
       * a collector taking a disputed «600,000» needs to be able to read back
       * «6 محل تجاري × 100,000» without leaving the screen they are settling on.
       * Null for a flat charge, which explains itself.
       */
      assessment: (row.assessment as FeeAssessment | null) ?? null,
      ...billHolder(row),
      /** On a shared unit bill, the debtor who last paid on it; null on a citizen's own bill or one not paid yet. */
      lastPaidByCitizenId: row.transactions[0]?.paidByCitizenId ?? null,
    };
  }

  /**
   * One invoice, loaded directly by id rather than found in an already-loaded
   * list.
   *
   * Exists for تسجيل دفعة as a full page rather than a dialog: a page can be
   * linked to, refreshed, or opened straight from a receipt or a citizen's
   * profile, none of which carry the row in memory the way opening a dialog
   * from a table does. Same shape as a row from `listAllPayments`, so the page
   * and the ledger table render the payment identically.
   */
  async getPaymentById(id: string) {
    const row = await withConnectionRetry(() =>
      this.db.citizenPayment.findUnique({
        where: { id },
        include: {
          ...this.ADMIN_PAYMENT_INCLUDE,
          // This one bill's charges (BF-14); the paged lists carry none.
          ...BILL_CHARGES_SELECT,
          // The unit's co-owner method too, for the responsible owner the counter offers first (`responsibleDebtorId`).
          unit: {
            select: { ...SHARED_BILL_INCLUDE.unit.select, ownerBillingMode: true, responsibleOwnerId: true },
          },
          /*
            On a shared unit bill (0099): everyone who may pay it, by name, for
            the counter to say which of them did (`paidByCitizenId`). This one
            bill, for staff only; the lists carry the count, never the names.
            Live files only (decision D14, 2026-10-26): a file merged into
            another keeps its debtor row when both owed the bill, and nothing
            may be written against it — the file that stays is offered instead.
          */
          debtors: {
            where: { citizen: { isActive: true } },
            orderBy: { createdAt: 'asc' },
            select: {
              citizenId: true,
              role: true,
              citizen: { select: { firstName: true, middleName: true, lastName: true, residence: true } },
            },
          },
        },
      }),
    );
    if (!row) throw new NotFoundError({
      code: 'PAYMENT_NOT_FOUND',
      message: `Payment ${id} was not found`,
    });
    const responsible = responsibleDebtorId(row.unit);
    return {
      ...this.toAdminPaymentItem(row, new Date()),
      charges: billChargeLines(row, new Date(), await withConnectionRetry(() => readPublicHolidays(this.db))),
      sharedDebtors: row.debtors.map((debtor) => ({
        citizenId: debtor.citizenId,
        name: citizenDisplayName(debtor.citizen, { middleName: true }),
        role: debtor.role,
        // «مالك مسؤول» on the unit: offered first as the payer, never the only debtor (D5).
        responsible: debtor.citizenId === responsible,
      })),
    };
  }

  /**
   * Every invoice in the municipality, newest obligation first.
   *
   * The admin counterpart to `listForCitizen`: same OVERDUE derivation, plus
   * who owes it — a clerk taking cash at the counter needs to find the row by
   * the name in front of them.
   */
  /** Returns unique fee titles registered in the municipality. */
  async listDistinctTitles(): Promise<string[]> {
    const [notices, payments] = await withConnectionRetry(() =>
      Promise.all([
        this.db.feeNotice.findMany({
          select: { title: true },
          distinct: ['title'],
          orderBy: { title: 'asc' },
        }),
        this.db.citizenPayment.findMany({
          select: { title: true },
          distinct: ['title'],
          orderBy: { title: 'asc' },
        }),
      ]),
    );

    const set = new Set<string>();
    for (const n of notices) {
      if (n.title?.trim()) set.add(n.title.trim());
    }
    for (const p of payments) {
      if (p.title?.trim()) set.add(p.title.trim());
    }

    return Array.from(set).sort((a, b) => a.localeCompare(b, 'ar'));
  }

  /**
   * The filter vocabularies إدارة الرسوم and سجل العمليات actually need.
   *
   * Both screens built their filter rows out of arrays written into the page —
   * four status tabs, four method tabs — which is the enum restated in a
   * second place rather than the register described. A municipality that has
   * never taken a Whish transfer was still shown a «Whish» tab, and pressing
   * it emptied the table; a status the state machine has not reached yet was
   * offered the same way.
   *
   * Read off the rows instead, so every option on screen is one that can
   * return something.
   *
   * `paymentMethod` is a stored column and answers for itself. `paymentStatus`
   * does not, and assuming it did is what hid «متأخرة» from every municipality
   * in the country: OVERDUE is derived on read — `toAdminPaymentItem` returns
   * it for an UNPAID row past its due date — and **nothing writes it**, so a
   * `groupBy(['paymentStatus'])` can never yield it however many late invoices
   * the register holds. The screen went on rendering rows as متأخرة with no tab
   * to filter them by.
   *
   * So it is asked the way it is derived, with the same predicate
   * `listAllPayments` applies, which is what keeps the offered tab and the
   * filter behind it from drifting apart. UNPAID is asked the same way for the
   * same reason: once «متأخرة» is its own tab, «غير مدفوعة» means the invoices
   * that are not yet late, and a municipality whose every unpaid bill is
   * overdue should not be offered a tab that comes back empty.
   *
   * Sequential rather than `Promise.all`: a pooler with `connection_limit=1`
   * queues a fan-out and hits P2024. The client caches this for the session,
   * so the round trips are paid once.
   */
  async filterOptions(): Promise<{ statuses: string[]; methods: string[]; titles: string[] }> {
    const now = new Date();
    const stored = await withConnectionRetry(() =>
      this.db.citizenPayment.groupBy({
        by: ['paymentStatus'],
        orderBy: { paymentStatus: 'asc' },
      }),
    );
    // Split the stored UNPAID bucket the way the list and the status cell do, by the same rule.
    const overdue = await withConnectionRetry(() =>
      this.db.citizenPayment.count({ where: paymentStatusWhere('OVERDUE', now) }),
    );
    const notYetDue = await withConnectionRetry(() =>
      this.db.citizenPayment.count({ where: paymentStatusWhere('UNPAID', now) }),
    );
    const storedStatuses = stored.map((row) => String(row.paymentStatus));
    const statuses = [
      // Only UNPAID is re-derived from scratch; every other stored value
      // answers for itself.
      ...storedStatuses.filter((status) => status !== 'UNPAID' && status !== 'OVERDUE'),
      ...(notYetDue > 0 ? ['UNPAID'] : []),
      /*
        Unioned rather than overwritten. Nothing in this codebase writes
        OVERDUE and nothing in its history did — but the column accepts the
        value, and this repository does run hand-written data repairs against
        production. If one ever lands there, dropping it here would leave a row
        that no tab can reach, which is the failure this whole change is about.
      */
      ...(overdue > 0 || storedStatuses.includes('OVERDUE') ? ['OVERDUE'] : []),
    ];
    const methods = await withConnectionRetry(() =>
      this.db.citizenPayment.groupBy({
        by: ['paymentMethod'],
        // A row nobody has paid has no method. It is not a fifth method, and
        // listing `null` as one would put an unselectable tab on the screen.
        where: { paymentMethod: { not: null } },
        orderBy: { paymentMethod: 'asc' },
      }),
    );

    return {
      statuses,
      methods: methods
        .map((row) => row.paymentMethod)
        .filter((method): method is NonNullable<typeof method> => method !== null)
        .map(String),
      titles: await this.listDistinctTitles(),
    };
  }

  async listAllPayments(
    filter: {
      status?: string;
      search?: string;
      feeTitle?: string;
      citizenId?: string;
      /** CASH | WHISH_MONEY. */
      method?: string;
      /**
       * Narrows the ledger to rows where money actually moved — or is claimed
       * to have. An invoice nobody has paid is an obligation, not a
       * transaction, and listing it on a transactions screen means most rows
       * have no method, no reference and no date.
       */
      transactionsOnly?: boolean;
      /** Page size. Capped server-side so a client cannot ask for everything. */
      limit?: number;
      offset?: number;
    } = {},
    /** The caller — «مشاهد فقط» searches without the payer's رقم مرجعي (`citizenSearchText`). */
    viewer?: { role: string },
  ) {
    /*
      A pasted invoice id is a lookup, not a search.

      Handled as its own branch because `id` is a `uuid` column: it has no
      `LIKE`, so it cannot take part in the substring matching below, and a
      UUID folded into tokens would match nothing anyway. Whole-value equality
      is also the only sensible reading — nobody types a fragment of one.
    */
    const search = filter.search?.trim();
    const exactId = search && UUID.test(search) ? search.toLowerCase() : undefined;
    const tokens = exactId ? [] : searchTokens(search);
    /*
      «مشاهد فقط» is shown a payer's رقم مرجعي masked, so its search must not
      match on it. Prisma's `where` cannot fold a column, so for that role the
      payer side of each word is resolved first, through the same
      reference-free text the register search uses.
    */
    const payerMatches =
      viewer?.role === 'VIEWER' && tokens.length
        ? await Promise.all(
            tokens.map((token) =>
              withConnectionRetry(() =>
                this.db.$queryRaw<Array<{ id: string }>>`
                  SELECT u.id FROM ${this.S}users u
                   WHERE u.kind = 'CITIZEN'
                     AND ${citizenSearchText(this.S, viewer.role)} LIKE ${likePattern(token)}`,
              ),
            ),
          )
        : null;

    /**
     * The page, and the ceiling on it.
     *
     * A single citizen's drill-down is exempt from the *default* but not from
     * the cap: their whole history has to be reconcilable in one view, while a
     * municipality-wide request for 50,000 invoices is a mistake whatever the
     * caller believes.
     */
    const take = Math.min(Math.max(filter.limit ?? (filter.citizenId ? 500 : 25), 1), 500);
    const skip = Math.max(filter.offset ?? 0, 0);

    /*
      Everything except the status tab.

      Split out because the «بانتظار المراجعة» tile below counts PENDING_REVIEW
      *whatever tab is selected*, and it used to do that by spreading `where`
      and overriding the one `paymentStatus` key. That trick stops working the
      moment a status is more than one key: «متأخرة» is `paymentStatus` **and**
      `dueDate`, so an override would replace the status and leave the date
      behind, and the tile would quietly report "pending review, and not yet
      due" — a smaller number, on a tile whose whole job is to be the count
      nobody has dealt with yet.
    */
    /*
      One citizen's bills: their own and the shared unit bills they owe as a
      debtor (0099). Put around each query's `where` rather than into it, which
      spreads several conditions that carry their own `OR`.
    */
    const scoped = (condition: Prisma.CitizenPaymentWhereInput): Prisma.CitizenPaymentWhereInput =>
      filter.citizenId ? { AND: [billsOwedBy(filter.citizenId), condition] } : condition;
    const whereWithoutStatus = {
      ...(filter.method ? { paymentMethod: filter.method as never } : {}),
      ...(filter.feeTitle
        ? {
            OR: [
              { feeNotice: { title: { equals: filter.feeTitle } } },
              { searchText: { contains: searchTokens(filter.feeTitle)[0] || filter.feeTitle } },
            ],
          }
        : {}),
      // PENDING_REVIEW belongs here despite `paidAmount` still being zero:
      // the citizen has declared a transfer, so there is a claimed
      // transaction with a method and a reference to show — it is simply
      // not confirmed yet.
      ...(filter.transactionsOnly
        ? { OR: [{ paidAmount: { gt: 0 } }, { paymentStatus: 'PENDING_REVIEW' as never }] }
        : {}),
      /*
        Every word of the query, somewhere in the folded text of the invoice or
        its payer.

        What was here could not match a person's name at all. It ORed
        `firstName contains` against `middleName contains` against
        `lastName contains`, so «أحمد نصرالله» asked for a *single column*
        holding both words — and none does. Every two-word search on this
        screen and on إدارة الرسوم returned nothing, which is not a
        near-miss but the most ordinary way anyone looks anyone up.

        `searchText` is a generated column per side of the join (migration
        0018), folded to one alphabet; `searchTokens` folds the query the same
        way. AND across tokens, OR across the two sides: both words have to
        appear, either may appear on either side.

        The payment's `id` is compared whole rather than by substring. It is a
        `uuid` column, which has no `LIKE`, and nobody types a fragment of a
        v4 UUID — it is pasted from a link or a log, entire.
      */
      ...(exactId
        ? { id: exactId }
        : tokens.length
          ? {
              AND: tokens.map((token, index) => ({
                OR: [
                  { searchText: { contains: token } },
                  payerMatches
                    ? { citizenId: { in: payerMatches[index]!.map((row) => row.id) } }
                    : { citizen: { searchText: { contains: token } } },
                ],
              })),
            }
          : {}),
    };

    /*
      One clock for the whole request.

      The tab predicate and the status cell both compare `dueDate` against
      "now", and they have to be the same "now": read twice, they are separated
      by the transaction below, and an invoice due in that gap
      would be filtered as «غير مدفوعة» and then rendered «متأخرة» in its own
      row. It is a narrow window and it is the one this function is judged on,
      because the two numbers a clerk compares are on the same screen.
    */
    const now = new Date();
    const where = { ...whereWithoutStatus, ...paymentStatusWhere(filter.status, now) };

    /**
     * The page, the count and the totals against one snapshot
     * (`readInTenantSnapshot`, audit ARCH-06). At Read Committed each statement
     * read the rows committed when it started, and a payment settled between
     * two of them put the total a row out from the page beside it.
     */
    const [rows, total, collected, byMethod, awaiting] = await withConnectionRetry(() =>
      readInTenantSnapshot(this.tenantContext, async () => [
        await this.db.citizenPayment.findMany({
          where: scoped(where),
          /**
           * A transactions view is a chronology, so it is ordered by when the
           * money moved — newest first — rather than by what is most overdue.
           * `paidAt` sorts nulls last so a part-payment (which never gets one,
           * see below) falls to `updatedAt` instead of to the top.
           *
           * `id` breaks every tie. Without it two rows sharing a timestamp can
           * come back in either order between queries, and a row seen at the
           * foot of page one reappears at the head of page two — the classic
           * unstable-sort duplicate that makes a paginated list untrustworthy.
           */
          orderBy: filter.transactionsOnly
            ? [{ paidAt: { sort: 'desc', nulls: 'last' } }, { updatedAt: 'desc' }, { id: 'asc' }]
            : [{ paymentStatus: 'asc' }, { dueDate: 'asc' }, { id: 'asc' }],
          take,
          skip,
          // The page's bills with their charges (BF-14): a row opens onto them. Only this page's, so a register of
          // thousands reads no more than its page.
          include: { ...this.ADMIN_PAYMENT_INCLUDE, ...BILL_CHARGES_SELECT },
        }),
        await this.db.citizenPayment.count({ where: scoped(where) }),
        /**
         * Aggregates over the *whole filtered set*, not the page.
         *
         * The screen's summary tiles read "إجمالي المحصّل" and "نقداً / Whish /
         * محصّل". Once the rows became one page of many, computing those in the
         * browser would have quietly turned them into "…on this page" — a
         * total that shrinks when the clerk changes the page size, which is the
         * kind of wrong number nobody notices until it is quoted in a meeting.
         */
        await this.db.citizenPayment.aggregate({
          where: scoped({ ...where, paidAmount: { gt: 0 } }),
          _sum: { paidAmount: true },
        }),
        await this.db.citizenPayment.groupBy({
          by: ['paymentMethod'],
          where: scoped({ ...where, paidAmount: { gt: 0 } }),
          _count: { _all: true },
        }),
        await this.db.citizenPayment.count({
          // `whereWithoutStatus`, not `where` — see the note on its declaration.
          where: scoped({ ...whereWithoutStatus, paymentStatus: 'PENDING_REVIEW' }),
        }),
      ] as const),
    );

    // The same `now` the tab predicate used — see the note above `where`.
    const holidays = await withConnectionRetry(() => readPublicHolidays(this.db));
    const items = rows.map((row) => ({ ...this.toAdminPaymentItem(row, now), charges: billChargeLines(row, now, holidays) }));

    const methodCount = (method: string) =>
      byMethod.find((group) => group.paymentMethod === method)?._count._all ?? 0;

    return {
      items,
      total,
      /** Across every row the filters match — never just the page. */
      totals: {
        collected: Number(collected._sum.paidAmount ?? 0),
        cash: methodCount('CASH'),
        whish: methodCount('WHISH_MONEY'),
        collector: methodCount('COLLECTOR'),
        awaiting,
      },
    };
  }

  /**
   * A clerk recording money taken at the counter — in full, or in part.
   *
   * Goes straight to PAID with no PENDING_REVIEW in between, and that is the
   * point: the person confirming it is the person who took the notes. The
   * review step exists to verify a transfer nobody in the building witnessed —
   * applying it to cash in hand would ask a clerk to verify themselves.
   *
   * `amount` is optional and defaults to whatever is still outstanding, so the
   * common case (someone paying the lot) needs no figure typed. Anything less
   * is a partial: `paidAmount` moves, the row stays UNPAID, and the balance
   * carries. Anything *more* is refused rather than quietly recorded as
   * credit — this system has no notion of an overpayment to carry forward, so
   * accepting one would silently lose the difference.
   *
   * A bill carrying a citizen's claim (PENDING_REVIEW) is refused by the ledger
   * (`PAYMENT_CLAIM_UNDER_REVIEW`) until a clerk confirms or rejects the claim:
   * a counter entry would otherwise overwrite it without deciding it.
   */
  async settleInPerson(input: {
    paymentId: string;
    amount?: number;
    // The shared enum's type rather than a hand-written union: this listed two
    // methods and had to be found by the compiler when a third was added.
    method: PaymentMethod;
    /** Required by the schema when `method` is WHISH_MONEY; ignored for cash. */
    whishTransactionRef?: string;
    /** Required by the schema when `method` is COLLECTOR; ignored otherwise. */
    collectedById?: string;
    /** On a shared unit bill (0099), the debtor who paid; the ledger requires and checks it there. */
    paidByCitizenId?: string;
    note?: string;
    /** `YYYY-MM-DD`, not in the future (the schema's rule). Omitted means now. */
    paidOn?: string;
    /** The notes handed over; the credit is worked out from them, here. */
    tendered?: { local: number; foreign: number; foreignCurrency: string; exchangeRate?: number };
    /** Required when the rate differs from the municipality's, or the date is not today. */
    adjustmentReason?: string;
    /** The page's id for this press of the button — a retry returns the first receipt. */
    clientRequestId?: string;
    /** What the screen showed: the credit and the change; the ledger refuses figures that moved (F18). */
    expected?: { credit: number; change: number };
    actor: StaffActor;
  }) {
    /*
      What a collector may record (finance audit B1; the owner's decision of
      2026-10-12). Cash he takes goes into his own custody: method COLLECTOR,
      himself named — never `CASH`, which credits the safe while the notes are in
      his pocket, and never another collector, whose custody would then owe money
      he never held. A citizen who transfers by Whish at the door is recorded as
      WHISH_MONEY, credited to the Whish account where the money actually is; its
      reference then settles one receipt only (`PAYMENT_EXTERNAL_REF_REUSED`).
    */
    if (input.actor.role === 'COLLECTOR') {
      const self = input.actor.id.toLowerCase();
      const ownCollection = input.method === 'COLLECTOR' && input.collectedById?.toLowerCase() === self;
      if (!ownCollection && input.method !== 'WHISH_MONEY') {
        throw new ForbiddenError({
          code: 'COLLECTOR_CANNOT_SELECT_METHOD',
          message: 'A collector records cash as his own collection (method COLLECTOR, himself named), or a Whish transfer.',
        });
      }
    }
    if (input.method === 'COLLECTOR' && input.collectedById) {
      await this.assertLiveCollector(input.collectedById);
    }
    const externalRef = input.method === 'WHISH_MONEY' ? (input.whishTransactionRef ?? null) : null;

    /*
      One transaction (finance audit B8): the bill's row lock, then the settings
      FOR SHARE — the official rate, the two currencies, the counter's tolerance
      and the go-live stamp — then the ledger's own work, which re-locks the bill
      for free. The rate the notes are judged by is the one committed at that
      moment, never a cached copy up to five minutes old, and it is the rate the
      wallet entries are stamped with. A Whish reference is serialised first,
      before any row lock (`lockExternalRef`).
    */
    const { settled, invoice, tender } = await runInTenantTransaction(this.tenantContext, async () => {
      const tx = this.db as Prisma.TransactionClient;
      await this.ledger.lockExternalRef(tx, externalRef);
      const [invoice] = await this.ledger.lockInvoices(tx, [input.paymentId]);
      if (!invoice) {
        throw new NotFoundError({ code: 'PAYMENT_NOT_FOUND', message: `Payment ${input.paymentId} was not found` });
      }
      const config = await this.ledger.settings(tx);

      /*
        «20$ و200,000 ليرة» — the credit is what the notes are worth in the
        invoice's currency, computed here and never taken from the client, which
        could send a total that disagrees with its own parts. Rounded to the
        whole unit for a ليرة invoice, where there are no fractions to pay in,
        and to the cent otherwise. The ledger then refuses it, under its lock,
        if it is more than is owed. With no figure typed, the balance this lock
        holds is what is settled.
      */
      const tender = input.tendered
        ? toTender(
            input.tendered,
            invoice.currency,
            officialRateFor(
              {
                baseCurrency: config.baseCurrency,
                secondaryCurrency: config.secondaryCurrency,
                exchangeRate: config.exchangeRate === null ? null : Number(config.exchangeRate),
              },
              invoice.currency,
              input.tendered.foreignCurrency,
            ),
          )
        : null;
      const received = tender ? creditOf(tender, invoice.currency) : (input.amount ?? invoice.amount - invoice.paidAmount);

      const adjustment = assertCashAdjustment({
        tender,
        paidOn: input.paidOn,
        reason: input.adjustmentReason,
        role: input.actor.role,
        tolerancePercent:
          config.exchangeRateTolerancePercent === null
            ? DEFAULT_EXCHANGE_TOLERANCE_PERCENT
            : Number(config.exchangeRateTolerancePercent),
      });

      /*
        «الباقي» is an exchange: foreign notes in, ليرة out of the safe (finding
        F19 of the 2026-11-14 billing audit). Change worth more, in the foreign
        currency, than the manager's large-exchange threshold — the bar that
        sends a transfer to review — needs a reason, kept on the receipt and
        flagged in the audit row (Abed's decision of 2026-11-15: a reason and a
        flag, no review queue). Judged on the figure the ledger records
        (`counterCredit`). A payment the ledger will refuse, or a retry of one
        already recorded — the bill is settled, so nothing is owed — has no
        change to judge here: `recordIn` answers it, after the replay.
      */
      const largeChange = (() => {
        if (!tender?.foreign || !tender.exchangeRate) return null;
        let changeGiven: number;
        try {
          ({ changeGiven } = counterCredit({
            amount: received,
            tendered: tender,
            outstanding: invoice.amount - invoice.paidAmount,
            currency: invoice.currency,
          }));
        } catch {
          return null;
        }
        const threshold =
          config.largeExchangeThreshold === null
            ? DEFAULT_LARGE_EXCHANGE_THRESHOLD
            : Number(config.largeExchangeThreshold);
        const foreignValue = Math.round((changeGiven / tender.exchangeRate) * 100) / 100;
        return Math.round(foreignValue * 100) > Math.round(threshold * 100)
          ? { foreignValue, threshold, currency: tender.foreignCurrency }
          : null;
      })();
      if (largeChange && !input.adjustmentReason?.trim()) {
        throw new ValidationError({
          code: 'PAYMENT_LARGE_CHANGE_REASON_REQUIRED',
          message: `The change is worth ${largeChange.foreignValue} ${largeChange.currency}, above the large-exchange threshold of ${largeChange.threshold}; give the reason.`,
          params: { threshold: largeChange.threshold, currency: largeChange.currency ?? '' },
          details: { adjustmentReason: '' },
        });
      }
      const reasonKept = adjustment.required || largeChange !== null;

      /*
        After go-live, a payment dated before it credits no wallet (docs/finance.md
        §3.3). That is right for cash already inside the counted opening balance,
        and a silent hole for anything else: cash taken today and dated last week
        would settle the bill and print a receipt, and reach no wallet and no
        custody. A receipt is dated the day the money is taken (decree 5595/1982
        art. 16 and 98), so after go-live only a finance role — someone answerable
        for the opening count — may date one before it, and the audit row says no
        wallet was credited.
      */
      const goLiveAt = input.paidOn ? config.goLiveAt : null;
      const occurredAt = occurredAtFor(input.paidOn, goLiveAt);
      // The ledger's own test, so the refusal and the credit can never disagree.
      const beforeGoLive = goLiveAt !== null && occurredAt !== undefined && !creditsWallets(goLiveAt, occurredAt);
      if (beforeGoLive && !canOverrideCashRules(input.actor.role)) {
        throw new ValidationError({
          code: 'PAYMENT_DATE_BEFORE_GO_LIVE',
          message:
            'A payment dated before the treasury went live reaches no wallet. Record it as today, or ask an accountant.',
          params: { date: municipalToday(goLiveAt!) },
        });
      }

      const settled = await this.ledger.recordIn(tx, {
        paymentId: input.paymentId,
        amount: received,
        method: input.method,
        /**
         * Carried on the transaction rather than only on the invoice. A row can
         * reach here twice — a citizen declares a transfer, it is refused, and
         * the money arrives at the counter in notes — and the ledger keeps both
         * movements with their own method and reference instead of the second
         * overwriting the first.
         */
        externalRef,
        collectedById: input.method === 'COLLECTOR' ? (input.collectedById ?? null) : null,
        paidByCitizenId: input.paidByCitizenId ?? null,
        recordedById: input.actor.id,
        note: input.note,
        tendered: tender,
        occurredAt,
        adjustmentReason: reasonKept ? (input.adjustmentReason ?? null) : null,
        clientRequestId: input.clientRequestId ?? null,
        expected: input.expected ?? null,
        /*
          What a Court of Audit reviewer asks of a cash entry: how much, on which
          receipt, on what day, in which notes, at what rate against the official
          one, and — when either departs from the ordinary — why. Written in the
          ledger's transaction; a retry answered from the first row writes none.
        */
        audit: (movement) => ({
          actorId: input.actor.id,
          actorType: 'STAFF',
          actorRole: input.actor.role,
          action: 'PAYMENT_CONFIRMED',
          entityType: 'Payment',
          entityId: input.paymentId,
          after: {
            citizenId: invoice.citizenId,
            // A shared unit bill (0099) has no citizen; the debtor who paid it is named instead.
            ...(input.paidByCitizenId ? { paidByCitizenId: input.paidByCitizenId } : {}),
            confirmed: true,
            receiptNumber: movement.receiptNumber,
            method: input.method,
            amount: movement.received,
            currency: invoice.currency,
            occurredAt: movement.occurredAt,
            ...(input.paidOn ? { paidOn: input.paidOn, backdatedDays: adjustment.backdatedDays } : {}),
            // Dated before go-live by a finance role: settled, and deliberately in no wallet.
            ...(beforeGoLive ? { treasuryCredited: false } : {}),
            ...(tender
              ? {
                  tenderedLocal: tender.local,
                  tenderedForeign: tender.foreign,
                  tenderedForeignCurrency: tender.foreignCurrency,
                  exchangeRate: tender.exchangeRate,
                  officialExchangeRate: tender.officialExchangeRate,
                  rateOverridden: adjustment.rateOverridden,
                  changeGiven: movement.changeGiven,
                }
              : {}),
            // Change worth more than the large-exchange threshold (F19): flagged, so it can be found.
            ...(largeChange
              ? {
                  largeChange: true,
                  changeForeignValue: largeChange.foreignValue,
                  largeExchangeThreshold: largeChange.threshold,
                }
              : {}),
            ...(reasonKept ? { adjustmentReason: input.adjustmentReason } : {}),
          },
        }),
      });
      return { settled, invoice, tender };
    });

    // For the caches that show this invoice. A replayed retry changed nothing.
    if (!settled.replayed) {
      publish(this.events, EVENTS.PAYMENT_REVIEWED, {
        tenantSlug: this.tenantContext.tenantSlug,
        paymentId: input.paymentId,
        citizenId: invoice.citizenId,
        confirmed: true,
        actorId: input.actor.id,
        actorRole: input.actor.role,
      });
    }

    return {
      paymentStatus: settled.paymentStatus,
      received: settled.received,
      paidAmount: settled.paidAmount,
      remaining: settled.remaining,
      /** The citizen's handle on this movement, and what a reprint looks up. */
      receiptNumber: settled.receiptNumber,
      /** The day the money moved — what the receipt prints, back-dated or not. */
      occurredAt: settled.occurredAt,
      changeGiven: settled.changeGiven,
      exchangeRate: tender?.exchangeRate ?? null,
      officialExchangeRate: tender?.officialExchangeRate ?? null,
      /**
       * A retry answered from the first receipt (the same key): the screen says it
       * was already recorded rather than showing a second, fresh success.
       */
      replayed: settled.replayed,
    };
  }

  /**
   * The collector named on a round payment must be someone who can be holding
   * the cash: staff, still active, not removed, and not view-only. Anyone else
   * would have a custody wallet opened in his name that nobody can hand in.
   */
  private async assertLiveCollector(collectorId: string): Promise<void> {
    // The one rule, shared with the bulk settlement (`live-collector.ts`).
    await assertLiveCollector(this.db, collectorId);
  }

  /** Headline numbers for the admin fee screen. */
  async summary() {
    const key = `fees:summary:${this.tenantContext.tenantSlug}`;
    const cached = await this.cache.get<{
      unpaidTotal: number;
      unpaidCount: number;
      pendingReviewCount: number;
      paidTotal: number;
      paidCount: number;
      penaltyOwedTotal: number;
      penaltyOwedCount: number;
    }>(key);
    if (cached) return cached;

    // Art. 109's penalties still owed, on their own line (BF-44): an OPEN «غرامة تأخير» charge on an unpaid bill,
    // less what its allocations have taken. They are already inside `unpaidTotal` (the nightly job raises the bill's
    // amount), so this is the part of it, never an addition.
    const openPenalties = { kind: 'LATE_PENALTY', status: 'OPEN', bill: { paymentStatus: 'UNPAID' } } as const;
    const [unpaid, pending, collected, settledCount, penalties, penaltiesTaken] = await Promise.all([
      this.db.citizenPayment.aggregate({
        where: { paymentStatus: 'UNPAID' },
        // Both sums, because a part-paid invoice owes its *balance*, not its
        // face value — charging the full amount again would double-count every
        // pound already taken at the counter.
        _sum: { amount: true, paidAmount: true },
        _count: { _all: true },
      }),
      this.db.citizenPayment.count({ where: { paymentStatus: 'PENDING_REVIEW' } }),
      // Deliberately unfiltered: money received on a *partly* settled invoice
      // is still in the municipality's drawer, and a PAID-only sum would leave
      // it out of "collected" entirely.
      this.db.citizenPayment.aggregate({ _sum: { paidAmount: true } }),
      this.db.citizenPayment.count({ where: { paymentStatus: 'PAID' } }),
      this.db.feeCharge.aggregate({ where: openPenalties, _sum: { amount: true }, _count: { _all: true } }),
      this.db.paymentAllocation.aggregate({ where: { charge: openPenalties }, _sum: { amount: true } }),
    ]);

    const result = {
      unpaidTotal:
        Number(unpaid._sum.amount ?? 0) - Number(unpaid._sum.paidAmount ?? 0),
      unpaidCount: unpaid._count._all,
      pendingReviewCount: pending,
      paidTotal: Number(collected._sum.paidAmount ?? 0),
      paidCount: settledCount,
      penaltyOwedTotal: Math.max(Number(penalties._sum.amount ?? 0) - Number(penaltiesTaken._sum.amount ?? 0), 0),
      penaltyOwedCount: penalties._count._all,
    };
    await this.cache.set(key, result, APP_CONFIG.cache.feeSummaryTtlSeconds);
    return result;
  }
}

/**
 * The municipality's own rate for this pair, from الإعدادات: ليرة per one unit
 * of its configured second currency. Null when the bill is not in the base
 * currency, the notes are in another currency, or no rate has been set —
 * every one of which leaves no official figure to take the notes at.
 */
export function officialRateFor(
  settings: { baseCurrency: string; secondaryCurrency: string | null; exchangeRate: number | null } | null,
  invoiceCurrency: string,
  foreignCurrency: string,
): number | null {
  if (!settings || !settings.exchangeRate || settings.exchangeRate <= 0) return null;
  if (settings.baseCurrency !== invoiceCurrency || settings.secondaryCurrency !== foreignCurrency) return null;
  return settings.exchangeRate;
}

/**
 * A cash tender, checked against the invoice it pays. The foreign part must
 * really be foreign: dollars handed against a dollar invoice are the local
 * part, and calling them foreign would apply a rate to a sum that needs none.
 *
 * The rate is the municipality's own unless the request names another; it is
 * kept to four places, and the credit is computed from the kept figure, so
 * the stored row always reproduces its own amount. Exported for its spec.
 */
export function toTender(
  input: { local: number; foreign: number; foreignCurrency: string; exchangeRate?: number },
  invoiceCurrency: string,
  officialRate: number | null,
): Tender {
  const foreign = input.foreign > 0 ? input.foreign : null;
  if (foreign !== null && input.foreignCurrency === invoiceCurrency) {
    throw new ValidationError({
      code: 'PAYMENT_CURRENCY_MISMATCH',
      message: `This invoice is in ${invoiceCurrency}. Enter the amount in the field for that currency.`,
      params: { currency: invoiceCurrency },
      details: {
        foreignCurrency: input.foreignCurrency,
      },
    });
  }
  const rate = foreign !== null ? roundRate(input.exchangeRate ?? officialRate ?? 0) : null;
  if (foreign !== null && !rate) {
    throw new ValidationError({
      code: 'EXCHANGE_RATE_MISSING',
      message: 'No official exchange rate is set. Enter a rate for this payment.',
      details: {
        exchangeRate: '',
      },
    });
  }
  return {
    local: input.local,
    foreign,
    foreignCurrency: foreign !== null ? input.foreignCurrency : null,
    exchangeRate: rate,
    officialExchangeRate: foreign !== null ? officialRate : null,
  };
}

/**
 * The two ways a cash entry departs from the ordinary, and who may make them.
 *
 * - A rate other than the municipality's own (or any rate where none is
 *   set): a finance decision — SUPER_ADMIN or ACCOUNTANT — with a reason. A
 *   collector takes the official rate.
 * - A date before today: any settling role within `BACKDATE_WINDOW_DAYS`,
 *   with a reason; further back is a correction for a finance role.
 *
 * Exported for its spec.
 */
export function assertCashAdjustment(input: {
  tender: Tender | null;
  paidOn: string | undefined;
  reason: string | undefined;
  role: string;
  today?: string;
  /** How far a rate may stray from the official one, in percent (`exchangeRateTolerancePercent`, 0084). */
  tolerancePercent?: number;
}): { required: boolean; rateOverridden: boolean; backdatedDays: number } {
  const today = input.today ?? municipalToday();
  const tender = input.tender;
  const rateOverridden =
    !!tender &&
    tender.foreign !== null &&
    (tender.officialExchangeRate === null || tender.exchangeRate !== roundRate(tender.officialExchangeRate));
  const backdatedDays = input.paidOn && input.paidOn < today ? daysBetween(input.paidOn, today) : 0;
  const finance = canOverrideCashRules(input.role);

  if (rateOverridden && !finance) {
    throw tender?.officialExchangeRate
      ? new ForbiddenError({
          code: 'EXCHANGE_RATE_OVERRIDE_FORBIDDEN',
          message: `The official exchange rate is ${tender.officialExchangeRate}. Only an accountant or a system administrator can change it for one payment.`,
          params: { rate: tender.officialExchangeRate },
        })
      : new ForbiddenError({
          code: 'EXCHANGE_RATE_NOT_SET',
          message: 'No official exchange rate is set. Ask an accountant or a system administrator to set one.',
        });
  }
  /*
    The exchange rule's band at the counter too (finance audit A2). A finance
    role may take a rate other than the official one, with a reason; beyond the
    tolerance (3% unless the manager set another) only the manager may, because
    the rate decides both what the notes settle and the change the safe pays
    out: a rate pushed past the market books more change than leaves the
    drawer. With no official rate there is nothing to measure against, and the
    reason alone stands, as before.
  */
  if (rateOverridden && tender?.officialExchangeRate && tender.exchangeRate !== null) {
    const judged = judgeExchange({
      rate: tender.exchangeRate,
      foreignAmount: tender.foreign ?? 0,
      officialRate: tender.officialExchangeRate,
      tolerancePercent: input.tolerancePercent ?? DEFAULT_EXCHANGE_TOLERANCE_PERCENT,
      largeThreshold: Number.POSITIVE_INFINITY,
    });
    if (judged.beyondTolerance && !(TREASURY_ADMIN_ROLES as readonly string[]).includes(input.role)) {
      throw new ForbiddenError({
        code: 'EXCHANGE_RATE_OVERRIDE_BEYOND_TOLERANCE',
        message: `The rate is ${judged.deviationPercent}% from the official one; beyond ${input.tolerancePercent ?? DEFAULT_EXCHANGE_TOLERANCE_PERCENT}% only the manager may take it.`,
        params: {
          deviation: judged.deviationPercent ?? 0,
          tolerance: input.tolerancePercent ?? DEFAULT_EXCHANGE_TOLERANCE_PERCENT,
        },
      });
    }
  }
  if (backdatedDays > BACKDATE_WINDOW_DAYS && !finance) {
    throw new ForbiddenError({
      code: 'PAYMENT_BACKDATE_FORBIDDEN',
      message: `A payment cannot be dated more than ${BACKDATE_WINDOW_DAYS} days before today. That correction is for an accountant or a system administrator.`,
      params: { days: BACKDATE_WINDOW_DAYS },
    });
  }
  const required = rateOverridden || backdatedDays > 0;
  if (required && !input.reason?.trim()) {
    throw rateOverridden
      ? new ValidationError({
          code: 'PAYMENT_RATE_REASON_REQUIRED',
          message: 'Give the reason for using a rate other than the official one.',
          details: { adjustmentReason: '' },
        })
      : new ValidationError({
          code: 'PAYMENT_BACKDATE_REASON_REQUIRED',
          message: 'Give the reason for recording the payment with an earlier date.',
          details: { adjustmentReason: '' },
        });
  }
  return { required, rateOverridden, backdatedDays };
}

/** What a tender is worth in the invoice's currency — whole ليرة, or cents. Exported for its spec. */
export function creditOf(tender: Tender, invoiceCurrency: string): number {
  const raw = tender.local + (tender.foreign ?? 0) * (tender.exchangeRate ?? 0);
  return invoiceCurrency === 'LBP' ? Math.round(raw) : Math.round(raw * 100) / 100;
}

/**
 * When a payment taken on `paidOn` happened, by the rule a voucher follows too
 * (`documentOccurredAt`): midday of an earlier day, so a back-dated entry lands
 * on its own date in every time zone the reports are read in, but never before
 * the opening entry on the go-live day. Omitted means now — the page leaves it
 * out for a payment taken today, so its real time is kept; sent as today, it is
 * now as well.
 *
 * «Today» is the municipality's, never the server's UTC one: that is a day
 * behind Lebanon between midnight and 3am, and a clerk recording yesterday's
 * cash in that window would have had it moved to now. Exported for its spec.
 */
export function occurredAtFor(
  paidOn: string | undefined,
  goLiveAt: Date | null = null,
  now: Date = new Date(),
): Date | undefined {
  if (!paidOn) return undefined;
  return documentOccurredAt({ day: paidOn, today: municipalToday(now), now, goLiveAt });
}
