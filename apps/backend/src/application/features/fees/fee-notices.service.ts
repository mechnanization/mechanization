import { randomUUID } from 'node:crypto';
import { canSpanLevels, citizenDisplayName, FEE_PREVIEW_PAYERS_EXPORT_MAX, feeNoticeScopeSchema, feeStatesApply, municipalDayStart, municipalToday } from '@mechanization/shared-schemas';
import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '../../../generated/tenant-client';
import { EventEmitter2 } from '@nestjs/event-emitter';
import type {
  CreateFeeNotice,
  FeeBasis,
  FeeBearer,
  FeeMatrixBracket,
  FeeNoticeDuplicate,
  FeeNoticePeriodSummary,
  FeeNoticePreviewInput,
  FeeNoticePreviewResult,
  FeeNoticeScope,
  FeePreviewChargeRow,
  FeePreviewLeftOutPage,
  FeePreviewLeftOutQuery,
  FeePreviewPayerChargesInput,
  FeePreviewPayersExport,
  FeePreviewPayersExportQuery,
  FeePreviewPayersPage,
  FeePreviewPayersQuery,
} from '@mechanization/shared-schemas';
import { TenantContextService } from '../../../infrastructure/context/tenant-context.service';
import { runInTenantTransaction } from '../../../infrastructure/context/tenant-transaction';
import { withConnectionRetry } from '../../../infrastructure/prisma/with-connection-retry';
import { tenantSchemaRef } from '../../../infrastructure/prisma/tenant-schema-ref';
import { allocateDocumentNumbers } from '../../common/document-number';
import { cancelRequestOfCancelledBill } from '../citizen-requests/cancelled-bill';
import { ConflictError, NotFoundError, ValidationError } from '../../common/exceptions';
import { billingDayOfPeriod } from '../buildings/fee-exemption';
import { habitableAgainSince } from '../buildings/habitability';
import { addDaysToDay } from './late-penalty';
import { planCharges, type ChargePlan, type PlannedCharge } from './charge-plan';
import { assessmentOf, billsFromCharges, monthsLeftInPeriod, refusalReason, type PlannedBill } from './charge-bills';
import { sameMonth, sameTarget, unconfirmed } from './duplicate-notice';
import { latePenaltyTermsOf } from './late-penalty-terms';
import {
  leftOutPage,
  payerCharges,
  payersMatching,
  payersPage,
  summariseBreakdowns,
  summariseLeftOut,
  summarisePeople,
  type ZoneRef,
} from './preview-summary';
import { PaymentLedgerService } from './payment-ledger.service';
import { AuditService } from '../audit/audit.service';
import { billCancelRefusal, cancelChargesOfBills } from './bill-lifecycle.service';
import {
  FeesService,
  UnassessableCitizen,
  categoriesOf,
  scopeTargets,
  issueBillingDay,
  periodBeforeCutoff,
  periodKeyFor,
  periodYearOf,
  readableScopeOf,
  scopeOf,
  supplementaryDueDate,
} from './fees.service';
import { parcelNumberKey } from '../../../domain/interfaces/parcel-repository.interface';
import { parcelSpellings, placeKey, placeOf } from './place-targets';
import { isUnitTypeId } from './unit-type-targets';
import { StaffActor } from '../../common/actor';
import { EVENTS, publish } from '../../common/events';

/**
 * The scope a notice is issued with, as stored in `fee_notices.scope`: only
 * what departs from the defaults, so a notice that names none of it stores
 * NULL and reads back exactly as before. One category is `targetCategory`'s;
 * a list goes here. The statuses are stored where they decide something (`feeStatesApply`): not under a FLAT notice to
 * everyone, which has no unit to judge; a FLAT notice aimed at units keeps them (BF-77), so the recurring run reads
 * what the preview and the issue did.
 */
function storedScope(input: {
  basis: FeeBasis;
  targetType?: string;
  targetCategory?: string;
  targetCategories?: readonly string[];
  unitTypeIds?: readonly string[];
  unitIds?: readonly string[];
  zoneIds?: readonly string[];
  propertyNumbers?: readonly string[];
  unitStates?: readonly string[];
  residences?: readonly string[];
  acknowledgedWarnings?: readonly string[];
}): FeeNoticeScope | null {
  const scope = {
    ...(input.targetCategories ? { categories: [...input.targetCategories] } : {}),
    // «نوع الوحدة» by id (BF-24), lower-cased so a retry and a duplicate compare as sets.
    ...(input.unitTypeIds?.length ? { unitTypeIds: input.unitTypeIds.map((id) => id.toLowerCase()) } : {}),
    // The units one person is charged for (BF-25), lower-cased for the same reason.
    ...(input.unitIds?.length ? { unitIds: input.unitIds.map((id) => id.toLowerCase()) } : {}),
    // The place (BF-26): sectors by id, lower-cased, and pasted parcels already folded to Latin digits by the schema.
    ...(input.zoneIds?.length ? { zoneIds: input.zoneIds.map((id) => id.toLowerCase()) } : {}),
    ...(input.propertyNumbers?.length ? { propertyNumbers: input.propertyNumbers.map((number) => parcelNumberKey(number)) } : {}),
    ...(input.unitStates && feeStatesApply(input) ? { unitStates: [...input.unitStates] } : {}),
    ...(input.residences ? { residences: [...input.residences] } : {}),
    ...(input.acknowledgedWarnings?.length ? { acknowledgedWarnings: [...input.acknowledgedWarnings] } : {}),
  };
  return Object.keys(scope).length > 0 ? (feeNoticeScopeSchema.parse(scope) as FeeNoticeScope) : null;
}

/** Two lists holding the same values, in any order; absent equals absent only. */
function sameSet(a: readonly string[] | undefined, b: readonly string[] | undefined): boolean {
  if (!a || !b) return !a && !b;
  return a.length === b.length && a.every((value) => b.includes(value));
}

/**
 * What a period already holds for a notice (BF-12, BF-29): read before the plan,
 * so the preview counts it, and again under the write's lock, so nothing charged
 * in between is charged twice.
 */
export interface ChargedInPeriod {
  /**
   * Unit keys charged for the period: by any notice of the same fee type, a
   * cancelled charge only when it is this notice's own (D6, D14; a cancelled
   * charge of this notice is not raised again by the next night, as D8 kept it);
   * by this notice alone when it has no type.
   */
  units: Set<string>;
  /** People charged a person-level (FLAT) charge for it, by the same rule. */
  people: Set<string>;
  /**
   * People holding a bill of this notice and period raised before charges
   * existed: their bill stands as it was raised, and nothing more is charged to
   * them this period — the rule the run kept before (one bill per person, notice
   * and period). Their bill's units are in `units`. So is the holder of such a
   * bill of another notice of the type that names no unit the census knows
   * (BF-78): which flat it charged cannot be told, and charging twice is the harm.
   */
  legacyPeople: Set<string>;
  /** Units charged by other notices of the same type, by notice: «محتسبة في إشعار آخر من النوع نفسه». */
  elsewhere: Map<string, { title: string; units: Set<string> }>;
}

function nothingCharged(): ChargedInPeriod {
  return { units: new Set(), people: new Set(), legacyPeople: new Set(), elsewhere: new Map() };
}

/** What a notice would charge, read through the charge planner (BF-12): the one reading the preview, the issue and the run share. */
export interface NoticePlan {
  plan: ChargePlan;
  /** The names of everyone the plan read, by id, for the preview's list of payers (BF-33). */
  names: ReadonlyMap<string, string>;
  /** One bill per person whose charges come to more than 0. */
  bills: PlannedBill[];
  unassessable: UnassessableCitizen[];
  conflicts: Array<{
    unitId: string;
    unitCode: string | null;
    propertyNumber: string | null;
    citizenCount: number;
    bracketCodes: string[];
  }>;
  counts: {
    /** Units in scope nobody in the run bears under the payer table (BF-20). Each unit once. */
    exemptedUnits: number;
    /** Held for review: the records disagree, or vacancy relief nobody proved (BF-2A). Each unit once. */
    heldUnits: number;
    /** «غير صالحة للسكن». Each unit once. */
    uninhabitableUnits: number;
    /** «معفاة من الرسوم» (0077). Each unit once. */
    feeExemptUnits: number;
    /** Co-owned units another owner — the responsible one — pays. Each unit once. */
    coOwnerPaidUnits: number;
    /** Units whose حالة الوحدة the notice does not charge (0100). Each unit once. */
    outOfScopeUnits: number;
    outOfScopeByState: Partial<Record<string, number>>;
    /** Under TIERED_AREA, units the table does not price (D11). Each unit once. */
    outsideTableUnits: number;
    /** Already charged for this fee type and period (D6, D14). Each unit once. */
    alreadyChargedUnits: number;
  };
  outsideTable: Array<{ unitType: string | null; unitTypeId: string | null; count: number }>;
}

/** The charges a write keeps, the bill's figure rebuilt from them. */
function rebuilt(bill: PlannedBill, charges: PlannedCharge[], notice: { amount: number; basis: FeeBasis }): PlannedBill {
  if (charges.length === bill.charges.length && charges.every((charge, index) => charge === bill.charges[index])) return bill;
  return {
    ...bill,
    charges,
    amount: charges.reduce((sum, charge) => sum + charge.amount, 0),
    assessment: notice.basis === 'FLAT' ? null : assessmentOf(charges, bill.notes, notice),
  };
}

type ChargeCause = 'BILLABLE_BEFORE_PERIOD' | 'BEGAN_IN_PERIOD';

/** A supplementary charge with its cause and, for an occupancy begun in the period, its months (D7). */
type CausedCharge = PlannedCharge & { cause?: ChargeCause; monthsCharged?: number | null };

/**
 * A fee notice's life: «إشعارات الرسوم» (`listNotices`), «معاينة قبل الإصدار»
 * (`previewNotice`), the issue and the bills it writes (`issue`, `writeBills`,
 * `numberInvoices`), «إيقاف الإشعار» (`setNoticeActive`) and «إلغاء الإشعار»
 * (`noticePeriods`, `cancelNoticeBatch`). Who a notice reaches and what each
 * owes stay with `FeesService` (`resolveTargets`, `assessTargets`), which the
 * citizen's own bills and the correction list read too. Out of `FeesService`
 * (audit GOD-02).
 */
@Injectable()
export class FeeNoticesService {
  private readonly logger = new Logger(FeeNoticesService.name);

  constructor(
    private readonly tenantContext: TenantContextService,
    private readonly events: EventEmitter2,
    private readonly ledger: PaymentLedgerService,
    private readonly auditTrail: AuditService,
    private readonly fees: FeesService,
  ) {}

  private get db() {
    return this.tenantContext.prisma;
  }

  private get S() {
    return tenantSchemaRef(this.tenantContext.schemaName);
  }

  /**
   * One page of «إشعارات الرسوم», newest first, and how many there are (PAG-04).
   * `id` breaks a tie on `createdAt`, so a page boundary cannot show one
   * notice twice and skip another.
   */
  async listNotices(page: { limit: number; offset: number }) {
    const [rows, total] = await withConnectionRetry(() =>
      Promise.all([
        this.db.feeNotice.findMany({
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: page.limit,
          skip: page.offset,
          include: {
            targetCitizen: { select: { firstName: true, lastName: true, residence: true } },
            _count: { select: { payments: true } },
          },
        }),
        this.db.feeNotice.count(),
      ]),
    );

    const items = rows.map((row) => {
      /*
        Read leniently (BF-73): a notice a newer build stored, after a rollback,
        is listed with its filters unknown, not left to fail the page, so the
        manager can still find it and stop it. Nothing here bills by it.
      */
      const read = readableScopeOf(row);
      const scope = read ?? {};
      return {
      id: row.id,
      title: row.title,
      /** Under FLAT the whole invoice; under the other two a rate. Read with `basis`. */
      amount: Number(row.amount),
      basis: row.basis,
      /** Who owes it — see `FEE_BEARER`. Meaningless under FLAT. */
      bearer: row.bearer,
      currency: row.currency,
      frequency: row.frequency,
      targetType: row.targetType,
      targetCategory: row.targetCategory,
      /** «من يشمل الإشعار» (0100): each null when the notice named none — every category, the bearer's statuses, every file. */
      targetCategories: row.targetType === 'ALL_CITIZENS' ? null : scope.categories ?? null,
      /** «نوع الوحدة» by id (BF-24); null when the notice named none. */
      targetUnitTypeIds: row.targetType === 'ALL_CITIZENS' ? null : scope.unitTypeIds ?? null,
      /** The units one person is charged for (BF-25); null when the notice chose none. */
      targetUnitIds: row.targetType === 'INDIVIDUAL_CITIZEN' ? scope.unitIds ?? null : null,
      /** The place (BF-26): sectors and pasted أرقام عقارات; null when the notice named none. */
      targetZoneIds: row.targetType === 'BUILDING_CATEGORY' ? scope.zoneIds ?? null : null,
      targetPropertyNumbers: row.targetType === 'BUILDING_CATEGORY' ? scope.propertyNumbers ?? null : null,
      unitStates: scope.unitStates ?? null,
      residences: scope.residences ?? null,
      /** This build cannot read the notice's stored filters (BF-02); the three above say nothing then. */
      scopeUnreadable: read === null,
      targetCitizenName: row.targetCitizen ? citizenDisplayName(row.targetCitizen, { middleName: false }) : null,
      dueDate: row.dueDate.toISOString(),
      instructions: row.instructions,
      /** How many citizens this notice actually billed. */
      issuedCount: row._count.payments,
      /** Art. 109's late penalty as the billing chose it, fixed at issue (0134, BF-89): its bills carry both. */
      lateFeeApplies: row.lateFeeApplies,
      latePenaltyPercent: Number(row.latePenaltyPercent),
      isActive: row.isActive,
      createdAt: row.createdAt.toISOString(),
      };
    });
    return { items, total };
  }

  /**
   * What a notice would charge, read and planned, with nothing written: the
   * half of `issue` the preview and the recurring run share, so the three cannot
   * disagree (BF-12).
   *
   * Each target's holdings (`chargeHolders`) go through the charge planner
   * (`planCharges`, BF-11): one charge per unit and liable person, co-owners in
   * parts under every basis (D16, which retires the shared unit bill of D5 for
   * new notices), a unit already charged for the fee type and period (`charged`)
   * charged to nobody (D6, D14). The charges are grouped into one bill per
   * person (`billsFromCharges`). The counts are each unit once across the run.
   */
  async planNotice(
    input: {
      amount: number;
      basis: FeeBasis;
      targetCategory?: string;
      targetCategories?: readonly string[];
      /** «نوع الوحدة» by id (BF-24), beside the categories. */
      unitTypeIds?: readonly string[];
      /** The units one person is charged for (BF-25), under a notice to one citizen. */
      unitIds?: readonly string[];
      /** The place (BF-26): sectors read as they stand now, plus pasted أرقام عقارات. */
      zoneIds?: readonly string[];
      propertyNumbers?: readonly string[];
      bearer?: FeeBearer;
      unitStates?: readonly string[];
      matrixBrackets?: readonly FeeMatrixBracket[];
    },
    citizenIds: readonly string[],
    /** The first day of the period billed (`billingDayOfPeriod`): a unit's exemption is judged on it (0104). */
    exemptOn: string,
    /** What the period already holds (`chargedInPeriod`); nothing for a notice not yet issued and typeless. */
    charged: ChargedInPeriod = nothingCharged(),
  ): Promise<NoticePlan> {
    // Each period reads the sectors afresh: one that gained a parcel is billed for it from this period (BF-26).
    const places = await this.fees.resolvePlace(input);
    const { holders, names } = await this.fees.chargeHolders(citizenIds, { ...input, places }, exemptOn);
    const levelFactors = input.basis === 'PER_UNIT' ? await this.fees.levelFactors() : undefined;
    // A unit type by id is a target like a category; the types are read only when a notice names one (`categoriesOf`), or
    // prices by type: a bracket table reads the system type of a unit that has none (per-type brackets).
    const targets = categoriesOf(input);
    const unitTypes =
      targets?.some(isUnitTypeId) || input.basis === 'TIERED_AREA' ? await this.fees.loadUnitTypeTargets() : undefined;
    const plan = planCharges({
      notice: {
        amount: input.amount,
        basis: input.basis,
        bearer: input.bearer,
        unitStates: input.unitStates,
        // The categories and the unit types by id ride in one list: a uuid is never a category value (`categoriesOf`).
        targetCategories: targets,
        unitTypes,
        unitIds: input.unitIds,
        places,
        levelFactors,
        matrixBrackets: input.matrixBrackets,
      },
      // A bill raised before charges stands for its period: its holder is charged nothing more in it.
      holders: holders.filter((holder) => !charged.legacyPeople.has(holder.citizenId)),
      alreadyCharged: charged.units,
      alreadyChargedPeople: charged.people,
    });
    const outsideTable = [...plan.outsideTableByType].sort(
      (a, b) => b.count - a.count || String(a.unitType).localeCompare(String(b.unitType)),
    );
    return {
      plan,
      names,
      bills: billsFromCharges(plan, input),
      unassessable: plan.refusals.map((refusal) => ({
        citizenId: refusal.citizenId,
        name: names.get(refusal.citizenId) ?? '',
        reason: refusalReason(refusal.code, refusal.unit),
        code: refusal.code,
        ...(refusal.unit ? { unit: refusal.unit } : {}),
      })),
      conflicts: plan.conflicts.map((conflict) => ({
        // A unit no census row backs is named by its key: it has no other id.
        unitId: conflict.unitId ?? conflict.unitKey,
        unitCode: conflict.unitCode,
        propertyNumber: conflict.propertyNumber,
        citizenCount: conflict.citizenIds.length,
        bracketCodes: conflict.bracketCodes,
      })),
      counts: {
        exemptedUnits: plan.counts.notBorne,
        heldUnits: plan.counts.underReview,
        uninhabitableUnits: plan.counts.uninhabitable,
        feeExemptUnits: plan.counts.exempt,
        coOwnerPaidUnits: plan.counts.coOwnerPaid,
        outOfScopeUnits: plan.counts.outOfScope,
        outOfScopeByState: plan.outOfScopeByState,
        outsideTableUnits: plan.counts.outsideTable,
        alreadyChargedUnits: plan.counts.alreadyCharged,
      },
      outsideTable,
    };
  }

  /**
   * The unit types a notice names (BF-24): each must exist, or the notice is refused `UNIT_TYPE_NOT_FOUND` rather than aimed at
   * nothing. A switched-off type is accepted: it stays targetable while units still hold it, and an old notice on it keeps
   * running. The ids are compared in lower case, as they are stored.
   */
  /**
   * The pasted أرقام عقارات that no building and no card has (BF-26): told to the clerk in the preview, never refused, since
   * a typo and a parcel nobody has surveyed yet look alike. A card counts while it is current; a building by its parcel;
   * compared in the key form, so a card typed in Arabic digits still counts.
   */
  private async parcelsWithNothing(pasted: readonly string[] | undefined): Promise<string[]> {
    if (!pasted?.length) return [];
    const wanted = placeOf(pasted);
    const spellings = parcelSpellings(wanted);
    const [buildings, cards] = await Promise.all([
      this.db.building.findMany({ where: { parcelNumber: { in: spellings } }, select: { parcelNumber: true }, distinct: ['parcelNumber'] }),
      this.db.propertyEntry.findMany({
        where: { endedAt: null, propertyNumber: { in: spellings } },
        select: { propertyNumber: true },
        distinct: ['propertyNumber'],
      }),
    ]);
    const found = new Set([...buildings.map((row) => placeKey(row.parcelNumber)), ...cards.map((row) => placeKey(row.propertyNumber))]);
    return [...wanted].filter((key) => !found.has(key));
  }

  /**
   * The units a notice to one person names (BF-25): each must be one he holds a current claim on today, or the notice is
   * refused `UNIT_NOT_HELD_BY_CITIZEN` rather than aimed at nothing (or, worse, at a neighbour's flat). Read through
   * `holdingsOf`, the reading the charges are planned from, so «he holds it» means what «he is charged for it» means. Only at
   * the preview and the issue: the nightly run charges what he holds that night, and a unit he sold is simply not charged (D14).
   */
  private async assertUnitsHeld(input: { targetType: string; targetCitizenId?: string; unitIds?: readonly string[] }, exemptOn: string): Promise<void> {
    if (input.targetType !== 'INDIVIDUAL_CITIZEN' || !input.targetCitizenId || !input.unitIds?.length) return;
    const held = await this.fees.unitIdsHeldBy(input.targetCitizenId, exemptOn);
    const missing = input.unitIds.filter((id) => !held.has(id.toLowerCase()));
    if (missing.length > 0) {
      throw new ValidationError({
        code: 'UNIT_NOT_HELD_BY_CITIZEN',
        message: 'A unit the notice names is not held by the citizen it is aimed at.',
        params: { count: missing.length },
        details: { unitIds: missing },
      });
    }
  }

  private async assertUnitTypesExist(client: Prisma.TransactionClient, input: { unitTypeIds?: readonly string[] }): Promise<void> {
    const ids = [...new Set((input.unitTypeIds ?? []).map((id) => id.toLowerCase()))];
    if (ids.length === 0) return;
    const found = await client.unitTypeEntry.findMany({ where: { id: { in: ids } }, select: { id: true } });
    if (found.length !== ids.length) {
      throw new NotFoundError({ code: 'UNIT_TYPE_NOT_FOUND', message: 'A unit type the notice names does not exist.' });
    }
  }

  /**
   * The municipality types a TIERED_AREA table names by id (per-type brackets): each must exist, or the notice is refused
   * `UNIT_TYPE_NOT_FOUND` rather than priced by a bracket nothing can match; and a bracket for more than one level may name
   * only types on a dwelling base, as it may only name dwelling bases (`feeMatrixBracketSchema` cannot know a type's).
   */
  private async assertMatrixTypesValid(
    client: Prisma.TransactionClient,
    input: { basis?: string; matrixBrackets?: readonly FeeMatrixBracket[] },
  ): Promise<void> {
    if (input.basis !== 'TIERED_AREA') return;
    const named = [...new Set((input.matrixBrackets ?? []).flatMap((bracket) => (bracket.unitTypeIds ?? []).map((id) => id.toLowerCase())))];
    if (named.length === 0) return;
    const rows = await client.unitTypeEntry.findMany({ where: { id: { in: named } }, select: { id: true, baseType: true, nameAr: true } });
    if (rows.length !== named.length) {
      throw new NotFoundError({ code: 'UNIT_TYPE_NOT_FOUND', message: 'A unit type the bracket table names does not exist.' });
    }
    const byId = new Map(rows.map((row) => [row.id, row]));
    for (const bracket of input.matrixBrackets ?? []) {
      if (bracket.levels === 1) continue;
      for (const id of bracket.unitTypeIds ?? []) {
        const type = byId.get(id.toLowerCase());
        if (type && !canSpanLevels(type.baseType)) {
          throw new ValidationError({
            code: 'FEE_MATRIX_TYPE_SINGLE_LEVEL',
            message: 'A bracket for more than one level names a unit type that is not a dwelling.',
            params: { name: type.nameAr },
          });
        }
      }
    }
  }

  /**
   * «نوع الرسم» a notice names (BF-29), refused unless it exists, is in use and
   * recurs as the notice does: a type has one frequency (S5), so «once per fee
   * type per period» compares periods of one shape. Null for a notice with none.
   */
  private async feeTypeOf(
    client: Prisma.TransactionClient,
    input: { feeTypeId?: string | null; frequency: string },
  ): Promise<string | null> {
    if (!input.feeTypeId) return null;
    const type = await client.feeType.findUnique({
      where: { id: input.feeTypeId },
      select: { id: true, nameAr: true, frequency: true, isActive: true },
    });
    if (!type) throw new NotFoundError({ code: 'FEE_TYPE_NOT_FOUND', message: 'This fee type does not exist.' });
    if (!type.isActive) {
      throw new ConflictError({
        code: 'FEE_TYPE_INACTIVE',
        message: 'This fee type is switched off; no notice is issued under it.',
        params: { name: type.nameAr },
      });
    }
    if (type.frequency !== input.frequency) {
      throw new ValidationError({
        code: 'FEE_TYPE_FREQUENCY_MISMATCH',
        message: 'A notice recurs as its fee type does.',
        params: { name: type.nameAr, frequency: type.frequency },
      });
    }
    return type.id;
  }

  /**
   * What `periodKey` already holds for a notice (`ChargedInPeriod`): the live
   * charges of its fee type, or of the notice alone when it has none, and the
   * bills of the period raised before charges existed — this notice's, and
   * (BF-78) every other notice's of the type, until BF-15 retires them. `noticeId`
   * null is a notice not yet issued (the preview, and the issue before its row).
   */
  async chargedInPeriod(
    client: Prisma.TransactionClient,
    key: { noticeId: string | null; feeTypeId: string | null; periodKey: string },
  ): Promise<ChargedInPeriod> {
    const charged = nothingCharged();
    if (!key.feeTypeId && !key.noticeId) return charged;
    const which = key.feeTypeId
      ? Prisma.sql`c."feeTypeId" = ${key.feeTypeId}::uuid AND (c."status" <> 'CANCELLED' OR c."feeNoticeId" = ${key.noticeId}::uuid)`
      : Prisma.sql`c."feeTypeId" IS NULL AND c."feeNoticeId" = ${key.noticeId}::uuid`;
    const rows = await client.$queryRaw<
      Array<{ unitKey: string | null; citizenId: string; noticeId: string | null; title: string | null }>
    >`
      SELECT c."unitKey", c."liableCitizenId"::text AS "citizenId", c."feeNoticeId"::text AS "noticeId", n."title"
        FROM ${this.S}fee_charges c
        LEFT JOIN ${this.S}fee_notices n ON n."id" = c."feeNoticeId"
       WHERE c."periodKey" = ${key.periodKey}
         AND c."kind" IN ('PERIODIC', 'SUPPLEMENTARY')
         AND ${which}
    `;
    for (const row of rows) {
      if (row.unitKey === null) {
        charged.people.add(row.citizenId);
        continue;
      }
      charged.units.add(row.unitKey);
      if (row.noticeId && row.noticeId !== key.noticeId) {
        const notice = charged.elsewhere.get(row.noticeId) ?? { title: row.title ?? '', units: new Set<string>() };
        notice.units.add(row.unitKey);
        charged.elsewhere.set(row.noticeId, notice);
      }
    }
    /*
      The bills of the period that carry no charge: raised before 0129.

      This notice's own stand as they were billed (D8's rule, kept): their
      holders are charged nothing more, and a shared unit bill's unit and every
      line's census unit are taken.

      Another notice's of the same type, not cancelled (as a cancelled charge of
      another notice does not count either), are read by what they charged
      (BF-78): a FLAT bill charged its holder; any other, the units its lines
      and a shared unit bill name, shown as «محتسبة في إشعار آخر». A line names
      its census unit only under TIERED_AREA (`unitId`, D8); a bill naming none
      leaves which flat it charged unknown, so its holder is charged nothing
      more of the type this period, as on the notice's own.
    */
    const ofType = key.feeTypeId
      ? Prisma.sql`OR (n."feeTypeId" = ${key.feeTypeId}::uuid AND p."paymentStatus" <> 'CANCELLED')`
      : Prisma.empty;
    const legacy = await client.$queryRaw<
      Array<{ citizenId: string | null; unitId: string | null; noticeId: string; title: string; basis: string; lineUnits: string[] | null }>
    >`
      SELECT p."citizenId"::text AS "citizenId", p."unitId"::text AS "unitId",
             p."feeNoticeId"::text AS "noticeId", n."title", n."basis"::text AS "basis",
             (SELECT array_agg(line ->> 'unitId')
                FROM jsonb_array_elements(
                       CASE WHEN jsonb_typeof(p.assessment -> 'lines') = 'array' THEN p.assessment -> 'lines' ELSE '[]'::jsonb END
                     ) AS line
               WHERE line ->> 'unitId' IS NOT NULL) AS "lineUnits"
        FROM ${this.S}citizen_payments p
        JOIN ${this.S}fee_notices n ON n."id" = p."feeNoticeId"
       WHERE p."periodKey" = ${key.periodKey}
         AND (p."feeNoticeId" = ${key.noticeId}::uuid ${ofType})
         AND NOT EXISTS (SELECT 1 FROM ${this.S}fee_charges c WHERE c."billId" = p."id")
    `;
    for (const row of legacy) {
      const units = [...(row.unitId ? [row.unitId] : []), ...(row.lineUnits ?? [])].map((unitId) => `unit:${unitId}`);
      for (const unitKey of units) charged.units.add(unitKey);
      if (row.noticeId === key.noticeId) {
        if (row.citizenId) charged.legacyPeople.add(row.citizenId);
        continue;
      }
      if (row.basis === 'FLAT') {
        if (row.citizenId) charged.people.add(row.citizenId);
        continue;
      }
      if (units.length === 0) {
        if (row.citizenId) charged.legacyPeople.add(row.citizenId);
        continue;
      }
      const notice = charged.elsewhere.get(row.noticeId) ?? { title: row.title, units: new Set<string>() };
      for (const unitKey of units) notice.units.add(unitKey);
      charged.elsewhere.set(row.noticeId, notice);
    }
    return charged;
  }

  /**
   * No year billed twice (old-debts task 6): a notice whose first period is a year before
   * `system_settings.arrearsCutoffYear` is refused. Those years come in as old debts through
   * an approved batch (docs/old-debts-plan.md), and a notice for one would bill it a second
   * time. While no cutoff is set nothing is refused. An invalid date is the issue's own
   * refusal (`FEE_DUE_DATE_INVALID`), not this one.
   */
  private async assertPeriodNotBeforeCutoff(db: Prisma.TransactionClient, frequency: string, dueDate: Date): Promise<void> {
    if (Number.isNaN(dueDate.getTime())) return;
    const cutoffYear = (await db.systemSettings.findFirst({ select: { arrearsCutoffYear: true } }))?.arrearsCutoffYear ?? null;
    const periodKey = periodKeyFor(frequency, dueDate);
    if (periodBeforeCutoff(periodKey, dueDate, cutoffYear)) {
      throw new ValidationError({
        code: 'FEE_PERIOD_BEFORE_ARREARS_CUTOFF',
        message: 'This notice would bill a year that old debts cover; enter it as old debts instead',
        params: { year: periodYearOf(periodKey, dueDate), cutoffYear: cutoffYear! },
      });
    }
  }

  /**
   * The read every preview shares (BF-12, BF-33): the notice's period judged as the issue judges it, its fee type,
   * the people its filters reach, what the period already holds, and the plan over all of it — written nowhere. The
   * figures, the list of payers and one payer's charges all start here, so none can differ from the issue's.
   */
  private async readPreview(input: FeeNoticePreviewInput) {
    const dueDate = new Date(input.dueDate);
    // Refused here as the issue refuses it, so the clerk learns at the preview, not at the press.
    await this.assertPeriodNotBeforeCutoff(this.db as Prisma.TransactionClient, input.frequency, dueDate);
    const feeTypeId = await this.feeTypeOf(this.db as Prisma.TransactionClient, input);
    // The penalty asked for on a type that switches it off is refused at the preview, as at the issue (0134).
    await latePenaltyTermsOf(this.db as Prisma.TransactionClient, input, feeTypeId);
    await this.assertUnitTypesExist(this.db as Prisma.TransactionClient, input);
    await this.assertMatrixTypesValid(this.db as Prisma.TransactionClient, input);
    await this.assertUnitsHeld(input, issueBillingDay(input.frequency, input.dueDate));
    const citizenIds = await this.fees.resolveTargets(input);
    const charged =
      feeTypeId && !Number.isNaN(dueDate.getTime())
        ? await this.chargedInPeriod(this.db as Prisma.TransactionClient, {
            noticeId: null,
            feeTypeId,
            periodKey: periodKeyFor(input.frequency, dueDate),
          })
        : nothingCharged();
    // Judged on the day the issue would judge it, so the preview and the issue agree (0104).
    const notice = await this.planNotice(input, citizenIds, issueBillingDay(input.frequency, input.dueDate), charged);
    return { citizenIds, charged, notice };
  }

  /** Each رقم العقار's zone, read once: a parcel is in at most one zone (the service enforces it). */
  private async zonesByParcel(): Promise<Map<string, ZoneRef>> {
    const zones = await this.db.zone.findMany({ select: { code: true, name: true, parcelNumbers: true } });
    return new Map(zones.flatMap((zone) => zone.parcelNumbers.map((parcel): [string, ZoneRef] => [parcel, { code: zone.code, name: zone.name }])));
  }

  /** The units the notice leaves out under one reason, a page of them (BF-33): «ما لا يُحتسب», each unit once. */
  async previewLeftOut(input: FeePreviewLeftOutQuery): Promise<FeePreviewLeftOutPage> {
    const { notice } = await this.readPreview(input.notice);
    return leftOutPage(notice.plan, { reason: input.reason, search: input.search, limit: input.limit, offset: input.offset });
  }

  /**
   * The people the notice would bill, a page of them and searchable by name (BF-33): the preview's list of payers.
   * The plan is read again for each page, never kept between calls: nothing about a preview is stored, and the
   * answer is always the register as it is now.
   */
  async previewPayers(input: FeePreviewPayersQuery): Promise<FeePreviewPayersPage> {
    const { notice } = await this.readPreview(input.notice);
    return payersPage(notice.bills, notice.names, { search: input.search, limit: input.limit, offset: input.offset });
  }

  /**
   * Every person the previewed notice would bill, in one answer (BF-33a): the page's rows in the page's order, for the review's
   * «تصدير CSV». The preview is read once, where a hundred-row page read it again each time. At most
   * `FEE_PREVIEW_PAYERS_EXPORT_MAX` people; more is refused, never cut, so a file is whole or not made.
   */
  async previewPayersExport(input: FeePreviewPayersExportQuery): Promise<FeePreviewPayersExport> {
    const { notice } = await this.readPreview(input.notice);
    const items = payersMatching(notice.bills, notice.names, input.search);
    if (items.length > FEE_PREVIEW_PAYERS_EXPORT_MAX) {
      throw new ValidationError({
        code: 'FEE_PREVIEW_EXPORT_TOO_LARGE',
        message: 'The export would hold more people than one file may; narrow the notice or the search.',
        params: { total: items.length, max: FEE_PREVIEW_PAYERS_EXPORT_MAX },
      });
    }
    return { items, total: items.length };
  }

  /** One person's charges unit by unit: code, رقم العقار, type, area or bracket, part, amount, and why (BF-33). */
  async previewPayerCharges(input: FeePreviewPayerChargesInput, citizenId: string): Promise<FeePreviewChargeRow[]> {
    const { notice } = await this.readPreview(input.notice);
    return payerCharges(notice.bills, citizenId);
  }

  /**
   * «معاينة قبل الإصدار»: what issuing this notice now would bill, without
   * billing anyone (Phase 4 of docs/fees-system-rearchitecture-specification.md).
   *
   * Reads the targets and the register exactly as `issue` does (`planNotice`)
   * and writes nothing: no notice, no bill, no audit row, no event. The answer
   * is the revenue, the bills, each bracket's units and subtotal, what is not
   * charged and why — the units another notice of the same fee type already
   * charged this period among them (BF-29) — the citizens who cannot be
   * assessed, and the units whose holders' records disagree. A notice that
   * targets nobody previews as zeros rather than refusing: telling the clerk so
   * is the preview's job.
   */
  async previewNotice(input: FeeNoticePreviewInput): Promise<FeeNoticePreviewResult> {
    const { charged, citizenIds, notice } = await this.readPreview(input);
    /*
      Who the residence filter left out (0100): the files the same notice would
      reach with every kind ticked, less the ones it reaches. One more read of
      the targets, and only when a kind was left out.
    */
    const residenceLeftOut =
      input.residences && input.targetType !== 'INDIVIDUAL_CITIZEN'
        ? (await this.fees.resolveTargets({ ...input, residences: undefined })).length - citizenIds.length
        : 0;

    const brackets = new Map(
      (input.basis === 'TIERED_AREA' ? input.matrixBrackets ?? [] : []).map((row) => [
        row.code,
        { code: row.code, label: row.labelAr, unitCount: 0, subtotal: 0 },
      ]),
    );
    // Each unit once in its bracket, its parts summed: a co-owned flat is one unit (D16).
    const counted = new Set<string>();
    for (const bill of notice.bills) {
      for (const charge of bill.charges) {
        const row = charge.line?.bracketCode === undefined ? undefined : brackets.get(charge.line.bracketCode);
        if (!row) continue;
        row.subtotal += charge.amount;
        const key = charge.unitKey ?? `${bill.citizenId}:${row.code}`;
        if (counted.has(key)) continue;
        counted.add(key);
        row.unitCount += 1;
      }
    }

    const keptOff = new Set(notice.plan.alreadyChargedKeys);
    const chargedElsewhere = [...charged.elsewhere]
      .map(([noticeId, other]) => ({
        noticeId,
        title: other.title,
        unitCount: [...other.units].filter((key) => keptOff.has(key)).length,
      }))
      .filter((other) => other.unitCount > 0)
      .sort((a, b) => b.unitCount - a.unitCount || a.title.localeCompare(b.title));

    return {
      targetedCitizens: citizenIds.length,
      billedCitizens: notice.bills.length,
      // D16: a new notice raises no shared unit bill; co-owners are charged their parts.
      sharedBills: 0,
      // Each unit once: a co-owned unit is several charges and one unit. Null under FLAT, which charges a person.
      chargedUnits:
        input.basis === 'FLAT'
          ? null
          : new Set(notice.bills.flatMap((bill) => bill.charges.flatMap((charge) => (charge.unitKey ? [charge.unitKey] : [])))).size,
      expectedRevenue: notice.bills.reduce((sum, bill) => sum + bill.amount, 0),
      // Every notice is issued in pounds: the notice form has no currency (`createFeeNoticeSchema`).
      currency: 'LBP',
      brackets: [...brackets.values()],
      notCharged: {
        // `exemptedUnits` in the issue's own answer: the units nobody in the run bears, not «معفاة».
        excludedUnits: notice.counts.exemptedUnits,
        heldUnits: notice.counts.heldUnits,
        uninhabitableUnits: notice.counts.uninhabitableUnits,
        feeExemptUnits: notice.counts.feeExemptUnits,
        coOwnerPaidUnits: notice.counts.coOwnerPaidUnits,
        outOfScopeUnits: notice.counts.outOfScopeUnits,
        outOfScopeByState: notice.counts.outOfScopeByState as FeeNoticePreviewResult['notCharged']['outOfScopeByState'],
        residenceLeftOut: Math.max(0, residenceLeftOut),
        parcelsWithNothing: await this.parcelsWithNothing(input.propertyNumbers),
        outsideTableUnits: notice.counts.outsideTableUnits,
        alreadyChargedUnits: notice.counts.alreadyChargedUnits,
      },
      chargedElsewhere,
      outsideTable: notice.outsideTable,
      unassessable: notice.unassessable,
      // From the plan the issue writes, so the figures cannot differ from what is raised (BF-33).
      people: summarisePeople(citizenIds, notice.bills, notice.plan),
      breakdowns: summariseBreakdowns(notice.bills, await this.zonesByParcel()),
      leftOut: summariseLeftOut(notice.plan),
      duplicates: await this.duplicateNotices(this.db as Prisma.TransactionClient, input),
      conflicts: notice.conflicts,
    };
  }

  /**
   * Writes the rule and bills everyone it applies to, in one transaction.
   *
   * Not two steps: a notice that exists but billed nobody looks identical to
   * one that billed everybody, and a clerk would have no way to tell which
   * happened before re-running it and double-charging the municipality's
   * residents.
   */
  async issue(request: CreateFeeNotice, actor: StaffActor) {
    /*
      A category belongs to a notice aimed at one (decision D13, 2026-10-26).
      The route's schema refuses it on any other target; a caller inside the
      server skips the schema, so it is dropped here too, before anything reads
      it — the assessment filters every unit by it.
    */
    const input: CreateFeeNotice =
      request.targetType === 'BUILDING_CATEGORY' || request.targetType === 'INDIVIDUAL_CITIZEN'
        ? request
        : { ...request, targetCategory: undefined };

    /*
      A notice is issued once per press of «إصدار» (finance audit B3). A retry
      after a lost answer — or a double press past the wizard's lock — carries
      the same key and is answered with the first notice; before this it created
      a second notice and billed everyone it targets a second time, since a
      bill's uniqueness is (citizen, notice, period). Asked here, before the
      assessment, and again under the key's advisory lock inside the write.
      The route's schema requires the key; a caller inside the server that
      sends none (a script, a spec) issues as before, unguarded.
    */
    const earlier = input.clientRequestId
      ? await this.replayNotice(this.db as Prisma.TransactionClient, input)
      : null;
    if (earlier) return earlier;

    // Before the assessment, so a duplicate is refused without reading the register; asked again under the issue lock.
    await this.refuseUnconfirmedDuplicates(this.db as Prisma.TransactionClient, input);

    // «نوع الرسم» (BF-29): one that exists, is in use and recurs as the notice does.
    const feeTypeId = await this.feeTypeOf(this.db as Prisma.TransactionClient, input);
    // Art. 109 on its bills (0134): the clerk's choice, else the type's switch; the clerk's rate, else the setting.
    const latePenalty = await latePenaltyTermsOf(this.db as Prisma.TransactionClient, input, feeTypeId);
    await this.assertUnitTypesExist(this.db as Prisma.TransactionClient, input);
    await this.assertMatrixTypesValid(this.db as Prisma.TransactionClient, input);
    await this.assertUnitsHeld(input, issueBillingDay(input.frequency, input.dueDate));

    const citizenIds = await this.fees.resolveTargets(input);

    if (citizenIds.length === 0) {
      throw new ConflictError({
        code: 'FEE_NO_MATCHING_CITIZENS',
        message: 'No citizens match this category, so no notice will be issued.',
      });
    }

    const dueDate = new Date(input.dueDate);
    if (Number.isNaN(dueDate.getTime())) {
      throw new ConflictError({
        code: 'FEE_DUE_DATE_INVALID',
        message: 'The due date is not valid.',
      });
    }

    await this.assertPeriodNotBeforeCutoff(this.db as Prisma.TransactionClient, input.frequency, dueDate);

    // The first period is the one the chosen due date falls in; the recurring job takes over from the next one.
    const periodKey = periodKeyFor(input.frequency, dueDate);
    // The same reading the preview makes (`planNotice`): what the preview showed is what this bills.
    const { bills, conflicts, unassessable, counts } = await this.planNotice(
      input,
      citizenIds,
      issueBillingDay(input.frequency, input.dueDate),
      feeTypeId
        ? await this.chargedInPeriod(this.db as Prisma.TransactionClient, { noticeId: null, feeTypeId, periodKey })
        : nothingCharged(),
    );
    const {
      heldUnits,
      uninhabitableUnits,
      feeExemptUnits,
      coOwnerPaidUnits,
      outOfScopeUnits,
      outsideTableUnits,
      alreadyChargedUnits,
    } = counts;
    /*
      What the issue has always called «exempted»: the units this notice let
      off for their state or their payer — شاغرة, قيد الإنجاز, let to a tenant
      billed on their own card. Since 0100 the first two are counted as out of
      the notice's scope; the answer and the refusal keep the one figure.
    */
    const exemptedUnits = counts.exemptedUnits + outOfScopeUnits;
    /** Why nothing would be charged, every reason that applies (see below). */
    const nothingToCharge = () => {
      /*
        Three ways to bill nobody, and telling them apart is the whole value of
        the message. "Nobody matched" sends a clerk to check the target
        category; "needs a survey" sends them to the field; "everything is
        exempt" tells them the exemption they just switched on covers every unit
        the notice was aimed at — which is usually a mis-set toggle, and would
        otherwise read as a fee that targets nobody.

        Every reason that applies, not the first one: a notice that held three
        flats and exempted five was reported as "everything held", and the
        clerk went looking for the wrong thing. A flat «مالك مسؤول» pays for is
        a reason too, and so is a unit whose holders' records disagree, a unit
        the table does not price (D11), and a unit another notice of the same
        fee type already charged this period (BF-29).
      */
      if (
        heldUnits +
          uninhabitableUnits +
          exemptedUnits +
          feeExemptUnits +
          coOwnerPaidUnits +
          outsideTableUnits +
          alreadyChargedUnits +
          unassessable.length +
          conflicts.length ===
        0
      ) {
        return new ConflictError({
          code: 'FEE_NO_MATCHING_CITIZENS',
          message: 'No citizen matches this notice, so nothing was issued',
        });
      }
      return new ConflictError({
        code: 'FEE_NOTHING_TO_CHARGE',
        message:
          'Every unit this notice targets is held, exempted, paid by another co-owner, already charged or unassessable, so nothing was issued',
        params: {
          held: heldUnits,
          uninhabitable: uninhabitableUnits,
          exempted: exemptedUnits,
          feeExempt: feeExemptUnits,
          coOwnerPaid: coOwnerPaidUnits,
          outsideTable: outsideTableUnits,
          alreadyCharged: alreadyChargedUnits,
          unassessable: unassessable.length,
        },
      });
    };

    if (bills.length === 0) throw nothingToCharge();

    /*
      `runInTenantTransaction` (audit ARCH-01), so a service or a listener
      called inside writes through this transaction too, and its limits
      (15 s / 60 s) rather than Prisma's 5 s default: a town-wide notice writes
      and numbers tens of thousands of bills in here, and past five seconds
      Prisma closes the transaction under the insert.
    */
    /** The duplicates found under the issue lock that the clerk confirmed, for the audit row. */
    let duplicatesConfirmed: string[] = [];
    const result = await runInTenantTransaction(this.tenantContext, async () => {
      const tx = this.db as Prisma.TransactionClient;
      /*
        Serialised before anything is written; the key names the schema, so two
        municipalities never wait on each other. Lower-cased: the column is a
        UUID and compares without case, so the lock key must too.
      */
      if (input.clientRequestId) {
        const lockKey = `${this.tenantContext.schemaName}:fee-notice:${input.clientRequestId.toLowerCase()}`;
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`;
        const raced = await this.replayNotice(tx, input);
        if (raced) {
          return { noticeId: raced.noticeId, issued: raced.issued, charges: 0, units: 0, replayed: true as const };
        }
      }

      /*
        Two issuers with two keys (finding F11): each passed the check above
        before either had written, and each would bill the town. One lock per
        municipality for every issue, taken after the key's, so the second
        waits for the first to commit its notice and its bills and then finds
        them. Issuing is rare; a notice waiting on another is the point.
      */
      const issueLock = `${this.tenantContext.schemaName}:fee-notice-issue`;
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${issueLock}))`;
      duplicatesConfirmed = await this.refuseUnconfirmedDuplicates(tx, input);

      const notice = await tx.feeNotice.create({
        data: {
          title: input.title,
          amount: input.amount,
          basis: input.basis as never,
          bearer: input.bearer as never,
          frequency: input.frequency as never,
          targetType: input.targetType as never,
          targetCategory: input.targetCategory ?? null,
          targetCitizenId: input.targetCitizenId ?? null,
          feeTypeId,
          // «من يشمل الإشعار» (0100): only what departs from the defaults; NULL when nothing does.
          scope: (storedScope(input) ?? Prisma.DbNull) as never,
          dueDate,
          instructions: input.instructions ?? null,
          issuedById: actor.id,
          clientRequestId: input.clientRequestId ?? null,
          ...latePenalty,
          // The bracket table, under TIERED_AREA only (CHECK fee_notices_matrix_brackets_basis).
          ...(input.basis === 'TIERED_AREA' ? { matrixBrackets: input.matrixBrackets as never } : {}),
        },
        select: { id: true },
      });

      const written = await this.writeCharges(tx, {
        notice: { id: notice.id, feeTypeId, title: input.title, amount: input.amount, basis: input.basis, ...latePenalty },
        dueDate,
        periodKey,
        // Who raised them (0091, finance audit B4).
        issuedById: actor.id,
        kind: 'PERIODIC',
        bills,
      });
      // Everything charged by another issue or run while this one was planned: no notice of nothing.
      if (written.bills === 0) throw nothingToCharge();

      return {
        noticeId: notice.id,
        issued: written.bills,
        charges: written.charges,
        units: written.units,
        replayed: false as const,
      };
    });

    // A press that raced the first one and lost: answered from it, and nothing more is written or emitted.
    if (result.replayed) return this.replayedNoticeResult(result.noticeId, result.issued);

    this.logger.log(
      `Fee "${input.title}" issued to ${result.issued} citizen(s) in ${this.tenantContext.tenantSlug}`,
    );

    if (unassessable.length > 0) {
      // Citizens by id, never by name: a log line leaves the database (docs/security.md, logging).
      this.logger.warn(
        `Fee "${input.title}": ${unassessable.length} citizen(s) could not be assessed — ${unassessable
          .map((entry) => `${entry.citizenId} (${entry.reason})`)
          .join('; ')}`,
      );
    }

    /*
      How much of the town this notice let off, in one number.

      An exemption nobody counted is the same shape of problem as an unbilled
      unsurveyed building: revenue that is absent by design, and indisputable
      afterwards only if somebody wrote down how much of it there was. A clerk
      who exempts empty units and sees «٣١٤ وحدة معفاة» has been told something
      they can take to the council; one who sees only the invoice count has not.
    */
    if (exemptedUnits > 0) {
      this.logger.log(
        `Fee "${input.title}": ${exemptedUnits} unit(s) not charged for their state or their payer (${outOfScopeUnits} outside the notice's unit states)`,
      );
    }

    publish(this.events, EVENTS.FEE_ISSUED, {
      tenantSlug: this.tenantContext.tenantSlug,
      noticeId: result.noticeId,
      title: input.title,
      amount: input.amount,
      basis: input.basis,
      targetType: input.targetType,
      // What the clerk chose and confirmed, for the audit row (0100); null when the notice named no scope.
      scope: storedScope(input),
      duplicatesConfirmed,
      issuedCount: result.issued,
      // From the charges written (BF-12): the units charged and the charges, a co-owner's part one charge.
      chargeCount: result.charges,
      chargedUnitCount: result.units,
      feeTypeId,
      ...latePenalty,
      unassessableCount: unassessable.length,
      exemptedUnitCount: exemptedUnits,
      heldUnitCount: heldUnits,
      uninhabitableUnitCount: uninhabitableUnits,
      feeExemptUnitCount: feeExemptUnits,
      coOwnerPaidUnitCount: coOwnerPaidUnits,
      alreadyChargedUnitCount: alreadyChargedUnits,
      actorId: actor.id,
      actorRole: actor.role,
    });

    /*
      The skipped are returned, not just logged.

      A clerk who issues «رسم المحلات» to two hundred citizens and is told only
      that two hundred invoices were raised has no way to know that eleven
      buildings went unbilled because nobody has been inside them. Naming them
      turns an invisible shortfall into a list someone can work through — which
      is the entire argument for refusing to guess at the number in the first
      place.
    */
    if (heldUnits > 0) {
      this.logger.log(
        `Fee "${input.title}": ${heldUnits} unit(s) held under review (تعارض في حالة الوحدة)`,
      );
    }
    if (uninhabitableUnits > 0) {
      this.logger.log(
        `Fee "${input.title}": ${uninhabitableUnits} unit(s) not charged as uninhabitable (غير صالحة للسكن)`,
      );
    }
    if (feeExemptUnits > 0) {
      this.logger.log(`Fee "${input.title}": ${feeExemptUnits} unit(s) exempt from fees (معفاة من الرسوم)`);
    }

    if (coOwnerPaidUnits > 0) {
      this.logger.log(
        `Fee "${input.title}": ${coOwnerPaidUnits} co-owned unit(s) paid by their responsible owner (مالك مسؤول)`,
      );
    }

    if (outsideTableUnits > 0) {
      this.logger.log(`Fee "${input.title}": ${outsideTableUnits} unit(s) outside the bracket table, not charged`);
    }

    if (alreadyChargedUnits > 0) {
      this.logger.log(
        `Fee "${input.title}": ${alreadyChargedUnits} unit(s) already charged this period by another notice of the same fee type`,
      );
    }

    if (conflicts.length > 0) {
      // By unit, never by citizen name (docs/security.md, logging).
      this.logger.warn(
        `Fee "${input.title}": ${conflicts.length} unit(s) not charged — their holders' records disagree (${conflicts
          .map((conflict) => conflict.unitId)
          .join(', ')})`,
      );
    }

    return {
      noticeId: result.noticeId,
      /** Every bill raised: one per person charged. */
      issued: result.issued,
      /** No new notice raises a shared unit bill (D16): co-owners are charged their parts. */
      sharedBills: 0,
      replayed: false,
      unassessable,
      exemptedUnits,
      heldUnits,
      uninhabitableUnits,
      feeExemptUnits,
      coOwnerPaidUnits,
      /** Units the bracket table does not price (D11): not charged, counted. */
      outsideTableUnits,
      /** Units another notice of the same fee type already charged this period (BF-29). */
      alreadyChargedUnits,
      /** Units charged to nobody because their holders' records disagree (`planCharges`). */
      sharedUnitConflicts: conflicts,
    };
  }

  /**
   * Writes one period's charges for a notice, grouped into one bill per person
   * (BF-12; docs/billing-charges-plan.md §2), and numbers the bills — in the
   * caller's transaction.
   *
   * **Once per unit, fee type and period (D6, D14).** One advisory lock per fee
   * type (or typeless notice) and period, then what the period holds is read
   * again (`chargedInPeriod`) and every planned charge it already holds is
   * dropped: two runs racing, or an issue racing a run, cannot both charge a
   * unit, and a unit already charged to anyone is charged to nobody new. One
   * lock for the period rather than one per unit: a town-wide notice would hold
   * tens of thousands of advisory locks, past Postgres's shared lock table. The
   * unique keys of 0129 refuse what slips past.
   *
   * **The targets again, under the lock (finding 20).** A file archived or
   * merged since the plan was read is not billed.
   *
   * **A later bill of the period** gets the next `billSequence` (0129): a
   * supplementary charge goes on a bill of its own, the period's first bill
   * untouched. A `SUPPLEMENTARY` charge carries its cause (`supplementaryCauses`),
   * and its bill the period's grace counted from the day it is raised
   * (`supplementaryDueDate`, BF-76), never the period's due date already past.
   */
  async writeCharges(
    tx: Prisma.TransactionClient,
    args: {
      notice: {
        id: string;
        feeTypeId: string | null;
        title: string;
        amount: number;
        basis: FeeBasis;
        /** Art. 109 as the notice fixed it at issue (0134), copied onto every bill written here. */
        lateFeeApplies: boolean;
        latePenaltyPercent: number;
      };
      dueDate: Date;
      periodKey: string;
      /** The notice's issuer, the staff member who started a recurring run, or nobody for the scheduled run. */
      issuedById: string | null;
      /** Default for the batch; a recurring bill with a mid-period start also becomes supplementary. */
      kind: 'PERIODIC' | 'SUPPLEMENTARY';
      bills: readonly PlannedBill[];
      /** Supplied by the recurring run to price mid-period starts and date supplementary bills. */
      today?: string;
    },
  ): Promise<{ bills: number; charges: number; units: number }> {
    const { notice, periodKey } = args;
    const lockKey = `${this.tenantContext.schemaName}:charge-period:${notice.feeTypeId ?? `notice:${notice.id}`}:${periodKey}`;
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`;
    const charged = await this.chargedInPeriod(tx, { noticeId: notice.id, feeTypeId: notice.feeTypeId, periodKey });

    const liable = [...new Set(args.bills.map((bill) => bill.citizenId))];
    /*
      The people billed, read **and held** until this transaction ends. An archive (`setActive`) and a «دمج ملفين»
      both write the person's row, and each needs the row lock this read takes (`FOR SHARE`: it conflicts with the
      archive's update and the merge's `FOR UPDATE`), so neither can commit between "this file is open" and the
      bill inserted for it: a plain read here let a merge move the file's bills, archive it, and then see a new bill
      land on the absorbed file. A file closed before this read is not returned. The rows are taken in id order,
      as the merge takes the two it locks, so the two never wait on each other's second row. The merge in turn
      takes the notices it rewrites before these rows (`CitizenMergeService.merge`), the order of a run, which holds its
      notice's row before it reaches here.
    */
    const open = new Set(
      liable.length === 0
        ? []
        : (
            await tx.$queryRaw<Array<{ id: string }>>`
              SELECT "id"::text AS "id" FROM ${this.S}users
               WHERE "id" = ANY(${liable}::uuid[]) AND "kind" = 'CITIZEN' AND "isActive"
               ORDER BY "id" FOR SHARE
            `
          ).map((row) => row.id),
    );

    const kept: PlannedBill[] = [];
    for (const bill of args.bills) {
      if (!open.has(bill.citizenId) || charged.legacyPeople.has(bill.citizenId)) continue;
      const charges = bill.charges.filter((charge) => {
        if (charge.unitKey?.startsWith('holder:')) {
          // A unit read with no id at all cannot be charged once (S6); `holdingsOf` reads every id.
          throw new Error(`writeCharges: a charge keyed to its holder reached the writer (notice ${notice.id})`);
        }
        return charge.unitKey === null ? !charged.people.has(charge.liableCitizenId) : !charged.units.has(charge.unitKey);
      });
      const next = rebuilt(bill, charges, notice);
      if (next.amount > 0) kept.push(next);
    }

    if (kept.length === 0) return { bills: 0, charges: 0, units: 0 };

    const today = args.today ?? municipalToday();
    const causes = args.today !== undefined || args.kind === 'SUPPLEMENTARY'
      ? await this.supplementaryCauses(tx, kept, periodKey, today)
      : null;
    const rows = kept.flatMap((original) => {
      // A late start follows the unit's history even on the first successful run. Keep one bill
      // per person per write and give all its lines the same due date when any line is prorated.
      const supplementary = args.kind === 'SUPPLEMENTARY' ||
        original.charges.some((charge) => causes?.get(charge)?.cause === 'BEGAN_IN_PERIOD');
      const kind = supplementary ? 'SUPPLEMENTARY' as const : 'PERIODIC' as const;
      const bill = supplementary
        ? rebuilt(original, original.charges.map((charge): CausedCharge => ({ ...charge, ...causes?.get(charge) })), notice)
        : original;
      return bill.amount > 0 ? [{ id: randomUUID(), bill, kind }] : [];
    });
    if (rows.length === 0) return { bills: 0, charges: 0, units: 0 };

    const sequences = new Map(
      (
        await tx.$queryRaw<Array<{ citizenId: string; sequence: number }>>`
          SELECT "citizenId"::text AS "citizenId", max("billSequence")::int AS "sequence"
            FROM ${this.S}citizen_payments
           WHERE "feeNoticeId" = ${notice.id}::uuid
             AND "periodKey" = ${periodKey}
             AND "citizenId" = ANY(${rows.map(({ bill }) => bill.citizenId)}::uuid[])
           GROUP BY "citizenId"
        `
      ).map((row) => [row.citizenId, row.sequence]),
    );
    const supplementaryDue = supplementaryDueDate(args.dueDate, periodKey, today);

    // Taken before the insert; see `numberInvoices`.
    const raisedAt = new Date();
    const inserted = await tx.citizenPayment.createMany({
      data: rows.map(({ id, bill, kind }) => ({
        id,
        citizenId: bill.citizenId,
        feeNoticeId: notice.id,
        title: notice.title,
        /*
          One invoice per person per write, whatever the basis — never one per
          unit. Every downstream flow keys on a single payment row: the
          settlement screen, the Whish callback, the collector's round, the
          receipt facsimile. The charges under it say what it is for (BF-12).
        */
        amount: bill.amount,
        assessment: (bill.assessment ?? undefined) as never,
        dueDate: kind === 'SUPPLEMENTARY' ? supplementaryDue : args.dueDate,
        periodKey,
        billSequence: (sequences.get(bill.citizenId) ?? 0) + 1,
        issuedById: args.issuedById,
        // The bill keeps the notice's art. 109 terms: a later change of the setting never reaches it (0134).
        lateFeeApplies: notice.lateFeeApplies,
        latePenaltyPercent: notice.latePenaltyPercent,
      })),
    });

    const charges = rows.flatMap(({ id, bill, kind }) =>
      bill.charges.map((planned) => {
        const charge = planned as CausedCharge;
        return {
          kind,
          feeTypeId: notice.feeTypeId,
          feeNoticeId: notice.id,
          periodKey,
          unitKey: charge.unitKey,
          unitId: charge.unitId,
          propertyEntryId: charge.propertyEntryId ?? null,
          buildingUnitId: charge.buildingUnitId ?? null,
          liableCitizenId: charge.liableCitizenId,
          partNumerator: charge.part.numerator,
          partDenominator: charge.part.denominator,
          amount: charge.amount,
          line: (charge.line ?? (charge.units ? { units: charge.units } : undefined)) as never,
          billId: id,
          ...(kind === 'SUPPLEMENTARY'
            ? { cause: charge.cause ?? 'BILLABLE_BEFORE_PERIOD', monthsCharged: charge.monthsCharged ?? null }
            : {}),
          raisedAt,
          raisedById: args.issuedById,
        };
      }),
    );
    await tx.feeCharge.createMany({ data: charges as never });

    await this.numberInvoices(tx, notice.id, periodKey, inserted.count, raisedAt);
    return {
      bills: inserted.count,
      charges: charges.length,
      units: new Set(charges.flatMap((charge) => (charge.unitKey ? [charge.unitKey] : []))).size,
    };
  }

  /**
   * Why a unit is charged after its period was first billed (D7, S10), and how
   * much: **the months left** when the liable person's occupancy began inside
   * the period on a unit the census already knew — a first tenant, a new owner
   * of a flat nobody paid for this period — the month it began counted whole
   * (art. 11); **the whole period** otherwise: a unit surveyed late, released
   * from review, or known only from its card. **A unit habitable again** (BF-84,
   * the product owner's decision of 2026-12-07) was exempt on the period's first
   * day by a reading of «غير صالحة للسكن», and is charged **the months left** from
   * the visit that read it habitable, as occupancy beginning then (a later start
   * than its occupancy's wins). The census records a spell from the day it learns of it, so a unit and its first spell
   * recorded the same day read as found late, never as new.
   */
  private async supplementaryCauses(
    tx: Prisma.TransactionClient,
    bills: readonly PlannedBill[],
    periodKey: string,
    today: string,
  ): Promise<Map<PlannedCharge, { cause: ChargeCause; monthsCharged: number | null; amount: number }>> {
    const causes = new Map<PlannedCharge, { cause: ChargeCause; monthsCharged: number | null; amount: number }>();
    const charges = bills.flatMap((bill) => bill.charges);
    const unitIds = [...new Set(charges.flatMap((charge) => (charge.unitId ? [charge.unitId] : [])))];
    const spells =
      unitIds.length === 0
        ? []
        : await tx.$queryRaw<Array<{ unitId: string; citizenId: string; fromDate: Date; unitCreatedAt: Date }>>`
            SELECT o."unitId"::text AS "unitId", o."citizenId"::text AS "citizenId",
                   min(o."fromDate") AS "fromDate", u."createdAt" AS "unitCreatedAt"
              FROM ${this.S}unit_occupancies o
              JOIN ${this.S}units u ON u."id" = o."unitId"
             WHERE o."toDate" IS NULL AND o."unitId" = ANY(${unitIds}::uuid[])
             GROUP BY o."unitId", o."citizenId", u."createdAt"
          `;
    const spellOf = new Map(spells.map((spell) => [`${spell.unitId}:${spell.citizenId}`, spell]));
    const firstDay = billingDayOfPeriod(periodKey, today);
    // Unlivable on the period's first day (the end of it: the reading in force when the day closed), livable now.
    const habitableAgain = await habitableAgainSince(
      tx,
      this.S,
      unitIds,
      municipalDayStart(addDaysToDay(firstDay, 1)),
    );
    for (const charge of charges) {
      const spell = charge.unitId ? spellOf.get(`${charge.unitId}:${charge.liableCitizenId}`) : undefined;
      const occupancyBegan = spell ? municipalToday(spell.fromDate) : null;
      const occupancyCounts =
        spell && occupancyBegan && occupancyBegan > firstDay && municipalToday(spell.unitCreatedAt) < occupancyBegan;
      const readAt = charge.unitId ? habitableAgain.get(charge.unitId) : undefined;
      const habitableOn = readAt && municipalToday(readAt) > firstDay ? municipalToday(readAt) : null;
      // Whichever started the charge last is when it starts.
      const began = [occupancyCounts ? occupancyBegan : null, habitableOn].filter((day): day is string => day !== null).sort().pop() ?? null;
      const left = began ? monthsLeftInPeriod(periodKey, began) : null;
      if (began && left) {
        causes.set(charge, {
          cause: 'BEGAN_IN_PERIOD',
          monthsCharged: left.months,
          amount: Math.round((charge.amount * left.months) / left.ofMonths),
        });
      } else {
        causes.set(charge, { cause: 'BILLABLE_BEFORE_PERIOD', monthsCharged: null, amount: charge.amount });
      }
    }
    return causes;
  }

  /**
   * The active notices this one would duplicate (finding F11): the same fee type
   * where both name one (BF-29), else the same basis and frequency; the same
   * target (`sameTarget`), and the same period — a bill not
   * cancelled in the new notice's first period, and for a one-off notice a due
   * date in the same month (`sameMonth`). See `feeNoticeDuplicateSchema`. Read
   * by the preview, and by the issue before its assessment and again under its
   * lock.
   */
  private async duplicateNotices(
    client: Prisma.TransactionClient,
    input: {
      basis: FeeBasis;
      frequency: string;
      targetType: string;
      targetCategory?: string;
      targetCategories?: readonly string[];
      unitTypeIds?: readonly string[];
      unitIds?: readonly string[];
      zoneIds?: readonly string[];
      propertyNumbers?: readonly string[];
      targetCitizenId?: string;
      feeTypeId?: string | null;
      dueDate: string;
    },
  ): Promise<FeeNoticeDuplicate[]> {
    const dueDate = new Date(input.dueDate);
    // An invalid date is the issue's own refusal (`FEE_DUE_DATE_INVALID`); there is no period to compare.
    if (Number.isNaN(dueDate.getTime())) return [];

    const candidates = await client.feeNotice.findMany({
      where: {
        isActive: true,
        targetType: input.targetType as never,
        /*
          Two notices of one fee type are compared by the type, whatever their
          basis (BF-29): a type has one frequency, and a unit is charged for it
          once a period. Any other pair by today's rule, the basis and frequency.
        */
        OR: [
          ...(input.feeTypeId ? [{ feeTypeId: input.feeTypeId }] : []),
          {
            basis: input.basis as never,
            frequency: input.frequency as never,
            ...(input.feeTypeId ? { feeTypeId: null } : {}),
          },
        ],
      },
      select: {
        id: true,
        title: true,
        amount: true,
        basis: true,
        bearer: true,
        frequency: true,
        targetCategory: true,
        targetCitizenId: true,
        scope: true,
        dueDate: true,
        createdAt: true,
      },
      orderBy: { createdAt: 'asc' },
    });

    const target = {
      targetType: input.targetType,
      targetCitizenId: input.targetCitizenId ?? null,
      categories: categoriesOf(input),
      unitIds: input.unitIds,
      // Only compared, so a sector since deleted is skipped rather than refused (BF-26).
      places: await this.fees.resolvePlace(input, { lenient: true }),
    };
    // The types are read only when a notice names one: the overlap by base needs each type's base (BF-24).
    const unitTypes = await this.fees.loadUnitTypeTargets();
    const periodKey = periodKeyFor(input.frequency, dueDate);
    const found: FeeNoticeDuplicate[] = [];
    for (const notice of candidates) {
      /*
        A notice whose stored scope this build cannot read (BF-73) may reach
        the same people: whom it reaches is unknown, so it is a possible
        duplicate the clerk confirms by id, never a refusal of every similar
        notice and never passed over.
      */
      const scope = readableScopeOf(notice);
      const theirs = {
        targetType: input.targetType,
        targetCitizenId: notice.targetCitizenId,
        categories: scope ? scopeTargets(scope) : undefined,
        unitIds: scope?.unitIds,
        places: scope ? await this.fees.resolvePlace(scope, { lenient: true }) : undefined,
      };
      // Only the categories and units come from the scope; the type and the citizen are columns.
      const sameCitizen = (notice.targetCitizenId ?? null)?.toLowerCase() === (input.targetCitizenId ?? null)?.toLowerCase();
      const scopeUnknown = scope === null;
      const reaches =
        scopeUnknown && input.targetType === 'BUILDING_CATEGORY'
          ? true
          : scopeUnknown && input.targetType === 'INDIVIDUAL_CITIZEN'
            ? sameCitizen
            : sameTarget(target, theirs, unitTypes);
      if (!reaches) continue;
      if (input.frequency === 'ONCE' && !sameMonth(notice.dueDate, dueDate)) continue;
      // Shared unit bills (0099) carry the notice and the period too, so they count.
      const billCount = await client.citizenPayment.count({
        where: { feeNoticeId: notice.id, periodKey, paymentStatus: { not: 'CANCELLED' } },
      });
      if (billCount === 0) continue;
      found.push({
        id: notice.id,
        title: notice.title,
        amount: Number(notice.amount),
        basis: notice.basis as FeeNoticeDuplicate['basis'],
        bearer: notice.bearer as FeeNoticeDuplicate['bearer'],
        frequency: notice.frequency as FeeNoticeDuplicate['frequency'],
        dueDate: notice.dueDate.toISOString(),
        issuedAt: notice.createdAt.toISOString(),
        billCount,
        scopeUnreadable: scope === null,
      });
    }
    return found;
  }

  /**
   * Refuses the issue while it duplicates an active notice the request did
   * not confirm (`acknowledgedDuplicates`, by id), and answers the ones it did
   * confirm. Confirmed by id rather than by a yes: a notice someone else issued
   * after the clerk's preview is not covered by a box ticked before it existed.
   */
  private async refuseUnconfirmedDuplicates(
    client: Prisma.TransactionClient,
    input: CreateFeeNotice,
  ): Promise<string[]> {
    const duplicates = await this.duplicateNotices(client, input);
    const open = unconfirmed(duplicates, input.acknowledgedDuplicates);
    if (open.length > 0) {
      throw new ConflictError({
        code: 'FEE_NOTICE_DUPLICATE',
        message: 'An active notice already bills the same people for the same period',
        params: { title: open[0].title, count: open.length },
        details: { duplicates: open },
      });
    }
    return duplicates.map((duplicate) => duplicate.id);
  }

  /**
   * The notice a retry key already issued, as `issue` answers it, or null.
   *
   * Bound to its act: the same title, figure, basis, bearer, recurrence, fee type (BF-29), target,
   * scope (0100: the categories, unit states and kinds of file) and due date.
   * A key that issued another notice can only mean a page reused
   * an id, and answering with that notice would tell the clerk the wrong fee was
   * raised (`FEE_NOTICE_REQUEST_REUSED`). The counts beside the bills are not
   * replayed: they described the register as it stood at the first press.
   */
  private async replayNotice(tx: Prisma.TransactionClient, input: CreateFeeNotice) {
    const notice = await tx.feeNotice.findUnique({
      where: { clientRequestId: input.clientRequestId },
      select: {
        id: true,
        title: true,
        amount: true,
        basis: true,
        bearer: true,
        frequency: true,
        targetType: true,
        targetCategory: true,
        targetCitizenId: true,
        feeTypeId: true,
        scope: true,
        dueDate: true,
        lateFeeApplies: true,
        latePenaltyPercent: true,
      },
    });
    if (!notice) return null;
    const stored = scopeOf(notice);
    /*
      Art. 109 (0134): a key that issued a notice without the penalty does not answer for one with it, nor one at 2%
      for one at 3%. Compared as sent: an absent choice took its default when the first press was made.
    */
    const sameLatePenalty =
      (input.lateFeeApplies === undefined || input.lateFeeApplies === notice.lateFeeApplies) &&
      (input.latePenaltyPercent === undefined ||
        !notice.lateFeeApplies ||
        Number(notice.latePenaltyPercent) === input.latePenaltyPercent);
    const same =
      notice.title === input.title &&
      Number(notice.amount) === input.amount &&
      notice.basis === input.basis &&
      notice.bearer === input.bearer &&
      notice.frequency === input.frequency &&
      notice.targetType === input.targetType &&
      (notice.targetCategory ?? null) === (input.targetCategory ?? null) &&
      (notice.targetCitizenId ?? null)?.toLowerCase() === (input.targetCitizenId ?? null)?.toLowerCase() &&
      // «نوع الرسم» (BF-29): a key that issued a notice of one type does not answer for another.
      (notice.feeTypeId ?? null)?.toLowerCase() === (input.feeTypeId ?? null)?.toLowerCase() &&
      sameSet(scopeTargets(stored), categoriesOf(input)) &&
      // The place (BF-26): a key that issued a notice on one sector does not answer for another or for a different list.
      sameSet(stored.zoneIds, input.zoneIds?.length ? input.zoneIds.map((id) => id.toLowerCase()) : undefined) &&
      sameSet(stored.propertyNumbers, input.propertyNumbers?.length ? input.propertyNumbers.map((number) => parcelNumberKey(number)) : undefined) &&
      // The units one person is charged for (BF-25): a key that issued a notice on two flats does not answer for three.
      sameSet(stored.unitIds, input.unitIds?.length ? input.unitIds.map((id) => id.toLowerCase()) : undefined) &&
      sameSet(stored.unitStates, feeStatesApply(input) ? input.unitStates : undefined) &&
      sameSet(stored.residences, input.residences) &&
      sameLatePenalty &&
      notice.dueDate.getTime() === new Date(input.dueDate).getTime();
    if (!same) {
      throw new ConflictError({
        code: 'FEE_NOTICE_REQUEST_REUSED',
        message: 'This request id was already used to issue a different notice.',
      });
    }
    /*
      What the first press raised: its own period's bills, the ones it wrote,
      cancelled since or not. Not every bill of the notice — a recurring notice
      has raised later periods since, and the press did not raise those.
    */
    const issued = await tx.citizenPayment.count({
      where: { feeNoticeId: notice.id, periodKey: periodKeyFor(notice.frequency, notice.dueDate) },
    });
    return this.replayedNoticeResult(notice.id, issued);
  }

  /** `issue`'s answer for a notice a retry key had already issued. */
  private replayedNoticeResult(noticeId: string, issued: number) {
    return {
      noticeId,
      issued,
      replayed: true,
      unassessable: [] as UnassessableCitizen[],
      exemptedUnits: 0,
      heldUnits: 0,
      uninhabitableUnits: 0,
      feeExemptUnits: 0,
      coOwnerPaidUnits: 0,
    };
  }

  /**
   * Stops or resumes a recurring notice without touching its past invoices.
   *
   * «إيقاف الإشعار» is how a fee stops (decision D12, 2026-10-26): the bills
   * already raised stay owed — a council that ends a fee from next month has not
   * waived last month's — and only «إلغاء الإشعار» withdraws bills, for the
   * periods the manager names. Taken under the notice's row lock, as the
   * recurring run and the cancel take it, and written to the trail.
   */
  async setNoticeActive(id: string, isActive: boolean, actor: StaffActor) {
    return runInTenantTransaction(this.tenantContext, async () => {
      const tx = this.db as Prisma.TransactionClient;
      const [notice] = await tx.$queryRaw<Array<{ title: string; isActive: boolean }>>`
        SELECT "title", "isActive" FROM ${this.S}fee_notices WHERE "id" = ${id}::uuid FOR UPDATE
      `;
      if (!notice) throw new NotFoundError({
        code: 'FEE_NOTICE_NOT_FOUND',
        message: `FeeNotice ${id} was not found`,
      });
      if (notice.isActive === isActive) return { isActive };

      await tx.feeNotice.update({ where: { id }, data: { isActive } });
      await this.auditTrail.recordInTransaction({
        actorId: actor.id,
        actorType: 'STAFF',
        actorRole: actor.role,
        action: isActive ? 'FEE_NOTICE_RESUMED' : 'FEE_NOTICE_STOPPED',
        entityType: 'FeeNotice',
        entityId: id,
        before: { isActive: notice.isActive },
        after: { isActive, title: notice.title },
      });
      return { isActive };
    });
  }

  /**
   * Puts «INV-2610-0001» on the bills just raised, in the order they were created.
   *
   * Numbered **after** the insert rather than in it, because `createMany` runs
   * with `skipDuplicates`: a block reserved beforehand would be sized to what we
   * meant to write, and a re-run that inserts nothing would burn a month's worth
   * of numbers on documents that do not exist. `count` is `createMany`'s own
   * return, so exactly as many numbers are drawn as there are rows to carry them.
   *
   * `since` is taken before the insert and is what keeps this off bills raised
   * earlier. Without it, a recurring notice re-billed for a period that was
   * already billed before migration 0079 would hand this run's numbers to those
   * older, unnumbered rows — the oldest first, by this very ordering — and leave
   * the new ones blank. Bills issued before 0079 stay unnumbered on purpose.
   *
   * The numbers are formatted once, in TypeScript, and carried into the
   * statement as one `text[]` parameter, unnested with their position: building
   * them in SQL instead would be a second copy of `formatDocumentNumber` waiting
   * to drift from the first. One array, not a VALUES list of pairs — Postgres
   * takes at most 32,767 bind variables in a statement, so two per bill failed
   * from 16,384 bills, a town-wide notice, and rolled the whole issue back.
   *
   * `createdAt` is a zoneless `timestamp` holding UTC wall-clock time, and a bound
   * `Date` arrives as `timestamptz`, so a bare `>=` converts the column through the
   * session time zone: correct in UTC, and 0 rows matched (the issue rolled back)
   * on a database set to Asia/Beirut. `since` is brought to the column instead.
   *
   * `createdAt >= since` relies on Prisma stamping `@default(now())` itself, at
   * the moment of the insert, after `since` was read. Were the column filled by
   * the database's own default — the transaction's start, which is before
   * `since` — nothing would match. So the count is checked, and a mismatch
   * rolls the issue back instead of leaving a period half-numbered.
   */
  private async numberInvoices(
    tx: Prisma.TransactionClient,
    noticeId: string,
    periodKey: string,
    count: number,
    since: Date,
  ): Promise<void> {
    if (count < 1) return;

    const numbers = await allocateDocumentNumbers(tx, this.S, 'INVOICE', count);

    const numbered = await tx.$executeRaw`
      WITH ordered AS (
        SELECT "id", row_number() OVER (ORDER BY "createdAt", "id") AS "rn"
          FROM ${this.S}citizen_payments
         WHERE "feeNoticeId" = ${noticeId}::uuid
           AND "periodKey" = ${periodKey}
           AND "invoiceNumber" IS NULL
           AND "createdAt" >= (${since}::timestamptz AT TIME ZONE 'UTC')
      ),
      assigned AS (
        SELECT drawn."number", drawn."rn"
          FROM unnest(${numbers}::text[]) WITH ORDINALITY AS drawn("number", "rn")
      )
      UPDATE ${this.S}citizen_payments AS p
         SET "invoiceNumber" = assigned."number"
        FROM ordered, assigned
       WHERE assigned."rn" = ordered."rn"
         AND p."id" = ordered."id"
    `;
    if (numbered !== count) {
      throw new Error(`numberInvoices: numbered ${numbered} of the ${count} bills raised on notice ${noticeId}`);
    }
  }

  /**
   * «إلغاء الإشعار» — the manager withdraws a notice's bills, for the periods
   * he names, in one step (decisions D6 of 2026-10-23 and D12 of 2026-10-26,
   * docs/fees-system-rearchitecture-specification.md): a notice issued with the
   * wrong table, the wrong target, the wrong amount.
   *
   * Every bill of those periods that `cancelBill` would cancel is cancelled —
   * the citizens' own and the shared unit bills alike, each with who, when and
   * why and its own Tier 1 row, as one press of «إلغاء الفاتورة» writes. Every
   * bill it would refuse is left exactly as it is and reported with the reason:
   * money on it, or a citizen's claim waiting on it. The notice stops:
   * `isActive` false, so the recurring run raises nothing more for it.
   *
   * Only the periods named. A period's correct bills are revenue the law does
   * not let a municipality waive (exemption is by law only), so a fee that is
   * merely ending is stopped (`setNoticeActive`), not cancelled, and a wrong
   * period is cancelled without the right ones around it.
   *
   * One transaction. The notice's row is locked first, as the recurring run
   * locks it, so a run and a cancel of one notice wait for each other; then
   * every bill, so a payment cannot land between the reading and the writing.
   * The statuses are one write and the audit rows one statement, one row per
   * bill, because a bill's own history is where «who cancelled this» is looked up.
   */
  async cancelNoticeBatch(
    noticeId: string,
    input: { reason: string; periodKeys: readonly string[] },
    actor: StaffActor,
  ) {
    const why = input.reason.trim();
    const periodKeys = [...new Set(input.periodKeys)];
    const outcome = await runInTenantTransaction(this.tenantContext, async () => {
      const tx = this.db as Prisma.TransactionClient;
      const [notice] = await tx.$queryRaw<Array<{ title: string; isActive: boolean }>>`
        SELECT "title", "isActive" FROM ${this.S}fee_notices WHERE "id" = ${noticeId}::uuid FOR UPDATE
      `;
      if (!notice) {
        throw new NotFoundError({ code: 'FEE_NOTICE_NOT_FOUND', message: `FeeNotice ${noticeId} was not found` });
      }

      const rows = await tx.citizenPayment.findMany({
        where: { feeNoticeId: noticeId, periodKey: { in: periodKeys }, paymentStatus: { not: 'CANCELLED' } },
        select: { id: true, invoiceNumber: true, title: true, periodKey: true },
      });
      const meta = new Map(rows.map((row) => [row.id, row]));
      const bills = await this.ledger.lockInvoices(
        tx,
        rows.map((row) => row.id),
      );

      const cancellable = bills.filter((bill) => billCancelRefusal(bill) === null);
      const skipped = bills.flatMap((bill) => {
        const refusal = billCancelRefusal(bill);
        return refusal ? [{ paymentId: bill.id, invoiceNumber: meta.get(bill.id)?.invoiceNumber ?? null, reason: refusal }] : [];
      });

      if (cancellable.length > 0) {
        const written = await tx.citizenPayment.updateMany({
          // The rows are locked; the status and the money are asked again all the same.
          where: {
            id: { in: cancellable.map((bill) => bill.id) },
            paymentStatus: { notIn: ['CANCELLED', 'WRITTEN_OFF', 'PAID', 'PENDING_REVIEW'] },
            paidAmount: 0,
          },
          data: { paymentStatus: 'CANCELLED', cancelledAt: new Date(), cancelledById: actor.id, cancellationReason: why },
        });
        if (written.count !== cancellable.length) {
          throw new Error(`cancelNoticeBatch: cancelled ${written.count} of the ${cancellable.length} bills found cancellable`);
        }
        await cancelChargesOfBills(
          tx,
          cancellable.map((bill) => bill.id),
        );
        await this.auditTrail.recordManyInTransaction(
          cancellable.map((bill) => {
            const row = meta.get(bill.id);
            return {
              actorId: actor.id,
              actorType: 'STAFF' as const,
              actorRole: actor.role,
              action: 'FEE_BILL_CANCELLED',
              entityType: 'Payment',
              entityId: bill.id,
              before: { paymentStatus: bill.paymentStatus },
              after: {
                citizenId: bill.citizenId,
                invoiceNumber: row?.invoiceNumber ?? null,
                title: row?.title ?? null,
                periodKey: row?.periodKey ?? null,
                amount: bill.amount,
                currency: bill.currency,
                reason: why,
                // Withdrawn with the notice, not on its own.
                noticeId,
              },
            };
          }),
        );
        // A municipal request waiting on one of these bills is cancelled with it, as with one bill (0094).
        const waiting = await tx.citizenRequest.findMany({
          where: { citizenPaymentId: { in: cancellable.map((bill) => bill.id) } },
          select: { citizenPaymentId: true },
        });
        for (const request of waiting) {
          if (request.citizenPaymentId) {
            await cancelRequestOfCancelledBill(tx, this.auditTrail, { billId: request.citizenPaymentId, actor });
          }
        }
      }

      if (notice.isActive) {
        await tx.feeNotice.update({ where: { id: noticeId }, data: { isActive: false } });
      }
      await this.auditTrail.recordInTransaction({
        actorId: actor.id,
        actorType: 'STAFF',
        actorRole: actor.role,
        action: 'FEE_NOTICE_CANCELLED',
        entityType: 'FeeNotice',
        entityId: noticeId,
        before: { isActive: notice.isActive },
        after: {
          isActive: false,
          title: notice.title,
          periodKeys,
          cancelled: cancellable.length,
          skipped: skipped.length,
          reason: why,
        },
      });

      return { cancelled: cancellable.length, skipped, deactivated: notice.isActive };
    });

    // For the caches that count what is owed; the audit rows are already written.
    if (outcome.cancelled > 0) {
      publish(this.events, EVENTS.PAYMENT_CANCELLED, {
        tenantSlug: this.tenantContext.tenantSlug,
        noticeId,
        actorId: actor.id,
        actorRole: actor.role,
      });
    }
    return { noticeId, ...outcome };
  }

  /**
   * A notice's periods as «إلغاء الإشعار» shows them before the press (D12):
   * each period's bills, how many the cancel would cancel and for how much, and
   * how many it would leave and why — by `billCancelRefusal`'s own order, so the
   * figures are the cancel's: cancelled first, then written off, then a claim under review, then
   * money taken. Newest period first.
   */
  async noticePeriods(noticeId: string): Promise<FeeNoticePeriodSummary[]> {
    const notice = await this.db.feeNotice.findUnique({ where: { id: noticeId }, select: { id: true } });
    if (!notice) throw new NotFoundError({ code: 'FEE_NOTICE_NOT_FOUND', message: `FeeNotice ${noticeId} was not found` });

    const rows = await withConnectionRetry(() =>
      this.db.$queryRaw<
        Array<{
          periodKey: string;
          bills: number;
          cancellable: number;
          cancellableAmount: number;
          withPayments: number;
          underReview: number;
          alreadyCancelled: number;
          writtenOff: number;
          currency: string;
        }>
      >`
        SELECT p."periodKey",
               count(*)::int AS "bills",
               count(*) FILTER (
                 WHERE p."paymentStatus"::text NOT IN ('CANCELLED', 'WRITTEN_OFF', 'PENDING_REVIEW', 'PAID') AND p."paidAmount" = 0
               )::int AS "cancellable",
               COALESCE(sum(p.amount) FILTER (
                 WHERE p."paymentStatus"::text NOT IN ('CANCELLED', 'WRITTEN_OFF', 'PENDING_REVIEW', 'PAID') AND p."paidAmount" = 0
               ), 0)::float8 AS "cancellableAmount",
               count(*) FILTER (
                 WHERE p."paymentStatus"::text NOT IN ('CANCELLED', 'WRITTEN_OFF', 'PENDING_REVIEW')
                   AND (p."paymentStatus"::text = 'PAID' OR p."paidAmount" > 0)
               )::int AS "withPayments",
               count(*) FILTER (WHERE p."paymentStatus"::text = 'PENDING_REVIEW')::int AS "underReview",
               count(*) FILTER (WHERE p."paymentStatus"::text = 'CANCELLED')::int AS "alreadyCancelled",
               count(*) FILTER (WHERE p."paymentStatus"::text = 'WRITTEN_OFF')::int AS "writtenOff",
               min(p.currency) AS "currency"
          FROM ${this.S}citizen_payments p
         WHERE p."feeNoticeId" = ${noticeId}::uuid
         GROUP BY p."periodKey"
         ORDER BY p."periodKey" DESC
      `,
    );
    return rows;
  }
}
