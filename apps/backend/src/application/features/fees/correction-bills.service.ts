import { citizenDisplayName, feeMatrixSchema, isOverdueOn, municipalToday } from '@mechanization/shared-schemas';
import { Inject, Injectable } from '@nestjs/common';
import type { FeeAssessment, FeeAssessmentLine, FeeBasis, FeeBearer } from '@mechanization/shared-schemas';
import { AuditLogEntry } from '../../../domain/entities/audit-log-entry.entity';
import { AUDIT_REPOSITORY } from '../../../domain/interfaces/base-repository.interface';
import type { AuditRepository, AuditRow } from '../../../domain/interfaces/audit-repository.interface';
import { TenantContextService } from '../../../infrastructure/context/tenant-context.service';
import { withConnectionRetry } from '../../../infrastructure/prisma/with-connection-retry';
import { ConflictError, NotFoundError } from '../../common/exceptions';
import { asRecordHistory } from '../audit/audit.service';
import { toAuditViews, type AuditView } from '../audit/audit-view';
import {
  affectsBill,
  figureKey,
  FILE_ACTIONS,
  linesDiff,
  traceChanges,
  UNIT_ACTIONS,
  type BillFigure,
  type ChangeKind,
} from './bill-corrections';
import type { Place } from './place-targets';
import { FeeNoticesService } from './fee-notices.service';
import { assessCitizen, FeesService, flatCategoryCharge, readableScopeOf, scopeTargets, type CitizenHoldings } from './fees.service';
import { billingDayOfPeriod } from '../buildings/fee-exemption';
import { StaffActor } from '../../common/actor';

/** Owed and not yet settled. PENDING_REVIEW is money claimed, not money received. */
const OPEN_STATUSES = ['UNPAID', 'OVERDUE', 'PENDING_REVIEW'] as const;

/**
 * What the list reads: the open bills, and the paid ones (BF-14). A paid bill whose figure now differs is listed with the
 * difference and nothing more: paying the citizen back waits for credits (S7, BF-74), and the accountant decides.
 */
const LISTED_STATUSES = [...OPEN_STATUSES, 'PAID'] as const;

/**
 * A bill whose amount depends on the register, whichever basis (the filter of `openBills`).
 *
 * A flat charge to everyone, or to one person, is the same whatever the register says. A flat charge to a category is not:
 * whether the citizen is on it turns on what they hold. A TIERED_AREA bill is read apart, by its charges.
 */
const BILL_BASIS_READ_FROM_REGISTER = {
  basis: { not: 'TIERED_AREA' as const },
  OR: [{ basis: { not: 'FLAT' as const } }, { targetType: 'BUILDING_CATEGORY' as const }],
};

const OPEN_BILL_SELECT = {
  id: true,
  citizenId: true,
  title: true,
  amount: true,
  paidAmount: true,
  currency: true,
  dueDate: true,
  periodKey: true,
  paymentStatus: true,
  createdAt: true,
  assessment: true,
  feeNotice: {
    select: {
      id: true,
      amount: true,
      basis: true,
      bearer: true,
      targetType: true,
      targetCategory: true,
      scope: true,
      matrixBrackets: true,
    },
  },
} as const;

/** How many ids one audit read binds at a time. */
const AUDIT_BATCH_SIZE = 500;

const BILL_BASIS_REVIEWED = 'BILL_BASIS_REVIEWED';

interface CorrectionAffectedBill {
  paymentId: string;
  citizenId: string;
  citizenName: string;
  title: string;
  periodKey: string;
  dueDate: string;
  /** UNPAID past its due date reads OVERDUE, as on the ledger. */
  status: string;
  raisedAt: string;
  amount: number;
  paidAmount: number;
  currency: string;
  /** How the bill was worked out when it was raised. Null for a flat charge. */
  billed: FeeAssessment | null;
  /** What it would be if it were raised today. */
  now: BillFigure;
  /** Today's figure minus the bill's. Null when today's cannot be worked out. */
  difference: number | null;
  /** Units the bill charged for that today's figure does not, and the reverse. */
  lines: { removed: FeeAssessmentLine[]; added: FeeAssessmentLine[] } | null;
  /** What was recorded since the bill was raised, oldest first. */
  changes: Array<{ kind: ChangeKind; effectiveOn: string | null; entry: AuditView }>;
  /** The latest review, if any. */
  review: {
    at: string;
    by: string | null;
    note: string;
    /** The review saw today's figure. A later correction reopens the bill. */
    current: boolean;
  } | null;
}

export interface CorrectionAffectedList {
  items: CorrectionAffectedBill[];
  total: number;
  /**
   * Over the whole list, not the page. `scopeUnreadable`: open bills left out because this build cannot
   * read their notice's stored filters (BF-73), so no figure can be worked out for them.
   */
  totals: { billedTooMuch: number; billedTooLittle: number; unassessable: number; reviewed: number; scopeUnreadable: number };
}

interface OpenBill {
  id: string;
  citizenId: string;
  title: string;
  amount: unknown;
  paidAmount: unknown;
  currency: string;
  dueDate: Date;
  periodKey: string;
  paymentStatus: string;
  createdAt: Date;
  assessment: unknown;
  feeNotice: {
    /** The notice the scope is read for (`readableScopeOf`). */
    id: string;
    amount: unknown;
    basis: string;
    bearer: string;
    targetType: string;
    targetCategory: string | null;
    /** «من يشمل الإشعار» (0100), read through `readableScopeOf`. */
    scope: unknown;
    /** The bracket table a TIERED_AREA notice was issued with, read back through `feeMatrixSchema`. */
    matrixBrackets: unknown;
  } | null;
}

/**
 * «فواتير تأثّرت بتصحيحات» — open bills whose basis a correction changed.
 *
 * The user's decision of 2026-09-27: a correction never changes a bill. It is
 * flagged for an accountant, who decides. This is the list, and the one thing
 * it writes: that an accountant looked at a bill, at a figure, and what they
 * decided (`BILL_BASIS_REVIEWED`). See `bill-corrections.ts` for which bills
 * are on it.
 *
 * Today's figure is worked out exactly as a billing run would (`holdingsOf`,
 * `assessCitizen`), so a bill that differs here would differ on the next run.
 */
@Injectable()
export class CorrectionBillsService {
  constructor(
    private readonly tenantContext: TenantContextService,
    private readonly fees: FeesService,
    private readonly notices: FeeNoticesService,
    @Inject(AUDIT_REPOSITORY) private readonly audit: AuditRepository,
  ) {}

  private get db() {
    return this.tenantContext.prisma;
  }

  async list(query: { includeReviewed: boolean; limit: number; offset: number }): Promise<CorrectionAffectedList> {
    const now = new Date();
    const bills = await this.openBills();
    const { figures, holdings, scopeUnreadable } = await this.figuresFor(bills);

    const differing = bills.filter((bill) => {
      const figure = figures.get(bill.id);
      return figure !== undefined && !(figure.kind === 'ASSESSED' && figure.amount === Number(bill.amount));
    });
    if (differing.length === 0) {
      return { items: [], total: 0, totals: { billedTooMuch: 0, billedTooLittle: 0, unassessable: 0, reviewed: 0, scopeUnreadable } };
    }

    // A flat charge's figure needed no holdings; tracing its changes does.
    const unread = [...new Set(differing.map((bill) => bill.citizenId))].filter((id) => !holdings.has(id));
    // Only where the holdings sit is read here, which no day changes.
    for (const [id, holding] of await this.holdings(unread, municipalToday(now))) holdings.set(id, holding);
    const rows = await this.changesSince(differing, holdings);

    const affected = differing.flatMap((bill) => {
      const holding = holdings.get(bill.citizenId);
      const since = (rows.get(bill.citizenId) ?? []).filter((row) => row.createdAt > bill.createdAt);
      const changes = traceChanges(since, {
        citizenId: bill.citizenId,
        unitCodes: new Set(holding?.unitCodes ?? []),
      });
      return affectsBill(changes, bill.createdAt) ? [{ bill, changes }] : [];
    });

    const reviews = await this.latestReviews(affected.map(({ bill }) => bill.id));
    const listed = affected
      .map(({ bill, changes }) => {
        const figure = figures.get(bill.id)!;
        const review = reviews.get(bill.id) ?? null;
        return { bill, changes, figure, review, current: review?.figure === figureKey(figure) };
      })
      .filter((entry) => query.includeReviewed || !entry.current);

    const differenceOf = (bill: OpenBill, figure: BillFigure) =>
      figure.kind === 'ASSESSED' ? figure.amount - Number(bill.amount)
        : figure.kind === 'NOT_TARGETED' ? -Number(bill.amount)
          : null;
    const totals = { billedTooMuch: 0, billedTooLittle: 0, unassessable: 0, reviewed: 0, scopeUnreadable };
    for (const { bill, figure, current } of listed) {
      const difference = differenceOf(bill, figure);
      if (difference === null) totals.unassessable += 1;
      else if (difference < 0) totals.billedTooMuch += -difference;
      else totals.billedTooLittle += difference;
      if (current) totals.reviewed += 1;
    }

    // Oldest debt first, as the verification queue reads.
    listed.sort((a, b) => a.bill.dueDate.getTime() - b.bill.dueDate.getTime() || a.bill.id.localeCompare(b.bill.id));
    const page = listed.slice(query.offset, query.offset + query.limit);

    const views = new Map(
      (await toAuditViews(this.db, [...new Map(page.flatMap(({ changes }) => changes.map((c) => [c.row.id, c.row]))).values()]))
        .map((view) => [view.id, asRecordHistory(view)]),
    );
    const reviewers = await this.names(page.flatMap(({ review }) => (review?.actorId ? [review.actorId] : [])));

    return {
      total: listed.length,
      totals,
      items: page.map(({ bill, changes, figure, review, current }) => {
        const billed = (bill.assessment as FeeAssessment | null) ?? null;
        return {
          paymentId: bill.id,
          citizenId: bill.citizenId,
          citizenName: holdings.get(bill.citizenId)?.name ?? '',
          title: bill.title,
          periodKey: bill.periodKey,
          dueDate: bill.dueDate.toISOString(),
          status:
            bill.paymentStatus === 'UNPAID' && isOverdueOn(bill.dueDate, municipalToday(now))
              ? 'OVERDUE'
              : bill.paymentStatus,
          raisedAt: bill.createdAt.toISOString(),
          amount: Number(bill.amount),
          paidAmount: Number(bill.paidAmount),
          currency: bill.currency,
          billed,
          now: figure,
          difference: differenceOf(bill, figure),
          lines:
            billed && figure.kind === 'ASSESSED' && figure.assessment
              ? linesDiff(billed.lines ?? [], figure.assessment.lines)
              : null,
          changes: changes.map((change) => ({
            kind: change.kind,
            effectiveOn: change.effectiveOn ? change.effectiveOn.toISOString() : null,
            entry: views.get(change.row.id)!,
          })),
          review: review
            ? {
                at: review.at.toISOString(),
                by: review.actorId ? (reviewers.get(review.actorId) ?? null) : null,
                note: review.note,
                current,
              }
            : null,
        };
      }),
    };
  }

  /**
   * An accountant has looked at this bill, at today's figure, and decided.
   *
   * `figure` is what their screen showed. If a correction has moved it since,
   * the review is refused: they would be signing off a number they never saw.
   * Written straight to the trail rather than through the event listener, so a
   * failed write fails the request instead of vanishing into a log line.
   */
  async review(
    paymentId: string,
    input: { note: string; figure: string },
    actor: StaffActor,
  ): Promise<{ reviewedAt: string }> {
    const bill = (await this.openBills(paymentId))[0];
    if (!bill) {
      const exists = await this.db.citizenPayment.count({ where: { id: paymentId } });
      if (!exists) throw new NotFoundError({
        code: 'INVOICE_NOT_FOUND',
        message: `Invoice ${paymentId} was not found`,
      });
      throw new ConflictError({
        code: 'INVOICE_NOT_OPEN',
        message: 'This invoice is no longer due: it was paid, or the register no longer charges it.',
        details: { code: 'NOT_OPEN' },
      });
    }
    const figure = (await this.figuresFor([bill])).figures.get(bill.id);
    if (!figure) {
      throw new ConflictError({
        code: 'INVOICE_NOT_CHARGED',
        message: 'The register does not charge this invoice.',
        details: { code: 'NOT_OPEN' },
      });
    }
    if (figureKey(figure) !== input.figure) {
      throw new ConflictError({
        code: 'INVOICE_FIGURE_CHANGED',
        message: 'The charged amount changed since you opened the list. Refresh it and check the new figure.',
        details: {
          code: 'FIGURE_CHANGED',
          figure: figureKey(figure),
        },
      });
    }

    const reviewedAt = new Date();
    await this.audit.append(
      AuditLogEntry.create({
        actorId: actor.id,
        actorType: 'STAFF',
        actorRole: actor.role,
        action: BILL_BASIS_REVIEWED,
        entityType: 'Payment',
        entityId: bill.id,
        before: { amount: Number(bill.amount), periodKey: bill.periodKey },
        after: {
          citizenId: bill.citizenId,
          figure: figureKey(figure),
          ...(figure.kind === 'ASSESSED' ? { amountNow: figure.amount } : {}),
          note: input.note,
        },
      }),
    );
    return { reviewedAt: reviewedAt.toISOString() };
  }

  /** Open bills whose amount depends on the register. One, when `id` is given. */
  private async openBills(id?: string): Promise<OpenBill[]> {
    const rows = (await withConnectionRetry(() =>
      this.db.citizenPayment.findMany({
        where: {
          ...(id ? { id } : {}),
          paymentStatus: { in: [...LISTED_STATUSES] as never },
          OR: [
            { feeNotice: { is: BILL_BASIS_READ_FROM_REGISTER } },
            /*
              A TIERED_AREA bill that has charges (0129, BF-14): its figure is read per charge, by planning its notice and
              period again, which is how the run that raised it split every shared unit between its holders. One that was
              raised before 0129 (no charges) is still left out: its shared bill needs everyone charged for the unit.
              Only the period's own charges: a supplementary charge beside them is another act (below).
            */
            { feeNotice: { is: { basis: 'TIERED_AREA' } }, charges: { some: {}, every: { kind: 'PERIODIC' } } },
          ],
        },
        select: OPEN_BILL_SELECT,
      }),
    )) as OpenBill[];
    return this.withoutSupplemented(rows);
  }

  /**
   * A TIERED bill whose person also has a supplementary charge for the same notice and period is left out: the plan for the
   * period covers both bills, so neither alone can be compared with it.
   */
  private async withoutSupplemented(rows: OpenBill[]): Promise<OpenBill[]> {
    const tiered = rows.filter((bill) => bill.feeNotice?.basis === 'TIERED_AREA');
    if (tiered.length === 0) return rows;
    const supplements = await withConnectionRetry(() =>
      this.db.feeCharge.findMany({
        where: {
          kind: 'SUPPLEMENTARY',
          feeNoticeId: { in: [...new Set(tiered.map((bill) => bill.feeNotice!.id))] },
          periodKey: { in: [...new Set(tiered.map((bill) => bill.periodKey))] },
        },
        select: { feeNoticeId: true, periodKey: true, liableCitizenId: true },
      }),
    );
    const skip = new Set(supplements.map((row) => `${row.feeNoticeId}|${row.periodKey}|${row.liableCitizenId}`));
    return rows.filter(
      (bill) => bill.feeNotice?.basis !== 'TIERED_AREA' || !skip.has(`${bill.feeNotice.id}|${bill.periodKey}|${bill.citizenId}`),
    );
  }

  private async holdings(citizenIds: readonly string[], exemptOn: string): Promise<Map<string, CitizenHoldings>> {
    const byCitizen = new Map<string, CitizenHoldings>();
    for await (const batch of this.fees.holdingsOf(citizenIds, { exemptOn })) {
      for (const holding of batch) byCitizen.set(holding.citizenId, holding);
    }
    return byCitizen;
  }

  /** Each bill's figure if it were raised today, by payment id — and the holdings read for it. */
  private async figuresFor(
    bills: readonly OpenBill[],
  ): Promise<{ figures: Map<string, BillFigure>; holdings: Map<string, CitizenHoldings>; scopeUnreadable: number }> {
    // Each notice's scope (0100) as its run reads it: one category or several, its statuses, its kinds of file.
    const scopes = new Map(bills.flatMap((bill) => (bill.feeNotice ? [[bill.id, readableScopeOf(bill.feeNotice)] as const] : [])));
    /*
      A bill whose notice a newer build stored (BF-73): its filters cannot be
      read, so no figure is worked out and it is left off the list, counted,
      rather than failing the whole list or being figured unfiltered.
    */
    const unreadable = new Set([...scopes].filter(([, scope]) => scope === null).map(([id]) => id));
    /*
      The place a notice was aimed at (BF-26), as its sectors stand now, read once per distinct place. A sector since deleted
      leaves no one to say whom the notice reaches: its bills are counted out with the unreadable ones, never figured as if
      the notice charged nobody.
    */
    const places = new Map<string, Place | undefined>();
    const placeKeyOf = (scope: { zoneIds?: readonly string[]; propertyNumbers?: readonly string[] }) =>
      JSON.stringify([scope.zoneIds, scope.propertyNumbers]);
    for (const bill of bills) {
      const scope = scopes.get(bill.id);
      if (!scope || places.has(placeKeyOf(scope))) continue;
      try {
        places.set(placeKeyOf(scope), await this.fees.resolvePlace(scope));
      } catch (error) {
        if ((error as { code?: string }).code !== 'ZONE_NOT_FOUND') throw error;
        unreadable.add(bill.id);
      }
    }
    const readable = bills.filter((bill) => bill.feeNotice && !unreadable.has(bill.id));
    // A TIERED_AREA bill is figured by its charges, below: its shared units are split between holders by the planner.
    const tiered = readable.filter((bill) => bill.feeNotice!.basis === 'TIERED_AREA');
    const rated = readable.filter((bill) => bill.feeNotice!.basis !== 'FLAT' && bill.feeNotice!.basis !== 'TIERED_AREA');
    const flat = readable.filter((bill) => bill.feeNotice!.basis === 'FLAT');
    const figures = new Map<string, BillFigure>();

    /*
      A FLAT bill aimed at a category reads the register too since 0077: a
      holder who no longer bears any unit of the category by the payer table —
      every one exempt, uninhabitable, out of the notice's states, another's to
      pay, or none held at all (BF-21) — owes nothing for it
      (`flatCategoryCharge`, the rule the run reads).
    */
    // A notice to one person that chose units reads the register too (BF-25), whatever else it names.
    const aimedFlat = (scope: {
      categories?: readonly string[];
      unitTypeIds?: readonly string[];
      unitIds?: readonly string[];
      zoneIds?: readonly string[];
      propertyNumbers?: readonly string[];
    }) =>
      Boolean(scopeTargets(scope)) || Boolean(scope.unitIds?.length) || placeKeyOf(scope) !== placeKeyOf({});
    const flatByCategory = flat.filter((bill) => aimedFlat(scopes.get(bill.id)!));
    /*
      Read once per billing day: a unit's exemption is judged on the first day
      of the bill's own period (0104, `billingDayOfPeriod`), as the run that
      raised it judged it, so an exemption that ended since is not a
      correction to a bill of a period it still covered.
    */
    const dayOf = (bill: OpenBill) => billingDayOfPeriod(bill.periodKey, municipalToday(bill.createdAt));
    const citizensByDay = new Map<string, Set<string>>();
    for (const bill of [...rated, ...flatByCategory, ...tiered]) {
      const day = dayOf(bill);
      citizensByDay.set(day, (citizensByDay.get(day) ?? new Set()).add(bill.citizenId));
    }
    const holdingsByDay = new Map<string, Map<string, CitizenHoldings>>();
    for (const [day, ids] of citizensByDay) holdingsByDay.set(day, await this.holdings([...ids], day));
    const holdingOf = (bill: OpenBill) => holdingsByDay.get(dayOf(bill))?.get(bill.citizenId);
    // Where each citizen's holdings sit, for `changesSince`: the same buildings whichever day read them.
    const holdings = new Map<string, CitizenHoldings>();
    for (const byCitizen of holdingsByDay.values()) {
      for (const [citizenId, holding] of byCitizen) if (!holdings.has(citizenId)) holdings.set(citizenId, holding);
    }
    // What a duplex weighs *now* — the figure a correction is judged against (0095).
    const levelFactors = rated.length > 0 ? await this.fees.levelFactors() : undefined;
    // What a unit type id in a scope means (BF-24); a handful of rows, read once.
    const unitTypes = await this.fees.loadUnitTypeTargets();
    for (const bill of rated) {
      const holding = holdingOf(bill);
      if (!holding) continue;
      const notice = bill.feeNotice!;
      const scope = scopes.get(bill.id)!;
      const outcome = assessCitizen(holding.entries, {
        amount: Number(notice.amount),
        basis: notice.basis as FeeBasis,
        targetCategories: scopeTargets(scope),
        unitTypes,
        unitIds: scope.unitIds,
        places: places.get(placeKeyOf(scope)),
        bearer: notice.bearer as FeeBearer,
        unitStates: scope.unitStates,
        levelFactors,
      });
      figures.set(
        bill.id,
        outcome.kind === 'assessed'
          ? { kind: 'ASSESSED', amount: outcome.amount, assessment: outcome.assessment }
          : { kind: 'UNASSESSABLE', reason: outcome.reason },
      );
    }

    await this.tieredFigures(tiered, scopes, dayOf, figures);

    // Who each FLAT notice's categories and kinds of file reach today, read once per distinct pair.
    const holders = new Map<string, Set<string>>();
    const keyOf = (scope: {
      categories?: readonly string[];
      unitTypeIds?: readonly string[];
      residences?: readonly string[];
      zoneIds?: readonly string[];
      propertyNumbers?: readonly string[];
    }) => JSON.stringify([scopeTargets(scope), scope.residences, placeKeyOf(scope)]);
    for (const bill of flatByCategory) {
      const scope = scopes.get(bill.id)!;
      // Units alone name no category or place to ask the register about: the bill's own person is the holder (BF-25).
      if (!scopeTargets(scope) && !places.get(placeKeyOf(scope))) continue;
      const key = keyOf(scope);
      if (!holders.has(key)) holders.set(key, await this.fees.categoryHolders(scopeTargets(scope), scope.residences, scope));
    }
    for (const bill of flat) {
      const notice = bill.feeNotice!;
      const scope = scopes.get(bill.id)!;
      if (!aimedFlat(scope)) continue;
      if ((scopeTargets(scope) || places.get(placeKeyOf(scope))) && !holders.get(keyOf(scope))?.has(bill.citizenId)) {
        figures.set(bill.id, { kind: 'NOT_TARGETED' });
        continue;
      }
      const holding = holdingOf(bill);
      const charge = holding
        ? flatCategoryCharge(holding.entries, {
            amount: Math.round(Number(notice.amount)),
            targetCategories: scopeTargets(scope),
            unitTypes,
            unitIds: scope.unitIds,
            places: places.get(placeKeyOf(scope)),
            // Who bears it (BF-21): the payer table under the notice's bearer, as the run reads it.
            bearer: notice.bearer as FeeBearer,
            unitStates: scope.unitStates,
          })
        : { amount: Math.round(Number(notice.amount)), assessment: null };
      figures.set(bill.id, { kind: 'ASSESSED', amount: charge.amount, assessment: charge.assessment });
    }
    return { figures, holdings, scopeUnreadable: unreadable.size };
  }

  /**
   * A TIERED_AREA bill's figure if its period were billed today (BF-14, audit finding 4's listing half).
   *
   * The notice is planned again for the period, once per notice and period, as the run that raised the bill planned it
   * (`planNotice`, with nothing yet charged): each unit goes to its holders in parts, so a shared unit no longer needs a
   * shared bill to be priced. A person who comes out of the plan with charges is figured at their total; one the plan
   * refuses is unassessable; one it no longer reaches is billed for nothing today. The bill's own breakdown is the one the
   * issue rebuilt from its charges (`assessmentOf`), so the lines' difference reads as for any other basis.
   */
  private async tieredFigures(
    tiered: readonly OpenBill[],
    scopes: ReadonlyMap<string, ReturnType<typeof readableScopeOf>>,
    dayOf: (bill: OpenBill) => string,
    figures: Map<string, BillFigure>,
  ): Promise<void> {
    const groups = new Map<string, OpenBill[]>();
    for (const bill of tiered) {
      const key = `${bill.feeNotice!.id}|${bill.periodKey}`;
      groups.set(key, [...(groups.get(key) ?? []), bill]);
    }
    for (const group of groups.values()) {
      const first = group[0]!;
      const notice = first.feeNotice!;
      const scope = scopes.get(first.id)!;
      // A stored table that no longer parses cannot price anything: said as unassessable, never guessed.
      const table = feeMatrixSchema.safeParse(notice.matrixBrackets);
      if (!table.success) {
        for (const bill of group) figures.set(bill.id, { kind: 'UNASSESSABLE', reason: 'جدول فئات هذا الإشعار محفوظ بصيغة لا يقرؤها هذا الإصدار، فلا يُحتسب رسمه' });
        continue;
      }
      const planned = await this.notices.planNotice(
        {
          amount: Number(notice.amount),
          basis: 'TIERED_AREA',
          targetCategories: scope.categories,
          unitTypeIds: scope.unitTypeIds,
          unitIds: scope.unitIds,
          zoneIds: scope.zoneIds,
          propertyNumbers: scope.propertyNumbers,
          bearer: notice.bearer as FeeBearer,
          unitStates: scope.unitStates,
          matrixBrackets: table.data,
        },
        [...new Set(group.map((bill) => bill.citizenId))],
        dayOf(first),
      );
      const billed = new Map(planned.bills.map((bill) => [bill.citizenId, bill]));
      const refused = new Map(planned.unassessable.map((person) => [person.citizenId, person]));
      for (const bill of group) {
        const plan = billed.get(bill.citizenId);
        const refusal = refused.get(bill.citizenId);
        figures.set(
          bill.id,
          plan
            ? { kind: 'ASSESSED', amount: Math.round(plan.amount * 100) / 100, assessment: plan.assessment }
            : refusal
              ? { kind: 'UNASSESSABLE', reason: refusal.reason }
              : { kind: 'NOT_TARGETED' },
        );
      }
    }
  }

  /**
   * The trail since the oldest of these bills: each citizen's own file, and the
   * buildings they hold in. `traceChanges` decides which building rows are theirs.
   */
  private async changesSince(
    bills: readonly OpenBill[],
    holdings: Map<string, CitizenHoldings>,
  ): Promise<Map<string, AuditRow[]>> {
    const since = new Date(Math.min(...bills.map((bill) => bill.createdAt.getTime())));
    const citizenIds = [...new Set(bills.map((bill) => bill.citizenId))];
    const buildingIds = [...new Set(citizenIds.flatMap((id) => holdings.get(id)?.buildingIds ?? []))];

    const read = async (entityType: string, ids: readonly string[], actions: readonly string[]) => {
      const rows: AuditRow[] = [];
      for (let offset = 0; offset < ids.length; offset += AUDIT_BATCH_SIZE) {
        rows.push(
          ...((await this.db.auditLogEntry.findMany({
            where: {
              entityType,
              entityId: { in: ids.slice(offset, offset + AUDIT_BATCH_SIZE) },
              action: { in: [...actions] },
              createdAt: { gt: since },
            },
            orderBy: { createdAt: 'asc' },
          })) as AuditRow[]),
        );
      }
      return rows;
    };
    const fileRows = await read('User', citizenIds, FILE_ACTIONS);
    const buildingRows = await read('Building', buildingIds, UNIT_ACTIONS);

    const byBuilding = new Map<string, AuditRow[]>();
    for (const row of buildingRows) {
      const list = byBuilding.get(row.entityId ?? '') ?? [];
      list.push(row);
      byBuilding.set(row.entityId ?? '', list);
    }
    const byCitizen = new Map<string, AuditRow[]>();
    for (const citizenId of citizenIds) {
      const own = fileRows.filter((row) => row.entityId === citizenId);
      const nearby = (holdings.get(citizenId)?.buildingIds ?? []).flatMap((id) => byBuilding.get(id) ?? []);
      byCitizen.set(
        citizenId,
        [...own, ...nearby].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime()),
      );
    }
    return byCitizen;
  }

  private async latestReviews(
    paymentIds: readonly string[],
  ): Promise<Map<string, { at: Date; actorId: string | null; note: string; figure: string }>> {
    const latest = new Map<string, { at: Date; actorId: string | null; note: string; figure: string }>();
    for (let offset = 0; offset < paymentIds.length; offset += AUDIT_BATCH_SIZE) {
      const rows = await this.db.auditLogEntry.findMany({
        where: {
          entityType: 'Payment',
          action: BILL_BASIS_REVIEWED,
          entityId: { in: paymentIds.slice(offset, offset + AUDIT_BATCH_SIZE) },
        },
        orderBy: { createdAt: 'desc' },
        select: { entityId: true, actorId: true, createdAt: true, after: true },
      });
      for (const row of rows) {
        if (!row.entityId || latest.has(row.entityId)) continue;
        const after = (row.after ?? {}) as Record<string, unknown>;
        latest.set(row.entityId, {
          at: row.createdAt,
          actorId: row.actorId,
          note: typeof after.note === 'string' ? after.note : '',
          figure: typeof after.figure === 'string' ? after.figure : '',
        });
      }
    }
    return latest;
  }

  private async names(ids: readonly string[]): Promise<Map<string, string>> {
    if (ids.length === 0) return new Map();
    const rows = await this.db.user.findMany({
      where: { id: { in: [...new Set(ids)] } },
      select: { id: true, firstName: true, lastName: true, residence: true },
    });
    // «ورثة المرحوم …» for an estate (0076).
    return new Map(rows.map((row) => [row.id, citizenDisplayName(row, { middleName: false })]));
  }
}
