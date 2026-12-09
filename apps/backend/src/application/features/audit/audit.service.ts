import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuditLogEntry } from '../../../domain/entities/audit-log-entry.entity';
import { AUDIT_REPOSITORY } from '../../../domain/interfaces/base-repository.interface';
import {
  AuditDailyQuery,
  AuditQuery,
  AuditRepository,
  TransactionHandle,
} from '../../../domain/interfaces/audit-repository.interface';
import { RedisCacheService } from '../../../infrastructure/cache/redis-cache.service';
import { TenantContextService } from '../../../infrastructure/context/tenant-context.service';
import { NotFoundError } from '../../common/exceptions';
import { toAuditViews, type AuditView } from './audit-view';
import {
  EVENTS,
  OnAppEvent,
  type AuditedChange,
  type BuildingChange,
  type CadastreImported,
  type CaseChange,
  type CitizenChange,
  type ComplaintsChange,
  type DamageRecorded,
  type DocumentViewed,
  type FeeIssued,
  type NewsChange,
  type QualityChange,
  type ReportExported,
  type StaffChange,
  type ZoneChange,
} from '../../common/events';
import type { RegistrationSubmitted, UserLoggedIn } from '../../../domain/entities/domain-events';

/** What one audit row records; the entity fills in the timestamp. */
export type AuditEntryInput = Parameters<typeof AuditLogEntry.create>[0];

function citizenEntry(payload: CitizenChange): AuditEntryInput {
  return {
    actorId: payload.actorId ?? payload.citizenId,
    actorType: payload.actorRole ? 'STAFF' : 'CITIZEN',
    actorRole: (payload.actorRole ?? null) as never,
    action: payload.action,
    entityType: 'User',
    entityId: payload.citizenId,
    before: payload.before,
    after: {
      ...(payload.after ?? {}),
      ...(payload.changed ? { changed: payload.changed } : {}),
    },
  };
}

function buildingEntry(payload: BuildingChange): AuditEntryInput {
  return {
    actorId: payload.actorId,
    actorType: 'STAFF',
    actorRole: payload.actorRole as never,
    action: payload.action,
    entityType: 'Building',
    entityId: payload.buildingId,
    before: payload.before,
    after: payload.after,
  };
}

/** One staff member's day, as «التقرير اليومي» lists it. */
export interface AuditDailySummary {
  /** `YYYY-MM-DD` in the reader's own zone. */
  day: string;
  actor: {
    id: string | null;
    kind: 'STAFF' | 'CITIZEN' | 'SYSTEM';
    name: string | null;
    role: string | null;
    email: string | null;
  };
  /** Commonest first — what the one-line headline is built from. */
  actions: Array<{ action: string; count: number }>;
  total: number;
  /** The last thing they did that day, ISO. */
  lastAt: string;
}

/**
 * The audit trail subscribes to domain events rather than being called by the
 * features it records.
 *
 * This is the one piece of CQRS-era machinery v2 kept, because it earns its
 * keep: `RegistrationService` does not know audit logging exists, so adding a
 * new recorded action never means editing the feature that triggers it — and
 * forgetting to log is a missing subscriber, not a missing line inside a method.
 */
@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(
    @Inject(AUDIT_REPOSITORY) private readonly audit: AuditRepository,
    private readonly tenantContext: TenantContextService,
    private readonly cache: RedisCacheService,
    private readonly config: ConfigService,
  ) {}

  @OnAppEvent(EVENTS.REGISTRATION_SUBMITTED)
  async onRegistrationSubmitted(payload: RegistrationSubmitted): Promise<void> {
    await this.record({
      actorId: payload.citizenId,
      actorType: 'CITIZEN',
      action: 'REGISTRATION_SUBMITTED',
      entityType: 'Registration',
      entityId: payload.registrationId,
      after: {
        referenceNumber: payload.referenceNumber,
        propertyCount: payload.propertyCount,
      },
    });
  }

  /*
   * `registration.status-changed` (STATUS_CHANGE) and
   * `registration.resubmitted` were recorded here. Both described the
   * adjudication of a طلب — a reviewer moving a claim through the pipeline,
   * and a citizen answering a rejection with corrected values — and neither
   * event is emitted any more.
   *
   * Existing rows carrying those actions stay in the trail. It is append-only
   * by database trigger, and a decision that really was taken in 2026 does not
   * stop having been taken because the workflow was retired.
   */

  /**
   * Every change to a staff account, under one subscriber.
   *
   * One event carrying its own `action` rather than five event names matched
   * by a wildcard: `EventEmitterModule.forRoot` here does not enable
   * wildcards, so `staff.*` would register a listener that never fires — and
   * an audit subscriber that silently records nothing is worse than none.
   *
   * Nothing about the credential itself is recorded: `changed` names which
   * fields moved, never their values.
   */
  @OnAppEvent(EVENTS.STAFF_CHANGED)
  async onStaffChanged(payload: StaffChange): Promise<void> {
    await this.record({
      actorId: payload.actorId,
      actorType: 'STAFF',
      actorRole: payload.actorRole as never,
      action: payload.action,
      entityType: 'User',
      entityId: payload.staffId,
      after: {
        ...(payload.email ? { email: payload.email } : {}),
        ...(payload.role ? { role: payload.role } : {}),
        ...(payload.changed ? { changed: payload.changed } : {}),
        ...(payload.day3atiRole !== undefined ? { day3atiRole: payload.day3atiRole } : {}),
        ...(payload.day3ati ? { day3ati: payload.day3ati } : {}),
      },
    });
  }

  /**
   * A change to News on Day3ati — a category or a publisher added or edited —
   * after Day3ati accepted it. The content is Day3ati's; who changed it is ours.
   * `after` holds ids and switches (a key, a kind, whether it is on), never a name.
   */
  @OnAppEvent(EVENTS.NEWS_CHANGED)
  async onNewsChanged(payload: NewsChange): Promise<void> {
    await this.record({
      actorId: payload.actorId,
      actorType: 'STAFF',
      actorRole: payload.actorRole as never,
      action: payload.action,
      entityType: payload.entityType,
      entityId: payload.entityId,
      after: payload.after,
    });
  }

  /**
   * A change to Complaints on Day3ati — a category, status, team or setting, or a
   * step taken on a report — after Day3ati accepted it. The report is a
   * resident's and stays on Day3ati; who acted on it is ours. `after` holds ids
   * and switches, never any text.
   */
  @OnAppEvent(EVENTS.COMPLAINTS_CHANGED)
  async onComplaintsChanged(payload: ComplaintsChange): Promise<void> {
    await this.record({
      actorId: payload.actorId,
      actorType: 'STAFF',
      actorRole: payload.actorRole as never,
      action: payload.action,
      entityType: payload.entityType,
      entityId: payload.entityId,
      after: payload.after,
    });
  }

  /** Sector writes — who redrew which sector, and how its membership moved. */
  @OnAppEvent(EVENTS.ZONE_CHANGED)
  async onZoneChanged(payload: ZoneChange): Promise<void> {
    await this.record({
      actorId: payload.actorId,
      actorType: 'STAFF',
      actorRole: payload.actorRole as never,
      action: payload.action,
      entityType: 'Zone',
      entityId: payload.zoneId,
      before: payload.before,
      after: payload.after,
    });
  }

  /** حالات writes — a field visit logged, edited, resolved or removed. */
  @OnAppEvent(EVENTS.CASE_CHANGED)
  async onCaseChanged(payload: CaseChange): Promise<void> {
    await this.record({
      actorId: payload.actorId,
      actorType: 'STAFF',
      actorRole: payload.actorRole as never,
      action: payload.action,
      entityType: 'Case',
      entityId: payload.caseId,
      before: payload.before,
      after: payload.after,
    });
  }

  /**
   * Census writes — a building, a unit, an occupancy begun or ended, a visit.
   *
   * `BuildingsService` and `CensusSyncService` have emitted `building.changed`
   * for every one of these since Phase 2, and their comments said the audit row
   * was what a resident disputing a bill could read. Nothing subscribed except
   * the dashboard cache, so none of it was ever written: when «إنهاء الإشغال»
   * was pressed by mistake in the field there was no row saying who pressed it,
   * on which flat, or when. This is that row.
   */
  @OnAppEvent(EVENTS.BUILDING_CHANGED)
  async onBuildingChanged(payload: BuildingChange): Promise<void> {
    if (payload.alreadyAudited) return;
    await this.record(buildingEntry(payload));
  }

  /**
   * A damage reading — «تقييم الضرر».
   *
   * Emitted since the census began and heard only by the dashboard cache, so a
   * reading left no row. Since the decisions of 2026-10-05 and 2026-10-07 a
   * reading of «غير صالحة للسكن» exempts a flat from every fee until a later
   * one reads it habitable, which makes who read what, and when, the first
   * thing a resident disputing an exempt or a resumed bill asks. Filed under the building, as every
   * census write is, with the unit named in `after`.
   */
  @OnAppEvent(EVENTS.DAMAGE_RECORDED)
  async onDamageRecorded(payload: DamageRecorded): Promise<void> {
    await this.record({
      actorId: payload.actorId,
      actorType: 'STAFF',
      actorRole: payload.actorRole as never,
      action: 'DAMAGE_RECORDED',
      entityType: 'Building',
      entityId: payload.buildingId,
      after: {
        assessmentId: payload.assessmentId,
        unitId: payload.unitId,
        unitCode: payload.unitCode,
        level: payload.level,
        habitable: payload.habitable,
        reinspectAt: payload.reinspectAt,
        source: payload.source,
      },
    });
  }

  /**
   * «مراجعة الجودة» actions that are not about one citizen's file — a sample
   * drawn, a finding dismissed or restored. The ones that are (an approval, a
   * return, a completed check) arrive as `citizen.changed` so they sit in that
   * citizen's own trail.
   */
  @OnAppEvent(EVENTS.QUALITY_CHANGED)
  async onQualityChanged(payload: QualityChange): Promise<void> {
    await this.record({
      actorId: payload.actorId,
      actorType: 'STAFF',
      actorRole: payload.actorRole as never,
      action: payload.action,
      entityType: payload.entityType ?? 'DataQuality',
      entityId: payload.entityId ?? null,
      before: payload.before,
      after: payload.after,
    });
  }

  @OnAppEvent(EVENTS.USER_LOGGED_IN)
  async onLogin(payload: UserLoggedIn): Promise<void> {
    await this.record({
      actorId: payload.userId,
      actorType: payload.kind === 'STAFF' ? 'STAFF' : 'CITIZEN',
      actorRole: (payload.role ?? null) as never,
      actorEmail: payload.email,
      action: 'LOGIN',
      entityType: 'User',
      entityId: payload.userId,
      ipAddress: payload.ip,
      userAgent: payload.userAgent,
    });
  }

  @OnAppEvent(EVENTS.DOCUMENT_VIEWED)
  async onDocumentViewed(payload: DocumentViewed): Promise<void> {
    await this.record({
      actorId: payload.actorId,
      actorType: 'STAFF',
      actorRole: payload.actorRole as never,
      actorEmail: payload.actorEmail,
      action: 'DOCUMENT_VIEW',
      entityType: 'Document',
      entityId: payload.documentId,
      after: { documentType: payload.documentType },
    });
  }

  @OnAppEvent(EVENTS.CADASTRE_IMPORTED)
  async onCadastreImported(payload: CadastreImported): Promise<void> {
    // Rebuilding the parcel registry a citizen's submission validates against
    // is exactly the kind of system-wide change an audit trail exists to
    // record, not just per-registration edits.
    await this.record({
      actorId: payload.actorId,
      actorType: 'STAFF',
      actorRole: payload.actorRole as never,
      action: 'CADASTRE_IMPORT',
      entityType: 'Parcel',
      after: {
        parcelsImported: payload.parcelsImported,
        parcelsSkipped: payload.parcelsSkipped,
        linesImported: payload.linesImported,
      },
    });
  }

  @OnAppEvent(EVENTS.CITIZEN_CHANGED)
  async onCitizenChanged(payload: CitizenChange): Promise<void> {
    if (payload.alreadyAudited) return;
    await this.record(citizenEntry(payload));
  }

  /**
   * Tier 1 for a change that is also announced as an event: writes the row the
   * `citizen.changed` or `building.changed` listener would have written, but
   * now and inside the transaction (see `recordInTransaction`). Emit the
   * event after the commit with `alreadyAudited: true` so the listener does
   * not write it twice; the caches that listen still clear.
   *
   * A write that owns its transaction (a bare `$transaction`, outside any
   * `runInTenantTransaction` scope) passes its client as `transaction`, as it
   * would to `recordInTransaction`.
   */
  async recordChangeInTransaction(
    change: AuditedChange,
    transaction?: TransactionHandle,
  ): Promise<void> {
    await this.recordInTransaction(
      change.channel === EVENTS.CITIZEN_CHANGED ? citizenEntry(change.payload) : buildingEntry(change.payload),
      transaction,
    );
  }

  @OnAppEvent(EVENTS.FEE_ISSUED)
  async onFeeIssued(payload: FeeIssued): Promise<void> {
    if (payload.alreadyAudited || !payload.noticeId) return;
    await this.record({
      /*
        A scheduled run has no actor: NULL, typed SYSTEM, as the Whish settlement
        writes it. `actorId` is a uuid column, and the literal 'SYSTEM' it used to
        carry was refused — and swallowed by `write` — so no recurring run had
        ever left a row.
      */
      actorId: payload.actorId ?? null,
      actorType: payload.actorId ? 'STAFF' : 'SYSTEM',
      actorRole: (payload.actorRole ?? null) as never,
      action: payload.recurring ? 'FEE_RECURRING_ISSUED' : 'FEE_ISSUED',
      entityType: 'FeeNotice',
      entityId: payload.noticeId,
      after: {
        title: payload.title,
        amount: payload.amount,
        targetType: payload.targetType,
        ...(payload.scope ? { scope: payload.scope } : {}),
        ...(payload.duplicatesConfirmed?.length ? { duplicatesConfirmed: payload.duplicatesConfirmed } : {}),
        issuedCount: payload.issuedCount,
        // From the charges (BF-12): absent on a one-off charge, which writes its own row.
        ...(payload.chargeCount !== undefined ? { chargeCount: payload.chargeCount } : {}),
        ...(payload.chargedUnitCount !== undefined ? { chargedUnitCount: payload.chargedUnitCount } : {}),
        ...(payload.feeTypeId ? { feeTypeId: payload.feeTypeId } : {}),
        // Art. 109 on this notice's bills (0134): the choice made at issue and the rate it fixed.
        ...(payload.lateFeeApplies !== undefined ? { lateFeeApplies: payload.lateFeeApplies } : {}),
        ...(payload.latePenaltyPercent !== undefined ? { latePenaltyPercent: payload.latePenaltyPercent } : {}),
        periodKey: payload.periodKey,
      },
    });
  }

  /*
    Payments are not recorded here. A payment, a confirmation, a refusal, a
    declaration and a reversal are Tier 1: the ledger and FeesService write
    their row inside the same transaction as the money, through
    `recordInTransaction`, so no payment moves without one. `payment.*`
    events still fire, for the caches that listen to them.
  */

  @OnAppEvent(EVENTS.REPORT_EXPORTED)
  async onExport(payload: ReportExported): Promise<void> {
    // Bulk export is the highest-consequence action in the system: one click
    // turns a controlled dashboard into a spreadsheet on someone's laptop.
    await this.record({
      actorId: payload.actorId,
      actorType: 'STAFF',
      actorRole: payload.actorRole as never,
      actorEmail: payload.actorEmail,
      action: 'CSV_EXPORT',
      entityType: 'Registration',
      after: { rowCount: payload.rowCount },
    });
  }

  /**
   * Its own cache namespace, separate from the dashboard's, and TTL-only
   * rather than event-invalidated: the trail is appended to on almost every
   * action here (including every login), so clearing it on write would
   * invalidate about as often as it's read. A short TTL is enough to absorb
   * repeated reads of the same page — reopening it, paginating back — without
   * the log ever needing to look perfectly live.
   */
  async query(query: AuditQuery): Promise<{ items: AuditView[]; total: number }> {
    const key = this.cacheKey(query);
    const cached = await this.cache.get<{ items: AuditView[]; total: number }>(key);
    if (cached) return cached;

    const raw = await this.audit.query(query);
    /*
      Who and what, resolved once per page. See `toAuditViews` — without it
      every census write an officer made read as «النظام».
    */
    const result = { items: await toAuditViews(this.tenantContext.prisma, raw.items), total: raw.total };
    const ttl = this.config.getOrThrow<number>('AUDIT_CACHE_TTL_SECONDS');
    await this.cache.set(key, result, ttl);
    return result;
  }

  /**
   * «سجل التعديلات» — one record's own history, for the staff who work on it.
   *
   * The whole trail stays SUPER_ADMIN and AUDITOR (see `AuditController`): it
   * shows who opened which file and how closely a colleague's work is being
   * reviewed. A record's history is a narrower question — what was changed on
   * this file or building, by whom, from what to what, and why — so it leaves
   * out exactly those two things:
   *
   *  - access: file and document views, exports, logins;
   *  - review: approvals, returns and quality checks.
   *
   * What remains is redacted as every read is (`toAuditViews`), and the
   * structures a trail keeps for repair rather than for reading — a removed
   * row's full snapshot, a link's footprint — are dropped, since they can carry
   * other people's details. Sensitive fields never had values written for them
   * (`fileChanges`), so a history can say that a civil record number changed
   * and by whom, and never what it was.
   */
  async history(query: {
    entityType: 'User' | 'Building';
    entityId: string;
    limit: number;
    offset: number;
  }): Promise<{ items: AuditView[]; total: number }> {
    /*
      The record must be what the route says it is. `users` holds staff as well
      as citizens, and a staff account's trail (role changes, its email) is the
      full trail's business — `GET /citizens/<a staff id>/history` must not be a
      way round `@Roles('SUPER_ADMIN', 'AUDITOR')` on `GET /audit`.
    */
    const db = this.tenantContext.prisma;
    const exists =
      query.entityType === 'User'
        ? await db.user.findFirst({ where: { id: query.entityId, kind: 'CITIZEN' }, select: { id: true } })
        : await db.building.findUnique({ where: { id: query.entityId }, select: { id: true } });
    if (!exists) throw new NotFoundError({
      code: query.entityType === 'User' ? 'CITIZEN_NOT_FOUND' : 'BUILDING_NOT_FOUND',
      message: `${query.entityType} ${query.entityId} was not found`,
    });

    /*
      A file others were folded into by «دمج ملفين» carries their history too:
      the cards and flats that moved across were filed and edited there, and
      «من سجّل هذه البطاقة؟» has to be answerable from the file they sit on.
    */
    const absorbed =
      query.entityType === 'User'
        ? await db.citizenMerge.findMany({
            where: { survivorId: query.entityId, undoneAt: null },
            select: { absorbedId: true },
          })
        : [];

    const result = await this.query({
      entityType: query.entityType,
      entityId: query.entityId,
      ...(absorbed.length ? { alsoEntityIds: absorbed.map((merge) => merge.absorbedId) } : {}),
      excludeActions: [...HISTORY_EXCLUDED_ACTIONS],
      excludeActionPrefixes: [...HISTORY_EXCLUDED_PREFIXES],
      limit: query.limit,
      offset: query.offset,
    });
    return { total: result.total, items: result.items.map(asRecordHistory) };
  }

  /**
   * «التقرير اليومي» — one row per staff member per day, with what they did.
   *
   * The same filters as `query`, so the summary and the list it drills into
   * always describe the same set. Names are resolved here rather than in the
   * repository for the same reason `toAuditViews` exists: the log stores an
   * actor id and an email that most census writes never had, so an unresolved
   * row reads «النظام» beside a day's work somebody actually did.
   */
  async daily(query: AuditDailyQuery): Promise<{ items: AuditDailySummary[]; total: number }> {
    const key = `${this.cacheKey(query)}:daily:${query.timeZone}`;
    const cached = await this.cache.get<{ items: AuditDailySummary[]; total: number }>(key);
    if (cached) return cached;

    const raw = await this.audit.daily(query);
    const ids = [...new Set(raw.items.map((row) => row.actorId).filter((id): id is string => Boolean(id)))];
    const people = ids.length
      ? await this.tenantContext.prisma.user.findMany({
          where: { id: { in: ids } },
          select: { id: true, kind: true, firstName: true, lastName: true, role: true, email: true },
        })
      : [];
    const byId = new Map(people.map((person) => [person.id, person]));

    const result = {
      items: raw.items.map((row) => {
        const person = row.actorId ? byId.get(row.actorId) : undefined;
        return {
          day: row.day,
          total: row.total,
          lastAt: row.lastAt.toISOString(),
          actions: row.actions,
          actor: {
            id: row.actorId,
            kind: (person?.kind ?? 'SYSTEM') as 'STAFF' | 'CITIZEN' | 'SYSTEM',
            name: person ? `${person.firstName} ${person.lastName}`.trim() : null,
            role: person?.role ?? null,
            email: person?.email ?? null,
          },
        };
      }),
      total: raw.total,
    };

    const ttl = this.config.getOrThrow<number>('AUDIT_CACHE_TTL_SECONDS');
    await this.cache.set(key, result, ttl);
    return result;
  }

  /**
   * The choices the audit screen's filters offer — only actions and staff that
   * actually appear, so no filter can be set to something that returns nothing
   * by construction. Staff are named, including accounts since deactivated.
   */
  async facets(): Promise<{
    actions: string[];
    entityTypes: string[];
    actors: Array<{ id: string; name: string; role: string | null; isActive: boolean }>;
  }> {
    const facets = await this.audit.facets();
    const staff = facets.actorIds.length
      ? await this.tenantContext.prisma.user.findMany({
          where: { id: { in: facets.actorIds }, kind: 'STAFF' },
          select: { id: true, firstName: true, lastName: true, role: true, isActive: true },
          orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
        })
      : [];
    return {
      actions: facets.actions,
      entityTypes: facets.entityTypes,
      actors: staff.map((row) => ({
        id: row.id,
        name: `${row.firstName} ${row.lastName}`,
        role: row.role,
        isActive: row.isActive,
      })),
    };
  }

  private cacheKey(query: AuditQuery): string {
    const parts = [
      query.systemActor ? 'SYSTEM' : (query.actorId ?? 'ALL'),
      query.entityType ?? 'ALL',
      query.entityId ?? 'ALL',
      query.alsoEntityIds?.length ? `also:${query.alsoEntityIds.join('|')}` : '-',
      query.actions?.length ? query.actions.join('|') : 'ALL',
      query.excludeActions?.length ? `not:${query.excludeActions.join('|')}` : '-',
      query.excludeActionPrefixes?.length ? `notp:${query.excludeActionPrefixes.join('|')}` : '-',
      query.from ? query.from.toISOString() : 'ALL',
      query.to ? query.to.toISOString() : 'ALL',
      query.limit,
      query.offset,
    ];
    return `audit:${this.tenantContext.tenantSlug}:query:${parts.join(':')}`;
  }

  /**
   * A failed audit write must not fail the action that triggered it — a citizen
   * losing their submission because a log row would not insert is the wrong
   * trade. It is logged loudly instead; a gap in the trail is an operational
   * alarm, not a user-facing error.
   */
  /**
   * Tier 1: the audit row is part of the change it records.
   *
   * For payments, payment reversals, corrections, ownership changes and
   * citizen status changes (docs/security.md, "Data integrity and
   * transactions"). The row is written now, through the transaction, and a
   * failure is not caught: it rolls the whole change back, so no money moves
   * and no ownership changes unless its audit row is written too.
   *
   * `transaction` is the client of a write that opened its own transaction
   * (the payment ledger). Without it this must run inside
   * `runInTenantTransaction`, whose scope client is the transaction; anywhere
   * else it throws, because a Tier 1 row written outside a transaction could
   * survive a change that rolled back, or be missing from one that committed.
   *
   * Everything else is Tier 2: an event, and `record` after the commit.
   */
  async recordInTransaction(entry: AuditEntryInput, transaction?: TransactionHandle): Promise<void> {
    if (transaction === undefined && !this.tenantContext.peek()?.transaction) {
      throw new Error(`The audit row for ${entry.action} must be written inside the transaction it records`);
    }
    await this.audit.appendInTransaction(AuditLogEntry.create(entry), transaction);
  }

  /**
   * Several Tier 1 rows in one statement, under the same rule as
   * `recordInTransaction`: inside the transaction they record, or not at all.
   */
  async recordManyInTransaction(entries: readonly AuditEntryInput[], transaction?: TransactionHandle): Promise<void> {
    if (entries.length === 0) return;
    if (transaction === undefined && !this.tenantContext.peek()?.transaction) {
      throw new Error(`The audit rows for ${entries[0]!.action} must be written inside the transaction they record`);
    }
    await this.audit.appendManyInTransaction(entries.map((entry) => AuditLogEntry.create(entry)), transaction);
  }

  private async record(entry: AuditEntryInput): Promise<void> {
    /*
      Emitted from inside a transaction: written once it commits, and not at all
      if it rolls back. Written straight away through the transaction client, a
      row for an event near the end of the work reached the database after the
      commit and was refused — see `runInTenantTransaction`.
    */
    const transaction = this.tenantContext.peek()?.transaction;
    if (transaction) {
      transaction.afterCommit.push(() => this.write(entry));
      return;
    }
    await this.write(entry);
  }

  private async write(entry: AuditEntryInput): Promise<void> {
    try {
      await this.audit.append(AuditLogEntry.create(entry));
    } catch (error) {
      this.logger.error(
        `AUDIT WRITE FAILED for ${entry.action} on ${entry.entityType}: ${
          error instanceof Error ? error.message : error
        }`,
      );
    }
  }
}

/** Access to a record, not a change to it — kept out of `AuditService.history`. */
const HISTORY_EXCLUDED_ACTIONS = [
  'LOGIN',
  'DOCUMENT_VIEW',
  'CSV_EXPORT',
  // How a colleague's work is being reviewed — the reason the full trail is restricted.
  'RECORD_APPROVED',
  'RECORD_RETURNED',
  'RECORD_CORRECTED',
] as const;
const HISTORY_EXCLUDED_PREFIXES = ['QUALITY_'] as const;

/**
 * Keys a trail keeps for repairing a record rather than for reading it: whole
 * rows copied before a deletion, a link's list of what it wrote. They can hold
 * other people's details, and a record's history has no use for them.
 */
const REPAIR_KEYS = new Set([
  'snapshot',
  'snapshots',
  'removed',
  'rows',
  'footprint',
  'written',
  'census',
  'release',
  'fileLink',
  'flagsOnEndedCards',
]);

/**
 * An entry as a record's own history shows it: repair data dropped, and the
 * request's origin and the actor's email left to the full trail. Also what
 * «فواتير تأثّرت بتصحيحات» shows beside a bill.
 */
export function asRecordHistory(item: AuditView): AuditView {
  return {
    ...item,
    before: withoutRepairData(item.before),
    after: withoutRepairData(item.after),
    // The request's origin is the trail's business, not the record's.
    ipAddress: null,
    actor: { ...item.actor, email: null },
  };
}

function withoutRepairData(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>).filter(([key]) => !REPAIR_KEYS.has(key)),
  );
}
