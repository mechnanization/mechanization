import { Injectable } from '@nestjs/common';
import type { Prisma } from '../../../generated/tenant-client';
import { ConflictError } from '../../common/exceptions';
import { AuditService } from '../audit/audit.service';
import { flagWriteFor, type FormOrder, type PlanCard, type PlanPerson } from './citizen-merge.plan';
import { planCarryForward } from './carry-forward.plan';
import { readFootprint } from './landlord-link.service';

const RECORDED_IN_ERROR = 'RECORDED_IN_ERROR';

/** The person's columns the planner reads; the attach changes none of them. */
const PERSON_SELECT = {
  id: true,
  isActive: true,
  referenceNumber: true,
  firstName: true,
  middleName: true,
  lastName: true,
  motherName: true,
  phone: true,
  whatsapp: true,
  hasNoPhone: true,
  contactPhone: true,
  gender: true,
  nationality: true,
  isLebanese: true,
  residencyNumber: true,
  residentStatus: true,
  identityDocType: true,
  identityDocNumber: true,
  civilRecordNumber: true,
  maritalStatus: true,
  bloodType: true,
  totalRegisteredMembers: true,
  actualHouseholdMembers: true,
  residence: true,
  residencePlace: true,
  livesAbroad: true,
  localContactName: true,
  localContactPhone: true,
} as const;

/**
 * Carries an earlier filing's open cards onto the filing just attached to the
 * same file (BF-62; the rules are `carry-forward.plan.ts`).
 *
 * Runs inside the filing's own transaction, handed to
 * `PrismaRegistrationRepository.submit` as its `onAttached` hook: the filing,
 * the moved cards, the ended copies, the flags and the Tier 1 audit row commit
 * together, and a refusal (`FILING_EARLIER_CARDS_CONFLICT`) leaves nothing
 * written — the officer is told which flat, and the earlier filing is corrected
 * first. The census sync after the filing then reads the newest filing whole.
 *
 * Every query goes through the transaction's client, `db`: the repository's
 * transaction is its own (ARCH-05), not the tenant scope's.
 */
@Injectable()
export class CarryForwardService {
  constructor(private readonly audit: AuditService) {}

  async onAttached(
    db: Prisma.TransactionClient,
    attached: { citizenId: string; registrationId: string },
    actorId: string | null,
  ): Promise<void> {
    const { citizenId, registrationId } = attached;
    const person = await db.user.findUniqueOrThrow({ where: { id: citizenId }, select: PERSON_SELECT });
    const registrations = await db.registration.findMany({
      where: { citizenId },
      select: {
        id: true,
        citizenId: true,
        submittedAt: true,
        createdById: true,
        referenceNumber: true,
        status: true,
        flaggedFields: true,
      },
      orderBy: { submittedAt: 'asc' },
    });
    if (registrations.length < 2) return;

    const cardRows = await db.propertyEntry.findMany({
      where: { registrationId: { in: registrations.map((registration) => registration.id) } },
      select: {
        id: true,
        registrationId: true,
        filedRegistrationId: true,
        createdAt: true,
        endedAt: true,
        occupancyType: true,
        propertyType: true,
        buildingId: true,
        propertyNumber: true,
        unitStatus: true,
        landlordCitizenId: true,
        landlordLinkMint: true,
        units: {
          select: {
            id: true,
            unitId: true,
            unitType: true,
            unitStatus: true,
            endedAt: true,
            endReason: true,
            createdAt: true,
            filedById: true,
          },
        },
      },
    });
    // Nothing open on an earlier filing: the ordinary second filing, and nothing to read further.
    if (!cardRows.some((card) => !card.endedAt && card.registrationId !== registrationId)) return;

    /*
      What tenants' links wrote onto this person's cards: read off every card naming
      them as landlord, through «إلغاء الربط»'s own reader, as the merge does.
    */
    const linkCards = await db.propertyEntry.findMany({
      where: { landlordCitizenId: citizenId },
      select: { landlordCitizenId: true, landlordLinkFootprint: true },
    });
    const linkWrittenCardIds = new Set<string>();
    for (const card of linkCards) {
      const footprint = readFootprint(card.landlordLinkFootprint, card.landlordCitizenId ?? '');
      if (!footprint) continue;
      footprint.mintedCardIds.forEach((id) => linkWrittenCardIds.add(id));
      for (const unit of footprint.units) if (unit.row) linkWrittenCardIds.add(unit.row.propertyEntryId);
    }

    const unitIds = [
      ...new Set(cardRows.flatMap((card) => card.units.map((row) => row.unitId).filter((id): id is string => Boolean(id)))),
    ];
    const buildingIds = [...new Set(cardRows.map((card) => card.buildingId).filter((id): id is string => Boolean(id)))];
    const [units, buildingUnits, buildings] = await Promise.all([
      db.unit.findMany({ where: { id: { in: unitIds } }, select: { id: true, unitCode: true } }),
      db.unit.findMany({ where: { buildingId: { in: buildingIds } }, select: { id: true, buildingId: true, unitCode: true } }),
      db.building.findMany({ where: { id: { in: buildingIds } }, select: { id: true, code: true } }),
    ]);
    const unitCodes = new Map([...units, ...buildingUnits].map((unit) => [unit.id, unit.unitCode]));
    const buildingCodes = new Map(buildings.map((building) => [building.id, building.code]));
    const perBuilding = new Map<string, string[]>();
    for (const unit of buildingUnits) perBuilding.set(unit.buildingId, [...(perBuilding.get(unit.buildingId) ?? []), unit.id]);

    const formOrder = new Map<string, FormOrder>();
    for (const registration of registrations) formOrder.set(registration.id, await formOrderOf(db, registration.id));

    const cards: PlanCard[] = cardRows.map((card) => ({
      id: card.id,
      registrationId: card.registrationId,
      filedRegistrationId: card.filedRegistrationId,
      createdAt: card.createdAt,
      endedAt: card.endedAt,
      occupancyType: card.occupancyType,
      propertyType: card.propertyType,
      buildingId: card.buildingId,
      propertyNumber: card.propertyNumber,
      unitStatus: card.unitStatus,
      landlordCitizenId: card.landlordCitizenId,
      minted: card.landlordLinkMint !== null && card.landlordLinkMint !== undefined,
      units: card.units,
    }));

    const plan = planCarryForward({
      person: person as unknown as PlanPerson,
      newRegistrationId: registrationId,
      registrations,
      cards,
      formOrder,
      linkWrittenCardIds,
      unitCode: (unitId) => unitCodes.get(unitId) ?? null,
      buildingCode: (buildingId) => buildingCodes.get(buildingId) ?? null,
      singleUnitOf: (buildingId) => {
        const list = perBuilding.get(buildingId) ?? [];
        return list.length === 1 ? list[0]! : null;
      },
    });
    if (plan.empty) return;
    if (plan.refusal) {
      throw new ConflictError({
        code: 'FILING_EARLIER_CARDS_CONFLICT',
        message: 'This filing conflicts with a card on the same file’s earlier filing.',
        params: { reason: plan.refusal.reason, ...plan.refusal.params },
      });
    }

    const at = new Date();
    for (const move of plan.cardMoves) {
      await db.propertyEntry.update({
        where: { id: move.cardId },
        data: { registrationId: move.toRegistrationId, filedRegistrationId: move.filedRegistrationIdAfter },
      });
    }
    if (plan.rowEnds.length > 0) {
      await db.buildingUnit.updateMany({
        where: { id: { in: plan.rowEnds.map((end) => end.rowId) } },
        data: { endedAt: at, endReason: RECORDED_IN_ERROR as never },
      });
    }
    for (const reason of [RECORDED_IN_ERROR, null] as const) {
      const ids = plan.cardEnds.filter((end) => end.reason === reason).map((end) => end.cardId);
      if (ids.length > 0) {
        await db.propertyEntry.updateMany({ where: { id: { in: ids } }, data: { endedAt: at, endReason: reason as never } });
      }
    }

    /*
      Flags, against the order the form's own query returns now that the cards
      have moved: cards filed in one save tie on `createdAt`, and only reading
      tells the order among them (the merge's rule).
    */
    let flagsRewritten = 0;
    for (const registration of registrations) {
      const after = plan.flagsFor(registration.id, await formOrderOf(db, registration.id));
      const write = after ? flagWriteFor(registration, after) : null;
      if (!write) continue;
      await db.registration.update({
        where: { id: registration.id },
        data: { flaggedFields: write.after.flaggedFields as never, status: write.after.status as never },
      });
      flagsRewritten += 1;
    }

    // Ids and counts only: what moved and what ended, never a name or a number.
    await this.audit.recordInTransaction(
      {
        actorId,
        actorType: actorId ? 'STAFF' : 'SYSTEM',
        action: 'CARDS_CARRIED_FORWARD',
        entityType: 'User',
        entityId: citizenId,
        after: {
          registrationId,
          movedCardIds: plan.cardMoves.map((move) => move.cardId),
          endedRowIds: plan.rowEnds.map((end) => end.rowId),
          endedCardIds: plan.cardEnds.map((end) => end.cardId),
          flagsRewritten,
        },
      },
      db,
    );
  }
}

/** A filing's current cards and rows in the order the edit form lists them (`CitizensService.getEditable`'s query). */
async function formOrderOf(db: Prisma.TransactionClient, registrationId: string): Promise<FormOrder> {
  const registration = await db.registration.findUnique({
    where: { id: registrationId },
    select: {
      properties: {
        where: { endedAt: null },
        orderBy: { createdAt: 'asc' },
        select: { id: true, units: { where: { endedAt: null }, orderBy: { createdAt: 'asc' }, select: { id: true } } },
      },
    },
  });
  return (registration?.properties ?? []).map((card) => ({ id: card.id, rows: card.units.map((row) => row.id) }));
}
