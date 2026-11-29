import { Injectable } from '@nestjs/common';
import { isOwnerRecord, citizenDisplayName } from '@mechanization/shared-schemas';
import { EventEmitter2 } from '@nestjs/event-emitter';
import {
  isDwellingUnitType,
  statusForFlags,
  type AfterTenancyStatus,
  type FieldFlag,
  type UpsertOccupancyInput,
} from '@mechanization/shared-schemas';
import { Prisma } from '../../../generated/tenant-client';
import { TenantContextService } from '../../../infrastructure/context/tenant-context.service';
import { runInTenantTransaction } from '../../../infrastructure/context/tenant-transaction';
import { AuditService } from '../audit/audit.service';
import { settleUnit, type UnitStatusEvent } from '../buildings/unit-status';
import { ConflictError, NotFoundError, ValidationError } from '../../../domain/errors/domain-error';
import { claimsFlat } from '../../../domain/entities/census-claim';
import { UnitVisitsService } from '../buildings/unit-visits.service';
import { OccupancyWritesService } from '../buildings/occupancy-writes.service';
import { CasesService } from '../cases/cases.service';
import { withoutCardFlags, withoutRowFlags } from './card-flags';
import { OwnershipService, type EndOwnershipResult } from './ownership.service';
import {
  LandlordLinkService,
  type PendingEvent,
  type RecordedOwnerLinkResult,
  type RevertReport,
} from './landlord-link.service';
import { StaffActor } from '../../common/actor';
import { LandlordUnlinkService } from './landlord-unlink.service';
import { EVENTS, publish, publishAll, type CitizenChange } from '../../common/events';

/**
 * «إنهاء الإيجار» — one operation, whichever door it is reached through.
 *
 * ## What was wrong
 *
 * The unit matrix's «إنهاء الإشغال» ended the tenant's spell and cleared the
 * hidden link from their card's row to the flat, and stopped there. The card —
 * building, flat, owner, lease — stayed on the tenant's file reading as current,
 * and a row with no flat link still bills from its own floor and area, so the
 * ex-tenant kept being charged for a flat they had left. The flat kept
 * «مؤجرة», so its owner stayed exempt from the occupancy fee with nobody in it.
 * And the only other way to record a departure — removing the card in the edit
 * form — deleted the lease with it and, through the owner link, erased the
 * owner's ownership as though it had been a mistake.
 *
 * ## What ending a tenancy does now, in one transaction
 *
 *  1. The tenant's spell on each flat ends, dated, with its reason.
 *  2. The card's row for each flat ends — kept, still naming the flat — and the
 *     card itself ends once nothing on it is current. An ended card is history:
 *     it bills nothing, the census ignores it, and its documents stay.
 *  3. The owner link on the card follows the reason: a tenant who **left** leaves
 *     the owner exactly as they were — what the link recorded becomes the owner's
 *     own — and a tenancy **recorded in error** reverts what it supported. See
 *     `LandlordUnlinkService.detachUnits`.
 *  4. The flat's status is what the officer says it is now, not «مؤجرة» by
 *     default — see `AFTER_TENANCY_STATUS` — whenever nobody else is still
 *     recorded living there.
 *
 * ## Why the matrix, the file and the edit form all come here
 *
 * Three doors onto one fact is how the census and the file stopped agreeing in
 * the first place. Each of them resolves what it was pointed at — a spell, or a
 * card and some of its flats — into the same `Target`, and this is the only
 * code that writes a tenancy's end.
 */
@Injectable()
export class TenancyService {
  constructor(
    private readonly tenantContext: TenantContextService,
    private readonly unitVisits: UnitVisitsService,
    private readonly cases: CasesService,
    private readonly links: LandlordLinkService,
    private readonly events: EventEmitter2,
    private readonly ownership: OwnershipService,
    private readonly auditTrail: AuditService,
    private readonly occupancyWrites: OccupancyWritesService,
    private readonly unlinks: LandlordUnlinkService,
  ) {
    // A tenant can buy the flat they rent; the sale ends that tenancy through here.
    ownership.bindTenancy(this);
  }

  private get db() {
    return this.tenantContext.prisma;
  }

  // ─────────────────────────────  Entry points  ─────────────────────────────

  /**
   * «إضافة شخص إلى الوحدة» — records the person on the flat and, for a مستأجر
   * or شاغل بتسامح, the owner they hold it from, as one write.
   *
   * The owner is one of those recorded on the unit (`landlordCitizenId`), linked
   * by `LandlordLinkService.linkRecordedOwner` on the tenancy card the flat was
   * filed under — a card of its own when the tenant already rents something
   * else here from somebody else. A refused link refuses the whole record: the
   * officer picked an owner, and a tenant saved without one would look done.
   */
  async recordOccupancy(
    input: UpsertOccupancyInput,
    actor: StaffActor,
  ): Promise<
    Awaited<ReturnType<OccupancyWritesService['recordOccupancy']>> & {
      ownerLink: RecordedOwnerLinkResult | null;
    }
  > {
    return this.inTransaction(async () => {
      const recorded = await this.occupancyWrites.recordOccupancy(input, actor, { fromMatrix: true });
      const ownerLink =
        input.role !== 'OWNER' && input.landlordCitizenId
          ? await this.links.linkRecordedOwner({
              occupancyId: recorded.occupancy.id,
              ownerId: input.landlordCitizenId,
              actor,
            })
          : null;
      return { ...recorded, ownerLink };
    });
  }

  /**
   * «ربط بالمالك» for a tenant already on the unit. An owner recorded after the
   * tenant needs `confirmRecordedAfter`. See `linkRecordedOwner`.
   */
  linkOccupancyOwner(
    occupancyId: string,
    ownerId: string,
    actor: StaffActor,
    confirmRecordedAfter = false,
  ): Promise<RecordedOwnerLinkResult> {
    return this.links.linkRecordedOwner({ occupancyId, ownerId, confirmRecordedAfter, actor });
  }

  /**
   * The matrix's «إنهاء الإشغال». An owner's spell is not a tenancy — a sale or
   * a correction of who owns the flat — and goes through `OwnershipService`,
   * the same operation «إنهاء الملكية» runs from the owner's file. It used to
   * go to `OccupancyWritesService.endOccupancy`, which unlinked the flat from the
   * owner's card instead of ending the card's row, so the seller kept being
   * billed from the row it left behind.
   */
  async endOccupancy(
    occupancyId: string,
    input: EndInput & { reason: string; newOwnerId?: string },
    actor: StaffActor,
  ): Promise<EndTenancyResult | EndOwnershipResult> {
    const occupancy = await this.db.unitOccupancy.findUnique({
      where: { id: occupancyId },
      select: { role: true },
    });
    if (!occupancy) throw new NotFoundError({
      code: 'OCCUPANCY_NOT_FOUND',
      message: 'This occupancy record could not be found.',
    });

    if (occupancy.role === 'OWNER') {
      if (input.reason !== 'OWNERSHIP_TRANSFERRED' && input.reason !== 'RECORDED_IN_ERROR') {
        throw new ValidationError({
          code: 'OWNERSHIP_END_REASON_INVALID',
          message: 'An ownership ends with a sale or a transfer, or because it was recorded in error.',
          details: {
            reason: input.reason,
          },
        });
      }
      return this.ownership.endOccupancy(
        occupancyId,
        {
          reason: input.reason,
          endedAt: input.endedAt,
          newOwnerId: input.newOwnerId,
          afterStatus: input.afterStatus,
          vacancyBasis: input.vacancyBasis,
          vacancyNotes: input.vacancyNotes,
        },
        actor,
      );
    }

    if (input.reason !== 'MOVED_OUT' && input.reason !== 'RECORDED_IN_ERROR') {
      throw new ValidationError({
        code: 'TENANCY_END_REASON_INVALID',
        message: 'A tenant’s or occupant’s occupancy ends when they move out, or because it was recorded in error.',
        details: { reason: input.reason },
      });
    }

    const target = await this.targetFromOccupancy(occupancyId);
    return this.end(target, { ...input, reason: input.reason }, actor);
  }

  /**
   * A tenant who buys the flat they rent — the tenancy's half of the sale.
   *
   * Called by `OwnershipService` inside the sale's transaction, never from a
   * route. The tenancy was real and it ended because its tenant became the
   * owner, so it ends as `OWNERSHIP_TRANSFERRED` on the day of the sale: kept
   * in the flat's history and in the filing officer's credit, what its owner
   * link wrote kept rather than reverted. A flat nobody else rents is
   * «يسكنها المالك» from then — the buyer, whom the sale records as owner
   * straight after.
   */
  async endForPurchase(occupancyId: string, endedAt: Date, actor: StaffActor): Promise<EndTenancyResult> {
    const target = await this.targetFromOccupancy(occupancyId);
    return this.end(target, { reason: 'OWNERSHIP_TRANSFERRED', endedAt, afterStatus: 'OWNER_OCCUPIED' }, actor);
  }

  /**
   * «إنهاء الإيجار» on a card — from the tenant's file or their edit form.
   *
   * Ends exactly the rows named (`rowIds`, or the older `unitIds`). A card with
   * more than one current row is refused without a choice: an absent choice
   * used to end every row on the card, including lines the dialog never showed.
   */
  async endCard(
    propertyEntryId: string,
    input: EndInput & {
      reason: EndReason;
      rowIds?: readonly string[];
      unitIds?: readonly string[];
    },
    actor: StaffActor,
  ): Promise<EndTenancyResult> {
    const target = await this.targetFromCard(propertyEntryId, {
      rowIds: input.rowIds,
      unitIds: input.unitIds,
    });
    return this.end(target, input, actor);
  }

  /**
   * What ending this card would touch, for the dialog to ask the right
   * questions before anything is pressed: every current row — a flat linked to
   * سجل المباني or a line that never was — whether each flat still has somebody
   * else in it (then its status is not asked), who owns it, and whether a link
   * names the landlord.
   */
  async previewCard(propertyEntryId: string): Promise<TenancyPreview> {
    const target = await this.targetFromCard(propertyEntryId, { everyRow: true });
    const card = target.cards[0]!;
    const landlord = card.landlordCitizenId
      ? await this.db.user.findUnique({
          where: { id: card.landlordCitizenId },
          select: { firstName: true, middleName: true, lastName: true, residence: true },
        })
      : null;

    const unitView = (unit: TargetUnit) => ({
      unitId: unit.unitId,
      unitCode: unit.unitCode,
      needsStatus: !unit.othersRemain,
      othersRemain: unit.othersRemain,
      ownerNames: unit.ownerNames,
      ownerNonResident: unit.ownerNonResident,
      dwelling: unit.dwelling,
    });

    return {
      tenant: { id: target.citizenId, name: target.citizenName },
      occupancyType: card.occupancyType,
      propertyType: card.propertyType,
      landlordName: landlord ? fullName(landlord) : null,
      startedAt: target.startedAt?.toISOString() ?? null,
      units: target.units.map(unitView),
      rows: card.units.map((row) => {
        const unit = row.unitId ? target.units.find((entry) => entry.unitId === row.unitId) : undefined;
        return {
          rowId: row.id,
          unitType: row.unitType,
          floor: row.floor,
          side: row.side,
          unitArea: row.unitArea == null ? null : Number(row.unitArea),
          ...(unit
            ? unitView(unit)
            : {
                unitId: null,
                unitCode: null,
                // A line never linked to a flat has no census status to set.
                needsStatus: false,
                othersRemain: false,
                ownerNames: [],
                ownerNonResident: false,
                dwelling: isDwellingUnitType(row.unitType),
              }),
        };
      }),
    };
  }

  // ─────────────────────────────  Resolving  ─────────────────────────────

  private async targetFromOccupancy(occupancyId: string): Promise<Target> {
    const occupancy = await this.db.unitOccupancy.findUnique({
      where: { id: occupancyId },
      select: {
        id: true,
        citizenId: true,
        toDate: true,
        unit: { select: { id: true, buildingId: true } },
      },
    });
    if (!occupancy) throw new NotFoundError({
      code: 'OCCUPANCY_NOT_FOUND',
      message: 'This occupancy record could not be found.',
    });
    if (occupancy.toDate) throw new ConflictError({
      code: 'OCCUPANCY_ALREADY_ENDED',
      message: 'This occupancy has already ended.',
    });

    /*
      The tenant's current cards on this structure, and what the census says
      they hold in it. Which of the cards actually claim this flat is
      `claimsFlat`'s answer and not a `where` clause's: a card that names no
      flat is read against the spells, which SQL here cannot count.

      So the query widens to every current non-owner card of theirs on the
      building — a handful, and one read rather than the two it replaces — and
      the rule filters. It used to widen only on a one-unit structure, which is
      how a منزل card on a structure that had since grown became a tenancy
      «إنهاء الإيجار» could not see, and could not end.
    */
    const [cards, spellsHere] = await Promise.all([
      this.db.propertyEntry.findMany({
        where: {
          endedAt: null,
          occupancyType: { in: ['TENANT', 'FREE_OCCUPANT'] as never },
          registration: { citizenId: occupancy.citizenId },
          OR: [
            { units: { some: { unitId: occupancy.unit.id, endedAt: null } } },
            { buildingId: occupancy.unit.buildingId },
          ],
        },
        select: CARD_SELECT,
        orderBy: { createdAt: 'asc' },
      }),
      this.db.unitOccupancy.findMany({
        where: {
          citizenId: occupancy.citizenId,
          toDate: null,
          unit: { buildingId: occupancy.unit.buildingId },
        },
        select: { unitId: true, role: true },
      }),
    ]);

    const claims = claimsFlat(cards, spellsHere, occupancy.unit.id);

    return this.describe({
      citizenId: occupancy.citizenId,
      unitIds: [occupancy.unit.id],
      cards: cards.filter(claims).map((card) => ({
        ...card,
        endingRowIds: card.units
          .filter((row) => row.unitId === occupancy.unit.id)
          .map((row) => row.id),
      })),
    });
  }

  private async targetFromCard(
    propertyEntryId: string,
    selection: { rowIds?: readonly string[]; unitIds?: readonly string[]; everyRow?: boolean },
  ): Promise<Target> {
    const card = await this.db.propertyEntry.findUnique({
      where: { id: propertyEntryId },
      select: { ...CARD_SELECT, endedAt: true, registration: { select: { citizenId: true } } },
    });
    if (!card) throw new NotFoundError({
      code: 'PROPERTY_CARD_NOT_FOUND',
      message: 'This property card could not be found.',
    });
    if (card.endedAt) throw new ConflictError({
      code: 'TENANCY_ALREADY_ENDED',
      message: 'This tenancy has already ended.',
    });
    if (card.occupancyType === 'OWNER') {
      throw new ValidationError({
        code: 'CARD_IS_OWNER_CARD',
        message: 'This is an owner’s card. It has no tenancy to end.',
        details: { propertyEntryId },
      });
    }

    let endingRows: typeof card.units;
    if (selection.rowIds?.length) {
      const current = new Set(card.units.map((row) => row.id));
      // An ended row, or one from another card: the dialog is out of date.
      if (selection.rowIds.some((rowId) => !current.has(rowId))) {
        throw new ConflictError({
          code: 'CARD_UNITS_CHANGED',
          message: 'One of the selected units is no longer on this card. Refresh the page.',
          details: {
            rowIds: selection.rowIds,
          },
        });
      }
      endingRows = card.units.filter((row) => selection.rowIds!.includes(row.id));
    } else if (selection.unitIds?.length) {
      const named = new Set(card.units.map((row) => row.unitId).filter((id): id is string => Boolean(id)));
      if (selection.unitIds.some((unitId) => !named.has(unitId))) {
        throw new ValidationError({
          code: 'UNIT_NOT_ON_CARD',
          message: 'One of the selected units is not on this card.',
          details: { unitIds: selection.unitIds },
        });
      }
      endingRows = card.units.filter((row) => row.unitId && selection.unitIds!.includes(row.unitId));
    } else if (card.units.length > 1 && !selection.everyRow) {
      throw new ValidationError({
        code: 'TENANCY_SELECT_UNITS',
        message: 'This card covers more than one unit. Select the units they left.',
        details: {
          needsRows: true,
        },
      });
    } else {
      endingRows = card.units;
    }
    let unitIds = [...new Set(endingRows.map((row) => row.unitId).filter((id): id is string => Boolean(id)))];

    /*
      A منزل names no flat — it has nothing to tick — so its one unit is the one
      the census inferred, on the same condition.
    */
    if (unitIds.length === 0 && card.units.length === 0 && card.buildingId) {
      const units = await this.db.unit.findMany({
        where: { buildingId: card.buildingId },
        select: { id: true },
        take: 2,
      });
      if (units.length === 1) unitIds = [units[0]!.id];
    }

    return this.describe({
      citizenId: card.registration.citizenId,
      unitIds,
      cards: [{ ...card, endingRowIds: endingRows.map((row) => row.id) }],
    });
  }

  /** The facts every question in the dialog, and every check below, needs. */
  private async describe(input: {
    citizenId: string;
    unitIds: string[];
    cards: Array<TargetCard>;
  }): Promise<Target> {
    const [citizen, units, spells, others, owners] = await Promise.all([
      this.db.user.findUnique({
        where: { id: input.citizenId },
        select: { firstName: true, middleName: true, lastName: true, residence: true },
      }),
      input.unitIds.length
        ? this.db.unit.findMany({
            where: { id: { in: input.unitIds } },
            select: { id: true, unitCode: true, buildingId: true, unitType: true, unitStatus: true },
          })
        : Promise.resolve([]),
      input.unitIds.length
        ? this.db.unitOccupancy.findMany({
            where: {
              citizenId: input.citizenId,
              unitId: { in: input.unitIds },
              toDate: null,
              role: { in: ['TENANT', 'FREE_OCCUPANT'] as never },
            },
            select: { id: true, unitId: true, fromDate: true },
          })
        : Promise.resolve([]),
      input.unitIds.length
        ? this.db.unitOccupancy.findMany({
            where: {
              unitId: { in: input.unitIds },
              citizenId: { not: input.citizenId },
              toDate: null,
              role: { in: ['TENANT', 'FREE_OCCUPANT'] as never },
            },
            select: { unitId: true },
          })
        : Promise.resolve([]),
      input.unitIds.length
        ? this.db.unitOccupancy.findMany({
            where: { unitId: { in: input.unitIds }, toDate: null, role: 'OWNER' as never },
            select: {
              unitId: true,
              citizen: { select: { firstName: true, middleName: true, lastName: true, residence: true } },
            },
          })
        : Promise.resolve([]),
    ]);

    const starts = spells.map((spell) => spell.fromDate.getTime());
    return {
      citizenId: input.citizenId,
      citizenName: citizen ? fullName(citizen) : '',
      startedAt: starts.length ? new Date(Math.max(...starts)) : null,
      cards: input.cards,
      spells,
      units: units.map((unit) => {
        const unitOwners = owners.filter((row) => row.unitId === unit.id);
        return {
          unitId: unit.id,
          unitCode: unit.unitCode,
          buildingId: unit.buildingId,
          unitStatus: unit.unitStatus,
          dwelling: isDwellingUnitType(unit.unitType),
          othersRemain: others.some((row) => row.unitId === unit.id),
          ownerNames: unitOwners.map((row) => fullName(row.citizen)),
          ownerNonResident:
            unitOwners.length > 0 &&
            unitOwners.every((row) => isOwnerRecord(row.citizen.residence)),
        };
      }),
    };
  }

  // ─────────────────────────────  Ending  ─────────────────────────────

  private async end(
    target: Target,
    input: EndInput & { reason: EndingReason },
    actor: StaffActor,
  ): Promise<EndTenancyResult> {
    if (target.cards.length === 0 && target.spells.length === 0) {
      throw new ConflictError({
        code: 'TENANCY_NONE_ACTIVE',
        message: 'There is no current tenancy to end.',
      });
    }

    /*
      A tenancy recorded in error never happened, so it has no departure date:
      it is closed as of now, the way `endOccupancy` closes one.
    */
    const endedAt = input.reason === 'RECORDED_IN_ERROR' ? new Date() : (input.endedAt ?? new Date());
    if (input.reason !== 'RECORDED_IN_ERROR' && target.startedAt && endedAt < target.startedAt) {
      // Compared by day: a spell recorded this afternoon may end today.
      if (endedAt.toISOString().slice(0, 10) < target.startedAt.toISOString().slice(0, 10)) {
        throw new ValidationError({
          code: 'OCCUPANCY_END_BEFORE_START',
          message: 'The end date is before the occupancy began.',
          details: { endedAt },
        });
      }
    }

    const freed = target.units.filter((unit) => !unit.othersRemain);
    if (freed.length > 0 && !input.afterStatus) {
      throw new ValidationError({
        code: 'UNIT_STATUS_AFTER_EXIT_REQUIRED',
        message: 'Set the unit’s status after the occupant leaves.',
        details: {
          needsStatus: true,
          unitCodes: freed.map((unit) => unit.unitCode),
        },
      });
    }
    if (input.afterStatus === 'VACANT' && !input.vacancyBasis) {
      throw new ValidationError({
        code: 'VACANCY_BASIS_REQUIRED',
        message: 'What is the vacancy based on?',
        details: { vacancyBasis: null },
      });
    }
    // On a purchase the owner who lives there is the buyer — this tenant — whoever else co-owns it.
    if (input.afterStatus === 'OWNER_OCCUPIED' && input.reason !== 'OWNERSHIP_TRANSFERRED') {
      const refused = freed.find((unit) => unit.ownerNonResident && unit.dwelling);
      if (refused) {
        throw new ValidationError({
          code: 'NON_RESIDENT_OWNER_CANNOT_OCCUPY',
          message: `The owner of unit ${refused.unitCode} is not a household in the town (living elsewhere, an estate or a body), so they cannot be recorded as living there. Choose “Vacant” or “I don’t know”.`,
          params: { unitCode: refused.unitCode },
          details: { unitCode: refused.unitCode },
        });
      }
    }

    const events: PendingEvent[] = [];
    const result: EndTenancyResult = {
      occupanciesEnded: 0,
      rowsEnded: 0,
      endedRowIds: [],
      cardsEnded: 0,
      statusApplied: input.afterStatus && freed.length > 0 ? input.afterStatus : null,
      casesOpened: 0,
      vacanciesConfirmed: 0,
      link: [],
    };
    const droppedFlags: Array<Record<string, unknown>> = [];

    const settleEvents: UnitStatusEvent[] = [];
    let changes: Array<CitizenChange & { tenantSlug: string }> = [];
    await this.inTransaction(async () => {
      // 1 — the spells.
      for (const spell of target.spells) {
        const ended = await this.db.unitOccupancy.updateMany({
          where: { id: spell.id, toDate: null },
          data: { toDate: endedAt, endReason: input.reason as never },
        });
        if (ended.count === 0) throw new ConflictError({
          code: 'OCCUPANCY_CHANGED_CONCURRENTLY',
          message: 'This occupancy just changed. Refresh the page.',
        });
        result.occupanciesEnded += 1;
        const unit = target.units.find((row) => row.unitId === spell.unitId);
        // Always found: the spells and the units are read by the same unit ids, and a spell's unit is its foreign key.
        if (unit) events.push({
          name: EVENTS.BUILDING_CHANGED,
          payload: {
            action: 'OCCUPANCY_ENDED',
            buildingId: unit.buildingId,
            before: { unitCode: unit?.unitCode, citizenId: target.citizenId },
            after: { occupancyId: spell.id, reason: input.reason, toDate: endedAt, via: 'TENANCY_ENDED' },
          },
        });
      }

      // 2 and 3 — the rows, the cards, and each card's owner link.
      for (const card of target.cards) {
        if (card.endingRowIds.length > 0) {
          const rows = await this.db.buildingUnit.updateMany({
            where: { id: { in: card.endingRowIds }, endedAt: null },
            data: { endedAt, endReason: input.reason as never },
          });
          if (rows.count !== card.endingRowIds.length) {
            throw new ConflictError({
              code: 'CARD_UNITS_CHANGED_CONCURRENTLY',
              message: 'This card’s units just changed. Refresh the page.',
            });
          }
          result.rowsEnded += rows.count;
          result.endedRowIds.push(...card.endingRowIds);
        }

        const current = await this.db.buildingUnit.count({
          where: { propertyEntryId: card.id, endedAt: null },
        });
        const cardEnded = current === 0;

        /*
          Rows that ended on a card that goes on: a flag names a row by its place
          among the card's current rows, so each ended row takes its own flags
          with it and the rows after it move up. Last first, so each position is
          still the one it was read at.
        */
        if (!cardEnded && card.endingRowIds.length > 0) {
          const registration = await this.db.registration.findUnique({
            where: { id: card.registrationId },
            select: {
              flaggedFields: true,
              properties: { where: { endedAt: null }, select: { id: true }, orderBy: { createdAt: 'asc' } },
            },
          });
          const cardIndex = registration?.properties.findIndex((row) => row.id === card.id) ?? -1;
          const positions = card.endingRowIds
            .map((rowId) => card.units.findIndex((row) => row.id === rowId))
            .filter((index) => index >= 0)
            .sort((a, b) => b - a);
          let flags: unknown = registration?.flaggedFields;
          let changed = false;
          for (const rowIndex of positions) {
            const shifted = withoutRowFlags(flags, { cardIndex, rowIndex });
            flags = shifted.flags;
            changed ||= shifted.changed;
            droppedFlags.push(...shifted.removed);
          }
          if (changed) {
            await this.db.registration.update({
              where: { id: card.registrationId },
              data: {
                flaggedFields: flags as never,
                status: statusForFlags(flags as unknown as FieldFlag[]) as never,
              },
            });
          }
        }

        const data: Record<string, unknown> = {};
        if (cardEnded) {
          data.endedAt = endedAt;
          data.endReason = input.reason;
        }

        if (card.landlordCitizenId) {
          const endingUnitIds = cardEnded
            ? target.units.map((unit) => unit.unitId)
            : card.units
                .filter((row) => card.endingRowIds.includes(row.id) && row.unitId)
                .map((row) => row.unitId!);
          const detached = await this.unlinks.detachUnits(this.db, {
            entryId: card.id,
            ownerId: card.landlordCitizenId,
            footprint: card.landlordLinkFootprint,
            unitIds: endingUnitIds,
            cardEnded,
            // A tenancy that really ended — left, or bought — was true: what its link wrote stays.
            mode: input.reason === 'RECORDED_IN_ERROR' ? 'REVERT' : 'KEEP',
          });
          Object.assign(data, detached.data);
          events.push(...detached.events);
          result.link.push({
            propertyEntryId: card.id,
            ownerId: card.landlordCitizenId,
            kept: input.reason !== 'RECORDED_IN_ERROR',
            report: detached.report,
          });
        }

        if (cardEnded) {
          /*
            The card leaves the list flags are counted in, so its own flags go
            with it — into the audit row, not into nothing — and later cards'
            flags move down a place.
          */
          const registration = await this.db.registration.findUnique({
            where: { id: card.registrationId },
            select: {
              flaggedFields: true,
              properties: { where: { endedAt: null }, select: { id: true }, orderBy: { createdAt: 'asc' } },
            },
          });
          const index = registration?.properties.findIndex((row) => row.id === card.id) ?? -1;
          const shifted = withoutCardFlags(registration?.flaggedFields, index);
          if (shifted.changed) {
            await this.db.registration.update({
              where: { id: card.registrationId },
              data: {
                flaggedFields: shifted.flags as never,
                status: statusForFlags(shifted.flags as unknown as FieldFlag[]) as never,
              },
            });
            droppedFlags.push(...shifted.removed);
          }
          result.cardsEnded += 1;
        }

        if (Object.keys(data).length > 0) {
          await this.db.propertyEntry.update({ where: { id: card.id }, data: data as never });
        }
      }

      // 4 — what each flat nobody else lives in is now.
      for (const unit of freed) {
        await this.applyAfterStatus(unit, target, input, endedAt, actor, result, events);
      }

      /*
        5 — and every flat this tenancy was on settles by the one rule
        (`settleUnit`): a flat another tenant still lives in stays «مؤجرة»,
        and a «مؤجرة» left with nobody in it goes to review.
      */
      for (const unit of target.units) {
        const outcome = await settleUnit(this.db, {
          unitId: unit.unitId,
          tenantSlug: this.tenantContext.tenantSlug,
          actor,
          via: 'TENANCY_ENDED',
        });
        settleEvents.push(...(outcome?.events ?? []));
      }

      /*
        Tier 1 (docs/security.md): ending a tenancy changes who is billed for
        the flat, so the rows that record it commit with it, and a failed
        write rolls the ending back.
      */
      const base = { tenantSlug: this.tenantContext.tenantSlug, actorId: actor.id, actorRole: actor.role };
      changes = [
        {
          ...base,
          citizenId: target.citizenId,
          action: 'TENANCY_ENDED',
          after: {
            reason: input.reason,
            endedAt,
            unitCodes: target.units.map((unit) => unit.unitCode),
            cardIds: target.cards.map((card) => card.id),
            afterStatus: result.statusApplied,
            occupanciesEnded: result.occupanciesEnded,
            cardsEnded: result.cardsEnded,
            ...(droppedFlags.length > 0 ? { flagsOnEndedCards: droppedFlags } : {}),
          },
        },
        ...result.link.map((link) => ({
          ...base,
          citizenId: link.ownerId,
          action: link.kept ? 'LANDLORD_TENANCY_ENDED' : 'LANDLORD_LINK_REVERTED',
          after: { propertyEntryId: link.propertyEntryId, tenantId: target.citizenId, reason: input.reason },
        })),
      ];
      for (const payload of changes) {
        await this.auditTrail.recordChangeInTransaction({ channel: EVENTS.CITIZEN_CHANGED, payload });
      }
    });

    publishAll(this.events, settleEvents);
    this.links.emitAll(events, actor);
    // Already audited inside the transaction; these clear the caches that listen.
    for (const payload of changes) publish(this.events, EVENTS.CITIZEN_CHANGED, { ...payload, alreadyAudited: true });

    return result;
  }

  /**
   * Writes the flat's new status everywhere billing reads one: the unit itself,
   * and the owner's own card where it states the flat's حالة — a row naming the
   * flat, or a منزل on its one-unit structure, which bills from its own column.
   * Only a status the tenancy implied («مؤجرة» / «مشغولة بتسامح», or nothing) is
   * replaced; anything else is somebody's finding and is left for a person.
   */
  private async applyAfterStatus(
    unit: TargetUnit,
    target: Target,
    input: EndInput,
    endedAt: Date,
    actor: StaffActor,
    result: EndTenancyResult,
    events: PendingEvent[],
  ): Promise<void> {
    const implied = { in: ['RENTED', 'FREE_OCCUPIED'] as never };
    const replaceable = { OR: [{ unitStatus: null }, { unitStatus: implied }] };
    const singleUnit =
      (await this.db.unit.count({ where: { buildingId: unit.buildingId } })) === 1;

    const setOwnerCards = async (status: string | null, includeRows: boolean) => {
      if (includeRows) {
        await this.db.buildingUnit.updateMany({
          where: {
            unitId: unit.unitId,
            endedAt: null,
            propertyEntry: { occupancyType: 'OWNER' as never, endedAt: null },
            ...replaceable,
          },
          data: { unitStatus: status as never },
        });
      }
      if (singleUnit) {
        await this.db.propertyEntry.updateMany({
          where: {
            buildingId: unit.buildingId,
            propertyType: 'HOUSE' as never,
            occupancyType: 'OWNER' as never,
            endedAt: null,
            ...replaceable,
          },
          data: { unitStatus: status as never },
        });
      }
    };

    const building = await this.db.building.findUnique({
      where: { id: unit.buildingId },
      select: { parcelNumber: true },
    });
    const tenantName = target.citizenName || 'الشاغل';

    switch (input.afterStatus) {
      case 'OWNER_OCCUPIED': {
        await this.db.unit.update({
          where: { id: unit.unitId },
          data: { unitStatus: 'OWNER_OCCUPIED' },
        });
        await setOwnerCards('OWNER_OCCUPIED', true);
        break;
      }
      case 'VACANT': {
        /*
          The owner's «مؤجرة» — written by the tenancy or its landlord link, not
          said by the owner about an empty flat — goes first, or it would stand
          on their card against the «شاغرة» below and put the flat to review
          for no reason. Cleared on a مبنى's row (not a statement, so nothing to
          contradict when the next tenant arrives), and a منزل, which bills
          from its own column, says «شاغرة» with the unit.
        */
        await this.db.buildingUnit.updateMany({
          where: {
            unitId: unit.unitId,
            endedAt: null,
            unitStatus: implied,
            propertyEntry: { occupancyType: 'OWNER' as never, endedAt: null },
          },
          data: { unitStatus: null },
        });
        await setOwnerCards('VACANT', false);
        /*
          Through `confirmVacancy`, not a status write: a vacancy exempts the
          owner, so it is a recorded finding with what it rests on, and it can be
          lifted again. It runs inside this transaction, and step 5 settles the
          flat once everything here is written.
        */
        await this.unitVisits.confirmVacancy(
          unit.unitId,
          {
            basis: input.vacancyBasis as never,
            observedAt: endedAt,
            notes: input.vacancyNotes?.trim() || `خرج ${tenantName} من الوحدة`,
          },
          actor,
          { settle: false },
        );
        result.vacanciesConfirmed += 1;
        break;
      }
      case 'RENTED_TO_OTHER': {
        /*
          The officer has just said somebody else is renting it — a finding, so
          it is written whatever the unit said before, like the sale's own
          «مؤجرة لمستأجر آخر». Left conditional, a flat stored «موسمي» kept that,
          step 5 settled it clean, and the review opened below closed in the same
          transaction.
        */
        await this.db.unit.update({
          where: { id: unit.unitId },
          data: { unitStatus: 'RENTED' },
        });
        await setOwnerCards('RENTED', true);
        /*
          «مؤجرة» with the new tenant not yet registered is exactly what a
          «تعارض في حالة الوحدة» case is for, and this is its most specific note.
          Opened as that type (it used to be a general note) so it is the one
          review `settleUnit` keeps on the unit, and closes by itself when the
          new tenant is recorded — and so the flat's occupancy fee is held until
          then rather than the owner exempted for a tenant nobody has found.
        */
        const { opened } = await this.cases.openUnlessStanding(
          {
            notes: `خرج ${tenantName} من الوحدة ${unit.unitCode}، ويسكنها مستأجر آخر غير مسجَّل — سجِّله على الوحدة.`,
            caseType: 'STATUS_CONFLICT',
            buildingId: unit.buildingId,
            unitId: unit.unitId,
            propertyNumber: building?.parcelNumber ?? undefined,
          } as never,
          actor,
        );
        if (opened) result.casesOpened += 1;
        break;
      }
      case 'UNKNOWN': {
        /*
          Cleared, not guessed. With no حالة the owner is billed the occupancy
          fee — a unit is presumed occupied until a vacancy is recorded — and the
          case sends somebody to find out, which a confirmed vacancy then closes.
        */
        await this.db.unit.updateMany({
          where: { id: unit.unitId, unitStatus: implied },
          data: { unitStatus: null },
        });
        await this.db.buildingUnit.updateMany({
          where: {
            unitId: unit.unitId,
            endedAt: null,
            unitStatus: implied,
            propertyEntry: { occupancyType: 'OWNER' as never, endedAt: null },
          },
          data: { unitStatus: null },
        });
        if (singleUnit) {
          await this.db.propertyEntry.updateMany({
            where: {
              buildingId: unit.buildingId,
              propertyType: 'HOUSE' as never,
              occupancyType: 'OWNER' as never,
              endedAt: null,
              unitStatus: implied,
            },
            data: { unitStatus: null },
          });
        }
        // A check already open on the flat asks the same question; see `openUnlessStanding`.
        const { opened } = await this.cases.openUnlessStanding(
          {
            notes: `خرج ${tenantName} من الوحدة ${unit.unitCode} ولم تُعرف حالتها بعده — تحقّق: شاغرة أم يسكنها أحد.`,
            caseType: 'VACANT_UNCONFIRMED',
            buildingId: unit.buildingId,
            unitId: unit.unitId,
            propertyNumber: building?.parcelNumber ?? undefined,
          } as never,
          actor,
        );
        if (opened) result.casesOpened += 1;
        break;
      }
      default:
        break;
    }

    events.push({
      name: EVENTS.BUILDING_CHANGED,
      payload: {
        action: 'UNIT_STATUS_AFTER_TENANCY',
        buildingId: unit.buildingId,
        before: { unitCode: unit.unitCode, unitStatus: unit.unitStatus },
        after: { afterStatus: input.afterStatus, tenantId: target.citizenId },
      },
    });
  }

  /** See `runInTenantTransaction` — every service joins it; audit rows follow the commit. */
  private inTransaction<T>(work: () => Promise<T>): Promise<T> {
    return runInTenantTransaction(this.tenantContext, work);
  }
}

const CARD_SELECT = {
  id: true,
  registrationId: true,
  occupancyType: true,
  propertyType: true,
  buildingId: true,
  landlordCitizenId: true,
  landlordLinkFootprint: true,
  // In the order the edit form lists them — the order row flags count positions in.
  units: {
    where: { endedAt: null },
    orderBy: { createdAt: 'asc' },
    select: { id: true, unitId: true, unitType: true, floor: true, side: true, unitArea: true },
  },
} as const;

/** What an officer can say ended a tenancy — the two answers the routes accept. */
type EndReason = 'MOVED_OUT' | 'RECORDED_IN_ERROR';
/**
 * What `end` writes. `OWNERSHIP_TRANSFERRED` is never chosen for a tenancy:
 * it is the tenancy of somebody who bought the flat (`endForPurchase`).
 */
type EndingReason = EndReason | 'OWNERSHIP_TRANSFERRED';

interface EndInput {
  endedAt?: Date;
  afterStatus?: AfterTenancyStatus;
  vacancyBasis?: string;
  vacancyNotes?: string;
}

interface TargetCard {
  id: string;
  registrationId: string;
  occupancyType: string;
  propertyType: string;
  buildingId: string | null;
  landlordCitizenId: string | null;
  landlordLinkFootprint: Prisma.JsonValue;
  units: Array<{
    id: string;
    unitId: string | null;
    unitType: string | null;
    floor: string | null;
    side: string | null;
    unitArea: Prisma.Decimal | null;
  }>;
  /** The current rows on this card the tenancy is giving up. */
  endingRowIds: string[];
}

interface TargetUnit {
  unitId: string;
  unitCode: string;
  buildingId: string;
  unitStatus: string | null;
  dwelling: boolean;
  /** Somebody else is still recorded living in it — its status is not asked. */
  othersRemain: boolean;
  ownerNames: string[];
  ownerNonResident: boolean;
}

interface Target {
  citizenId: string;
  citizenName: string;
  /** The latest start among the spells being ended — an end cannot precede it. */
  startedAt: Date | null;
  cards: TargetCard[];
  spells: Array<{ id: string; unitId: string; fromDate: Date }>;
  units: TargetUnit[];
}

export interface EndTenancyResult {
  occupanciesEnded: number;
  rowsEnded: number;
  /** The card rows this ending closed — so an open edit form can drop exactly those. */
  endedRowIds: string[];
  cardsEnded: number;
  statusApplied: AfterTenancyStatus | null;
  casesOpened: number;
  vacanciesConfirmed: number;
  link: Array<{
    propertyEntryId: string;
    ownerId: string;
    /** True when the owner's records were kept (the tenant left). */
    kept: boolean;
    report: RevertReport | null;
  }>;
}

export interface TenancyPreview {
  tenant: { id: string; name: string };
  occupancyType: string;
  propertyType: string;
  landlordName: string | null;
  startedAt: string | null;
  /** The flats linked to سجل المباني. */
  units: Array<{
    unitId: string;
    unitCode: string;
    needsStatus: boolean;
    othersRemain: boolean;
    ownerNames: string[];
    ownerNonResident: boolean;
    dwelling: boolean;
  }>;
  /**
   * Every current row on the card, in the form's order — what the dialog lets
   * the officer choose from. A row with no `unitId` is a line never linked to a
   * flat; it ends like any other and has no census status to ask about.
   */
  rows: Array<{
    rowId: string;
    unitId: string | null;
    unitCode: string | null;
    unitType: string | null;
    floor: string | null;
    side: string | null;
    unitArea: number | null;
    needsStatus: boolean;
    othersRemain: boolean;
    ownerNames: string[];
    ownerNonResident: boolean;
    dwelling: boolean;
  }>;
}

/** A citizen's name as shown — «ورثة المرحوم …» for an estate (0076). */
function fullName(person: { firstName: string; middleName?: string | null; lastName: string; residence?: string | null }): string {
  return citizenDisplayName(person);
}
