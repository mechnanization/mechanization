import { Injectable } from '@nestjs/common';
import {
  compareFeeTypes,
  type CreateFeeTypeInput,
  type FeeBasis,
  type FeeBearer,
  type FeeFrequency,
  type FeeTypeRevenue,
  type FeeTypeRevenueRow,
  type FeeTypeView,
  type UpdateFeeTypeInput,
} from '@mechanization/shared-schemas';
import { TenantContextService } from '../../../infrastructure/context/tenant-context.service';
import { runInTenantTransaction } from '../../../infrastructure/context/tenant-transaction';
import { tenantSchemaRef } from '../../../infrastructure/prisma/tenant-schema-ref';
import { isUniqueViolationOn } from '../../../infrastructure/prisma/prisma-errors';
import { setLocalLockTimeout } from '../../common/lock-timeout';
import { ConflictError, NotFoundError } from '../../common/exceptions';
import { StaffActor } from '../../common/actor';
import { AuditService } from '../audit/audit.service';

const TYPE_SELECT = {
  id: true,
  nameAr: true,
  nameEn: true,
  legalBasis: true,
  frequency: true,
  defaultBearer: true,
  defaultBasis: true,
  lateFeeApplies: true,
  revenueArticle: true,
  isSystem: true,
  isActive: true,
  sortOrder: true,
  _count: { select: { notices: true } },
} as const;

type TypeRow = {
  id: string;
  nameAr: string;
  nameEn: string | null;
  legalBasis: string | null;
  frequency: string;
  defaultBearer: string;
  defaultBasis: string | null;
  lateFeeApplies: boolean;
  revenueArticle: string | null;
  isSystem: boolean;
  isActive: boolean;
  sortOrder: number;
  _count: { notices: number };
};

/** What the audit row records of a type: its names and settings, never a person. */
function audited(row: TypeRow) {
  return {
    nameAr: row.nameAr,
    nameEn: row.nameEn,
    legalBasis: row.legalBasis,
    frequency: row.frequency,
    defaultBearer: row.defaultBearer,
    defaultBasis: row.defaultBasis,
    lateFeeApplies: row.lateFeeApplies,
    revenueArticle: row.revenueArticle,
    isActive: row.isActive,
    sortOrder: row.sortOrder,
  };
}

function toView(row: TypeRow): FeeTypeView {
  return {
    id: row.id,
    nameAr: row.nameAr,
    nameEn: row.nameEn,
    legalBasis: row.legalBasis,
    frequency: row.frequency as FeeFrequency,
    defaultBearer: row.defaultBearer as FeeBearer,
    defaultBasis: row.defaultBasis as FeeBasis | null,
    lateFeeApplies: row.lateFeeApplies,
    revenueArticle: row.revenueArticle,
    isSystem: row.isSystem,
    isActive: row.isActive,
    sortOrder: row.sortOrder,
    noticeCount: row._count.notices,
  };
}

/** An optional text as the columns hold it: trimmed, and NULL for empty (CHECK fee_types_names_trimmed). */
function textOrNull(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

/**
 * «أنواع الرسوم» — the fees a municipality bills (migration 0127; BF-28; decision
 * D6 of 2026-12-01, S5 of 2026-12-03; docs/billing-charges-plan.md §6).
 *
 * The same pattern as «أنواع الوحدات» (`UnitTypesService`): the list, system
 * types first; the manager adds and edits (`FEE_TYPE_ADMIN_ROLES`), Tier 1, the
 * audit row written in the transaction and filed as `FeeType`; no type is
 * deleted, only switched off, and the notices' key to a type is RESTRICT.
 *
 * One frequency per type (S5): once a notice names the type, its frequency is
 * fixed (`FEE_TYPE_FREQUENCY_IN_USE`). The type's row is locked FOR UPDATE before
 * the notices are counted, and a notice's insert takes KEY SHARE on it through
 * the key, so the two never pass each other; the trigger `fee_types_guard`
 * refuses the same change underneath.
 */
@Injectable()
export class FeeTypesService {
  constructor(
    private readonly tenantContext: TenantContextService,
    private readonly audit: AuditService,
  ) {}

  private get db() {
    return this.tenantContext.prisma;
  }

  private get S() {
    return tenantSchemaRef(this.tenantContext.schemaName);
  }

  /** The list, system types first; switched-off ones only when asked (the screen that edits it). */
  async list(options: { includeInactive: boolean }): Promise<FeeTypeView[]> {
    const rows = (await this.db.feeType.findMany({
      where: options.includeInactive ? {} : { isActive: true },
      select: TYPE_SELECT,
    })) as TypeRow[];
    return rows.map(toView).sort(compareFeeTypes);
  }

  /**
   * The fees by type (BF-78, docs/billing-charges-plan.md §6): every charge that is not cancelled, by its type,
   * what it asked, what its allocations paid, what «شطب» forgave and what is still owed; then the bills with no
   * charge by their own columns. The rows add up to the dashboard's figures (billed = charged − written off),
   * which `owed-invariant.integration.spec.ts` holds. Types with no charge are not listed; the typeless row last.
   */
  async revenue(): Promise<FeeTypeRevenue> {
    const [rows, bare] = await Promise.all([
      this.db.$queryRaw<FeeTypeRevenueRow[]>`
        WITH paid AS (
          SELECT a."chargeId", sum(a."amount") AS paid FROM ${this.S}payment_allocations a GROUP BY a."chargeId"
        )
        SELECT c."feeTypeId"::text AS "feeTypeId", t."nameAr", t."nameEn", t."revenueArticle",
               count(*)::int AS charges,
               COALESCE(sum(c."amount"), 0)::float8 AS charged,
               COALESCE(sum(COALESCE(p.paid, 0)), 0)::float8 AS collected,
               COALESCE(sum(c."amount" - COALESCE(p.paid, 0)) FILTER (WHERE c."status" = 'WRITTEN_OFF'), 0)::float8 AS "writtenOff",
               COALESCE(sum(c."amount" - COALESCE(p.paid, 0)) FILTER (WHERE c."status" = 'OPEN'), 0)::float8 AS owed
          FROM ${this.S}fee_charges c
          LEFT JOIN paid p ON p."chargeId" = c."id"
          LEFT JOIN ${this.S}fee_types t ON t."id" = c."feeTypeId"
         WHERE c."status" <> 'CANCELLED'
         GROUP BY c."feeTypeId", t."nameAr", t."nameEn", t."revenueArticle"
      `,
      this.db.$queryRaw<Array<FeeTypeRevenue['withoutCharges']>>`
        SELECT count(*)::int AS bills,
               COALESCE(sum(p."amount"), 0)::float8 AS charged,
               COALESCE(sum(p."paidAmount"), 0)::float8 AS collected,
               COALESCE(sum(COALESCE(p."writeOffAmount", 0)) FILTER (WHERE p."paymentStatus" = 'WRITTEN_OFF'), 0)::float8 AS "writtenOff",
               COALESCE(sum(p."amount" - p."paidAmount") FILTER (WHERE p."paymentStatus" NOT IN ('PAID', 'WRITTEN_OFF')), 0)::float8 AS owed
          FROM ${this.S}citizen_payments p
         WHERE p."paymentStatus" <> 'CANCELLED'
           AND NOT EXISTS (SELECT 1 FROM ${this.S}fee_charges c WHERE c."billId" = p."id")
      `,
    ]);
    // The order every list of types is read in (`compareFeeTypes`), the typeless row last.
    const order = new Map((await this.list({ includeInactive: true })).map((type, index) => [type.id, index]));
    const rank = (row: FeeTypeRevenueRow) => (row.feeTypeId === null ? Number.MAX_SAFE_INTEGER : (order.get(row.feeTypeId) ?? order.size));
    return { byType: rows.sort((a, b) => rank(a) - rank(b)), withoutCharges: bare[0]! };
  }

  async create(input: CreateFeeTypeInput, actor: StaffActor): Promise<FeeTypeView> {
    try {
      return await runInTenantTransaction(this.tenantContext, async () => {
        const created = (await this.db.feeType.create({
          data: {
            nameAr: input.nameAr,
            nameEn: textOrNull(input.nameEn),
            legalBasis: textOrNull(input.legalBasis),
            frequency: input.frequency,
            defaultBearer: input.defaultBearer ?? 'OCCUPANT',
            defaultBasis: input.defaultBasis ?? null,
            lateFeeApplies: input.lateFeeApplies ?? true,
            revenueArticle: textOrNull(input.revenueArticle),
            sortOrder: input.sortOrder ?? 100,
            createdById: actor.id,
          },
          select: TYPE_SELECT,
        })) as TypeRow;
        await this.audit.recordInTransaction({
          actorId: actor.id,
          actorType: 'STAFF',
          actorRole: actor.role,
          action: 'FEE_TYPE_CREATED',
          entityType: 'FeeType',
          entityId: created.id,
          after: audited(created),
        });
        return toView(created);
      });
    } catch (error) {
      throw this.nameTaken(error, input.nameAr);
    }
  }

  async update(id: string, input: UpdateFeeTypeInput, actor: StaffActor): Promise<FeeTypeView> {
    try {
      return await runInTenantTransaction(this.tenantContext, async () => {
        // The row, locked: a notice issued meanwhile waits on its key's KEY SHARE, so the count below stands.
        await setLocalLockTimeout(this.db);
        await this.db.$queryRaw`SELECT 1 FROM ${this.S}"fee_types" WHERE "id" = ${id}::uuid FOR UPDATE`;
        const before = (await this.db.feeType.findUnique({ where: { id }, select: TYPE_SELECT })) as TypeRow | null;
        if (!before) {
          throw new NotFoundError({ code: 'FEE_TYPE_NOT_FOUND', message: 'This fee type does not exist.' });
        }
        const moves = input.frequency !== undefined && input.frequency !== before.frequency;
        if (moves && before._count.notices > 0) {
          throw new ConflictError({
            code: 'FEE_TYPE_FREQUENCY_IN_USE',
            message: 'Notices were issued for this fee type, so its frequency cannot change.',
            params: { count: before._count.notices },
          });
        }

        const updated = (await this.db.feeType.update({
          where: { id },
          data: {
            ...(input.nameAr !== undefined ? { nameAr: input.nameAr } : {}),
            ...(input.nameEn !== undefined ? { nameEn: textOrNull(input.nameEn) } : {}),
            ...(input.legalBasis !== undefined ? { legalBasis: textOrNull(input.legalBasis) } : {}),
            ...(moves ? { frequency: input.frequency } : {}),
            ...(input.defaultBearer !== undefined ? { defaultBearer: input.defaultBearer } : {}),
            ...(input.defaultBasis !== undefined ? { defaultBasis: input.defaultBasis } : {}),
            ...(input.lateFeeApplies !== undefined ? { lateFeeApplies: input.lateFeeApplies } : {}),
            ...(input.revenueArticle !== undefined ? { revenueArticle: textOrNull(input.revenueArticle) } : {}),
            ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
            ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
          },
          select: TYPE_SELECT,
        })) as TypeRow;

        await this.audit.recordInTransaction({
          actorId: actor.id,
          actorType: 'STAFF',
          actorRole: actor.role,
          action: 'FEE_TYPE_UPDATED',
          entityType: 'FeeType',
          entityId: id,
          before: audited(before),
          after: audited(updated),
        });
        return toView(updated);
      });
    } catch (error) {
      throw this.nameTaken(error, input.nameAr ?? '');
    }
  }

  /** A name another type holds is the unique index's refusal, said with a code; anything else passes through. */
  private nameTaken(error: unknown, name: string): unknown {
    if (isUniqueViolationOn(error, 'nameAr')) {
      return new ConflictError({
        code: 'FEE_TYPE_NAME_TAKEN',
        message: 'Another fee type has this name.',
        params: { name },
      });
    }
    return error;
  }
}
