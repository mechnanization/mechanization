import { Inject, Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import type { CreateCaseInput, UpdateCaseInput } from '@mechanization/shared-schemas';
import { CASE_REPOSITORY, USER_REPOSITORY } from '../../../domain/interfaces/base-repository.interface';
import type {
  Case,
  CaseListFilter,
  CaseRegisterCounts,
  CaseRepository,
} from '../../../domain/interfaces/case-repository.interface';
import type { UserRepository } from '../../../domain/interfaces/user-repository.interface';
import { ConflictError, NotFoundError, ValidationError } from '../../common/exceptions';
import { StaffActor } from '../../common/actor';
import { EVENTS, publish } from '../../common/events';
import { sameId } from '../../common/ids';
import { isUniqueViolationOn } from '../../../infrastructure/prisma/prisma-errors';

/**
 * The follow-up case types a unit can only usefully have one of at a time.
 *
 * A second open «تعذّر الوصول» on a shop that already has one is the same door
 * twice on the dispatch list — production held exactly that pair on
 * 2026-09-15, same officer, same day. `GENERAL_NOTE` and `OWNERSHIP_DISPUTE`
 * are left alone: several notes on one unit are ordinary.
 */
const ONE_OPEN_PER_UNIT: ReadonlySet<string> = new Set([
  'UNIT_UNREACHABLE',
  'ACCESS_REFUSED',
  'VACANT_UNCONFIRMED',
  // One review per flat: `settleUnit` keeps it in step, and a second would be the same question twice.
  'STATUS_CONFLICT',
]);

@Injectable()
export class CasesService {
  constructor(
    @Inject(CASE_REPOSITORY) private readonly cases: CaseRepository,
    @Inject(USER_REPOSITORY) private readonly users: UserRepository,
    private readonly events: EventEmitter2,
  ) {}

  private recordChange(input: {
    action:
      | 'CASE_CREATED'
      | 'CASE_UPDATED'
      | 'CASE_RESOLVED_WITH_CITIZEN'
      /** Closed by a finding rather than by a person — see `resolveVacancyCasesForUnit`. */
      | 'CASE_RESOLVED'
      | 'CASE_DELETED';
    caseId: string;
    before?: Record<string, unknown>;
    after?: Record<string, unknown>;
    actor: StaffActor;
  }): void {
    publish(this.events, EVENTS.CASE_CHANGED, {
      caseId: input.caseId,
      action: input.action,
      before: input.before,
      after: input.after,
      actorId: input.actor.id,
      actorRole: input.actor.role,
    });
  }

  /**
   * One page of «الحالات», newest first (PAG-02). The controller clamps the
   * page; the service's own reads of one flat's cases (`standingCase`, the
   * settle hooks) stay on `findAll`, unpaged, because a page there would miss
   * an open case.
   */
  async list(filter: CaseListFilter, page: { limit: number; offset: number }): Promise<{ items: Case[]; total: number }> {
    return this.cases.findPage(filter, page);
  }

  /** The register's queue counts and conversion figures, over every case (PAG-03). */
  async summary(): Promise<CaseRegisterCounts> {
    return this.cases.counts();
  }

  async get(id: string): Promise<Case> {
    const found = await this.cases.findById(id);
    if (!found) throw new NotFoundError({ code: 'CASE_NOT_FOUND', message: `Case ${id} was not found` });
    return found;
  }

  /** The open case of a `ONE_OPEN_PER_UNIT` type already on this unit, if any. */
  private async standingCase(input: CreateCaseInput): Promise<Case | null> {
    if (!input.unitId || !input.caseType || !ONE_OPEN_PER_UNIT.has(input.caseType)) return null;
    const rows = await this.cases.findAll({ unitId: input.unitId, caseType: input.caseType });
    return rows.find((row) => row.status === 'OPEN' || row.status === 'SCHEDULED') ?? null;
  }

  /**
   * An officer opening a case. Refuses a second open one of a one-per-door type.
   *
   * A retry key (0117, SUBMIT-08) is answered before anything is judged: a
   * retry of a press that opened a «تعذّر الوصول» would otherwise be refused as
   * the second open one of its type, and the officer told the door already has
   * a case they never saw opened. Two presses racing meet on the unique index,
   * and the loser is answered from the winner's row.
   */
  async create(input: CreateCaseInput, actor: StaffActor): Promise<Case & { replayed: boolean }> {
    if (input.clientRequestId) {
      const earlier = await this.replayCase(input, actor);
      if (earlier) return earlier;
    }
    /*
      «تعارض في حالة الوحدة» is the status rule's (`settleUnit`): it opens one
      when a flat's records disagree and closes it when they stop. Opened by
      hand, it would be closed by the next save of the flat whatever it said.
    */
    if (input.caseType === 'STATUS_CONFLICT') {
      throw new ValidationError({
        code: 'CASE_TYPE_SET_BY_RULE',
        message: 'STATUS_CONFLICT cases are opened by the unit status rule, never by hand',
        details: { caseType: input.caseType },
      });
    }
    const standing = await this.standingCase(input);
    if (standing) {
      throw new ConflictError({
        code: 'CASE_ALREADY_OPEN_ON_UNIT',
        message: `An open case of type ${input.caseType} already stands on unit ${input.unitId}`,
        details: { existingCaseId: standing.id },
      });
    }
    try {
      return { ...(await this.insert(input, actor)), replayed: false };
    } catch (error) {
      if (input.clientRequestId && isUniqueViolationOn(error, 'clientRequestId')) {
        const raced = await this.replayCase(input, actor);
        if (raced) return raced;
      }
      throw error;
    }
  }

  /**
   * The case a retry key already opened, or null (0117).
   *
   * A key names one act: this officer opening a case of this type, on this
   * unit, building and reading, with these notes and this رقم العقار. The same
   * press again is answered with the first case, `replayed`; anything else
   * under the key is refused (`CASE_REQUEST_KEY_REUSED`, the first case's id in
   * `details`), rather than answered with a case the officer did not ask for.
   * A case edited, resolved or rescheduled since is still the one the key
   * opened, but its fields no longer say what was pressed, so a retry after an
   * edit of one of them is refused too: the screen sends the officer to the
   * unit's cases, where the first one is.
   */
  private async replayCase(input: CreateCaseInput, actor: StaffActor): Promise<(Case & { replayed: true }) | null> {
    if (!input.clientRequestId) return null;
    const earlier = await this.cases.findByClientRequestId(input.clientRequestId);
    if (!earlier) return null;
    const sameRef = (a: string | null | undefined, b: string | null | undefined) =>
      (a ?? null) === null ? (b ?? null) === null : sameId(a, b);
    const same =
      sameId(earlier.createdById, actor.id) &&
      earlier.caseType === (input.caseType ?? 'GENERAL_NOTE') &&
      sameRef(earlier.unitId, input.unitId) &&
      sameRef(earlier.buildingId, input.buildingId) &&
      sameRef(earlier.damageAssessmentId, input.damageAssessmentId) &&
      earlier.notes === input.notes &&
      (earlier.propertyNumber ?? null) === (input.propertyNumber ?? null);
    if (!same) {
      throw new ConflictError({
        code: 'CASE_REQUEST_KEY_REUSED',
        message: 'This request id already opened another case.',
        details: { existingCaseId: earlier.id },
      });
    }
    return { ...earlier, replayed: true };
  }

  /**
   * The system opening a case as a side effect of something else — a tenancy
   * ended with «لا أعرف» asks somebody to go and look.
   *
   * Where that question is already open on the unit, it is already asked, so
   * the standing case is returned instead of a second one. Refusing here, as
   * `create` does for an officer, would fail the write this is a side effect
   * of: it runs inside that transaction.
   */
  async openUnlessStanding(
    input: CreateCaseInput,
    actor: StaffActor,
  ): Promise<{ case: Case; opened: boolean }> {
    const standing = await this.standingCase(input);
    if (standing) return { case: standing, opened: false };
    return { case: await this.insert(input, actor), opened: true };
  }

  private async insert(input: CreateCaseInput, actor: StaffActor): Promise<Case> {
    const created = await this.cases.create({ ...input, createdById: actor.id });

    this.recordChange({
      action: 'CASE_CREATED',
      caseId: created.id,
      after: { propertyNumber: created.propertyNumber, notes: created.notes },
      actor,
    });

    return created;
  }

  /**
   * `resolvedCitizenId` is the bridge this exists for, and it gets one rule
   * beyond a plain field write: setting it always resolves the case, because
   * a case with a linked citizen and an OPEN status would be a contradiction
   * — the thing it was waiting on has happened. Clearing it does *not* run
   * the rule in reverse: a case someone unlinks (wrong citizen picked) may
   * still be genuinely resolved some other way, so status is left alone.
   */
  async update(
    id: string,
    input: UpdateCaseInput,
    actor: StaffActor,
  ): Promise<Case> {
    const existing = await this.cases.findById(id);
    if (!existing) throw new NotFoundError({ code: 'CASE_NOT_FOUND', message: `Case ${id} was not found` });

    // Neither into the rule's review type nor out of it — see `create`.
    const retyped = (input as { caseType?: string }).caseType;
    if (
      retyped !== undefined &&
      retyped !== existing.caseType &&
      (retyped === 'STATUS_CONFLICT' || existing.caseType === 'STATUS_CONFLICT')
    ) {
      throw new ValidationError({
        code: 'CASE_TYPE_RULE_LOCKED',
        message: 'A case cannot be retyped into or out of STATUS_CONFLICT',
        details: { caseType: retyped },
      });
    }

    let patch: UpdateCaseInput = input;

    if (input.resolvedCitizenId !== undefined) {
      if (input.resolvedCitizenId) {
        const citizen = await this.users.findById(input.resolvedCitizenId);
        if (!citizen || citizen.kind !== 'CITIZEN') {
          throw new ValidationError({
            code: 'CITIZEN_NOT_FOUND',
            message: `Citizen ${input.resolvedCitizenId} was not found`,
            details: { resolvedCitizenId: input.resolvedCitizenId },
          });
        }
        /*
          A deactivated file — somebody who left, or a file «دمج ملفين» folded
          into another — is not who a door visited today resolves to.
        */
        if (citizen.isActive === false) {
          throw new ValidationError({
            code: 'CASE_CITIZEN_INACTIVE',
            message: `Citizen ${input.resolvedCitizenId} is inactive or merged away`,
            details: { resolvedCitizenId: input.resolvedCitizenId },
          });
        }
        patch = { ...input, status: 'RESOLVED' };
      }
    }

    const updated = await this.cases.update(id, {
      ...patch,
      ...(input.resolvedCitizenId !== undefined
        ? { resolvedAt: input.resolvedCitizenId ? new Date() : null }
        : {}),
    });

    this.recordChange({
      action:
        input.resolvedCitizenId !== undefined && input.resolvedCitizenId
          ? 'CASE_RESOLVED_WITH_CITIZEN'
          : 'CASE_UPDATED',
      caseId: id,
      before: { status: existing.status, resolvedCitizenId: existing.resolvedCitizenId },
      after: { status: updated.status, resolvedCitizenId: updated.resolvedCitizenId },
      actor,
    });

    return updated;
  }

  /**
   * Closes the cases a newly-recorded occupancy has just answered.
   *
   * Called from `OccupancyWritesService.recordOccupancy`, because that is the moment
   * the thing these cases were waiting on actually happened: a حالة on a flat
   * says «لم يتم الرد», and an occupancy on that flat says who lives there.
   * Leaving it open sends a second officer to a door the municipality has
   * already been through — which is the specific waste the cases table exists
   * to prevent, arrived at from the other side.
   *
   * Only cases pinned to that exact `unitId`. A case carrying nothing but a
   * free-text «الطابق الثاني» is not resolved by this, and must not be: nothing
   * here can tell which of the second floor's four flats the officer meant, and
   * closing the wrong one loses a visit that still needs making.
   *
   * Returns the count so the caller can tell the officer what just closed —
   * silently resolving someone else's case is how a dispatch list stops being
   * believed.
   */
  async resolveForUnit(
    unitId: string,
    citizenId: string,
    actor: StaffActor,
  ): Promise<number> {
    const open = await this.cases.findAll({ unitId, status: 'OPEN' });
    const scheduled = await this.cases.findAll({ unitId, status: 'SCHEDULED' });
    // `resolveOpenForUnit` leaves «تعارض في حالة الوحدة» to `settleUnit`; so does the audit.
    const affected = [...open, ...scheduled].filter((existing) => existing.caseType !== 'STATUS_CONFLICT');
    if (affected.length === 0) return 0;

    const resolved = await this.cases.resolveOpenForUnit(unitId, citizenId);

    for (const existing of affected) {
      this.recordChange({
        action: 'CASE_RESOLVED_WITH_CITIZEN',
        caseId: existing.id,
        before: { status: existing.status, resolvedCitizenId: existing.resolvedCitizenId },
        after: { status: 'RESOLVED', resolvedCitizenId: citizenId, via: 'UNIT_OCCUPANCY' },
        actor,
      });
    }

    return resolved;
  }

  /**
   * Closes the «شاغرة قيد التحقق» cases a confirmed vacancy has answered.
   *
   * Called from `UnitVisitsService.confirmVacancy`, for `resolveForUnit`'s
   * reason and with `resolveForUnit`'s restraint: this is the moment the thing
   * that case was waiting on actually happened, and nothing else on the unit is
   * answered by it. A refused entry is still refused, a disputed ownership
   * still disputed, and both stay on somebody's list.
   *
   * Audited per case like the occupancy path, so a case that closes without
   * anybody pressing anything on it still names what closed it.
   */
  async resolveVacancyCasesForUnit(
    unitId: string,
    actor: StaffActor,
  ): Promise<number> {
    const open = await this.cases.findAll({ unitId, status: 'OPEN' });
    const scheduled = await this.cases.findAll({ unitId, status: 'SCHEDULED' });
    const affected = [...open, ...scheduled].filter(
      (existing) => existing.caseType === 'VACANT_UNCONFIRMED',
    );
    if (affected.length === 0) return 0;

    const resolved = await this.cases.resolveVacancyCasesForUnit(unitId);

    for (const existing of affected) {
      this.recordChange({
        action: 'CASE_RESOLVED',
        caseId: existing.id,
        before: { status: existing.status },
        after: { status: 'RESOLVED', via: 'VACANCY_CONFIRMED' },
        actor,
      });
    }

    return resolved;
  }

  async remove(id: string, actor: StaffActor): Promise<void> {
    const existing = await this.cases.findById(id);
    if (!existing) throw new NotFoundError({ code: 'CASE_NOT_FOUND', message: `Case ${id} was not found` });

    await this.cases.delete(id);

    this.recordChange({
      action: 'CASE_DELETED',
      caseId: id,
      before: { propertyNumber: existing.propertyNumber, notes: existing.notes },
      actor,
    });
  }
}
