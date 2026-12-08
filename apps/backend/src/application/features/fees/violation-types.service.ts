import { Injectable } from '@nestjs/common';
import {
  compareViolationTypes,
  type CreateViolationTypeInput,
  type UpdateViolationTypeInput,
  type ViolationTypeView,
} from '@mechanization/shared-schemas';
import { TenantContextService } from '../../../infrastructure/context/tenant-context.service';
import { runInTenantTransaction } from '../../../infrastructure/context/tenant-transaction';
import { isUniqueViolationOn } from '../../../infrastructure/prisma/prisma-errors';
import { ConflictError, NotFoundError } from '../../common/exceptions';
import { StaffActor } from '../../common/actor';
import { AuditService } from '../audit/audit.service';

const TYPE_SELECT = {
  id: true,
  nameAr: true,
  nameEn: true,
  legalBasis: true,
  defaultAmount: true,
  revenueArticle: true,
  isActive: true,
  sortOrder: true,
  _count: { select: { fines: true } },
} as const;

type TypeRow = {
  id: string;
  nameAr: string;
  nameEn: string | null;
  legalBasis: string | null;
  defaultAmount: { toString(): string } | null;
  revenueArticle: string | null;
  isActive: boolean;
  sortOrder: number;
  _count: { fines: number };
};

/** What the audit row records of a type: its names and settings, never a person. */
function audited(row: TypeRow) {
  return {
    nameAr: row.nameAr,
    nameEn: row.nameEn,
    legalBasis: row.legalBasis,
    defaultAmount: row.defaultAmount === null ? null : Number(row.defaultAmount),
    revenueArticle: row.revenueArticle,
    isActive: row.isActive,
    sortOrder: row.sortOrder,
  };
}

function toView(row: TypeRow): ViolationTypeView {
  return {
    id: row.id,
    nameAr: row.nameAr,
    nameEn: row.nameEn,
    legalBasis: row.legalBasis,
    defaultAmount: row.defaultAmount === null ? null : Number(row.defaultAmount),
    revenueArticle: row.revenueArticle,
    isActive: row.isActive,
    sortOrder: row.sortOrder,
    fineCount: row._count.fines,
  };
}

/** An optional text as the columns hold it: trimmed, and NULL for empty (CHECK violation_types_names_trimmed). */
function textOrNull(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

/**
 * «أنواع المخالفات» — what a fine may be for (migration 0130; BF-41; docs/billing-charges-plan.md §7).
 *
 * The same pattern as «أنواع الرسوم» (`FeeTypesService`): the list, the manager adds and edits
 * (`VIOLATION_TYPE_ADMIN_ROLES`), Tier 1, the audit row written in the transaction and filed as `ViolationType`; no
 * type is deleted, only switched off, and a fine's key to its type is RESTRICT.
 */
@Injectable()
export class ViolationTypesService {
  constructor(
    private readonly tenantContext: TenantContextService,
    private readonly audit: AuditService,
  ) {}

  private get db() {
    return this.tenantContext.prisma;
  }

  /** The list by `sortOrder`; switched-off ones only when asked (the screen that edits it). */
  async list(options: { includeInactive: boolean }): Promise<ViolationTypeView[]> {
    const rows = (await this.db.violationType.findMany({
      where: options.includeInactive ? {} : { isActive: true },
      select: TYPE_SELECT,
    })) as TypeRow[];
    return rows.map(toView).sort(compareViolationTypes);
  }

  async create(input: CreateViolationTypeInput, actor: StaffActor): Promise<ViolationTypeView> {
    try {
      return await runInTenantTransaction(this.tenantContext, async () => {
        const created = (await this.db.violationType.create({
          data: {
            nameAr: input.nameAr,
            nameEn: textOrNull(input.nameEn),
            legalBasis: textOrNull(input.legalBasis),
            defaultAmount: input.defaultAmount ?? null,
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
          action: 'VIOLATION_TYPE_CREATED',
          entityType: 'ViolationType',
          entityId: created.id,
          after: audited(created),
        });
        return toView(created);
      });
    } catch (error) {
      throw this.nameTaken(error, input.nameAr);
    }
  }

  async update(id: string, input: UpdateViolationTypeInput, actor: StaffActor): Promise<ViolationTypeView> {
    try {
      return await runInTenantTransaction(this.tenantContext, async () => {
        const before = (await this.db.violationType.findUnique({ where: { id }, select: TYPE_SELECT })) as TypeRow | null;
        if (!before) {
          throw new NotFoundError({ code: 'VIOLATION_TYPE_NOT_FOUND', message: 'This violation type does not exist.' });
        }
        const updated = (await this.db.violationType.update({
          where: { id },
          data: {
            ...(input.nameAr !== undefined ? { nameAr: input.nameAr } : {}),
            ...(input.nameEn !== undefined ? { nameEn: textOrNull(input.nameEn) } : {}),
            ...(input.legalBasis !== undefined ? { legalBasis: textOrNull(input.legalBasis) } : {}),
            ...(input.defaultAmount !== undefined ? { defaultAmount: input.defaultAmount } : {}),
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
          action: 'VIOLATION_TYPE_UPDATED',
          entityType: 'ViolationType',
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
        code: 'VIOLATION_TYPE_NAME_TAKEN',
        message: 'Another violation type has this name.',
        params: { name },
      });
    }
    return error;
  }
}
