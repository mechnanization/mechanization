import { citizenDisplayName } from '@mechanization/shared-schemas';
import { Injectable } from '@nestjs/common';
import type {
  Case,
  CaseCensusLinks,
  CaseListFilter,
  CaseRegisterCounts,
  CaseRepository,
} from '../../domain/interfaces/case-repository.interface';
import { TenantContextService } from '../context/tenant-context.service';
import { withConnectionRetry } from '../prisma/with-connection-retry';

type CaseRow = {
  id: string;
  notes: string;
  propertyNumber: string | null;
  neighborhood: string | null;
  propertyType: string | null;
  buildingName: string | null;
  floor: string | null;
  side: string | null;
  landType: string | null;
  tentLocation: string | null;
  status: string;
  caseType: string;
  buildingId: string | null;
  building: { code: string } | null;
  unitId: string | null;
  unit: {
    unitCode: string;
    unitStatus: string | null;
    occupancies: Array<{
      citizenId: string;
      role: string;
      citizen: { firstName: string; lastName: string; residence: string };
    }>;
  } | null;
  damageAssessmentId: string | null;
  scheduledRevisitAt: Date | null;
  resolvedCitizenId: string | null;
  resolvedCitizen: { firstName: string; lastName: string; residence: string } | null;
  resolvedAt: Date | null;
  createdById: string | null;
  createdBy: { firstName: string; lastName: string } | null;
  createdAt: Date;
  updatedAt: Date;
};

function toDomain(row: CaseRow): Case {
  return {
    id: row.id,
    notes: row.notes,
    propertyNumber: row.propertyNumber,
    neighborhood: row.neighborhood,
    propertyType: row.propertyType,
    buildingName: row.buildingName,
    floor: row.floor,
    side: row.side,
    landType: row.landType,
    tentLocation: row.tentLocation,
    status: row.status as Case['status'],
    caseType: row.caseType,
    buildingId: row.buildingId,
    buildingCode: row.building?.code ?? null,
    unitId: row.unitId,
    unitCode: row.unit?.unitCode ?? null,
    unitStatus: row.unit?.unitStatus ?? null,
    unitOccupants: (row.unit?.occupancies ?? []).map((occupancy) => ({
      citizenId: occupancy.citizenId,
      // «ورثة المرحوم …» for an estate (0076).
      name: citizenDisplayName(occupancy.citizen, { middleName: false }),
      role: occupancy.role as Case['unitOccupants'][number]['role'],
    })),
    damageAssessmentId: row.damageAssessmentId,
    scheduledRevisitAt: row.scheduledRevisitAt,
    resolvedCitizenId: row.resolvedCitizenId,
    resolvedCitizenName: row.resolvedCitizen ? citizenDisplayName(row.resolvedCitizen, { middleName: false }) : null,
    resolvedAt: row.resolvedAt,
    createdById: row.createdById,
    createdByName: row.createdBy ? `${row.createdBy.firstName} ${row.createdBy.lastName}` : null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

const includeRelations = {
  createdBy: { select: { firstName: true, lastName: true } },
  resolvedCitizen: { select: { firstName: true, lastName: true, residence: true } },
  // Codes rather than whole rows: a case list shows «A-1042-B · 0304» and
  // nothing else about the structure, and joining the full building onto every
  // case would carry a unit matrix into a table that never draws one.
  building: { select: { code: true } },
  unit: {
    select: {
      unitCode: true,
      unitStatus: true,
      // Who is on the flat now — a handful of rows at most, read for the case's actions.
      occupancies: {
        where: { toDate: null },
        select: { citizenId: true, role: true, citizen: { select: { firstName: true, lastName: true, residence: true } } },
        orderBy: { fromDate: 'asc' },
      },
    },
  },
} as const;

/**
 * The list's filters as a `where`; every one optional, and they compose.
 *
 * `zoneParcels` is the sector's parcels, read by the caller (`zoneParcels`):
 * a case carries a رقم العقار, never a sector, and membership lives in
 * `Zone.parcelNumbers` alone (D13). Both are saved trimmed and in Latin
 * digits, so they compare as they are. The rest of the page's narrowing sits
 * under `AND` so that it composes with `propertyNumber` and `caseType`
 * instead of overwriting them.
 */
function caseWhere(filter?: CaseListFilter, zoneParcels?: readonly string[]) {
  const search = filter?.search?.trim();
  const buildingCode = filter?.buildingCode?.trim();
  const insensitive = 'insensitive' as const;
  return {
    ...(filter?.propertyNumber ? { propertyNumber: filter.propertyNumber } : {}),
    ...(filter?.status ? { status: filter.status as never } : {}),
    ...(filter?.caseType ? { caseType: filter.caseType as never } : {}),
    ...(filter?.buildingId ? { buildingId: filter.buildingId } : {}),
    ...(filter?.unitId ? { unitId: filter.unitId } : {}),
    ...(filter?.from || filter?.to
      ? {
          createdAt: {
            ...(filter.from ? { gte: filter.from } : {}),
            ...(filter.to ? { lte: filter.to } : {}),
          },
        }
      : {}),
    AND: [
      ...(filter?.caseTypes?.length ? [{ caseType: { in: filter.caseTypes as never } }] : []),
      ...(zoneParcels ? [{ propertyNumber: { in: [...zoneParcels] } }] : []),
      ...(buildingCode ? [{ building: { code: { contains: buildingCode, mode: insensitive } } }] : []),
      ...(search
        ? [
            {
              OR: [
                { notes: { contains: search, mode: insensitive } },
                { neighborhood: { contains: search, mode: insensitive } },
                { propertyNumber: { contains: search, mode: insensitive } },
              ],
            },
          ]
        : []),
    ],
  };
}

@Injectable()
export class PrismaCaseRepository implements CaseRepository {
  constructor(private readonly tenantContext: TenantContextService) {}

  private get db() {
    return this.tenantContext.prisma;
  }

  /** The sector's parcels when the filter names one; an unknown sector has none, so it matches nothing. */
  private async zoneParcels(filter?: CaseListFilter): Promise<string[] | undefined> {
    if (!filter?.zoneId) return undefined;
    const zone = await withConnectionRetry(() =>
      this.db.zone.findUnique({ where: { id: filter.zoneId }, select: { parcelNumbers: true } }),
    );
    return zone?.parcelNumbers ?? [];
  }

  async findAll(filter?: CaseListFilter): Promise<Case[]> {
    const where = caseWhere(filter, await this.zoneParcels(filter));
    const rows = await withConnectionRetry(() =>
      this.db.case.findMany({ where, include: includeRelations, orderBy: { createdAt: 'desc' } }),
    );
    return rows.map((row) => toDomain(row as unknown as CaseRow));
  }

  /*
    `id` breaks a tie on `createdAt`, so a page boundary between two cases
    opened in the same millisecond cannot show one twice and the other never.
  */
  async findPage(
    filter: CaseListFilter,
    page: { limit: number; offset: number },
  ): Promise<{ items: Case[]; total: number }> {
    const where = caseWhere(filter, await this.zoneParcels(filter));
    const [rows, total] = await withConnectionRetry(() =>
      Promise.all([
        this.db.case.findMany({
          where,
          include: includeRelations,
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: page.limit,
          skip: page.offset,
        }),
        this.db.case.count({ where }),
      ]),
    );
    return { items: rows.map((row) => toDomain(row as unknown as CaseRow)), total };
  }

  /*
    Counted on the server so the cases page can page: it used to load every
    case to count its queues and the resolved ones, and a page of them would
    have made those figures the page's.
  */
  async counts(): Promise<CaseRegisterCounts> {
    const [groups, resolved, resolvedLinked] = await withConnectionRetry(() =>
      Promise.all([
        this.db.case.groupBy({ by: ['caseType'], _count: { _all: true } }),
        this.db.case.count({ where: { status: 'RESOLVED' as never } }),
        this.db.case.count({ where: { status: 'RESOLVED' as never, resolvedCitizenId: { not: null } } }),
      ]),
    );
    const byType: Record<string, number> = {};
    let total = 0;
    for (const group of groups) {
      byType[group.caseType] = group._count._all;
      total += group._count._all;
    }
    return { total, byType, resolved, resolvedLinked };
  }

  async findById(id: string): Promise<Case | null> {
    const row = await withConnectionRetry(() =>
      this.db.case.findUnique({ where: { id }, include: includeRelations }),
    );
    return row ? toDomain(row as unknown as CaseRow) : null;
  }

  async findByClientRequestId(clientRequestId: string): Promise<Case | null> {
    const row = await withConnectionRetry(() =>
      this.db.case.findUnique({ where: { clientRequestId }, include: includeRelations }),
    );
    return row ? toDomain(row as unknown as CaseRow) : null;
  }

  async create(input: {
    notes: string;
    propertyNumber?: string;
    neighborhood?: string;
    propertyType?: string;
    buildingName?: string;
    floor?: string;
    side?: string;
    landType?: string;
    tentLocation?: string;
    createdById?: string;
    clientRequestId?: string;
  } & CaseCensusLinks): Promise<Case> {
    const row = await this.db.case.create({
      data: {
        notes: input.notes,
        propertyNumber: input.propertyNumber ?? null,
        neighborhood: input.neighborhood ?? null,
        propertyType: (input.propertyType as never) ?? null,
        buildingName: input.buildingName ?? null,
        floor: input.floor ?? null,
        side: input.side ?? null,
        landType: (input.landType as never) ?? null,
        tentLocation: input.tentLocation ?? null,
        createdById: input.createdById ?? null,
        ...(input.caseType ? { caseType: input.caseType as never } : {}),
        buildingId: input.buildingId ?? null,
        unitId: input.unitId ?? null,
        damageAssessmentId: input.damageAssessmentId ?? null,
        scheduledRevisitAt: input.scheduledRevisitAt ?? null,
        clientRequestId: input.clientRequestId ?? null,
      },
      include: includeRelations,
    });
    return toDomain(row as unknown as CaseRow);
  }

  /**
   * Closes every case still open against a unit.
   *
   * `updateMany` in one statement rather than read-then-write per row: this
   * runs on the occupancy path, which is already doing several writes, and the
   * set it targets is "whatever is still open right now" — a value that a
   * separate read could only make stale.
   *
   * `SCHEDULED` is included in the target set on purpose. A revisit that was
   * arranged for a flat somebody has since been recorded in is a visit nobody
   * needs to make; leaving it would put an officer back at a door the
   * municipality has already been through.
   */
  async resolveOpenForUnit(unitId: string, citizenId: string): Promise<number> {
    const result = await this.db.case.updateMany({
      /*
        «تعارض في حالة الوحدة» is not answered by a person being recorded here —
        it asks whether the flat's records agree, and only `settleUnit`, which
        re-checks them, may close it. Closing it here would drop the review the
        moment an officer recorded, say, the owner of a flat marked «مؤجرة»
        with no tenant, while the missing tenant was still missing.
      */
      where: {
        unitId,
        status: { in: ['OPEN', 'SCHEDULED'] as never },
        caseType: { not: 'STATUS_CONFLICT' as never },
      },
      data: {
        status: 'RESOLVED',
        resolvedCitizenId: citizenId,
        resolvedAt: new Date(),
        // The arrangement is void either way; leaving the date would have the
        // cases page still listing a revisit for a closed case.
        scheduledRevisitAt: null,
      },
    });
    return result.count;
  }

  /**
   * Closes the «شاغرة قيد التحقق» items a confirmed vacancy has just answered.
   *
   * The sibling of `resolveOpenForUnit`, narrowed in the one way that matters:
   * by case *type*. That one is called when a person is recorded in a flat,
   * which answers every open question about it; this one is called when the
   * flat is confirmed empty, which answers exactly one — «شاغرة قيد التحقق» —
   * and says nothing about a refused entry, an ownership dispute or a note
   * somebody left for the next officer.
   *
   * No `resolvedCitizenId`: there is no citizen. A vacancy is resolved by the
   * absence of one, and writing somebody's id into that column to satisfy the
   * shape would put a name on a case they had nothing to do with.
   */
  async resolveVacancyCasesForUnit(unitId: string): Promise<number> {
    const result = await this.db.case.updateMany({
      where: {
        unitId,
        caseType: 'VACANT_UNCONFIRMED' as never,
        status: { in: ['OPEN', 'SCHEDULED'] as never },
      },
      data: { status: 'RESOLVED', resolvedAt: new Date(), scheduledRevisitAt: null },
    });
    return result.count;
  }

  async update(
    id: string,
    input: {
      notes?: string;
      propertyNumber?: string | null;
      neighborhood?: string | null;
      propertyType?: string | null;
      buildingName?: string | null;
      floor?: string | null;
      side?: string | null;
      landType?: string | null;
      tentLocation?: string | null;
      status?: string;
      resolvedCitizenId?: string | null;
      resolvedAt?: Date | null;
    } & CaseCensusLinks,
  ): Promise<Case> {
    const row = await this.db.case.update({
      where: { id },
      data: {
        ...(input.notes !== undefined ? { notes: input.notes } : {}),
        ...(input.propertyNumber !== undefined ? { propertyNumber: input.propertyNumber } : {}),
        ...(input.neighborhood !== undefined ? { neighborhood: input.neighborhood } : {}),
        ...(input.propertyType !== undefined ? { propertyType: input.propertyType as never } : {}),
        ...(input.buildingName !== undefined ? { buildingName: input.buildingName } : {}),
        ...(input.floor !== undefined ? { floor: input.floor } : {}),
        ...(input.side !== undefined ? { side: input.side } : {}),
        ...(input.landType !== undefined ? { landType: input.landType as never } : {}),
        ...(input.tentLocation !== undefined ? { tentLocation: input.tentLocation } : {}),
        ...(input.status !== undefined ? { status: input.status as never } : {}),
        ...(input.resolvedCitizenId !== undefined
          ? { resolvedCitizenId: input.resolvedCitizenId }
          : {}),
        ...(input.resolvedAt !== undefined ? { resolvedAt: input.resolvedAt } : {}),
        ...(input.caseType !== undefined ? { caseType: input.caseType as never } : {}),
        ...(input.buildingId !== undefined ? { buildingId: input.buildingId } : {}),
        ...(input.unitId !== undefined ? { unitId: input.unitId } : {}),
        ...(input.damageAssessmentId !== undefined
          ? { damageAssessmentId: input.damageAssessmentId }
          : {}),
        ...(input.scheduledRevisitAt !== undefined
          ? { scheduledRevisitAt: input.scheduledRevisitAt }
          : {}),
      },
      include: includeRelations,
    });
    return toDomain(row as unknown as CaseRow);
  }

  async delete(id: string): Promise<void> {
    await this.db.case.delete({ where: { id } });
  }
}
