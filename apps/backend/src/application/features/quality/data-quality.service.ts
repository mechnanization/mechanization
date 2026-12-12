import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import {
  ar,
  calendarDayOf,
  citizenDisplayName,
  DEED_SHARES,
  describeUnitStatusConflict,
  type DismissFindingInput,
  duplicateMatchedOnLabels,
  type FieldFlag,
  formatFullUnitReference,
  municipalToday,
  NON_PERSON_RESIDENCE,
  POSSIBLE_DUPLICATE_FLAG_PATH,
  type QualityFindingKind,
  sharesOffDeed,
  UNINHABITABLE_LIFECYCLE,
  type OwnerBillingRule,
} from '@mechanization/shared-schemas';
import { Prisma } from '../../../generated/tenant-client';
import { RedisCacheService } from '../../../infrastructure/cache/redis-cache.service';
import { TenantContextService } from '../../../infrastructure/context/tenant-context.service';
import { tenantSchemaRef } from '../../../infrastructure/prisma/tenant-schema-ref';
import { ConflictError, NotFoundError } from '../../common/exceptions';
import { metresBetween } from '../buildings/buildings.service';
import { unitsUnderReview } from '../buildings/unit-status';
import { currentReadingForUnit, uninhabitableSql } from '../buildings/habitability';
import { feeExemptSql } from '../buildings/fee-exemption';
import { unconfirmedVacancyScope } from '../buildings/census-worklists';
import {
  activeOwnerSpells,
  checkResponsibleOwners,
  ownerBillingBlock,
  type OwnerBillingBlock,
} from '../buildings/owner-billing';
import { FeesService } from '../fees/fees.service';
import {
  duplicateSignals,
  foldNamePart,
  foldRecordNumber,
  isLikelySamePerson,
  matchedOn,
} from '../citizens/possible-duplicates';
import { LandlordLinkQueueService } from '../citizens/landlord-link-queue.service';
import { StaffActor } from '../../common/actor';
import { EVENTS, OnAppEvent, publish } from '../../common/events';
import { NEWEST_FILING_FIRST } from '../../../infrastructure/prisma/newest-filing';

/**
 * Two buildings on one parcel closer than this are shown as a possible single
 * structure. Parcel 56's duplicates stood 3.6–5.9 m apart; genuine neighbours
 * here stand 2–7 m apart too (parcel 45), which is why this is a finding to look
 * at and dismiss with a reason, never a rule.
 */
const NEAR_BUILDING_METRES = 10;

/** A name block larger than this is compared only on its phones — see `duplicateCitizens`. */
const MAX_BLOCK = 2000;

/** How «شخص مسجَّل مرتين» names what the two records agree on. */
const MATCHED_ON_AR = duplicateMatchedOnLabels('ar');

type FindingSeverity = 'HIGH' | 'MEDIUM' | 'LOW';

export interface FindingSubject {
  kind: 'citizen' | 'building';
  id: string;
  label: string;
  secondary: string | null;
}

export interface QualityFinding {
  kind: QualityFindingKind;
  /** Stable across recomputation — what a dismissal is stored against. */
  subjectKey: string;
  severity: FindingSeverity;
  /** One sentence of evidence, in the register's language. */
  detail: string;
  subjects: FindingSubject[];
  /** The officers whose filings the finding is about. */
  officers: Array<{ id: string; name: string }>;
  /** When the newest record involved was filed or created. */
  at: string | null;
  /** Some findings are closed by fixing the record, not by saying «ليست مشكلة». */
  dismissable: boolean;
  dismissal: { reason: string; by: string | null; at: string } | null;
}

/** A citizen's name as shown — «ورثة المرحوم …» for an estate (0076). */
const fullName = (row: { firstName: string; middleName?: string | null; lastName: string; residence?: string | null }) => citizenDisplayName(row);

const SEVERITY_ORDER: Record<FindingSeverity, number> = { HIGH: 0, MEDIUM: 1, LOW: 2 };

/**
 * «ملاحظات الجودة» — what the register itself can tell is probably wrong.
 *
 * Each kind is one of the checks the repair sessions of 2026-09-14 → 16 ran by
 * hand against production, turned into a query that runs when the screen opens.
 * Nothing is stored except a person's «ليست مشكلة» (`data_quality_dismissals`):
 * a finding recomputed from the register cannot go stale, and one fixed in the
 * record simply stops being found.
 *
 * Read-only on every record. Fixing is done where it always was — the citizen's
 * edit form, the building editor, the owner-link queue.
 */
@Injectable()
export class DataQualityService {
  private readonly logger = new Logger(DataQualityService.name);

  constructor(
    private readonly tenantContext: TenantContextService,
    private readonly linkQueue: LandlordLinkQueueService,
    private readonly events: EventEmitter2,
    private readonly cache: RedisCacheService,
    private readonly config: ConfigService,
    private readonly fees: FeesService,
  ) {}

  private get db() {
    return this.tenantContext.prisma;
  }

  private get S() {
    return tenantSchemaRef(this.tenantContext.schemaName);
  }

  /** Everything this service caches, under one prefix so one call clears it. */
  private prefix(slug = this.tenantContext.tenantSlug): string {
    return `quality:${slug}:`;
  }

  /**
   * Seconds to hold a computed answer. Zero or less turns caching off, which
   * is the escape hatch for a municipality that would rather pay the scan than
   * ever read a stale finding — `EX 0` is an error in Redis, so "disabled" has
   * to be a branch here rather than a TTL of nothing.
   */
  private ttl(): number {
    return this.config.getOrThrow<number>('QUALITY_CACHE_TTL_SECONDS');
  }

  /**
   * The eleven scans, and only the eleven scans.
   *
   * This is the whole cost of «مراجعة الجودة»: `duplicateCitizens` alone reads
   * every active citizen and compares them pairwise inside each name and phone
   * block, and `nearDuplicateBuildings` reads every building to measure
   * distances. None of it depends on who is asking or how they filtered, and
   * `officerQuality` needs the same answer — so it is computed once per
   * municipality and reused, rather than recomputed per request per filter as
   * it was.
   *
   * Dismissals are deliberately *not* in here. They are one cheap indexed read
   * and they change on exactly the action a reviewer expects to see reflected
   * immediately, so they are joined on afterwards: pressing «ليست مشكلة» takes
   * effect at once without paying for a rescan.
   */
  private async scan(): Promise<Array<Omit<QualityFinding, 'dismissal'>>> {
    const ttl = this.ttl();
    const key = `${this.prefix()}scan`;
    if (ttl > 0) {
      const cached = await this.cache.get<Array<Omit<QualityFinding, 'dismissal'>>>(key);
      if (cached) return cached;
    }

    const [staffNames, ...groups] = await Promise.all([
      this.staffNames(),
      this.duplicateCitizens(),
      this.heldAsPossibleDuplicate(),
      this.occupantsWithLandlordPhone(),
      this.nearDuplicateBuildings(),
      this.unitStatusContradictions(),
      this.unitsHeldForReview(),
      this.ownerBillingBlocked(),
      this.buildingsWithoutPin(),
      this.unitsWithoutArea(),
      this.unlinkedLandlords(),
      this.uninhabitedWithoutReading(),
      this.houseCardsOnMultiUnitBuildings(),
      this.unitLevelsToConfirm(),
      this.feeExemptionsEnded(),
      this.recurringNoticesOnClosedFiles(),
      this.vacanciesToConfirm(),
    ]);

    const computed = groups
      .flat()
      .map(({ officerIds, ...finding }) => ({
        ...finding,
        officers: officerIds
          .filter((id, index, list) => id && list.indexOf(id) === index)
          .map((id) => ({ id, name: staffNames.get(id) ?? '—' })),
      }));

    if (ttl > 0) await this.cache.set(key, computed, ttl);
    return computed;
  }

  /**
   * Clears the scan and every officer roll-up derived from it.
   *
   * Called on the two writes this service owns, and on the register writes a
   * finding is computed from — fixing a duplicate should make it disappear on
   * the next refresh, not three minutes later. Cheap here because a
   * municipality's staff write tens of records a day, not thousands: the
   * opposite trade from `AuditService`, which is appended to on almost every
   * request and so is left on a TTL alone.
   *
   * **From inside a transaction, cleared once it commits** — the rule
   * `ReportingService.onDashboardDataChanged` states and for the same reason.
   * These events are emitted mid-transaction, and a clear that lands before
   * the commit is a clear another reader can undo: their scan re-caches the
   * findings the transaction is about to fix, and the screen shows them for
   * the whole TTL. That is the exact staleness this invalidation exists to
   * prevent, arrived at by invalidating too early.
   */
  private async invalidate(slug?: string): Promise<void> {
    const scope = this.tenantContext.peek();
    const resolved = slug ?? scope?.tenantSlug;
    if (!resolved) return;
    const prefix = this.prefix(resolved);
    if (scope?.transaction) {
      scope.transaction.afterCommit.push(() => this.cache.invalidatePrefix(prefix));
      return;
    }
    await this.cache.invalidatePrefix(prefix);
  }

  /*
    Emitted inside the request that wrote the record, so the tenant scope is
    still on the async context — the same assumption `AuditService` makes when
    it reads `tenantContext.peek()` from its own subscribers. A failure to
    clear must never fail the write that triggered it: the worst case is a
    finding that lingers until the TTL expires.
  */
  @OnAppEvent(EVENTS.CITIZEN_CHANGED)
  @OnAppEvent(EVENTS.BUILDING_CHANGED)
  @OnAppEvent(EVENTS.REGISTRATION_SUBMITTED)
  @OnAppEvent(EVENTS.QUALITY_CHANGED)
  // A «غير صالحة للسكن» reading clears UNINHABITED_WITHOUT_READING.
  @OnAppEvent(EVENTS.DAMAGE_RECORDED)
  async onRegisterChanged(): Promise<void> {
    try {
      await this.invalidate();
    } catch (error) {
      this.logger.warn(
        `Could not clear the quality cache: ${error instanceof Error ? error.message : error}`,
      );
    }
  }

  async findings(filter: { includeDismissed?: boolean; officerId?: string } = {}) {
    const [computed, dismissals] = await Promise.all([
      this.scan(),
      this.db.dataQualityDismissal.findMany({
        select: {
          kind: true,
          subjectKey: true,
          reason: true,
          createdAt: true,
          dismissedBy: { select: { firstName: true, lastName: true } },
        },
      }),
    ]);

    const dismissedBy = new Map(
      dismissals.map((row) => [
        `${row.kind}|${row.subjectKey}`,
        {
          reason: row.reason,
          by: row.dismissedBy ? `${row.dismissedBy.firstName} ${row.dismissedBy.lastName}` : null,
          at: row.createdAt.toISOString(),
        },
      ]),
    );

    const all: QualityFinding[] = computed.map((finding) => ({
      ...finding,
      dismissal: dismissedBy.get(`${finding.kind}|${finding.subjectKey}`) ?? null,
    }));

    const visible = all
      .filter((finding) => filter.includeDismissed || !finding.dismissal)
      .filter((finding) => !filter.officerId || finding.officers.some((officer) => officer.id === filter.officerId))
      .sort(
        (a, b) =>
          SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] ||
          (b.at ?? '').localeCompare(a.at ?? ''),
      );

    const counts = Object.fromEntries(
      [...new Set(all.map((finding) => finding.kind))].map((kind) => [
        kind,
        {
          open: all.filter((finding) => finding.kind === kind && !finding.dismissal).length,
          dismissed: all.filter((finding) => finding.kind === kind && finding.dismissal).length,
        },
      ]),
    );

    return { items: visible, counts };
  }

  async dismiss(input: DismissFindingInput, actor: StaffActor) {
    const existing = await this.db.dataQualityDismissal.findUnique({
      where: { kind_subjectKey: { kind: input.kind, subjectKey: input.subjectKey } },
      select: { id: true },
    });
    if (existing) throw new ConflictError({
      code: 'QUALITY_ALREADY_DISMISSED',
      message: 'The finding is already dismissed',
    });

    await this.db.dataQualityDismissal.create({
      data: { kind: input.kind, subjectKey: input.subjectKey, reason: input.reason, dismissedById: actor.id },
    });
    publish(this.events, EVENTS.QUALITY_CHANGED, {
      tenantSlug: this.tenantContext.tenantSlug,
      action: 'QUALITY_FINDING_DISMISSED',
      actorId: actor.id,
      actorRole: actor.role,
      after: { kind: input.kind, subjectKey: input.subjectKey, reason: input.reason },
    });
    return { dismissed: true };
  }

  async restore(kind: string, subjectKey: string, actor: StaffActor) {
    const existing = await this.db.dataQualityDismissal.findUnique({
      where: { kind_subjectKey: { kind, subjectKey } },
      select: { id: true, reason: true },
    });
    if (!existing) throw new NotFoundError({
      code: 'QUALITY_DISMISSAL_NOT_FOUND',
      message: 'The finding is not dismissed',
    });
    await this.db.dataQualityDismissal.delete({ where: { id: existing.id } });
    publish(this.events, EVENTS.QUALITY_CHANGED, {
      tenantSlug: this.tenantContext.tenantSlug,
      action: 'QUALITY_FINDING_RESTORED',
      actorId: actor.id,
      actorRole: actor.role,
      before: { kind, subjectKey, reason: existing.reason },
    });
    return { restored: true };
  }

  // ─────────────────────────────  Per officer  ─────────────────────────────

  /**
   * How each officer's filings are faring — beside, never inside, what they are
   * paid. Every figure is a count of something a person can open and look at.
   */
  /**
   * Each officer's filings and how they fared — six reads plus the scan.
   *
   * Cached per filter, and worth caching even now that `scan` is: «مراجعة
   * الجودة» asks for this twice on open (once to name the officers its two
   * selects offer, once for the «حسب الموظف» tab) and every officer's own
   * «أرباحي» screen asks for their row of it.
   */
  async officerQuality(filter: { officerId?: string; from?: Date; to?: Date } = {}) {
    const key =
      `${this.prefix()}officers:` +
      [
        filter.officerId ?? 'ALL',
        filter.from ? filter.from.toISOString() : 'ALL',
        filter.to ? filter.to.toISOString() : 'ALL',
      ].join(':');
    const ttl = this.ttl();
    if (ttl > 0) {
      const cached =
        await this.cache.get<Awaited<ReturnType<DataQualityService['computeOfficerQuality']>>>(key);
      if (cached) return cached;
    }

    const result = await this.computeOfficerQuality(filter);
    if (ttl > 0) await this.cache.set(key, result, ttl);
    return result;
  }

  private async computeOfficerQuality(filter: { officerId?: string; from?: Date; to?: Date }) {
    const range = {
      ...(filter.from ? { gte: filter.from } : {}),
      ...(filter.to ? { lte: filter.to } : {}),
    };
    const hasRange = Boolean(filter.from || filter.to);

    const staff = await this.db.user.findMany({
      where: {
        kind: 'STAFF',
        ...(filter.officerId ? { id: filter.officerId } : {}),
        createdRegistrations: { some: hasRange ? { submittedAt: range } : {} },
      },
      select: { id: true, firstName: true, lastName: true, role: true, isActive: true },
      orderBy: [{ firstName: 'asc' }],
    });
    if (staff.length === 0) return { officers: [] };
    const ids = staff.map((row) => row.id);

    const [registrations, buildings, reviews, checks, findings, acknowledged] = await Promise.all([
      this.db.registration.findMany({
        where: { createdById: { in: ids }, ...(hasRange ? { submittedAt: range } : {}) },
        select: { createdById: true, flaggedFields: true },
      }),
      this.db.building.findMany({
        where: { createdById: { in: ids }, ...(hasRange ? { createdAt: range } : {}) },
        select: { createdById: true, latitude: true },
      }),
      this.db.recordReview.findMany({
        where: {
          registration: { createdById: { in: ids }, ...(hasRange ? { submittedAt: range } : {}) },
        },
        select: { outcome: true, resolvedAt: true, registration: { select: { createdById: true } } },
      }),
      this.db.qualityCheck.findMany({
        where: { originalOfficerId: { in: ids }, status: 'DONE', ...(hasRange ? { checkedAt: range } : {}) },
        select: { originalOfficerId: true, result: true },
      }),
      this.findings({}),
      this.db.$queryRaw<Array<{ actorId: string; count: number; nearest: number | null }>>`
        SELECT "actorId"::text AS "actorId",
               count(*)::int AS count,
               min((n->>'distanceMetres')::numeric)::float AS nearest
        FROM ${this.S}audit_log_entries a
        LEFT JOIN LATERAL jsonb_array_elements(COALESCE(a.after->'acknowledgedNeighbours', '[]'::jsonb)) n ON TRUE
        WHERE a.action = 'BUILDING_CREATED'
          AND a.after ? 'acknowledgedNeighbours'
          AND a."actorId" = ANY(${ids}::uuid[])
          ${filter.from ? Prisma.sql`AND a."createdAt" >= ${filter.from}` : Prisma.empty}
          ${filter.to ? Prisma.sql`AND a."createdAt" <= ${filter.to}` : Prisma.empty}
        GROUP BY a."actorId"
      `,
    ]);

    return {
      officers: staff.map((person) => {
        const mine = registrations.filter((row) => row.createdById === person.id);
        const flagged = mine.filter((row) => {
          const flags = Array.isArray(row.flaggedFields) ? (row.flaggedFields as unknown as FieldFlag[]) : [];
          return flags.some((flag) => flag.kind !== 'UNVERIFIED');
        }).length;
        const myBuildings = buildings.filter((row) => row.createdById === person.id);
        const myReviews = reviews.filter((row) => row.registration.createdById === person.id);
        const myChecks = checks.filter((row) => row.originalOfficerId === person.id);
        const differs = myChecks.filter((row) => row.result === 'DIFFERS').length;
        const myFindings = findings.items.filter((finding) =>
          finding.officers.some((officer) => officer.id === person.id),
        );
        const ack = acknowledged.find((row) => row.actorId === person.id);
        const countKind = (kind: QualityFindingKind) => myFindings.filter((finding) => finding.kind === kind).length;

        return {
          id: person.id,
          name: `${person.firstName} ${person.lastName}`,
          role: person.role,
          isActive: person.isActive,
          filed: mine.length,
          flaggedRecords: flagged,
          buildingsCreated: myBuildings.length,
          buildingsWithoutPin: myBuildings.filter((row) => row.latitude == null).length,
          reviews: {
            approved: myReviews.filter((row) => row.outcome === 'APPROVED').length,
            returned: myReviews.filter((row) => row.outcome === 'RETURNED').length,
            waitingOnOfficer: myReviews.filter((row) => row.outcome === 'RETURNED' && !row.resolvedAt).length,
          },
          checks: {
            done: myChecks.length,
            differs,
            differsRate: myChecks.length ? Math.round((differs / myChecks.length) * 100) : null,
          },
          findings: {
            open: myFindings.length,
            duplicateCitizens: countKind('DUPLICATE_CITIZEN') + countKind('HELD_AS_POSSIBLE_DUPLICATE'),
            landlordPhoneCopies: countKind('OCCUPANT_HAS_LANDLORD_PHONE'),
            nearDuplicateBuildings: countKind('NEAR_DUPLICATE_BUILDINGS'),
            statusContradictions: countKind('UNIT_STATUS_CONTRADICTION') + countKind('UNIT_UNDER_REVIEW'),
          },
          acknowledgedDuplicateBuildings: {
            count: ack?.count ?? 0,
            nearestMetres: ack?.nearest != null ? Math.round(ack.nearest) : null,
          },
        };
      }),
    };
  }

  // ─────────────────────────────  The kinds  ─────────────────────────────

  private async staffNames(): Promise<Map<string, string>> {
    const rows = await this.db.user.findMany({
      where: { kind: 'STAFF' },
      select: { id: true, firstName: true, lastName: true },
    });
    return new Map(rows.map((row) => [row.id, `${row.firstName} ${row.lastName}`]));
  }

  /**
   * One person filed twice — the same rule `CitizensService.create` asks by.
   *
   * Blocked on the folded first name, the folded family name and each number, so
   * a typo in one part is still compared through another; a block larger than
   * `MAX_BLOCK` (a very common first name in a very large town) is skipped and
   * the pair is still found through the family name or the phone.
   */
  private async duplicateCitizens(): Promise<RawFinding[]> {
    const people = await this.db.user.findMany({
      // People only: an estate or an institution (0076) is never "the same person" as anyone.
      where: { kind: 'CITIZEN', isActive: true, residence: { notIn: [...NON_PERSON_RESIDENCE] } },
      select: {
        id: true,
        firstName: true,
        middleName: true,
        lastName: true,
        motherName: true,
        phone: true,
        whatsapp: true,
        civilRecordNumber: true,
        residencyNumber: true,
        gender: true,
        isLebanese: true,
        referenceNumber: true,
        createdAt: true,
        unitOccupancies: { where: { toDate: null }, select: { unitId: true } },
        registrations: { orderBy: NEWEST_FILING_FIRST, take: 1, select: { createdById: true } },
      },
    }).then((rows) => rows.map((row) => ({ ...row, unitIds: row.unitOccupancies.map((spell) => spell.unitId) })));

    const blocks = new Map<string, number[]>();
    const add = (key: string, index: number) => {
      if (!key) return;
      const list = blocks.get(key) ?? [];
      list.push(index);
      blocks.set(key, list);
    };
    people.forEach((person, index) => {
      add(`f:${foldNamePart(person.firstName)}`, index);
      add(`l:${foldNamePart(person.lastName)}`, index);
      if (person.phone) add(`p:${person.phone}`, index);
      if (person.whatsapp && person.whatsapp !== person.phone) add(`p:${person.whatsapp}`, index);
      /*
        A family's سجل, so a pair whose family name is spelled two ways — which
        the name blocks above only reach through a first name that may be too
        common to compare — is still set side by side.
      */
      const civil = foldRecordNumber(person.civilRecordNumber);
      if (civil) add(`c:${civil}`, index);
    });

    const seen = new Set<string>();
    const findings: RawFinding[] = [];
    for (const members of blocks.values()) {
      if (members.length < 2 || members.length > MAX_BLOCK) continue;
      for (let i = 0; i < members.length; i += 1) {
        for (let j = i + 1; j < members.length; j += 1) {
          const a = people[members[i]!]!;
          const b = people[members[j]!]!;
          const key = [a.id, b.id].sort().join(',');
          if (seen.has(key)) continue;
          seen.add(key);
          const signals = duplicateSignals(a, b);
          if (!isLikelySamePerson(signals)) continue;
          const on = matchedOn(signals);
          findings.push({
            kind: 'DUPLICATE_CITIZEN',
            subjectKey: key,
            severity: 'HIGH',
            detail: `تطابق في: ${on.map((part) => MATCHED_ON_AR[part]).join('، ')}`,
            subjects: [a, b].map((person) => ({
              kind: 'citizen' as const,
              id: person.id,
              label: fullName(person),
              secondary: person.referenceNumber,
            })),
            officerIds: [a, b].map((person) => person.registrations[0]?.createdById ?? '').filter(Boolean),
            at: [a.createdAt, b.createdAt].sort((x, y) => y.getTime() - x.getTime())[0]!.toISOString(),
            dismissable: true,
          });
        }
      }
    }
    return findings;
  }

  /**
   * Filings delivered offline that the server held as possibly somebody already on file.
   *
   * Read from each citizen's newest registration only — the one whose flag the
   * edit form shows and clears. A flag on an older one could never be answered,
   * and this finding is not dismissable, so it would stand for good. The
   * registration path carries the flag forward when a filing is attached to
   * someone already on file, so nothing is lost by looking only here.
   */
  private async heldAsPossibleDuplicate(): Promise<RawFinding[]> {
    const rows = await this.db.$queryRaw<
      Array<{ id: string; citizenId: string; createdById: string | null; submittedAt: Date; reason: string | null }>
    >`
      SELECT r.id, r."citizenId", r."createdById", r."submittedAt",
             (SELECT f->>'reason' FROM jsonb_array_elements(r."flaggedFields") f
               WHERE f->>'path' = ${POSSIBLE_DUPLICATE_FLAG_PATH} LIMIT 1) AS reason
      FROM ${this.S}registrations r
      WHERE r."flaggedFields" @> ${JSON.stringify([{ path: POSSIBLE_DUPLICATE_FLAG_PATH }])}::jsonb
        AND r.id = (
          SELECT newest.id FROM ${this.S}registrations newest
           WHERE newest."citizenId" = r."citizenId"
           ORDER BY newest."submittedAt" DESC, newest.id DESC
           LIMIT 1
        )
    `;
    if (rows.length === 0) return [];
    const citizens = await this.citizenLabels(rows.map((row) => row.citizenId));
    return rows.map((row) => ({
      kind: 'HELD_AS_POSSIBLE_DUPLICATE' as const,
      subjectKey: row.id,
      severity: 'HIGH' as const,
      detail: row.reason ?? 'قد يكون مسجَّلاً مسبقاً',
      subjects: [citizens.get(row.citizenId)].filter((subject): subject is FindingSubject => Boolean(subject)),
      officerIds: row.createdById ? [row.createdById] : [],
      at: row.submittedAt.toISOString(),
      // Closed from the record's edit form, where the officer states it is a different person.
      dismissable: false,
    }));
  }

  /** An occupant whose own number is the landlord's number on their card, or their linked landlord's. */
  private async occupantsWithLandlordPhone(): Promise<RawFinding[]> {
    const rows = await this.db.$queryRaw<
      Array<{
        entryId: string;
        citizenId: string;
        createdById: string | null;
        createdAt: Date;
        landlordName: string | null;
        ownerFirstName: string | null;
        ownerLastName: string | null;
        ownerResidence: string | null;
        field: string;
      }>
    >`
      -- The officer who filed the card, wherever «دمج ملفين» has since moved it (0061).
      SELECT pe.id AS "entryId", u.id AS "citizenId", COALESCE(fr."createdById", r."createdById") AS "createdById", pe."createdAt",
             -- The linked owner's name parts, named in TypeScript (citizenDisplayName) where the card names nobody.
             pe."landlordName", l."firstName" AS "ownerFirstName", l."lastName" AS "ownerLastName",
             l.residence::text AS "ownerResidence",
             CASE
               WHEN u.phone IS NOT NULL AND (u.phone = pe."landlordPhone" OR u.phone = l.phone OR u.phone = l.whatsapp) THEN 'phone'
               ELSE 'whatsapp'
             END AS field
      FROM ${this.S}property_entries pe
      JOIN ${this.S}registrations r ON r.id = pe."registrationId"
      LEFT JOIN ${this.S}registrations fr ON fr.id = pe."filedRegistrationId"
      JOIN ${this.S}users u ON u.id = r."citizenId" AND u.kind = 'CITIZEN' AND u."isActive"
      LEFT JOIN ${this.S}users l ON l.id = pe."landlordCitizenId"
      WHERE pe."occupancyType" <> 'OWNER'
        AND pe."endedAt" IS NULL
        AND (
          (pe."landlordPhone" IS NOT NULL AND (u.phone = pe."landlordPhone" OR u.whatsapp = pe."landlordPhone"))
          OR (l.id IS NOT NULL AND l.id <> u.id AND (
                (l.phone IS NOT NULL AND (u.phone = l.phone OR u.whatsapp = l.phone))
             OR (l.whatsapp IS NOT NULL AND (u.phone = l.whatsapp OR u.whatsapp = l.whatsapp))))
        )
    `;
    if (rows.length === 0) return [];
    const citizens = await this.citizenLabels(rows.map((row) => row.citizenId));
    return rows.map((row) => {
      // «ورثة المرحوم …» for an estate owner (0076): the card's own words first.
      const named =
        row.landlordName ??
        (row.ownerFirstName && row.ownerLastName
          ? citizenDisplayName(
              { firstName: row.ownerFirstName, lastName: row.ownerLastName, residence: row.ownerResidence },
              { middleName: false },
            )
          : null);
      return {
        kind: 'OCCUPANT_HAS_LANDLORD_PHONE' as const,
        subjectKey: row.entryId,
        severity: 'MEDIUM' as const,
        detail:
          row.field === 'phone'
            ? `رقم هاتف الشاغل هو رقم المالك${named ? ` (${named})` : ''} — قد يكون رقم العائلة المشترك`
            : `رقم واتساب الشاغل هو رقم المالك${named ? ` (${named})` : ''} — قد يكون رقم العائلة المشترك`,
        subjects: [citizens.get(row.citizenId)].filter((subject): subject is FindingSubject => Boolean(subject)),
        officerIds: row.createdById ? [row.createdById] : [],
        at: row.createdAt.toISOString(),
        dismissable: true,
      };
    });
  }

  /** Two pinned structures on one parcel, metres apart — the parcel 56 shape. */
  private async nearDuplicateBuildings(): Promise<RawFinding[]> {
    const buildings = await this.db.building.findMany({
      where: { latitude: { not: null }, longitude: { not: null } },
      select: {
        id: true,
        code: true,
        name: true,
        parcelNumber: true,
        latitude: true,
        longitude: true,
        createdById: true,
        createdAt: true,
        unitsTotal: true,
      },
    });
    const byParcel = new Map<string, typeof buildings>();
    for (const building of buildings) {
      const list = byParcel.get(building.parcelNumber) ?? [];
      list.push(building);
      byParcel.set(building.parcelNumber, list);
    }

    const findings: RawFinding[] = [];
    for (const list of byParcel.values()) {
      for (let i = 0; i < list.length; i += 1) {
        for (let j = i + 1; j < list.length; j += 1) {
          const a = list[i]!;
          const b = list[j]!;
          const metres = metresBetween(
            { latitude: a.latitude!, longitude: a.longitude! },
            { latitude: b.latitude!, longitude: b.longitude! },
          );
          if (metres >= NEAR_BUILDING_METRES) continue;
          findings.push({
            kind: 'NEAR_DUPLICATE_BUILDINGS',
            subjectKey: [a.id, b.id].sort().join(','),
            severity: 'HIGH',
            detail: `على بُعد ${Math.round(metres * 10) / 10} م على العقار ${a.parcelNumber} — ${a.unitsTotal} و${b.unitsTotal} وحدة`,
            subjects: [a, b].map((building) => ({
              kind: 'building' as const,
              id: building.id,
              label: building.name ? `${building.code} — ${building.name}` : building.code,
              secondary: `عقار ${building.parcelNumber}`,
            })),
            officerIds: [a.createdById ?? '', b.createdById ?? ''].filter(Boolean),
            at: [a.createdAt, b.createdAt].sort((x, y) => y.getTime() - x.getTime())[0]!.toISOString(),
            dismissable: true,
          });
        }
      }
    }
    return findings;
  }

  /**
   * The unit says one thing and the owner's own card another — X-78-A flat 0001
   * on 2026-09-16: «شاغرة» on the unit, «مشغولة من المالك» on the card.
   *
   * Since 2026-09-30 a disagreement that changes who pays is the status rule's
   * (`UNIT_UNDER_REVIEW`, which also holds the fee) and is not repeated here.
   * What is left is wording that bills the same — «مؤجرة» against «مشغولة
   * بتسامح», «موسمي» against «مشغولة من المالك» — worth correcting, not holding.
   */
  private async unitStatusContradictions(): Promise<RawFinding[]> {
    const rows = await this.db.$queryRaw<
      Array<{
        rowId: string;
        unitId: string;
        unitCode: string;
        unitStatus: string;
        cardStatus: string;
        buildingId: string;
        buildingCode: string;
        buildingName: string | null;
        parcelNumber: string;
        citizenId: string;
        createdById: string | null;
        updatedAt: Date;
      }>
    >`
      SELECT bu.id AS "rowId", u.id AS "unitId", u."unitCode", u."unitStatus"::text AS "unitStatus", bu."unitStatus"::text AS "cardStatus",
             b.id AS "buildingId", b.code AS "buildingCode", b.name AS "buildingName", b."parcelNumber",
             r."citizenId", COALESCE(fr."createdById", r."createdById") AS "createdById",
             GREATEST(bu."updatedAt", u."updatedAt") AS "updatedAt"
      FROM ${this.S}building_units bu
      JOIN ${this.S}property_entries pe ON pe.id = bu."propertyEntryId"
      JOIN ${this.S}registrations r ON r.id = pe."registrationId"
      LEFT JOIN ${this.S}registrations fr ON fr.id = pe."filedRegistrationId"
      JOIN ${this.S}units u ON u.id = bu."unitId"
      JOIN ${this.S}buildings b ON b.id = u."buildingId"
      WHERE bu."endedAt" IS NULL
        AND pe."endedAt" IS NULL
        AND pe."occupancyType" = 'OWNER'
        AND bu."unitStatus" IS NOT NULL
        AND u."unitStatus" IS NOT NULL
        AND bu."unitStatus"::text <> u."unitStatus"::text
    `;
    if (rows.length === 0) return [];
    const review = await unitsUnderReview(this.db, [...new Set(rows.map((row) => row.unitId))]);
    const wording = rows.filter((row) => (review.get(row.unitId)?.conflicts.length ?? 0) === 0);
    if (wording.length === 0) return [];
    const citizens = await this.citizenLabels(wording.map((row) => row.citizenId));
    return wording.map((row) => ({
      kind: 'UNIT_STATUS_CONTRADICTION' as const,
      subjectKey: row.rowId,
      severity: 'LOW' as const,
      detail: `الوحدة ${row.unitCode}: على الوحدة «${row.unitStatus}» وعلى بطاقة المالك «${row.cardStatus}» — الفاتورة واحدة في الحالتين، لكن أحدهما خطأ`,
      subjects: [
        {
          kind: 'building' as const,
          id: row.buildingId,
          label: row.buildingName ? `${row.buildingCode} — ${row.buildingName}` : row.buildingCode,
          secondary: `عقار ${row.parcelNumber}`,
        },
        ...[citizens.get(row.citizenId)].filter((subject): subject is FindingSubject => Boolean(subject)),
      ],
      officerIds: row.createdById ? [row.createdById] : [],
      at: row.updatedAt.toISOString(),
      dismissable: true,
    }));
  }

  /**
   * Flats whose occupancy fee billing is holding — the same rule, read the same
   * way (`unitsUnderReview`), so this list and the held flats on a bill are one
   * list. Each clears itself once the flat's records agree.
   */
  private async unitsHeldForReview(): Promise<RawFinding[]> {
    const held = await unitsUnderReview(this.db);
    if (held.size === 0) return [];
    const buildings = await this.db.building.findMany({
      where: { id: { in: [...new Set([...held.values()].map((row) => row.buildingId))] } },
      select: { id: true, code: true, name: true, parcelNumber: true },
    });
    const byId = new Map(buildings.map((building) => [building.id, building]));
    const label = (status: string | null) =>
      status ? ((ar.unitStatus as Record<string, string>)[status] ?? status) : 'غير محددة';

    return [...held.values()].flatMap((row) => {
      const building = byId.get(row.buildingId);
      if (!building) return [];
      const feeHeld = row.conflicts.length > 0;
      const detail = feeHeld
        ? `الوحدة ${row.unitCode}: ${row.conflicts
            .map((conflict) => describeUnitStatusConflict(conflict, label))
            .join('؛ ')}. رسم الإشغال عليها معلَّق حتى تُسوّى`
        : `الوحدة ${row.unitCode}: مسجَّلة «${label(row.current)}» والصحيح «${label(row.status)}» حسب من هو مسجَّل فيها — الفوترة تحتسب «${label(row.status)}» منذ الآن، و«مراجعة حالة الوحدات» تصحّح السجل`;
      return [
        {
          kind: 'UNIT_UNDER_REVIEW' as const,
          subjectKey: row.unitId,
          severity: feeHeld ? ('HIGH' as const) : ('LOW' as const),
          detail,
          subjects: [
            {
              kind: 'building' as const,
              id: building.id,
              label: building.name ? `${building.code} — ${building.name}` : building.code,
              secondary: `عقار ${building.parcelNumber}`,
            },
          ],
          officerIds: [],
          // When it was found, not when it began: the rule is recomputed on every scan.
          at: new Date().toISOString(),
          dismissable: false,
        },
      ];
    });
  }

  /**
   * Buildings labelled uninhabited or demolished (`UNINHABITABLE_LIFECYCLE`)
   * with units somebody is still recorded on and no «غير صالحة للسكن» reading
   * standing over them — the units billing still charges. The label exempts
   * nothing (decision of 2026-10-07); a damage reading on the building, or on
   * each unit, does. Clears itself once the reading is recorded, or the holders
   * are ended, or the label is corrected.
   */
  private async uninhabitedWithoutReading(): Promise<RawFinding[]> {
    const rows = await this.db.$queryRaw<
      Array<{
        id: string;
        code: string;
        name: string | null;
        parcelNumber: string;
        lifecycleStatus: string;
        createdById: string | null;
        updatedAt: Date;
        billedUnits: number;
        unitCodes: string[];
      }>
    >`
      SELECT b.id, b.code, b.name, b."parcelNumber", b."lifecycleStatus"::text AS "lifecycleStatus",
             b."createdById", b."updatedAt",
             COUNT(u.id)::int AS "billedUnits",
             ARRAY_AGG(u."unitCode" ORDER BY u.floor, u.sequence) AS "unitCodes"
        FROM ${this.S}buildings b
        JOIN ${this.S}units u ON u."buildingId" = b.id
        LEFT JOIN LATERAL (${currentReadingForUnit(this.S, Prisma.sql`u.id`, Prisma.sql`u."buildingId"`, { answering: true })}) cur ON true
       WHERE b."lifecycleStatus"::text = ANY(${[...UNINHABITABLE_LIFECYCLE]}::text[])
         AND NOT ${feeExemptSql(Prisma.sql`u`, municipalToday())}
         AND EXISTS (
           -- An archived file is never billed (resolveTargets reads active files only).
           SELECT 1 FROM ${this.S}unit_occupancies o
             JOIN ${this.S}users c ON c.id = o."citizenId" AND c."isActive"
            WHERE o."unitId" = u.id AND o."toDate" IS NULL
         )
         AND NOT (cur.id IS NOT NULL AND ${uninhabitableSql(Prisma.sql`cur.level`, Prisma.sql`cur.habitable`)})
       GROUP BY b.id
    `;
    return rows.map((row) => ({
      kind: 'UNINHABITED_WITHOUT_READING' as const,
      subjectKey: row.id,
      severity: 'HIGH' as const,
      detail: `مصنَّف «${(ar.buildingLifecycle as Record<string, string>)[row.lifecycleStatus] ?? row.lifecycleStatus}» وما زالت ${row.billedUnits} وحدة فيه تُفوتر (${row.unitCodes.slice(0, 6).join('، ')}${row.unitCodes.length > 6 ? '…' : ''}) — سجّل تقييم ضرر «غير صالحة للسكن» على المبنى ليُعفى، أو صحّح وضع المنشأة إن كان مسكوناً`,
      subjects: [
        {
          kind: 'building' as const,
          id: row.id,
          label: row.name ? `${row.code} — ${row.name}` : row.code,
          secondary: `عقار ${row.parcelNumber}`,
        },
      ],
      officerIds: row.createdById ? [row.createdById] : [],
      at: row.updatedAt.toISOString(),
      dismissable: true,
    }));
  }

  /**
   * Homes whose «عدد طوابق المسكن» looks wrong (decision D28) — each changes a
   * per-roof bill, and none is a guess this screen should make:
   *
   *  - **one owner-occupier in two flats stacked on each other**, in overlapping
   *    columns: a duplex recorded as two flats (B-1-352-A). «دمج كدوبلكس»
   *    corrects it; a family that really keeps two separate flats dismisses it;
   *  - **a «دوبلكس» note on a one-level unit** — D27's way of recording one,
   *    which billing cannot read. Matched in SQL; the note itself is never
   *    copied into the finding (it is officer free text);
   *  - **a house with more storeys than its unit's levels** — a two-storey house
   *    pays two roofs, so its unit should say so, unless the storey is unbuilt.
   */
  private async unitLevelsToConfirm(): Promise<RawFinding[]> {
    const [stacked, noted, houses] = await Promise.all([
      this.db.$queryRaw<
        Array<{
          lowerId: string;
          upperId: string;
          lowerCode: string;
          upperCode: string;
          buildingId: string;
          code: string;
          name: string | null;
          parcelNumber: string;
          citizenId: string;
          firstName: string;
          middleName: string | null;
          lastName: string;
          residence: string | null;
          createdById: string | null;
          updatedAt: Date;
        }>
      >`
        SELECT a.id AS "lowerId", b.id AS "upperId", a."unitCode" AS "lowerCode", b."unitCode" AS "upperCode",
               bl.id AS "buildingId", bl.code, bl.name, bl."parcelNumber",
               c.id AS "citizenId", c."firstName", c."middleName", c."lastName", c.residence::text AS residence,
               bl."createdById", GREATEST(a."updatedAt", b."updatedAt") AS "updatedAt"
          FROM ${this.S}units a
          JOIN ${this.S}units b
            ON b."buildingId" = a."buildingId"
           AND b.floor = a.floor + a.levels
           AND b."unitType" = 'APARTMENT'
           AND COALESCE(b."startCol", 1) <= COALESCE(a."endCol", 1)
           AND COALESCE(a."startCol", 1) <= COALESCE(b."endCol", 1)
          JOIN ${this.S}unit_occupancies oa ON oa."unitId" = a.id AND oa."toDate" IS NULL AND oa.role = 'OWNER'
          JOIN ${this.S}unit_occupancies ob
            ON ob."unitId" = b.id AND ob."toDate" IS NULL AND ob.role = 'OWNER' AND ob."citizenId" = oa."citizenId"
          JOIN ${this.S}users c ON c.id = oa."citizenId" AND c."isActive"
          JOIN ${this.S}buildings bl ON bl.id = a."buildingId"
         WHERE a."unitType" = 'APARTMENT'
           AND a."unitStatus" = 'OWNER_OCCUPIED'
           AND b."unitStatus" = 'OWNER_OCCUPIED'
      `,
      this.db.$queryRaw<
        Array<{ id: string; unitCode: string; buildingId: string; code: string; name: string | null; parcelNumber: string; createdById: string | null; updatedAt: Date }>
      >`
        SELECT u.id, u."unitCode", b.id AS "buildingId", b.code, b.name, b."parcelNumber", b."createdById", u."updatedAt"
          FROM ${this.S}units u
          JOIN ${this.S}buildings b ON b.id = u."buildingId"
         WHERE u.levels = 1
           AND u."unitType" IN ('APARTMENT', 'INDEPENDENT_HOUSE')
           AND u.notes ~* '(دوبلكس|دبلكس|دوبليكس|duplex|تريبلكس|triplex)'
      `,
      this.db.$queryRaw<
        Array<{ id: string; unitCode: string; levels: number; floorsCount: number; buildingId: string; code: string; name: string | null; parcelNumber: string; createdById: string | null; updatedAt: Date }>
      >`
        SELECT u.id, u."unitCode", u.levels, b."floorsCount", b.id AS "buildingId", b.code, b.name, b."parcelNumber",
               b."createdById", u."updatedAt"
          FROM ${this.S}buildings b
          JOIN ${this.S}units u ON u."buildingId" = b.id
         WHERE b."structureType" = 'INDEPENDENT_HOUSE'
           AND b."lifecycleStatus"::text NOT IN ('PERMITTED', 'UNDER_CONSTRUCTION')
           AND u."unitType" = 'INDEPENDENT_HOUSE'
           AND u.floor = 0
           AND (SELECT COUNT(*) FROM ${this.S}units v WHERE v."buildingId" = b.id) = 1
           AND u.levels < b."floorsCount"
      `,
    ]);

    const building = (row: { buildingId: string; code: string; name: string | null; parcelNumber: string }) => ({
      kind: 'building' as const,
      id: row.buildingId,
      label: row.name ? `${row.code} — ${row.name}` : row.code,
      secondary: `عقار ${row.parcelNumber}`,
    });

    return [
      ...stacked.map((row) => ({
        kind: 'UNIT_LEVELS_TO_CONFIRM' as const,
        subjectKey: `STACKED:${row.lowerId}:${row.upperId}`,
        severity: 'MEDIUM' as const,
        detail: `${fullName(row)} مالك وساكن في ${row.lowerCode} و${row.upperCode} فوقها مباشرة — إن كانتا مسكناً واحداً على طابقين فاطلب «دمج كدوبلكس»، فهو يُحتسب بمعامل السقوف لا سقفين`,
        subjects: [{ kind: 'citizen' as const, id: row.citizenId, label: fullName(row), secondary: null }, building(row)],
        officerIds: row.createdById ? [row.createdById] : [],
        at: row.updatedAt.toISOString(),
        dismissable: true,
      })),
      ...noted.map((row) => ({
        kind: 'UNIT_LEVELS_TO_CONFIRM' as const,
        subjectKey: `NOTE:${row.id}`,
        severity: 'LOW' as const,
        detail: `ملاحظة الوحدة ${row.unitCode} تذكر دوبلكس وعدد طوابق المسكن 1 — اضبط «عدد طوابق المسكن» لتُحتسب بالسقوف`,
        subjects: [building(row)],
        officerIds: row.createdById ? [row.createdById] : [],
        at: row.updatedAt.toISOString(),
        dismissable: true,
      })),
      ...houses.map((row) => ({
        kind: 'UNIT_LEVELS_TO_CONFIRM' as const,
        subjectKey: `HOUSE:${row.id}`,
        severity: 'MEDIUM' as const,
        detail: `المنزل ${row.code} من ${row.floorsCount} طوابق ووحدته ${row.unitCode} مسجَّلة على ${row.levels} — كل طابق سقف يُحتسب؛ اضبط «عدد طوابق المسكن» أو أنقص عدد الطوابق إن لم يكن الطابق مبنياً`,
        subjects: [building(row)],
        officerIds: row.createdById ? [row.createdById] : [],
        at: row.updatedAt.toISOString(),
        dismissable: true,
      })),
    ];
  }

  /**
   * «منزل» cards on a structure that holds more than one unit (decision D28).
   *
   * Such a card names no unit and claims none: the census sync holds its
   * holder's spells rather than evicting them, but nothing backs them, and
   * recording the household on a flat would open a second card. The matrix
   * converts these cards as a house grows and a new one is refused at the
   * write, so one listed here came from before D28 or an older client. Fixed
   * on the file — make it a «مبنى» card naming its flat — so not dismissable.
   *
   * Counts every unit row, as the census readers do.
   */
  /**
   * Units whose fee exemption ran past its last day and was never lifted
   * (`FEE_EXEMPTION_ENDED`, migration 0104). Billing charges them again
   * already (`isFeeExemptOn`); this tells the office the whitelist still lists
   * them, so someone lifts the exemption or records the council's renewal. No
   * job lifts it (decision of 2026-11-16). Judged on today's municipal day, by
   * the SQL twin of the rule billing reads (`feeExemptSql`). Not dismissable:
   * it closes when the exemption is lifted or given a new last day.
   */
  private async feeExemptionsEnded(): Promise<RawFinding[]> {
    const today = municipalToday();
    const rows = await this.db.$queryRaw<
      Array<{
        unitId: string;
        unitCode: string;
        validUntil: Date;
        buildingId: string;
        code: string;
        name: string | null;
        parcelNumber: string;
        grantedById: string | null;
      }>
    >`
      SELECT u.id AS "unitId", u."unitCode", u."feeExemptionValidUntil" AS "validUntil",
             b.id AS "buildingId", b.code, b.name, b."parcelNumber", u."feeExemptedById" AS "grantedById"
        FROM ${this.S}units u
        JOIN ${this.S}buildings b ON b.id = u."buildingId"
       WHERE u."feeExemption" IS NOT NULL
         AND NOT ${feeExemptSql(Prisma.sql`u`, today)}
       ORDER BY u."feeExemptionValidUntil", b.code, u."unitCode"
    `;
    return rows.map((row) => {
      const until = calendarDayOf(row.validUntil);
      return {
        kind: 'FEE_EXEMPTION_ENDED' as const,
        subjectKey: row.unitId,
        severity: 'MEDIUM' as const,
        detail: `انتهى إعفاء الوحدة ${formatFullUnitReference(row.code, row.unitCode)} من الرسوم في ${until} ولم يُرفع — تُفوتر من جديد. ارفع الإعفاء من «قائمة الإعفاء من الرسوم»، أو سجّل تاريخ انتهاء جديداً إن جُدِّد القرار`,
        subjects: [
          {
            kind: 'building' as const,
            id: row.buildingId,
            label: row.name ? `${row.code} — ${row.name}` : row.code,
            secondary: `عقار ${row.parcelNumber}`,
          },
        ],
        officerIds: row.grantedById ? [row.grantedById] : [],
        at: row.validUntil.toISOString(),
        dismissable: false,
      };
    });
  }

  /**
   * Active recurring notices for one named citizen whose file is archived or
   * merged into another (`RECURRING_NOTICE_ON_CLOSED_FILE`, BF-61, audit finding
   * 17). The recurring run bills nobody for them and records each period
   * SKIPPED; this says so once, per notice, rather than once a night in the
   * log. A merge normally re-points the notice to the surviving file, so a
   * merged target here is a merge the re-pointing missed. Dismissable: the
   * office may keep the notice for a file it expects to restore.
   */
  private async recurringNoticesOnClosedFiles(): Promise<RawFinding[]> {
    const rows = await this.db.$queryRaw<
      Array<{
        noticeId: string;
        title: string;
        issuedById: string | null;
        createdAt: Date;
        citizenId: string;
        firstName: string;
        middleName: string | null;
        lastName: string;
        residence: string | null;
        archived: boolean;
      }>
    >`
      SELECT n.id AS "noticeId", n.title, n."issuedById", n."createdAt",
             u.id AS "citizenId", u."firstName", u."middleName", u."lastName", u.residence::text AS residence,
             (NOT u."isActive") AS archived
        FROM ${this.S}fee_notices n
        JOIN ${this.S}users u ON u.id = n."targetCitizenId"
       WHERE n."isActive"
         AND n.frequency <> 'ONCE'
         AND n."targetType" = 'INDIVIDUAL_CITIZEN'
         AND (NOT u."isActive"
              OR EXISTS (SELECT 1 FROM ${this.S}citizen_merges m
                          WHERE m."absorbedId" = u.id AND m."undoneAt" IS NULL))
       ORDER BY n."createdAt"
    `;
    return rows.map((row) => ({
      kind: 'RECURRING_NOTICE_ON_CLOSED_FILE' as const,
      subjectKey: row.noticeId,
      severity: 'LOW' as const,
      detail: row.archived
        ? `الإشعار المتكرر «${row.title}» موجَّه إلى ملف مؤرشف، والملف المؤرشف لا تُصدَر عليه رسوم — يُسجَّل «تخطٍّ» في كل دورة ولا يُفوتر أحد. أوقف الإشعار من «إشعارات الرسوم»، أو أعِد الملف من الأرشيف إن كان يجب تكليفه`
        : `الإشعار المتكرر «${row.title}» موجَّه إلى ملف دُمج في ملف آخر ولم يُنقل إليه — يُسجَّل «تخطٍّ» في كل دورة ولا يُفوتر أحد. أوقف الإشعار وأصدره من جديد على الملف الباقي`,
      subjects: [{ kind: 'citizen' as const, id: row.citizenId, label: fullName(row), secondary: null }],
      officerIds: row.issuedById ? [row.issuedById] : [],
      at: row.createdAt.toISOString(),
      dismissable: true,
    }));
  }

  /**
   * Buildings with flats whose vacancy relief nobody confirmed this year
   * (`VACANCIES_TO_CONFIRM`, BF-2A): the same flats as «شغور بحاجة إلى تأكيد»
   * (`unconfirmedVacancyScope`), counted per building, so billing's hold, the
   * worklist and this say one thing. Keyed by building and year: 1 January
   * opens a new one for every flat whose confirmation lapsed.
   */
  private async vacanciesToConfirm(): Promise<RawFinding[]> {
    const year = Number(municipalToday().slice(0, 4));
    const scope = unconfirmedVacancyScope(this.S, year);
    const rows = await this.db.$queryRaw<
      Array<{
        buildingId: string;
        code: string;
        name: string | null;
        parcelNumber: string | null;
        createdById: string | null;
        units: number;
        lapsed: number;
        awaiting: number;
      }>
    >`
      SELECT b.id AS "buildingId", b.code, b.name, b."parcelNumber", b."createdById",
             count(*)::int AS units,
             count(*) FILTER (WHERE standing."observedAt" IS NOT NULL AND NOT standing."awaitingConfirmation")::int AS lapsed,
             count(*) FILTER (WHERE standing."awaitingConfirmation")::int AS awaiting
      ${scope.from}
      ${scope.where}
      GROUP BY b.id, b.code, b.name, b."parcelNumber", b."createdById"
      ORDER BY b.code
    `;
    return rows.map((row) => {
      // A report awaiting the office's confirmation (D-5) is not a lapsed confirmation: say each apart.
      const parts = [
        row.lapsed > 0 ? `${row.lapsed} انتهى تأكيدها في 31 كانون الأول` : null,
        row.awaiting > 0 ? `${row.awaiting} أبلغ مراقب عن شغورها بانتظار تأكيد البلدية` : null,
      ].filter(Boolean);
      return {
        kind: 'VACANCIES_TO_CONFIRM' as const,
        subjectKey: `${row.buildingId}:${year}`,
        severity: 'MEDIUM' as const,
        detail: `${row.units} وحدة في المبنى «شاغرة» أو «قيد الإنجاز» بلا «تأكيد شغور» لسنة ${year}${
          parts.length > 0 ? ` (منها ${parts.join('، و')})` : ''
        } — رسوم الإشغال عنها معلَّقة حتى تُؤكَّد. القائمة في «قوائم العمل الميداني» › «شغور بحاجة إلى تأكيد»`,
        subjects: [
          {
            kind: 'building' as const,
            id: row.buildingId,
            label: row.name ? `${row.code} — ${row.name}` : row.code,
            secondary: row.parcelNumber ? `عقار ${row.parcelNumber}` : null,
          },
        ],
        officerIds: row.createdById ? [row.createdById] : [],
        at: new Date().toISOString(),
        dismissable: false,
      };
    });
  }

  private async houseCardsOnMultiUnitBuildings(): Promise<RawFinding[]> {
    const rows = await this.db.$queryRaw<
      Array<{
        cardId: string;
        citizenId: string;
        firstName: string;
        middleName: string | null;
        lastName: string;
        residence: string | null;
        buildingId: string;
        code: string;
        name: string | null;
        parcelNumber: string;
        units: number;
        createdById: string | null;
        createdAt: Date;
      }>
    >`
      SELECT pe.id AS "cardId", c.id AS "citizenId", c."firstName", c."middleName", c."lastName",
             c.residence::text AS residence,
             b.id AS "buildingId", b.code, b.name, b."parcelNumber",
             (SELECT COUNT(*)::int FROM ${this.S}units u WHERE u."buildingId" = b.id) AS units,
             r."createdById", pe."createdAt"
        FROM ${this.S}property_entries pe
        JOIN ${this.S}registrations r ON r.id = pe."registrationId"
        JOIN ${this.S}users c ON c.id = r."citizenId" AND c."isActive"
        JOIN ${this.S}buildings b ON b.id = pe."buildingId"
       WHERE pe."propertyType" = 'HOUSE'
         AND pe."endedAt" IS NULL
         AND NOT EXISTS (
           SELECT 1 FROM ${this.S}building_units bu WHERE bu."propertyEntryId" = pe.id AND bu."endedAt" IS NULL
         )
         AND (SELECT COUNT(*) FROM ${this.S}units u WHERE u."buildingId" = b.id) > 1
    `;
    return rows.map((row) => ({
      kind: 'HOUSE_CARD_ON_MULTI_UNIT_BUILDING' as const,
      subjectKey: row.cardId,
      severity: 'HIGH' as const,
      detail: `بطاقة «منزل» على ${row.code} وفيه ${row.units} وحدات — لا تُسمّي أيّاً منها، فلا يُعرف أيّ وحدة هي. اجعلها بطاقة «مبنى» وحدِّد الوحدة في ملف المواطن`,
      subjects: [
        { kind: 'citizen' as const, id: row.citizenId, label: fullName(row), secondary: null },
        {
          kind: 'building' as const,
          id: row.buildingId,
          label: row.name ? `${row.code} — ${row.name}` : row.code,
          secondary: `عقار ${row.parcelNumber}`,
        },
      ],
      officerIds: row.createdById ? [row.createdById] : [],
      at: row.createdAt.toISOString(),
      dismissable: false,
    }));
  }

  /**
   * Co-owned flats whose saved «توزيع الرسم على المالكين» billing cannot carry
   * out (migration 0075) — the early warning for a bill that would otherwise be
   * the first to say so. «حسب الأسهم» stops every co-owner's bill the day an
   * owner spell is recorded without أسهم (the drawer's box is optional, and a
   * registration writes no أسهم at all), and nothing else tells the office.
   *
   * The owners are `activeOwnerSpells`, the same read billing makes, and the
   * verdict is `ownerBillingBlock`, the rule billing applies, so this list and
   * the refused bills are one list. Fresh without a rescan: an owner-billing
   * save, an occupancy write and «أرشفة الملف» all emit `building.changed` or
   * `citizen.changed`, which clear the cache (`onRegisterChanged`).
   *
   * A responsible owner whose own file stopped claiming the flat is asked
   * through `FeesService.ownerClaims` (`checkResponsibleOwners`), the reading
   * billing makes at every run, never a set-based copy of the census claim rule
   * (finding F13 of the 2026-11-14 billing audit). One read per responsible
   * owner. A filing that changes what a file claims emits `citizen.changed`.
   */
  private async ownerBillingBlocked(): Promise<RawFinding[]> {
    const units = await this.db.unit.findMany({
      where: { ownerBillingMode: { in: ['BY_SHARES', 'RESPONSIBLE_OWNER'] } },
      select: {
        id: true,
        unitCode: true,
        buildingId: true,
        ownerBillingMode: true,
        responsibleOwnerId: true,
        updatedAt: true,
        occupancies: activeOwnerSpells({ citizenId: true, shares: true, createdAt: true }),
      },
    });
    /*
      Beside each blocked flat, one billed «حسب الأسهم» whose recorded أسهم do not
      add up to 2400 (`OWNER_SHARES_INCOMPLETE`, finance audit A8): billing goes
      ahead, dividing by the sum, and this is how the office hears that a
      co-owner missing from the census may have had their part billed to the
      others. The same read, the same rule billing applies (`sharesOffDeed`).
    */
    type Flagged = {
      unit: (typeof units)[number];
      block: OwnerBillingBlock | null;
      off: { total: number } | null;
    };
    const rules = new Map<string, OwnerBillingRule>(
      units.map((unit) => [
        unit.id,
        {
          mode: unit.ownerBillingMode,
          responsibleOwnerId: unit.responsibleOwnerId,
          owners: unit.occupancies.map((spell) => ({ citizenId: spell.citizenId, shares: spell.shares })),
        },
      ]),
    );
    await checkResponsibleOwners(rules, (citizenId) => this.fees.ownerClaims(citizenId));
    const blocked = units.flatMap((unit): Flagged[] => {
      const rule = rules.get(unit.id)!;
      const block = ownerBillingBlock(rule);
      if (block) return [{ unit, block, off: null }];
      const off = sharesOffDeed(rule);
      return off ? [{ unit, block: null, off }] : [];
    });
    if (blocked.length === 0) return [];

    const buildings = await this.db.building.findMany({
      where: { id: { in: [...new Set(blocked.map(({ unit }) => unit.buildingId))] } },
      select: { id: true, code: true, name: true, parcelNumber: true },
    });
    const byId = new Map(buildings.map((building) => [building.id, building]));
    return blocked.flatMap(({ unit, block, off }) => {
      const building = byId.get(unit.buildingId);
      if (!building) return [];
      const at = [unit.updatedAt, ...unit.occupancies.map((spell) => spell.createdAt)].sort(
        (a, b) => b.getTime() - a.getTime(),
      )[0]!;
      const subject = { unitId: unit.id, unitCode: unit.unitCode, at };
      if (block) return [ownerBillingBlockedFinding(subject, block, building)];
      return off ? [ownerSharesIncompleteFinding(subject, off, building)] : [];
    });
  }

  /** Structures with no entrance — the duplicate prompt cannot measure from them. */
  private async buildingsWithoutPin(): Promise<RawFinding[]> {
    const rows = await this.db.$queryRaw<
      Array<{ id: string; code: string; name: string | null; parcelNumber: string; createdById: string | null; createdAt: Date; reason: string | null }>
    >`
      SELECT b.id, b.code, b.name, b."parcelNumber", b."createdById", b."createdAt",
             (SELECT a.after->>'noPinReason' FROM ${this.S}audit_log_entries a
               WHERE a."entityType" = 'Building' AND a."entityId" = b.id::text AND a.action = 'BUILDING_CREATED'
               ORDER BY a."createdAt" DESC LIMIT 1) AS reason
      FROM ${this.S}buildings b
      WHERE b.latitude IS NULL
        AND b."lifecycleStatus"::text NOT IN ('DEMOLISHED', 'NOT_REALISED')
    `;
    return rows.map((row) => ({
      kind: 'BUILDING_WITHOUT_PIN' as const,
      subjectKey: row.id,
      severity: 'LOW' as const,
      detail: row.reason ? `السبب المذكور: ${row.reason}` : 'لم يُذكر سبب',
      subjects: [
        {
          kind: 'building' as const,
          id: row.id,
          label: row.name ? `${row.code} — ${row.name}` : row.code,
          secondary: `عقار ${row.parcelNumber}`,
        },
      ],
      officerIds: row.createdById ? [row.createdById] : [],
      at: row.createdAt.toISOString(),
      dismissable: true,
    }));
  }

  /**
   * Units somebody has been inside — an occupant recorded, or the survey
   * complete — with no area, one finding per building. Says how many had a
   * reason given (`unitAreaNotMeasured` on the occupancy's audit row).
   */
  private async unitsWithoutArea(): Promise<RawFinding[]> {
    const rows = await this.db.$queryRaw<
      Array<{
        buildingId: string;
        code: string;
        name: string | null;
        parcelNumber: string;
        createdById: string | null;
        units: number;
        withReason: number;
        latest: Date;
      }>
    >`
      WITH blank AS (
        SELECT u.id, u."buildingId", u."unitCode", u."updatedAt"
        FROM ${this.S}units u
        WHERE u."unitArea" IS NULL
          AND (
            u."surveyStatus"::text = 'COMPLETE'
            OR EXISTS (SELECT 1 FROM ${this.S}unit_occupancies o WHERE o."unitId" = u.id AND o."toDate" IS NULL)
          )
      )
      SELECT b.id AS "buildingId", b.code, b.name, b."parcelNumber", b."createdById",
             count(blank.id)::int AS units,
             count(blank.id) FILTER (WHERE EXISTS (
               SELECT 1 FROM ${this.S}audit_log_entries a
               WHERE a."entityType" = 'Building' AND a."entityId" = b.id::text
                 AND a.action = 'OCCUPANCY_RECORDED'
                 AND a.after->>'unitCode' = blank."unitCode"
                 AND a.after ? 'unitAreaNotMeasured'
             ))::int AS "withReason",
             max(blank."updatedAt") AS latest
      FROM blank
      JOIN ${this.S}buildings b ON b.id = blank."buildingId"
      GROUP BY b.id, b.code, b.name, b."parcelNumber", b."createdById"
    `;
    return rows.map((row) => ({
      kind: 'UNITS_WITHOUT_AREA' as const,
      subjectKey: row.buildingId,
      severity: 'LOW' as const,
      detail:
        row.withReason > 0
          ? `${row.units} وحدة مشغولة بلا مساحة — ذُكر السبب في ${row.withReason} منها`
          : `${row.units} وحدة مشغولة بلا مساحة — لم يُذكر سبب`,
      subjects: [
        {
          kind: 'building' as const,
          id: row.buildingId,
          label: row.name ? `${row.code} — ${row.name}` : row.code,
          secondary: `عقار ${row.parcelNumber}`,
        },
      ],
      officerIds: row.createdById ? [row.createdById] : [],
      at: row.latest.toISOString(),
      dismissable: true,
    }));
  }

  /** The owner-link queue's size, as one finding pointing at it. */
  private async unlinkedLandlords(): Promise<RawFinding[]> {
    const { total } = await this.linkQueue.proposals({ limit: 1, offset: 0 });
    if (total === 0) return [];
    return [
      {
        kind: 'UNLINKED_LANDLORDS',
        subjectKey: 'queue',
        severity: 'MEDIUM',
        detail: `${total} بطاقة تذكر مالكاً مسجَّلاً ولم تُربط به بعد — من شاشة «روابط المالكين»`,
        subjects: [],
        officerIds: [],
        at: null,
        dismissable: false,
      },
    ];
  }

  private async citizenLabels(ids: readonly string[]): Promise<Map<string, FindingSubject>> {
    const rows = await this.db.user.findMany({
      where: { id: { in: [...new Set(ids)] } },
      select: { id: true, firstName: true, middleName: true, lastName: true, residence: true, referenceNumber: true },
    });
    return new Map(
      rows.map((row) => [
        row.id,
        { kind: 'citizen' as const, id: row.id, label: fullName(row), secondary: row.referenceNumber },
      ]),
    );
  }
}

export type RawFinding = Omit<QualityFinding, 'officers' | 'dismissal'> & { officerIds: string[] };

/**
 * One `OWNER_SHARES_INCOMPLETE` finding (finance audit A8): a flat billed «حسب
 * الأسهم» whose owners' recorded أسهم total something other than 2400. Billing
 * divides by what is recorded, so this is not a refused bill — it is a question
 * for a person: is a co-owner missing from the census, or does this building
 * simply hold its 2400 across several flats? Dismissable for that reason.
 */
export function ownerSharesIncompleteFinding(
  unit: { unitId: string; unitCode: string; at: Date },
  off: { total: number },
  building: { id: string; code: string; name: string | null; parcelNumber: string },
): RawFinding {
  return {
    kind: 'OWNER_SHARES_INCOMPLETE',
    subjectKey: unit.unitId,
    severity: 'MEDIUM',
    detail: `الوحدة ${unit.unitCode}: يتوزّع رسمها حسب الأسهم، ومجموع أسهم مالكيها المسجَّلين ${off.total} من ${DEED_SHARES} — يُقسَم الرسم على المسجَّلين وحدهم، فإن كان أحد المالكين غير مسجَّل حُمِّلت حصّته على الآخرين`,
    subjects: [
      {
        kind: 'building',
        id: building.id,
        label: building.name ? `${building.code} — ${building.name}` : building.code,
        secondary: `عقار ${building.parcelNumber}`,
      },
    ],
    officerIds: [],
    at: unit.at.toISOString(),
    dismissable: true,
  };
}

/**
 * One `OWNER_BILLING_BLOCKED` finding: the flat, what stops its saved method,
 * and what billing does meanwhile. Keyed by the unit, which is what «الإجراء»
 * opens. Nobody's filing is at fault — a method saved before an owner was
 * recorded is ordinary — so no officer is named.
 */
export function ownerBillingBlockedFinding(
  unit: { unitId: string; unitCode: string; at: Date },
  block: OwnerBillingBlock,
  building: { id: string; code: string; name: string | null; parcelNumber: string },
): RawFinding {
  const detail =
    block.reason === 'SHARES_MISSING'
      ? `الوحدة ${unit.unitCode}: يتوزّع رسمها حسب الأسهم، وأسهم بعض مالكيها غير مسجّلة (${block.missing} من ${block.owners}) — فواتير جميع مالكيها مرفوضة حتى تُسجَّل الأسهم أو تُختار طريقة أخرى`
      : block.reason === 'RESPONSIBLE_NOT_BILLED'
        ? `الوحدة ${unit.unitCode}: المالك المسؤول المختار ما زال مالكاً لها، لكن ملفه لم يعد يذكرها بين أملاكه فلا تصدر عليه فاتورتها — يُقسَم رسمها بالتساوي بين مالكيها حتى يُستكمل ملفه أو تُختار طريقة جديدة`
        : `الوحدة ${unit.unitCode}: المالك المسؤول المختار لم يعد بين مالكيها الحاليين (انتهت ملكيته أو أُرشف ملفه) — يُقسَم رسمها بالتساوي بين مالكيها حتى تُختار طريقة جديدة`;
  return {
    kind: 'OWNER_BILLING_BLOCKED',
    subjectKey: unit.unitId,
    // Every co-owner's bill refused, against a method the office chose that billing set aside.
    severity: block.reason === 'SHARES_MISSING' ? 'HIGH' : 'MEDIUM',
    detail,
    subjects: [
      {
        kind: 'building',
        id: building.id,
        label: building.name ? `${building.code} — ${building.name}` : building.code,
        secondary: `عقار ${building.parcelNumber}`,
      },
    ],
    officerIds: [],
    at: unit.at.toISOString(),
    // Closed by recording the أسهم or choosing again; «ليست مشكلة» would hide a refused bill.
    dismissable: false,
  };
}

