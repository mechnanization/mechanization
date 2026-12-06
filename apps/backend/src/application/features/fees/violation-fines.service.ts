import { Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import {
  citizenDisplayName,
  municipalToday,
  type CancelViolationFineInput,
  type FeeAssessment,
  type ListViolationFinesQuery,
  type RecordViolationFineInput,
  type ViolationFineSummary,
  type ViolationFineView,
  type ViolationFinesPage,
} from '@mechanization/shared-schemas';
import { Prisma } from '../../../generated/tenant-client';
import { TenantContextService } from '../../../infrastructure/context/tenant-context.service';
import { runInTenantTransaction } from '../../../infrastructure/context/tenant-transaction';
import { tenantSchemaRef } from '../../../infrastructure/prisma/tenant-schema-ref';
import { isUniqueViolationOn } from '../../../infrastructure/prisma/prisma-errors';
import { parcelNumberKey } from '../../../domain/interfaces/parcel-repository.interface';
import { APP_CONFIG } from '../../common/app.config';
import { allocateDocumentNumber } from '../../common/document-number';
import { ConflictError, NotFoundError } from '../../common/exceptions';
import { EVENTS, publish } from '../../common/events';
import { StaffActor } from '../../common/actor';
import { AuditService } from '../audit/audit.service';
import { BillLifecycleService } from './bill-lifecycle.service';
import { FeesService } from './fees.service';

/**
 * «غرامة مخالفة» — a fine decided, not computed (migration 0130; BF-41; decisions D9–D11 of 2026-12-01, S4 of 2026-12-03;
 * docs/billing-charges-plan.md §7).
 *
 * **Record** (`FEE_ISSUE_ROLES`): the person, the type, the amount, the reference (required), the date of the violation and
 * optionally one of his units or a رقم العقار one of his cards is on. It is `PENDING_APPROVAL` and owes nothing: no bill, no
 * charge, no number. A retry key is kept, so a lost answer pressed again is answered with the first fine.
 *
 * **Approve** (the manager): the fine takes its «FIN-YYMM-NNNN» number (its own book, S4) and raises one bill and one
 * `FINE` charge in the same transaction, behind the fine's row lock, so it can be approved once. The bill is due the day it
 * is approved, reports under the fine's own revenue line, and is never penalised (the late penalty skips a `FINE`). A fine
 * tied to a property carries its رقم العقار on the bill's line, which is what «المستحق على عقار» and «براءة ذمة» read.
 *
 * **Cancel** (the manager), only with a reason, before or after approval: it then owes nothing and keeps its record. An
 * approved fine is cancelled by cancelling its bill (`BillLifecycleService.cancelBill`), which refuses while money is on it,
 * so the receipts are reversed at the counter first; the bill's charge is cancelled with it.
 *
 * Every act is Tier 1, written in its transaction.
 */

/** What a fine read selects: the person, the type, the property, the people who acted and the bill's payment. */
const FINE_INCLUDE = {
  citizen: { select: { firstName: true, lastName: true, residence: true } },
  violationType: { select: { id: true, nameAr: true, nameEn: true } },
  unit: { select: { unitCode: true } },
  recordedBy: { select: { firstName: true, lastName: true } },
  approvedBy: { select: { firstName: true, lastName: true } },
  cancelledBy: { select: { firstName: true, lastName: true } },
  bill: { select: { paidAmount: true } },
} as const;

type FineRow = Prisma.ViolationFineGetPayload<{ include: typeof FINE_INCLUDE }>;

const dayOf = (date: Date | null): string | null => (date ? date.toISOString().slice(0, 10) : null);
const atMidnightUtc = (day: string): Date => new Date(`${day}T00:00:00.000Z`);
const staffName = (person: { firstName: string | null; lastName: string | null } | null): string | null =>
  person ? [person.firstName, person.lastName].filter(Boolean).join(' ') || null : null;

function toView(row: FineRow): ViolationFineView {
  return {
    id: row.id,
    number: row.number,
    status: row.status,
    citizen: { id: row.citizenId, name: citizenDisplayName(row.citizen, { middleName: false }) },
    type: { id: row.violationType.id, nameAr: row.violationType.nameAr, nameEn: row.violationType.nameEn },
    amount: Number(row.amount),
    currency: row.currency,
    referenceNumber: row.referenceNumber,
    referenceDate: dayOf(row.referenceDate),
    violationDate: dayOf(row.violationDate)!,
    reason: row.reason,
    property:
      row.unitId || row.propertyEntryId || row.propertyNumber
        ? { unitId: row.unitId, unitCode: row.unit?.unitCode ?? null, propertyNumber: row.propertyNumber }
        : null,
    recordedAt: row.recordedAt.toISOString(),
    recordedByName: staffName(row.recordedBy),
    approvedAt: row.approvedAt?.toISOString() ?? null,
    approvedByName: staffName(row.approvedBy),
    cancelledAt: row.cancelledAt?.toISOString() ?? null,
    cancelledByName: staffName(row.cancelledBy),
    cancellationReason: row.cancellationReason,
    billId: row.billId,
    paidAmount: row.bill ? Number(row.bill.paidAmount) : null,
  };
}

/** The bill's title: what it is and what it rests on, as the counter and the citizen's file read it. */
function fineBillTitle(typeNameAr: string, referenceNumber: string): string {
  return `غرامة مخالفة — ${typeNameAr} — ${referenceNumber}`;
}

/**
 * The bill's assessment: a fine has no rate, area or units, so it is one line carrying the property it is tied to, which
 * is what lets «المستحق على عقار» (`parcelShareOf`) and so «براءة ذمة» see it, as an old debt's bill is (`arrearsAssessment`).
 * No line when it is tied to nothing.
 */
function fineAssessment(fine: { amount: number; propertyNumber: string | null; unitCode: string | null }): FeeAssessment {
  return {
    basis: 'FLAT',
    rate: fine.amount,
    unitCount: fine.propertyNumber ? 1 : 0,
    totalArea: 0,
    excludedUnitCount: 0,
    heldUnitCount: 0,
    uninhabitableUnitCount: 0,
    lines: fine.propertyNumber
      ? [{ propertyNumber: fine.propertyNumber, propertyType: 'FINE', unitType: null, unitArea: null, unitCode: fine.unitCode }]
      : [],
  } as unknown as FeeAssessment;
}

@Injectable()
export class ViolationFinesService {
  constructor(
    private readonly tenantContext: TenantContextService,
    private readonly audit: AuditService,
    private readonly fees: FeesService,
    private readonly bills: BillLifecycleService,
    private readonly events: EventEmitter2,
  ) {}

  private get db() {
    return this.tenantContext.prisma;
  }

  private get S() {
    return tenantSchemaRef(this.tenantContext.schemaName);
  }

  // ─────────────────────────────────  reads  ─────────────────────────────────

  /** A page of fines: the queue waiting for the manager, one person's, or the register; newest recorded first. */
  async list(query: ListViolationFinesQuery): Promise<ViolationFinesPage> {
    const search = query.search?.trim();
    const where: Prisma.ViolationFineWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.citizenId ? { citizenId: query.citizenId } : {}),
      ...(search
        ? { OR: [{ referenceNumber: { contains: search, mode: 'insensitive' } }, { number: { contains: search, mode: 'insensitive' } }] }
        : {}),
    };
    const [rows, total] = await Promise.all([
      this.db.violationFine.findMany({
        where,
        include: FINE_INCLUDE,
        orderBy: [{ recordedAt: 'desc' }, { id: 'desc' }],
        skip: query.offset,
        take: query.limit,
      }),
      this.db.violationFine.count({ where }),
    ]);
    return { items: rows.map(toView), total };
  }

  async get(id: string): Promise<ViolationFineView> {
    const row = await this.db.violationFine.findUnique({ where: { id }, include: FINE_INCLUDE });
    if (!row) throw new NotFoundError({ code: 'VIOLATION_FINE_NOT_FOUND', message: 'This fine does not exist.' });
    return toView(row);
  }

  /**
   * Fines apart from fees (D11): what is waiting, what is approved and what it has brought in, what is cancelled. The
   * approved fines' bills are summed here and nowhere in the fee figures' own lines.
   */
  async summary(): Promise<ViolationFineSummary> {
    const [byStatus, bills] = await Promise.all([
      this.db.violationFine.groupBy({ by: ['status'], _count: { _all: true }, _sum: { amount: true } }),
      this.db.citizenPayment.aggregate({
        where: { violationFine: { is: { status: 'APPROVED' } }, paymentStatus: { not: 'CANCELLED' } },
        _sum: { amount: true, paidAmount: true, writeOffAmount: true },
      }),
    ]);
    const of = (status: string) => {
      const row = byStatus.find((candidate) => candidate.status === status);
      return { count: row?._count._all ?? 0, amount: Number(row?._sum.amount ?? 0) };
    };
    const collected = Number(bills._sum.paidAmount ?? 0);
    const owed = Number(bills._sum.amount ?? 0) - collected - Number(bills._sum.writeOffAmount ?? 0);
    return { pending: of('PENDING_APPROVAL'), approved: { ...of('APPROVED'), collected, owed }, cancelled: of('CANCELLED') };
  }

  // ─────────────────────────────────  record  ────────────────────────────────

  async record(input: RecordViolationFineInput, actor: StaffActor): Promise<ViolationFineView> {
    const first = await this.replay(input);
    if (first) return first;

    try {
      return await runInTenantTransaction(this.tenantContext, async () => {
        // Two presses of one key meet here: the second finds the first's fine and answers from it.
        const lockKey = `${this.tenantContext.schemaName}:violation-fine:${input.clientRequestId.toLowerCase()}`;
        await this.db.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`;
        const raced = await this.replay(input);
        if (raced) return raced;

        const citizenId = await this.fees.chargeableCitizen(input.citizenId);
        const type = await this.db.violationType.findUnique({
          where: { id: input.violationTypeId },
          select: { id: true, nameAr: true, isActive: true },
        });
        if (!type) {
          throw new NotFoundError({ code: 'VIOLATION_TYPE_NOT_FOUND', message: 'This violation type does not exist.' });
        }
        if (!type.isActive) {
          throw new ConflictError({
            code: 'VIOLATION_TYPE_INACTIVE',
            message: 'This violation type is switched off; no fine is recorded under it.',
            params: { name: type.nameAr },
          });
        }
        const property = await this.resolveProperty(citizenId, input);

        const created = await this.db.violationFine.create({
          data: {
            citizenId,
            violationTypeId: type.id,
            amount: input.amount,
            referenceNumber: input.referenceNumber,
            referenceDate: input.referenceDate ? atMidnightUtc(input.referenceDate) : null,
            violationDate: atMidnightUtc(input.violationDate),
            reason: input.reason?.trim() || null,
            unitId: property?.unitId ?? null,
            propertyEntryId: property?.propertyEntryId ?? null,
            propertyNumber: property?.propertyNumber ?? null,
            recordedById: actor.id,
            clientRequestId: input.clientRequestId,
          },
          include: FINE_INCLUDE,
        });
        await this.audit.recordInTransaction({
          actorId: actor.id,
          actorType: 'STAFF',
          actorRole: actor.role,
          action: 'VIOLATION_FINE_RECORDED',
          entityType: 'ViolationFine',
          entityId: created.id,
          after: {
            citizenId,
            violationTypeId: type.id,
            amount: input.amount,
            referenceNumber: created.referenceNumber,
            violationDate: input.violationDate,
            propertyNumber: created.propertyNumber,
            unitId: created.unitId,
            status: created.status,
          },
        });
        return toView(created);
      });
    } catch (error) {
      // A press that raced the first outside the lock's reach: the unique index refused it, the first fine answers.
      if (isUniqueViolationOn(error, 'clientRequestId')) {
        const first = await this.replay(input);
        if (first) return first;
      }
      throw error;
    }
  }

  /**
   * The fine a retry key already recorded, or null. A key names one act: this person, type, amount, reference, dates and
   * property. The same press again is answered with the first fine, `replayed`; any of them changed under the key is refused
   * (`VIOLATION_FINE_REQUEST_REUSED`, naming the first fine), because an answer of the first would tell the clerk the corrected
   * fine was recorded.
   */
  private async replay(input: RecordViolationFineInput): Promise<ViolationFineView | null> {
    const row = await this.db.violationFine.findUnique({ where: { clientRequestId: input.clientRequestId }, include: FINE_INCLUDE });
    if (!row) return null;
    const view = toView(row);
    const same =
      row.citizenId.toLowerCase() === input.citizenId.toLowerCase() &&
      row.violationTypeId.toLowerCase() === input.violationTypeId.toLowerCase() &&
      Number(row.amount) === input.amount &&
      row.referenceNumber === input.referenceNumber &&
      view.violationDate === input.violationDate &&
      view.referenceDate === (input.referenceDate ?? null) &&
      (row.reason ?? null) === (input.reason?.trim() || null) &&
      (input.unitId ? [row.unitId, row.propertyEntryId].some((id) => id?.toLowerCase() === input.unitId!.toLowerCase()) : true) &&
      (input.propertyNumber ? row.propertyNumber === parcelNumberKey(input.propertyNumber) : true) &&
      (!input.unitId && !input.propertyNumber ? !row.unitId && !row.propertyEntryId && !row.propertyNumber : true);
    if (!same) {
      throw new ConflictError({
        code: 'VIOLATION_FINE_REQUEST_REUSED',
        message: 'This request id was already used to record a different fine.',
        details: { fineId: row.id },
      });
    }
    return { ...view, replayed: true };
  }

  /**
   * The property a fine is tied to, checked against what the person holds today (the units billing would charge him for,
   * `FeesService.chargeableUnitsOf`): a unit by the id his list gives (a census unit's, a card line's or a card's), or a
   * رقم العقار one of his units is on. A unit or parcel that is not his is refused: a fine on a neighbour's flat would block
   * the neighbour's clearance. Null when the fine is tied to nothing.
   */
  private async resolveProperty(
    citizenId: string,
    input: Pick<RecordViolationFineInput, 'unitId' | 'propertyNumber'>,
  ): Promise<{ unitId: string | null; propertyEntryId: string | null; propertyNumber: string | null } | null> {
    if (!input.unitId && !input.propertyNumber) return null;
    const held = await this.fees.chargeableUnitsOf(citizenId, municipalToday());
    const notHeld = () =>
      new ConflictError({
        code: 'VIOLATION_FINE_PROPERTY_NOT_HELD',
        message: 'The property the fine names is not one this person holds.',
      });

    if (input.unitId) {
      const wanted = input.unitId.toLowerCase();
      const unit = held.find((row) => row.id.toLowerCase() === wanted);
      if (!unit) throw notHeld();
      // The id is a census unit's, a card line's or a card's: find which, so the fine keeps the key that survives.
      const census = await this.db.unit.findUnique({ where: { id: unit.id }, select: { id: true } });
      if (census) return { unitId: census.id, propertyEntryId: null, propertyNumber: unit.propertyNumber ?? null };
      const line = await this.db.buildingUnit.findUnique({ where: { id: unit.id }, select: { propertyEntryId: true } });
      if (line) return { unitId: null, propertyEntryId: line.propertyEntryId, propertyNumber: unit.propertyNumber ?? null };
      const card = await this.db.propertyEntry.findUnique({ where: { id: unit.id }, select: { id: true } });
      if (card) return { unitId: null, propertyEntryId: card.id, propertyNumber: unit.propertyNumber ?? null };
      throw notHeld();
    }

    const parcel = parcelNumberKey(input.propertyNumber!);
    if (!held.some((row) => row.propertyNumber !== null && parcelNumberKey(row.propertyNumber) === parcel)) throw notHeld();
    return { unitId: null, propertyEntryId: null, propertyNumber: parcel };
  }

  // ─────────────────────────────────  approve  ───────────────────────────────

  async approve(id: string, actor: StaffActor): Promise<ViolationFineView> {
    const { view, raised } = await runInTenantTransaction(this.tenantContext, async () => {
      const tx = this.db as Prisma.TransactionClient;
      // The row, locked: two presses of «اعتماد» take turns, and the second finds it approved.
      await tx.$queryRaw`SELECT 1 FROM ${this.S}"violation_fines" WHERE "id" = ${id}::uuid FOR UPDATE`;
      const fine = await tx.violationFine.findUnique({ where: { id }, include: FINE_INCLUDE });
      if (!fine) throw new NotFoundError({ code: 'VIOLATION_FINE_NOT_FOUND', message: 'This fine does not exist.' });
      if (fine.status !== 'PENDING_APPROVAL') {
        throw new ConflictError({
          code: 'VIOLATION_FINE_NOT_PENDING',
          message: 'Only a fine waiting for approval can be approved.',
          params: { status: fine.status },
        });
      }
      if (APP_CONFIG.violationFines.approverMustDifferFromRecorder && fine.recordedById === actor.id) {
        throw new ConflictError({
          code: 'VIOLATION_FINE_SELF_APPROVAL',
          message: 'Whoever recorded a fine does not approve it.',
        });
      }
      // Asked again: the file may have been archived or folded into another since the fine was recorded.
      await this.fees.chargeableCitizen(fine.citizenId);

      const approvedAt = new Date();
      const number = await allocateDocumentNumber(tx, this.S, 'FINE');
      const amount = Number(fine.amount);
      const unitCode = fine.unit?.unitCode ?? null;
      const bill = await tx.citizenPayment.create({
        data: {
          citizenId: fine.citizenId,
          title: fineBillTitle(fine.violationType.nameAr, fine.referenceNumber),
          amount,
          // Owed from the day it is approved: a fine has no period and no grace, and none is penalised.
          dueDate: atMidnightUtc(municipalToday()),
          periodKey: 'ONCE',
          invoiceNumber: number,
          issuedById: actor.id,
          assessment: fineAssessment({ amount, propertyNumber: fine.propertyNumber, unitCode }) as unknown as Prisma.InputJsonObject,
        },
        select: { id: true },
      });
      await tx.feeCharge.create({
        data: {
          kind: 'FINE',
          feeTypeId: null,
          feeNoticeId: null,
          periodKey: 'ONCE',
          // The key survives the card being deleted: a unit by its census id, else the card; none for a person-level fine.
          unitKey: fine.unitId ? `unit:${fine.unitId}` : fine.propertyEntryId ? `card:${fine.propertyEntryId}` : null,
          unitId: fine.unitId,
          propertyEntryId: fine.unitId ? null : fine.propertyEntryId,
          liableCitizenId: fine.citizenId,
          amount,
          currency: fine.currency,
          line: { propertyNumber: fine.propertyNumber, unitCode } as Prisma.InputJsonObject,
          billId: bill.id,
          violationFineId: fine.id,
          raisedAt: approvedAt,
          raisedById: actor.id,
        },
      });
      const approved = await tx.violationFine.update({
        where: { id },
        data: { status: 'APPROVED', approvedById: actor.id, approvedAt, number, billId: bill.id },
        include: FINE_INCLUDE,
      });
      await this.audit.recordInTransaction({
        actorId: actor.id,
        actorType: 'STAFF',
        actorRole: actor.role,
        action: 'VIOLATION_FINE_APPROVED',
        entityType: 'ViolationFine',
        entityId: id,
        before: { status: fine.status },
        after: {
          status: approved.status,
          number,
          billId: bill.id,
          citizenId: fine.citizenId,
          amount,
          recordedById: fine.recordedById,
        },
      });
      return { view: toView(approved), raised: { title: fineBillTitle(fine.violationType.nameAr, fine.referenceNumber), amount } };
    });

    // For the caches that count what is owed; the audit row is already written.
    publish(this.events, EVENTS.FEE_ISSUED, {
      tenantSlug: this.tenantContext.tenantSlug,
      noticeId: null,
      title: raised.title,
      amount: raised.amount,
      targetType: 'INDIVIDUAL_CITIZEN',
      issuedCount: 1,
      actorId: actor.id,
      actorRole: actor.role,
      alreadyAudited: true,
    });
    return view;
  }

  // ─────────────────────────────────  cancel  ────────────────────────────────

  async cancel(id: string, input: CancelViolationFineInput, actor: StaffActor): Promise<ViolationFineView> {
    const reason = input.reason.trim();
    return runInTenantTransaction(this.tenantContext, async () => {
      const tx = this.db as Prisma.TransactionClient;
      await tx.$queryRaw`SELECT 1 FROM ${this.S}"violation_fines" WHERE "id" = ${id}::uuid FOR UPDATE`;
      const fine = await tx.violationFine.findUnique({ where: { id }, select: { id: true, status: true, billId: true } });
      if (!fine) throw new NotFoundError({ code: 'VIOLATION_FINE_NOT_FOUND', message: 'This fine does not exist.' });
      if (fine.status === 'CANCELLED') {
        throw new ConflictError({ code: 'VIOLATION_FINE_ALREADY_CANCELLED', message: 'This fine has already been cancelled.' });
      }
      // An approved fine is a bill: cancelling it is cancelling the bill (and its charge), which refuses while money is
      // on it (BILL_CANCEL_HAS_PAYMENTS) and while a claim waits, so the receipts are reversed first. Joined to this
      // transaction: the bill and the fine are cancelled together or not at all.
      if (fine.status === 'APPROVED' && fine.billId) await this.bills.cancelBill(fine.billId, reason, actor);

      const cancelled = await tx.violationFine.update({
        where: { id },
        data: { status: 'CANCELLED', cancelledById: actor.id, cancelledAt: new Date(), cancellationReason: reason },
        include: FINE_INCLUDE,
      });
      await this.audit.recordInTransaction({
        actorId: actor.id,
        actorType: 'STAFF',
        actorRole: actor.role,
        action: 'VIOLATION_FINE_CANCELLED',
        entityType: 'ViolationFine',
        entityId: id,
        before: { status: fine.status },
        after: { status: cancelled.status, number: cancelled.number, billId: cancelled.billId, reason },
      });
      return toView(cancelled);
    });
  }
}
