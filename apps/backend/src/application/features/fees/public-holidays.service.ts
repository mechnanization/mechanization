import { Injectable } from '@nestjs/common';
import type { CreatePublicHolidayInput, PublicHolidayView, UpdatePublicHolidayInput } from '@mechanization/shared-schemas';
import { TenantContextService } from '../../../infrastructure/context/tenant-context.service';
import { runInTenantTransaction } from '../../../infrastructure/context/tenant-transaction';
import { isUniqueViolationOn } from '../../../infrastructure/prisma/prisma-errors';
import { tenantSchemaRef } from '../../../infrastructure/prisma/tenant-schema-ref';
import { ConflictError, NotFoundError } from '../../common/exceptions';
import { StaffActor } from '../../common/actor';
import { AuditService } from '../audit/audit.service';

const HOLIDAY_SELECT = { id: true, day: true, nameAr: true, nameEn: true } as const;

type HolidayRow = { id: string; day: Date; nameAr: string; nameEn: string | null };

function toView(row: HolidayRow): PublicHolidayView {
  return { id: row.id, day: row.day.toISOString().slice(0, 10), nameAr: row.nameAr, nameEn: row.nameEn };
}

/** What the audit row records of a holiday: the day and its names. */
function audited(row: HolidayRow) {
  return { day: row.day.toISOString().slice(0, 10), nameAr: row.nameAr, nameEn: row.nameEn };
}

/** `YYYY-MM-DD` as the DATE column takes it: that day at 00:00 UTC. */
function asDate(day: string): Date {
  return new Date(`${day}T00:00:00.000Z`);
}

/** An optional text as the column holds it: trimmed, and NULL for empty (CHECK public_holidays_names_trimmed). */
function textOrNull(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

/**
 * «العطل الرسمية» — the days the municipality's office is closed (migration 0132; BF-80; docs/billing-charges-plan.md
 * §8). Art. 107's deadline moves past a listed day as past a weekend; the nightly `LatePenaltyService` reads the
 * list once per run, so an addition or a removal reaches every open penalty by the next morning, through the same
 * history rule a receipt dated earlier goes through.
 *
 * Read by every staff role (`FEE_TYPE_READ_ROLES`); kept by the manager (`FEE_TYPE_ADMIN_ROLES`), Tier 1: each
 * write and its audit row in one transaction, filed as `PublicHoliday`. A day is listed once
 * (`PUBLIC_HOLIDAY_DAY_TAKEN`); a wrong one is corrected or deleted, and the audit trail keeps every version.
 */
@Injectable()
export class PublicHolidaysService {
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

  /** The whole list, oldest day first. */
  async list(): Promise<PublicHolidayView[]> {
    const rows = await this.db.publicHoliday.findMany({ select: HOLIDAY_SELECT, orderBy: { day: 'asc' } });
    return rows.map(toView);
  }

  async create(input: CreatePublicHolidayInput, actor: StaffActor): Promise<PublicHolidayView> {
    try {
      return await runInTenantTransaction(this.tenantContext, async () => {
        const created = await this.db.publicHoliday.create({
          data: { day: asDate(input.day), nameAr: input.nameAr, nameEn: textOrNull(input.nameEn), createdById: actor.id },
          select: HOLIDAY_SELECT,
        });
        await this.audit.recordInTransaction({
          actorId: actor.id,
          actorType: 'STAFF',
          actorRole: actor.role,
          action: 'PUBLIC_HOLIDAY_CREATED',
          entityType: 'PublicHoliday',
          entityId: created.id,
          after: audited(created),
        });
        return toView(created);
      });
    } catch (error) {
      throw dayTaken(error, input.day);
    }
  }

  async update(id: string, input: UpdatePublicHolidayInput, actor: StaffActor): Promise<PublicHolidayView> {
    try {
      return await runInTenantTransaction(this.tenantContext, async () => {
        const before = await this.findOrThrow(id);
        const updated = await this.db.publicHoliday.update({
          where: { id },
          data: {
            ...(input.day !== undefined ? { day: asDate(input.day) } : {}),
            ...(input.nameAr !== undefined ? { nameAr: input.nameAr } : {}),
            ...(input.nameEn !== undefined ? { nameEn: textOrNull(input.nameEn) } : {}),
          },
          select: HOLIDAY_SELECT,
        });
        await this.audit.recordInTransaction({
          actorId: actor.id,
          actorType: 'STAFF',
          actorRole: actor.role,
          action: 'PUBLIC_HOLIDAY_UPDATED',
          entityType: 'PublicHoliday',
          entityId: id,
          before: audited(before),
          after: audited(updated),
        });
        return toView(updated);
      });
    } catch (error) {
      throw dayTaken(error, input.day ?? '');
    }
  }

  async remove(id: string, actor: StaffActor): Promise<void> {
    await runInTenantTransaction(this.tenantContext, async () => {
      const before = await this.findOrThrow(id);
      await this.db.publicHoliday.delete({ where: { id } });
      await this.audit.recordInTransaction({
        actorId: actor.id,
        actorType: 'STAFF',
        actorRole: actor.role,
        action: 'PUBLIC_HOLIDAY_DELETED',
        entityType: 'PublicHoliday',
        entityId: id,
        before: audited(before),
      });
    });
  }

  /** The row, locked for the write that follows, or the coded refusal. */
  private async findOrThrow(id: string): Promise<HolidayRow> {
    const locked = await this.db.$queryRaw<HolidayRow[]>`
      SELECT "id"::text AS "id", "day", "nameAr", "nameEn"
        FROM ${this.S}"public_holidays" WHERE "id" = ${id}::uuid FOR UPDATE
    `;
    const row = locked[0];
    if (!row) throw new NotFoundError({ code: 'PUBLIC_HOLIDAY_NOT_FOUND', message: 'This holiday is not on the list.' });
    return row;
  }
}

/** A day already listed is the unique index's refusal, said with a code; anything else passes through. */
function dayTaken(error: unknown, day: string): unknown {
  if (isUniqueViolationOn(error, 'day')) {
    return new ConflictError({
      code: 'PUBLIC_HOLIDAY_DAY_TAKEN',
      message: 'This day is already on the holiday list.',
      params: { day },
    });
  }
  return error;
}
