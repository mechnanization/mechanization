import { Injectable } from '@nestjs/common';
import {
  formatUnitCode,
  MUNICIPAL_TIME_ZONE,
  municipalToday,
} from '@mechanization/shared-schemas';
import {
  DEFAULT_EXCHANGE_TOLERANCE_PERCENT,
  DEFAULT_LARGE_EXCHANGE_THRESHOLD,
  exchangeRateOf,
  judgeExchange,
} from '@mechanization/shared-schemas';
import type {
  CollectorCollectionsResult,
  CollectorCustodyView,
  CollectorRoundView,
  CreateTransferInput,
  CreateTransferResult,
  ListTransfersQuery,
  ReceiveCustodyInput,
  ReceiveCustodyResult,
  TransferListResult,
  TransferView,
} from '@mechanization/shared-schemas';
import { Prisma } from '../../../generated/tenant-client';
import { TenantContextService } from '../../../infrastructure/context/tenant-context.service';
import { allocateDocumentNumber } from '../../common/document-number';
import { runInTenantTransaction } from '../../../infrastructure/context/tenant-transaction';
import { tenantSchemaRef } from '../../../infrastructure/prisma/tenant-schema-ref';
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from '../../common/exceptions';
import { AuditService } from '../audit/audit.service';
import { isUniqueViolationOn } from '../../../infrastructure/prisma/prisma-errors';
import { ExpensesService } from './expenses.service';
import { incomePeriod } from './income.plan';
import { TreasuryLedgerService } from './treasury-ledger.service';
import { planTransferDate, transferKindOf } from './transfers.plan';
import { documentOccurredAt, roundMoney } from './treasury.plan';
import { sameId } from '../../common/ids';
import { APP_CONFIG } from '../../common/app.config';
import { TRANSFERS_PAGE_DEFAULT, TRANSFERS_PAGE_MAX } from '@mechanization/shared-schemas';
import { StaffActor } from '../../common/actor';

/** The row a screen reads a transfer as. */
const TRANSFER_SELECT = {
  id: true,
  transferNumber: true,
  amount: true,
  receivedAmount: true,
  feeAmount: true,
  exchangeRate: true,
  officialExchangeRate: true,
  adjustmentReason: true,
  moneyChangerName: true,
  backdateReason: true,
  requiresReview: true,
  reviewedAt: true,
  reviewNote: true,
  description: true,
  occurredAt: true,
  voidedAt: true,
  voidReason: true,
  from: { select: { id: true, name: true, currency: true, type: true } },
  to: { select: { id: true, name: true, currency: true, type: true } },
  feeVoucher: { select: { id: true, voucherNumber: true } },
  recordedBy: { select: { firstName: true, lastName: true } },
  reviewedBy: { select: { firstName: true, lastName: true } },
  voidedBy: { select: { firstName: true, lastName: true } },
} satisfies Prisma.TreasuryTransferSelect;

type TransferRow = Prisma.TreasuryTransferGetPayload<{ select: typeof TRANSFER_SELECT }>;

/**
 * The person a collector's receipt names (`collections`): the bill's citizen,
 * or on a shared unit bill (0099) the debtor who paid it — read the same way
 * from either side.
 */
const COLLECTION_PERSON_SELECT = {
  firstName: true,
  middleName: true,
  lastName: true,
  phone: true,
  contactPhone: true,
  hasNoPhone: true,
  /*
    Where he is now, for the sector. The newest occupancy that has not ended: a
    file carries its history, and last year's address is not an answer to «من
    أي حي؟».
  */
  unitOccupancies: {
    where: { toDate: null },
    orderBy: { fromDate: 'desc' },
    take: 1,
    select: { unit: { select: { building: { select: { parcelNumber: true } } } } },
  },
} satisfies Prisma.UserSelect;

/** A door on the collector's own round (`myRound`): the unit's code as the receipt prints it, and its building. */
const ROUND_UNIT_SELECT = { floor: true, sequence: true, building: { select: { code: true } } } satisfies Prisma.UnitSelect;

/** The person a door on the round names, with where they live now. */
const ROUND_PERSON_SELECT = {
  firstName: true,
  middleName: true,
  lastName: true,
  unitOccupancies: {
    where: { toDate: null },
    orderBy: { fromDate: 'desc' },
    take: 1,
    select: { unit: { select: ROUND_UNIT_SELECT } },
  },
} satisfies Prisma.UserSelect;

/**
 * The register's order, newest first: back-dated transfers share a nominal
 * midday (`documentOccurredAt`), so the id breaks the last tie and a page never
 * repeats or skips a row. `listBetweenWallets` orders its SQL the same way.
 */
const TRANSFER_LIST_ORDER: Prisma.TreasuryTransferOrderByWithRelationInput[] = [
  { occurredAt: 'desc' },
  { createdAt: 'desc' },
  { id: 'desc' },
];

/**
 * المناقلات — money between the municipality's own wallets.
 *
 * ## «تسليم صندوق الجابي», and why it is a transfer and not a payment
 *
 * A citizen who pays at his door has his invoice settled there and then, and the
 * cash is credited to that collector's custody wallet — his pocket, which is the
 * whole reason custody exists (0073). The money has not reached the
 * municipality yet. This is the step where it does: the accountant counts what
 * the collector hands over and records it, and the same figure leaves custody
 * and arrives in the safe, in one transaction.
 *
 * Nothing here touches an invoice. The citizen's debt was settled at the door;
 * if this step never happened, the register would still be right and the
 * collector would simply still owe the municipality the cash. That is exactly
 * what his custody balance says, and it is why a handover cannot be folded into
 * the payment itself.
 *
 * ## Partial is normal
 *
 * A collector may hand in part of what he holds — he was passing the office, or
 * the rest is in another currency. The remainder stays on his name until he
 * brings it, so «كم بعهدة علي؟» always has an answer. What is refused is more
 * than he holds, which would make the municipality's books claim cash nobody
 * has.
 */
@Injectable()
export class TransfersService {
  constructor(
    private readonly tenantContext: TenantContextService,
    private readonly ledger: TreasuryLedgerService,
    private readonly audit: AuditService,
    private readonly expenses: ExpensesService,
  ) {}

  private get db() {
    return this.tenantContext.prisma;
  }

  private get S() {
    return tenantSchemaRef(this.tenantContext.schemaName);
  }

  /**
   * What every collector is still carrying, per currency.
   *
   * Empty wallets are kept in the list rather than dropped: «علي سلّم كل شيء»
   * is an answer the accountant needs at the end of a round, and a collector who
   * vanishes from the screen the moment he settles looks like one who was never
   * out.
   */
  async custody(): Promise<CollectorCustodyView[]> {
    const accounts = await this.db.treasuryAccount.findMany({
      where: { type: 'COLLECTOR_CUSTODY' },
      select: {
        id: true,
        currency: true,
        ownerId: true,
        owner: { select: { firstName: true, lastName: true } },
      },
    });
    if (accounts.length === 0) return [];

    const sums = await this.db.treasuryEntry.groupBy({
      by: ['accountId'],
      where: { accountId: { in: accounts.map((account) => account.id) } },
      _sum: { amount: true },
      _count: { _all: true },
      _max: { occurredAt: true },
    });
    const byAccount = new Map(sums.map((row) => [row.accountId, row]));
    const today = await this.collectedToday();

    return accounts
      .map((account) => {
        const totals = byAccount.get(account.id);
        const day = account.ownerId ? today.get(`${account.ownerId}|${account.currency}`) : undefined;
        const held = totals?._sum.amount?.toNumber() ?? 0;
        return {
          accountId: account.id,
          collectorId: account.ownerId,
          collectorName: account.owner ? `${account.owner.firstName} ${account.owner.lastName}` : null,
          currency: account.currency,
          held: totals?._sum.amount?.toNumber() ?? 0,
          movements: totals?._count._all ?? 0,
          lastCollectedAt: totals?._max.occurredAt?.toISOString() ?? null,
          receiptsToday: day?.receipts ?? 0,
          collectedToday: day?.amount ?? 0,
          /*
            An inference, and labelled as one on the screen. «لم يخرج اليوم»
            with an empty pocket and «سلّم كل شيء» are different answers to
            «أين علي؟», and collapsing them would tell the accountant a man
            settled up when he simply never went out.
          */
          status:
            (day?.receipts ?? 0) > 0
              ? ('COLLECTING_TODAY' as const)
              : held === 0
                ? ('SETTLED' as const)
                : ('NOT_OUT_TODAY' as const),
        };
      })
      .sort((a, b) => b.held - a.held || (a.collectorName ?? '').localeCompare(b.collectorName ?? ''));
  }

  /**
   * «من حصّل الجابي» — the receipts behind one collector's custody balance.
   *
   * The screen the accountant reads while the notes are on the desk: these are
   * the people, and this is what each of them paid. It answers a question the
   * custody figure cannot, because custody is one number and a round is thirty
   * doors.
   *
   * It is a list of *receipts*, not of handovers, and the two do not line up:
   * a handover moves an amount, not a set of receipts, so once he has handed
   * anything in the collected total and the custody balance differ by exactly
   * what he brought. Marking individual receipts "handed over" would be an
   * invention — nothing in the data says which notes were in the envelope.
   *
   * A reversed payment stays on the list beside its opposing row. The citizen
   * was at the door and the clerk did write a receipt; hiding the pair would
   * make the collector's totals stop adding up for whoever is counting.
   *
   * It starts at go-live, as «جولتي» does. A receipt from before it never
   * reached his custody — that cash is inside an opening balance — so counting
   * it made «collected − held» more than he ever handed in, and the screen says
   * that difference is exactly what he handed in.
   */
  async collections(collectorId: string, limit: number = APP_CONFIG.pagination.collectorCollections.default): Promise<CollectorCollectionsResult> {
    const collector = await this.db.user.findFirst({
      where: { id: collectorId, kind: 'STAFF' },
      select: { id: true, firstName: true, lastName: true },
    });
    if (!collector) {
      throw new NotFoundError({
        code: 'COLLECTOR_NOT_FOUND',
        message: `Staff member ${collectorId} was not found`,
      });
    }

    const goLiveAt =
      (await this.db.systemSettings.findFirst({ select: { treasuryGoLiveAt: true } }))?.treasuryGoLiveAt ?? null;
    const theirs: Prisma.PaymentTransactionWhereInput = {
      collectedById: collectorId,
      ...(goLiveAt ? { occurredAt: { gte: goLiveAt } } : {}),
    };

    const [rows, total, totals, custody] = await Promise.all([
      this.db.paymentTransaction.findMany({
        where: theirs,
        orderBy: [{ occurredAt: 'desc' }, { createdAt: 'desc' }],
        take: Math.min(Math.max(limit, 1), APP_CONFIG.pagination.collectorCollections.max),
        select: {
          id: true,
          receiptNumber: true,
          occurredAt: true,
          amount: true,
          currency: true,
          note: true,
          reversalOfId: true,
          reversedBy: { select: { id: true } },
          // On a shared unit bill (0099), the debtor the money came from.
          paidByCitizenId: true,
          paidByCitizen: { select: COLLECTION_PERSON_SELECT },
          payment: {
            select: {
              title: true,
              citizenId: true,
              citizen: { select: COLLECTION_PERSON_SELECT },
              // A shared unit bill's sector is its unit's, whoever paid it.
              unit: { select: { building: { select: { parcelNumber: true } } } },
            },
          },
        },
      }),
      this.db.paymentTransaction.count({ where: theirs }),
      /*
        What his receipts put in his custody, per wallet currency, over every
        receipt rather than the page — read from the ledger, as «جولتي» does, so
        that «collected − held» is exactly what he handed in. Summed from the
        receipts it was not: a refund paid from the safe after he had handed the
        cash in (D1) took the receipt off «collected» while his custody never
        moved, and a tendered $20 counted as the bill's ليرة. A reversal's entry
        on his custody is in the sum, signed, so a refund he paid nets out.
      */
      this.db.treasuryEntry.groupBy({
        by: ['currency'],
        where: { source: 'CITIZEN_PAYMENT', account: { type: 'COLLECTOR_CUSTODY', ownerId: collectorId } },
        _sum: { amount: true },
      }),
      this.custody(),
    ]);

    /*
      Parcel → sector, read once for the page.

      A sector owns a *list* of parcel numbers (`Zone.parcelNumbers`, D13) rather
      than buildings pointing at it, so "which sector is this parcel in" cannot
      be joined and a two-hundred-row list would otherwise be two hundred
      queries. A municipality has a handful of sectors, so reading them whole is
      cheaper than any alternative — the same trade `BuildingsService` makes.
    */
    /*
      Who a receipt names: the bill's citizen, or — on a shared unit bill
      (0099), which has none — the debtor who paid it. Its parcel is the shared
      unit's own, else where that person lives now.
    */
    const personOf = (row: (typeof rows)[number]) => row.payment.citizen ?? row.paidByCitizen;
    const parcelOf = (row: (typeof rows)[number]) =>
      row.payment.unit?.building.parcelNumber ?? personOf(row)?.unitOccupancies[0]?.unit.building.parcelNumber;
    const parcels = new Set(rows.map(parcelOf).filter((parcel): parcel is string => Boolean(parcel)));
    const zoneOfParcel = new Map<string, string>();
    if (parcels.size > 0) {
      const zones = await this.db.zone.findMany({ select: { name: true, parcelNumbers: true } });
      for (const zone of zones) {
        for (const parcel of zone.parcelNumbers) {
          // First sector wins, as everywhere else: a parcel in two is a data
          // error the sector editor already refuses, and answering it the same
          // way on every screen beats answering it differently on each.
          if (parcels.has(parcel) && !zoneOfParcel.has(parcel)) zoneOfParcel.set(parcel, zone.name);
        }
      }
    }

    return {
      collector: { id: collector.id, name: `${collector.firstName} ${collector.lastName}` },
      custody: custody
        .filter((wallet) => wallet.collectorId === collectorId)
        .map((wallet) => ({ currency: wallet.currency, held: wallet.held })),
      rows: rows.map((row) => {
        const person = personOf(row);
        return {
          id: row.id,
          receiptNumber: row.receiptNumber,
          occurredAt: row.occurredAt.toISOString(),
          citizenId: row.payment.citizenId ?? row.paidByCitizenId,
          citizenName: person ? [person.firstName, person.middleName, person.lastName].filter(Boolean).join(' ') : null,
          citizenPhone: person?.phone ?? null,
          citizenContactPhone: person?.contactPhone ?? null,
          citizenHasNoPhone: person?.hasNoPhone ?? false,
          zoneName: zoneOfParcel.get(parcelOf(row) ?? '') ?? null,
          paymentTitle: row.payment.title,
          amount: row.amount.toNumber(),
          currency: row.currency,
          isReversal: row.reversalOfId !== null,
          reversed: row.reversedBy !== null,
          note: row.note,
        };
      }),
      total,
      totals: totals.map((row) => ({ currency: row.currency, amount: row._sum.amount?.toNumber() ?? 0 })),
      since: goLiveAt?.toISOString() ?? null,
    };
  }

  /**
   * «سجل المناقلات» — newest first, filtered, with the auditor's count.
   *
   * The kind is derived from the two ends (`transferKindOf`), so it is filtered
   * the same way: a handover leaves a custody wallet, an exchange changes
   * currency. The period is the municipality's calendar.
   */
  async list(query: Partial<ListTransfersQuery> = {}): Promise<TransferListResult> {
    const pageSize = Math.min(Math.max(query.pageSize ?? TRANSFERS_PAGE_DEFAULT, 1), TRANSFERS_PAGE_MAX);
    const page = Math.max(query.page ?? 1, 1);

    /*
      «تحويل داخلي» and «مصارفة» compare two columns of one row, which Prisma's
      filters cannot say, so their page is chosen in SQL (PERF-01). It used to
      read the id of every transfer of the kind, unpaged and unfiltered, and
      send them back as an `IN` list: a list that grew with every transfer ever
      recorded, to show twenty.
    */
    if (query.kind === 'SAME_CURRENCY' || query.kind === 'EXCHANGE') {
      return this.listBetweenWallets(query, page, pageSize);
    }

    const where: Prisma.TreasuryTransferWhereInput = {
      ...(query.kind === 'HANDOVER' ? { from: { type: 'COLLECTOR_CUSTODY' as const } } : {}),
      ...(query.review === 'PENDING' ? { requiresReview: true, reviewedAt: null } : {}),
      ...(query.review === 'REVIEWED' ? { requiresReview: true, reviewedAt: { not: null } } : {}),
      ...(query.includeVoid ? {} : { voidedAt: null }),
      // Beirut midnights, the same bounds as the income register's.
      ...(query.from || query.to ? { occurredAt: incomePeriod(query.from, query.to) } : {}),
    };

    const [rows, total, pendingReview] = await Promise.all([
      this.db.treasuryTransfer.findMany({
        where,
        orderBy: TRANSFER_LIST_ORDER,
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: TRANSFER_SELECT,
      }),
      this.db.treasuryTransfer.count({ where }),
      this.pendingReviewCount(),
    ]);

    return { transfers: rows.map((row) => this.view(row)), total, pendingReview };
  }

  private pendingReviewCount(): Promise<number> {
    return this.db.treasuryTransfer.count({ where: { requiresReview: true, reviewedAt: null, voidedAt: null } });
  }

  /**
   * One page of «تحويل داخلي» or «مصارفة», chosen and counted in SQL under the
   * same filters the Prisma path applies (PERF-01): the source is not a
   * collector's custody, and the two currencies are the same or differ. The
   * page's rows are then read through `TRANSFER_SELECT`, so a line is exactly
   * what every other page of the register returns, in the page's order.
   */
  private async listBetweenWallets(
    query: Partial<ListTransfersQuery>,
    page: number,
    pageSize: number,
  ): Promise<TransferListResult> {
    const period = query.from || query.to ? incomePeriod(query.from, query.to) : {};
    const conditions: Prisma.Sql[] = [
      Prisma.sql`a."type" <> 'COLLECTOR_CUSTODY'`,
      query.kind === 'SAME_CURRENCY'
        ? Prisma.sql`t."fromCurrency" = t."toCurrency"`
        : Prisma.sql`t."fromCurrency" <> t."toCurrency"`,
      ...(query.review === 'PENDING' ? [Prisma.sql`t."requiresReview" AND t."reviewedAt" IS NULL`] : []),
      ...(query.review === 'REVIEWED' ? [Prisma.sql`t."requiresReview" AND t."reviewedAt" IS NOT NULL`] : []),
      ...(query.includeVoid ? [] : [Prisma.sql`t."voidedAt" IS NULL`]),
      // Beirut midnights, the same bounds as the income register's.
      ...(period.gte ? [Prisma.sql`t."occurredAt" >= ${period.gte}`] : []),
      ...(period.lt ? [Prisma.sql`t."occurredAt" < ${period.lt}`] : []),
    ];
    const where = Prisma.join(conditions, ' AND ');

    const [pageIds, counted, pendingReview] = await Promise.all([
      this.db.$queryRaw<Array<{ id: string }>>`
        SELECT t."id"
          FROM ${this.S}treasury_transfers t
          JOIN ${this.S}treasury_accounts a ON a."id" = t."fromAccountId"
         WHERE ${where}
         ORDER BY t."occurredAt" DESC, t."createdAt" DESC, t."id" DESC
         LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}
      `,
      this.db.$queryRaw<Array<{ total: bigint }>>`
        SELECT COUNT(*) AS total
          FROM ${this.S}treasury_transfers t
          JOIN ${this.S}treasury_accounts a ON a."id" = t."fromAccountId"
         WHERE ${where}
      `,
      this.pendingReviewCount(),
    ]);

    const ids = pageIds.map((row) => row.id);
    const rows = ids.length
      ? await this.db.treasuryTransfer.findMany({ where: { id: { in: ids } }, select: TRANSFER_SELECT })
      : [];
    const byId = new Map(rows.map((row) => [row.id, row]));
    const ordered = ids.flatMap((id) => {
      const row = byId.get(id);
      return row ? [row] : [];
    });

    return {
      transfers: ordered.map((row) => this.view(row)),
      total: Number(counted[0]?.total ?? 0),
      pendingReview,
    };
  }

  async get(id: string): Promise<TransferView> {
    const row = await this.db.treasuryTransfer.findUnique({ where: { id }, select: TRANSFER_SELECT });
    if (!row) {
      throw new NotFoundError({ code: 'TRANSFER_NOT_FOUND', message: `Transfer ${id} was not found` });
    }
    return this.view(row);
  }

  /**
   * «تحويل داخلي» and «مصارفة» — money between two working wallets, with its
   * fee, in one transaction (docs/finance.md §6).
   *
   * ## What is written
   *
   * The transfer document; its two ledger legs, out of the source and into the
   * destination; when there is a fee, a «PV-» voucher under «رسوم تحويل
   * ومصرفية» whose own entry takes the fee from the source too; and the Tier 1
   * audit row. All or nothing.
   *
   * ## Locks
   *
   * Both wallets are locked in ascending id order before anything posts. The
   * fee and the move are two posts, and each locking its own wallets in order
   * is not enough: two transfers over one pair of wallets, opposite ways round,
   * would meet in the opposite order between them. Locked first, the balance
   * check is then honest for amount + fee together.
   *
   * ## An exchange
   *
   * The rate is derived from the two amounts (`exchangeRateOf`), stored with
   * the official rate beside it, and judged by `judgeExchange` — the function
   * the form warned with. Beyond the tolerance a written reason is required;
   * beyond it, above the threshold, or with no official rate to compare, the
   * transfer is flagged for an auditor. The money moves either way (§6.3).
   */
  async create(input: CreateTransferInput, actor: StaffActor): Promise<CreateTransferResult> {
    try {
      return await runInTenantTransaction(this.tenantContext, () => this.createInTransaction(input, actor));
    } catch (error) {
      /*
        Two presses carrying one key that met on the unique index rather than
        on the advisory lock (a handover is keyed in the same column): the
        loser's transaction is gone. Answer it from the winner's row, read
        afresh, as if it had arrived a second later — never as a server error.
      */
      if (isUniqueViolationOn(error, 'clientRequestId')) {
        const replay = await this.replayTransfer(this.db as Prisma.TransactionClient, input, actor);
        if (replay) return replay;
      }
      throw error;
    }
  }

  private async createInTransaction(
    input: CreateTransferInput,
    actor: StaffActor,
  ): Promise<CreateTransferResult> {
    const tx = this.db as Prisma.TransactionClient;

    /*
      Serialised before it is read, as the vouchers' keys are: two identical
      requests arriving together would both read nothing. The key names the
      schema, so two municipalities never wait on each other. Taken before any
      row lock, so it adds no lock-order edge.
    */
    const lockKey = `${this.tenantContext.schemaName}:transfer-request:${input.clientRequestId}`;
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`;
    // Answered before anything is judged: a retry is the same act, whatever the rate or the balance say now.
    const replay = await this.replayTransfer(tx, input, actor);
    if (replay) return replay;

    // Settings before wallets, the one order every treasury path takes its locks in.
    const config = await this.ledger.config(tx);
    if (!config.goLiveAt) {
      throw new ConflictError({
        code: 'TREASURY_NOT_ACTIVE',
        message: 'The treasury is not active, so no money can move yet.',
      });
    }

    const today = municipalToday();
    const verdict = planTransferDate({
      transferredOn: input.transferredOn,
      reason: input.backdateReason,
      goLiveOn: municipalToday(config.goLiveAt),
      today,
    });
    if (!verdict.ok) {
      if (verdict.code === 'TRANSFER_DATE_BEFORE_GO_LIVE') {
        throw new ValidationError({
          code: verdict.code,
          message: `A transfer cannot be dated before the treasury went live (${verdict.goLiveOn}).`,
          params: { date: verdict.goLiveOn },
        });
      }
      throw new ValidationError({
        code: verdict.code,
        message:
          verdict.code === 'TRANSFER_DATE_IN_FUTURE'
            ? 'A transfer cannot be dated after today.'
            : 'A back-dated transfer must say why.',
        details: { transferredOn: input.transferredOn ?? today },
      });
    }

    if (input.fromAccountId === input.toAccountId) {
      throw new ValidationError({
        code: 'TRANSFER_SAME_ACCOUNT_FORBIDDEN',
        message: 'Money cannot move to the wallet it is in.',
      });
    }

    const ends = await tx.treasuryAccount.findMany({
      where: { id: { in: [input.fromAccountId, input.toAccountId] } },
      select: { id: true, name: true, type: true, currency: true, active: true },
    });
    const from = ends.find((account) => account.id === input.fromAccountId);
    const to = ends.find((account) => account.id === input.toAccountId);
    if (!from || !to) {
      throw new NotFoundError({
        code: 'TREASURY_ACCOUNT_NOT_FOUND',
        message: 'A wallet named by this transfer does not exist.',
      });
    }
    /*
      A collector's custody has its own act, the handover, which knows whose
      pocket it is and refuses more than he holds; money is never sent into
      one. A stopped wallet does not move at all.
    */
    for (const end of [from, to]) {
      if (end.type === 'COLLECTOR_CUSTODY' || !end.active) {
        throw new ValidationError({
          code: 'TRANSFER_ACCOUNT_NOT_ALLOWED',
          message: `Wallet ${end.id} cannot be an end of this transfer.`,
          params: { account: end.name },
        });
      }
    }

    const amount = new Prisma.Decimal(input.amount);
    const fee = input.feeAmount ? new Prisma.Decimal(input.feeAmount) : null;
    let receivedAmount = amount;
    let exchange: {
      rate: number;
      officialRate: number | null;
      reason: string | null;
      changer: string | null;
      requiresReview: boolean;
    } | null = null;

    if (input.kind === 'SAME_CURRENCY') {
      if (from.currency !== to.currency) {
        throw new ValidationError({
          code: 'TRANSFER_CURRENCY_MISMATCH',
          message: `An internal transfer needs one currency, not ${from.currency} and ${to.currency}.`,
          params: { from: from.currency, to: to.currency },
        });
      }
    } else {
      if (from.currency === to.currency) {
        throw new ValidationError({
          code: 'EXCHANGE_SAME_CURRENCY_FORBIDDEN',
          message: `Both wallets hold ${from.currency}; an exchange needs two currencies.`,
          params: { currency: from.currency },
        });
      }
      // The row `config` holds FOR SHARE, so the rule cannot move under this read.
      const settings = await tx.systemSettings.findFirst({
        select: {
          baseCurrency: true,
          secondaryCurrency: true,
          exchangeRateTolerancePercent: true,
          largeExchangeThreshold: true,
        },
      });
      const baseCurrency = settings?.baseCurrency ?? 'LBP';
      const legs = exchangeRateOf({
        fromCurrency: from.currency,
        toCurrency: to.currency,
        amount: input.amount,
        receivedAmount: input.receivedAmount,
        baseCurrency,
      });
      /*
        The official rate is base currency per one unit of the *secondary*
        currency (`system_settings.exchangeRate`). An exchange whose other side
        is some third currency would be judged — and its tolerance waived or
        imposed — against a rate that is not its own, so it is refused like a
        pair with no base side.
      */
      const foreignCurrency = from.currency === baseCurrency ? to.currency : from.currency;
      if (!legs || (settings?.secondaryCurrency && foreignCurrency !== settings.secondaryCurrency)) {
        throw new ValidationError({
          code: 'EXCHANGE_PAIR_UNSUPPORTED',
          message: `No rate between ${from.currency} and ${to.currency} against base ${baseCurrency}.`,
          params: { from: from.currency, to: to.currency, base: baseCurrency },
        });
      }
      const officialRate = config.exchangeRate?.toNumber() ?? null;
      const tolerance = settings?.exchangeRateTolerancePercent.toNumber() ?? DEFAULT_EXCHANGE_TOLERANCE_PERCENT;
      const judgement = judgeExchange({
        rate: legs.rate,
        foreignAmount: legs.foreignAmount,
        officialRate,
        tolerancePercent: tolerance,
        largeThreshold: settings?.largeExchangeThreshold.toNumber() ?? DEFAULT_LARGE_EXCHANGE_THRESHOLD,
      });
      const reason = input.adjustmentReason?.trim() || null;
      if (judgement.beyondTolerance && !reason) {
        throw new ValidationError({
          code: 'EXCHANGE_RATE_TOLERANCE_EXCEEDED',
          message: `The rate is ${judgement.deviationPercent}% from the official one; ${tolerance}% is allowed without a reason.`,
          params: { deviation: judgement.deviationPercent ?? 0, tolerance },
          details: { rate: legs.rate, officialRate },
        });
      }
      receivedAmount = new Prisma.Decimal(input.receivedAmount);
      exchange = {
        rate: legs.rate,
        officialRate,
        reason,
        changer: input.moneyChangerName?.trim() || null,
        requiresReview: judgement.requiresReview,
      };
    }

    /*
      Both wallets, strongest lock first, in id order, before anything that
      references them — the fee voucher and the transfer are two inserts and
      two posts, and two posts each locking in order can still meet in the
      opposite order between them (`TreasuryLedgerService.lockAccounts`).
    */
    await this.ledger.lockAccounts(tx, [from.id, to.id]);
    const lateReplay = await this.replayTransfer(tx, input, actor);
    if (lateReplay) return lateReplay;

    /*
      The moment it is dated at, as every treasury document is: today keeps the
      clock, an earlier day sits at midday UTC, and nothing dated the go-live
      day sits before the opening entry (decision D5). A closed day is refused
      by the ledger's post, with the day named.
    */
    const occurredAt = documentOccurredAt({
      day: verdict.transferredOn,
      today,
      now: new Date(),
      goLiveAt: config.goLiveAt,
    });

    /*
      Checked for amount + fee together, under the lock, so the refusal names
      what the source actually needs. The two posts below would each refuse
      on their own, but the second would report the balance the first had
      already reduced. Judged as the ledger judges any outflow: the balance
      now, and, for a transfer dated on an earlier day, the close of that day
      and of every day since (`assertCanPay`) — not today's balance alone.
    */
    const needed = fee ? amount.plus(fee) : amount;
    await this.ledger.assertCanPay(tx, from, needed, occurredAt);
    // «TR-2610-0001». See `allocateDocumentNumbers` and migration 0079.
    const transferNumber = await allocateDocumentNumber(tx, this.S, 'TRANSFER');
    const description = input.description.trim();
    const backdateReason = verdict.backdatedDays > 0 ? (input.backdateReason?.trim() ?? null) : null;

    // The fee first: its voucher number goes on the transfer, which points at it.
    const feeVoucher = fee
      ? await this.expenses.recordTransferFee(
          {
            accountId: from.id,
            amount: fee.toNumber(),
            // Who was paid: the صرّاف, else the provider the wallet is with.
            payee: exchange?.changer ?? from.name,
            description: `رسوم المناقلة ${transferNumber}`,
            paidOn: verdict.transferredOn,
            adjustmentReason: backdateReason ?? undefined,
          },
          actor,
        )
      : null;

    const transfer = await tx.treasuryTransfer.create({
      data: {
        transferNumber,
        fromAccountId: from.id,
        fromCurrency: from.currency,
        toAccountId: to.id,
        toCurrency: to.currency,
        amount,
        receivedAmount,
        feeAmount: fee,
        feeVoucherId: feeVoucher?.id ?? null,
        exchangeRate: exchange ? new Prisma.Decimal(exchange.rate) : null,
        officialExchangeRate:
          exchange?.officialRate !== null && exchange?.officialRate !== undefined
            ? new Prisma.Decimal(exchange.officialRate)
            : null,
        adjustmentReason: exchange?.reason ?? null,
        moneyChangerName: exchange?.changer ?? null,
        backdateReason,
        requiresReview: exchange?.requiresReview ?? false,
        description,
        occurredAt,
        recordedById: actor.id,
        clientRequestId: input.clientRequestId,
      },
      select: { id: true },
    });

    await this.ledger.post(
      tx,
      [
        { accountId: from.id, currency: from.currency, amount: amount.negated() },
        { accountId: to.id, currency: to.currency, amount: receivedAmount },
      ],
      {
        source: 'TRANSFER',
        sourceId: transfer.id,
        actorId: actor.id,
        occurredAt,
        exchangeRate: config.exchangeRate,
        note: description,
      },
    );

    /*
      Tier 1: ids, figures and rates. The changer's name and the free-text
      reasons stay on the document; an audit row is not a second copy of
      whatever was typed.
    */
    await this.audit.recordInTransaction({
      actorId: actor.id,
      actorType: 'STAFF',
      actorRole: actor.role,
      action: exchange ? 'EXCHANGE_RECORDED' : 'TRANSFER_RECORDED',
      entityType: 'TreasuryTransfer',
      entityId: transfer.id,
      after: {
        transferNumber,
        amount: input.amount,
        fromAccountId: from.id,
        fromCurrency: from.currency,
        receivedAmount: receivedAmount.toNumber(),
        toAccountId: to.id,
        toCurrency: to.currency,
        occurredAt: occurredAt.toISOString(),
        ...(fee ? { feeAmount: fee.toNumber(), feeVoucherNumber: feeVoucher!.voucherNumber } : {}),
        ...(exchange
          ? { exchangeRate: exchange.rate, officialRate: exchange.officialRate, requiresReview: exchange.requiresReview }
          : {}),
      },
    });

    return {
      id: transfer.id,
      transferNumber,
      feeVoucherNumber: feeVoucher?.voucherNumber ?? null,
      requiresReview: exchange?.requiresReview ?? false,
      fromBalanceAfter: (await this.ledger.balanceOf(tx, from.id)).toNumber(),
      toBalanceAfter: (await this.ledger.balanceOf(tx, to.id)).toNumber(),
      replayed: false,
    };
  }

  /**
   * The transfer a retry key already produced, if any.
   *
   * A key names one act: this clerk moving this amount from this wallet to that
   * one, with this fee, this received amount and this statement. Replayed with
   * all of them it answers with the first transfer; anything else is a new act
   * under an old key, refused (`TREASURY_REQUEST_KEY_REUSED`) rather than
   * answered with a transfer the clerk did not ask for — a handover's key
   * included, which lives in the same column. A transfer cancelled since is
   * not answered as recorded (`TRANSFER_ALREADY_VOID`): the clerk would read
   * «سُجّلت» for money the register no longer shows as moved.
   */
  private async replayTransfer(
    tx: Prisma.TransactionClient,
    input: CreateTransferInput,
    actor: { id: string },
  ): Promise<CreateTransferResult | null> {
    const earlier = await tx.treasuryTransfer.findUnique({
      where: { clientRequestId: input.clientRequestId },
      select: {
        id: true,
        transferNumber: true,
        fromAccountId: true,
        toAccountId: true,
        amount: true,
        receivedAmount: true,
        feeAmount: true,
        description: true,
        recordedById: true,
        requiresReview: true,
        voidedAt: true,
        feeVoucher: { select: { voucherNumber: true } },
      },
    });
    if (!earlier) return null;
    const received = input.kind === 'EXCHANGE' ? input.receivedAmount : input.amount;
    const sameFee = input.feeAmount
      ? earlier.feeAmount !== null && earlier.feeAmount.equals(new Prisma.Decimal(input.feeAmount))
      : earlier.feeAmount === null;
    if (
      earlier.fromAccountId !== input.fromAccountId ||
      earlier.toAccountId !== input.toAccountId ||
      !earlier.amount.equals(new Prisma.Decimal(input.amount)) ||
      !earlier.receivedAmount.equals(new Prisma.Decimal(received)) ||
      !sameFee ||
      earlier.description !== input.description.trim() ||
      earlier.recordedById !== actor.id
    ) {
      throw new ConflictError({
        code: 'TREASURY_REQUEST_KEY_REUSED',
        message: 'This request id was already used for a different transfer.',
      });
    }
    if (earlier.voidedAt) {
      throw new ConflictError({
        code: 'TRANSFER_ALREADY_VOID',
        message: `This request was recorded as ${earlier.transferNumber}, and that transfer has since been cancelled.`,
        params: { transferNumber: earlier.transferNumber },
      });
    }
    return {
      id: earlier.id,
      transferNumber: earlier.transferNumber,
      feeVoucherNumber: earlier.feeVoucher?.voucherNumber ?? null,
      requiresReview: earlier.requiresReview,
      fromBalanceAfter: (await this.ledger.balanceOf(tx, earlier.fromAccountId)).toNumber(),
      toBalanceAfter: (await this.ledger.balanceOf(tx, earlier.toAccountId)).toNumber(),
      replayed: true,
    };
  }

  /**
   * «اعتماد المراجعة» — an auditor or the manager clears a flagged exchange.
   *
   * Locked before it is read, so two reviewers meet one after the other and the
   * second is told it is done. Nothing about the money changes: the exchange was
   * booked when it happened, and this records that somebody whose job is
   * checking has looked at it. Tier 1 audited, with the note.
   */
  async review(id: string, note: string | undefined, actor: StaffActor): Promise<TransferView> {
    return runInTenantTransaction(this.tenantContext, async () => {
      const tx = this.db as Prisma.TransactionClient;
      const locked = await tx.$queryRaw<
        Array<{
          id: string;
          transferNumber: string;
          requiresReview: boolean;
          reviewedAt: Date | null;
          voidedAt: Date | null;
        }>
      >`
        SELECT "id", "transferNumber", "requiresReview", "reviewedAt", "voidedAt"
          FROM ${this.S}treasury_transfers
         WHERE "id" = ${id}::uuid
         FOR UPDATE
      `;
      const transfer = locked[0];
      if (!transfer) {
        throw new NotFoundError({ code: 'TRANSFER_NOT_FOUND', message: `Transfer ${id} was not found` });
      }
      if (!transfer.requiresReview) {
        throw new ConflictError({ code: 'TRANSFER_NOT_FLAGGED', message: 'This transfer is not flagged for review.' });
      }
      /*
        A cancelled transfer moved nothing, so there is nothing left to check —
        and the 0083 trigger refuses any change to a cancelled document, which
        would otherwise reach the reviewer as a server error.
      */
      if (transfer.voidedAt) {
        throw new ConflictError({
          code: 'TRANSFER_ALREADY_VOID',
          message: 'This transfer has been cancelled; there is nothing to review.',
          params: { transferNumber: transfer.transferNumber },
        });
      }
      if (transfer.reviewedAt) {
        throw new ConflictError({
          code: 'TRANSFER_ALREADY_REVIEWED',
          message: 'This transfer has already been reviewed.',
        });
      }

      const reviewNote = note?.trim() || null;
      await tx.treasuryTransfer.update({
        where: { id },
        data: { reviewedAt: new Date(), reviewedById: actor.id, reviewNote },
      });

      await this.audit.recordInTransaction({
        actorId: actor.id,
        actorType: 'STAFF',
        actorRole: actor.role,
        action: 'TRANSFER_REVIEWED',
        entityType: 'TreasuryTransfer',
        entityId: id,
        after: { transferNumber: transfer.transferNumber, ...(reviewNote ? { note: reviewNote } : {}) },
      });

      return this.view(await tx.treasuryTransfer.findUniqueOrThrow({ where: { id }, select: TRANSFER_SELECT }));
    });
  }

  /**
   * «استلام صندوق الجابي» — the money leaves custody and reaches the safe.
   *
   * One transaction: the two ledger entries, the transfer document and the
   * Tier 1 audit row. `TreasuryLedgerService.post` locks both wallets in id
   * order and refuses to take custody below zero, which is the whole guard
   * against receiving more than the collector actually holds.
   */
  async receiveCustody(
    input: ReceiveCustodyInput,
    actor: StaffActor,
  ): Promise<ReceiveCustodyResult> {
    try {
      return await runInTenantTransaction(this.tenantContext, () => this.receiveCustodyInTransaction(input, actor));
    } catch (error) {
      /*
        Two presses carrying one key, past both reads at the same moment: the
        loser's insert hits the unique index on `clientRequestId` and its
        transaction is gone. Answer it from the winner's row, read afresh, as if
        it had arrived a second later — never as a server error.
      */
      if (input.clientRequestId && isUniqueViolationOn(error, 'clientRequestId')) {
        const replay = await this.replayHandover(this.db as Prisma.TransactionClient, input, actor);
        if (replay) return replay;
      }
      throw error;
    }
  }

  private async receiveCustodyInTransaction(
    input: ReceiveCustodyInput,
    actor: StaffActor,
  ): Promise<ReceiveCustodyResult> {
    {
      const tx = this.db as Prisma.TransactionClient;

      /*
        Answered before anything is written, so a double-pressed «استلم» returns
        the first handover instead of emptying the collector twice — and asked
        again once the wallets are locked, below, for the press that arrived
        while the first was still running.
      */
      const replay = await this.replayHandover(tx, input, actor);
      if (replay) return replay;

      const custody = await tx.treasuryAccount.findFirst({
        where: { id: input.custodyAccountId, type: 'COLLECTOR_CUSTODY' },
        select: {
          id: true,
          name: true,
          currency: true,
          ownerId: true,
          owner: { select: { firstName: true, lastName: true } },
        },
      });
      if (!custody) {
        throw new NotFoundError({
          code: 'CUSTODY_ACCOUNT_NOT_FOUND',
          message: `Collector custody account ${input.custodyAccountId} was not found`,
        });
      }

      /*
        The control this route exists for (transfers.controller.ts): whoever
        receives a collector's cash is someone else. Anyone can be named as the
        collector on a payment, so an accountant can hold custody too — and must
        not then count his own pocket into the safe. Custody, booking and
        receipt in different hands is the first rule of cash handling.
      */
      if (sameId(custody.ownerId, actor.id)) {
        throw new ForbiddenError({
          code: 'CUSTODY_SELF_RECEIPT',
          message: 'A collector cannot receive his own custody; another accountant or the manager must.',
        });
      }

      // Cash goes to the safe of the same currency — never to Whish or a bank.
      const safe = await tx.treasuryAccount.findFirst({
        where: { type: 'CASH_SAFE', currency: custody.currency, isPrimary: true, active: true },
        select: { id: true, name: true, currency: true },
      });
      if (!safe) {
        throw new ConflictError({
          code: 'TREASURY_ACCOUNT_MISSING',
          message: `No active primary cash safe in ${custody.currency}.`,
          params: { currency: custody.currency },
        });
      }

      // Settings before wallets, the one order every treasury path takes its locks in.
      const config = await this.ledger.config(tx);

      /*
        Both wallets, strongest lock first, before anything reads a figure or
        references them (see `TreasuryLedgerService.lockAccounts`). That also
        makes the check below the real one, not a guess that the ledger repeats.
      */
      await this.ledger.lockAccounts(tx, [custody.id, safe.id]);
      const lateReplay = await this.replayHandover(tx, input, actor);
      if (lateReplay) return lateReplay;

      /*
        Refused here as well as by the ledger's own never-negative check, so the
        accountant is told what the collector actually holds rather than a bare
        "insufficient funds" about a wallet they did not name.
      */
      const held = await this.ledger.balanceOf(tx, custody.id);
      const amount = new Prisma.Decimal(input.amount);
      if (amount.greaterThan(held)) {
        throw new ConflictError({
          code: 'CUSTODY_EXCEEDS_HELD',
          message: `The collector holds ${held.toString()}, less than the ${amount.toString()} received.`,
          params: { held: held.toNumber(), amount: input.amount, currency: custody.currency },
        });
      }

      const occurredAt = new Date();
      // «TR-2610-0001». See `allocateDocumentNumbers` and migration 0079.
      const transferNumber = await allocateDocumentNumber(tx, this.S, 'TRANSFER');

      const collectorName = custody.owner
        ? `${custody.owner.firstName} ${custody.owner.lastName}`
        : custody.name;
      const description = input.note?.trim() || `تسليم صندوق الجابي ${collectorName}`;

      const transfer = await tx.treasuryTransfer.create({
        data: {
          transferNumber,
          fromAccountId: custody.id,
          fromCurrency: custody.currency,
          toAccountId: safe.id,
          toCurrency: safe.currency,
          amount,
          receivedAmount: amount,
          description,
          occurredAt,
          recordedById: actor.id,
          clientRequestId: input.clientRequestId ?? null,
        },
        select: { id: true },
      });

      // Both legs together: out of the pocket, into the safe.
      await this.ledger.post(
        tx,
        [
          { accountId: custody.id, currency: custody.currency, amount: amount.negated() },
          { accountId: safe.id, currency: safe.currency, amount },
        ],
        {
          source: 'TRANSFER',
          sourceId: transfer.id,
          actorId: actor.id,
          occurredAt,
          note: description,
          // Every entry keeps the day's rate, a handover's too (docs/finance.md §3.1).
          exchangeRate: config.exchangeRate,
        },
      );

      /*
        Tier 1. The collector is named by id, not by name: an audit row is not a
        second copy of who works here, and the transfer number leads to the rest.
        What he held before is kept beside it, so a partial handover reads as one
        without a second query.
      */
      await this.audit.recordInTransaction({
        actorId: actor.id,
        actorType: 'STAFF',
        actorRole: actor.role,
        action: 'CUSTODY_RECEIVED',
        entityType: 'TreasuryTransfer',
        entityId: transfer.id,
        after: {
          transferNumber,
          amount: input.amount,
          currency: custody.currency,
          collectorId: custody.ownerId,
          heldBefore: held.toNumber(),
          custodyAccountId: custody.id,
          safeAccountId: safe.id,
        },
      });

      return {
        id: transfer.id,
        transferNumber,
        remainingInCustody: (await this.ledger.balanceOf(tx, custody.id)).toNumber(),
        safeBalanceAfter: (await this.ledger.balanceOf(tx, safe.id)).toNumber(),
        currency: custody.currency,
        replayed: false,
      };
    }
  }

  /**
   * The handover a retry key already produced, if any.
   *
   * A key names one act. Replayed with the same custody wallet, amount and
   * clerk, it answers with the first handover — the double press it exists for.
   * Anything else is a new act under an old key, and is refused rather than
   * silently answered with a different handover the clerk never asked for. A
   * handover cancelled since is not answered as received: the cash it counted
   * is back on the collector's name.
   */
  private async replayHandover(
    tx: Prisma.TransactionClient,
    input: ReceiveCustodyInput,
    actor: { id: string },
  ): Promise<ReceiveCustodyResult | null> {
    if (!input.clientRequestId) return null;
    const earlier = await tx.treasuryTransfer.findUnique({
      where: { clientRequestId: input.clientRequestId },
      select: {
        id: true,
        transferNumber: true,
        fromAccountId: true,
        toAccountId: true,
        toCurrency: true,
        amount: true,
        recordedById: true,
        voidedAt: true,
        createdAt: true,
      },
    });
    if (!earlier) return null;
    if (
      earlier.fromAccountId !== input.custodyAccountId ||
      !earlier.amount.equals(new Prisma.Decimal(input.amount)) ||
      earlier.recordedById !== actor.id
    ) {
      throw new ConflictError({
        code: 'TREASURY_REQUEST_KEY_REUSED',
        message: 'This request id was already used for a different handover.',
      });
    }
    if (earlier.voidedAt) {
      throw new ConflictError({
        code: 'TRANSFER_ALREADY_VOID',
        message: `This request was recorded as ${earlier.transferNumber}, and that handover has since been cancelled.`,
        params: { transferNumber: earlier.transferNumber },
      });
    }
    /*
      A replay answers the retry of the moment, not the collector's next handover.
      A screen keeps its key after an in-doubt answer; if the wallet has moved
      since — a collection landed, another handover was taken — a press with that
      key is a new count of new cash, and answering it with the old document would
      leave that cash on his name while it sits in the safe. Refused as a spent
      key, which the screen renews.
    */
    const movedSince = await tx.treasuryEntry.count({
      where: {
        accountId: earlier.fromAccountId,
        createdAt: { gt: earlier.createdAt },
        NOT: { source: 'TRANSFER', sourceId: earlier.id },
      },
    });
    if (movedSince > 0) {
      throw new ConflictError({
        code: 'TREASURY_REQUEST_KEY_REUSED',
        message: `This request was recorded as ${earlier.transferNumber}, and the custody has moved since.`,
      });
    }
    return {
      id: earlier.id,
      transferNumber: earlier.transferNumber,
      remainingInCustody: (await this.ledger.balanceOf(tx, earlier.fromAccountId)).toNumber(),
      safeBalanceAfter: (await this.ledger.balanceOf(tx, earlier.toAccountId)).toNumber(),
      currency: earlier.toCurrency,
      replayed: true,
    };
  }

  /**
   * Cancels a transfer and puts both legs back — and its fee, when it had one.
   *
   * The money returns to the wallet it left, which for a handover means back
   * onto the collector's name — the honest answer when the count turns out to
   * have been wrong, since the cash is his responsibility again. Refused if the
   * destination no longer holds what arrived. A fee's voucher is cancelled in
   * the same act, so the source gets amount + fee back, as it gave them.
   */
  async void(id: string, reason: string, actor: StaffActor): Promise<TransferView> {
    return runInTenantTransaction(this.tenantContext, async () => {
      const tx = this.db as Prisma.TransactionClient;

      const locked = await tx.$queryRaw<
        Array<{
          id: string;
          transferNumber: string;
          voidedAt: Date | null;
          fromAccountId: string;
          toAccountId: string;
          feeVoucherId: string | null;
        }>
      >`
        SELECT "id", "transferNumber", "voidedAt", "fromAccountId", "toAccountId", "feeVoucherId"
          FROM ${this.S}treasury_transfers
         WHERE "id" = ${id}::uuid
         FOR UPDATE
      `;
      const transfer = locked[0];
      if (!transfer) {
        throw new NotFoundError({ code: 'TRANSFER_NOT_FOUND', message: `Transfer ${id} was not found` });
      }
      if (transfer.voidedAt) {
        throw new ConflictError({
          code: 'TRANSFER_ALREADY_VOID',
          message: 'This transfer has already been cancelled.',
        });
      }

      /*
        Two reversals when there is a fee: the settings row, then both wallets in
        id order, as `create` takes them — never a wallet before the settings,
        which the reversal reads (`reverseEntriesOf` → `config`).
      */
      await this.ledger.config(tx);
      await this.ledger.lockAccounts(tx, [transfer.fromAccountId, transfer.toAccountId]);

      const voidedAt = new Date();
      await this.ledger.reverseEntriesOf(tx, {
        source: 'TRANSFER',
        sourceId: id,
        actorId: actor.id,
        occurredAt: voidedAt,
        note: `إلغاء سند المناقلة ${transfer.transferNumber}`,
      });
      if (transfer.feeVoucherId) {
        await this.expenses.voidTransferFee(transfer.feeVoucherId, reason, actor);
      }

      await tx.treasuryTransfer.update({
        where: { id },
        data: { voidedAt, voidedById: actor.id, voidReason: reason.trim() },
      });

      await this.audit.recordInTransaction({
        actorId: actor.id,
        actorType: 'STAFF',
        actorRole: actor.role,
        action: 'TRANSFER_VOIDED',
        entityType: 'TreasuryTransfer',
        entityId: id,
        after: { transferNumber: transfer.transferNumber, reason: reason.trim() },
      });

      return this.view(await tx.treasuryTransfer.findUniqueOrThrow({ where: { id }, select: TRANSFER_SELECT }));
    });
  }

  /**
   * What each collector took today, on the municipality's clock.
   *
   * Raw SQL because the day boundary is Beirut's. `occurredAt` is TIMESTAMPTZ
   * (0017) — the Prisma field carries no `@db.Timestamptz`, which is what once
   * suggested otherwise — so one `AT TIME ZONE` gives the municipality's wall
   * clock. The two-step form the audit day-buckets use is for a bare timestamp
   * holding UTC; on this column it moved every day boundary six hours, and a
   * receipt taken at 01:00 in Beirut counted for the day before.
   *
   * The count excludes reversal entries so it stays a count of *receipts
   * written*; the sum includes them, so a cancelled payment nets itself out of
   * the money figure. A receipt written today and cancelled today is still a
   * door he knocked on.
   */
  private async collectedToday(): Promise<Map<string, { receipts: number; amount: number }>> {
    const today = municipalToday();
    const rows = await this.db.$queryRaw<
      Array<{ collectedById: string; currency: string; receipts: bigint; amount: Prisma.Decimal | null }>
    >`
      SELECT "collectedById", "currency",
             count(*) FILTER (WHERE "reversalOfId" IS NULL)::bigint AS receipts,
             sum("amount") AS amount
        FROM ${this.S}payment_transactions
       WHERE "collectedById" IS NOT NULL
         AND ("occurredAt" AT TIME ZONE ${MUNICIPAL_TIME_ZONE}::text)::date
             = ${today}::date
       GROUP BY "collectedById", "currency"
    `;

    return new Map(
      rows.map((row) => [
        `${row.collectedById}|${row.currency}`,
        { receipts: Number(row.receipts), amount: row.amount?.toNumber() ?? 0 },
      ]),
    );
  }

  /**
   * «جولتي» — one collector's own round, for his own phone.
   *
   * Always called with the id off the session's token and never with one from
   * the client, which is why there is no actor check inside it: there is no id
   * to tamper with (the same shape as `inspector/me/profile`).
   *
   * ## Which receipts are listed, and why the total can still disagree
   *
   * The list is every receipt since his last handover that still stands —
   * "this round", the natural unit for a man emptying his pockets on a desk.
   * It leaves out cancelled payments and their opposing rows, because this list
   * is the money he is carrying and a cancelled payment is not in it.
   *
   * After a **partial** handover the listed receipts will not add up to what he
   * holds, and that is not a bug to paper over: a handover moves an amount, not
   * a set of receipts, so nothing in the data says which of them he brought in.
   * The difference is reported as `carriedOver` and named on the screen rather
   * than hidden, because a collector whose list and pocket disagree silently
   * will assume one of the two is lying.
   */
  async myRound(collectorId: string): Promise<CollectorRoundView> {
    const person = await this.db.user.findFirst({
      where: { id: collectorId, kind: 'STAFF' },
      select: { id: true, firstName: true, lastName: true },
    });
    if (!person) {
      throw new NotFoundError({
        code: 'COLLECTOR_NOT_FOUND',
        message: `Staff member ${collectorId} was not found`,
      });
    }
    const collector = { id: person.id, name: `${person.firstName} ${person.lastName}` };

    const wallets = await this.db.treasuryAccount.findMany({
      where: { type: 'COLLECTOR_CUSTODY', ownerId: collectorId },
      select: { id: true, currency: true },
    });
    // Nobody has ever handed him money at a door. An empty round, not an error.
    if (wallets.length === 0) return { collector, lastHandoverAt: null, currencies: [], rows: [] };

    const walletIds = wallets.map((wallet) => wallet.id);
    const [sums, lastHandover] = await Promise.all([
      this.db.treasuryEntry.groupBy({
        by: ['accountId'],
        where: { accountId: { in: walletIds } },
        _sum: { amount: true },
      }),
      this.db.treasuryTransfer.findFirst({
        where: { fromAccountId: { in: walletIds }, voidedAt: null },
        orderBy: { occurredAt: 'desc' },
        select: { occurredAt: true },
      }),
    ]);
    const heldOf = new Map(sums.map((row) => [row.accountId, row._sum.amount?.toNumber() ?? 0]));
    const since = lastHandover?.occurredAt ?? null;

    /*
      The round starts at whichever came later: his last handover, or go-live.
      A receipt from before go-live never reached his custody — that cash is
      inside an opening balance — so it is not in his pocket either, and
      listing it made «محمول من جولة سابقة» go negative on the first day.
      A plain read: `ledger.config` locks the settings row for a write that must
      wait out an activation, and a screen showing a round writes nothing.
    */
    const goLiveAt =
      (await this.db.systemSettings.findFirst({ select: { treasuryGoLiveAt: true } }))?.treasuryGoLiveAt ?? null;
    const floor: Prisma.DateTimeFilter | undefined =
      since && (!goLiveAt || since >= goLiveAt) ? { gt: since } : goLiveAt ? { gte: goLiveAt } : undefined;

    const rows = await this.db.paymentTransaction.findMany({
      where: {
        collectedById: collectorId,
        // Not a reversal entry, and not a receipt that has since been cancelled.
        reversalOfId: null,
        reversedBy: { is: null },
        ...(floor ? { occurredAt: floor } : {}),
      },
      orderBy: [{ occurredAt: 'desc' }, { createdAt: 'desc' }],
      take: 500,
      select: {
        id: true,
        receiptNumber: true,
        occurredAt: true,
        amount: true,
        currency: true,
        paymentId: true,
        // On a shared unit bill (0099), the debtor the money came from.
        paidByCitizenId: true,
        paidByCitizen: { select: ROUND_PERSON_SELECT },
        payment: {
          select: {
            title: true,
            citizenId: true,
            citizen: { select: ROUND_PERSON_SELECT },
            // A shared unit bill's door is its own unit's, whoever paid it.
            unit: { select: ROUND_UNIT_SELECT },
          },
        },
      },
    });

    /*
      What those receipts put in his pocket, per wallet — read from the same
      ledger as `held`, not from the receipts' own currency. A 1,500,000 ل.ل bill
      paid with a $20 note is $20 in his dollar pocket and the change out of his
      ليرة one; summed by the bill's currency it read as 1.5M ل.ل he never held.
    */
    const listedSums = await this.db.treasuryEntry.groupBy({
      by: ['accountId'],
      where: {
        accountId: { in: walletIds },
        source: 'CITIZEN_PAYMENT',
        reversalOfId: null,
        reversedBy: { is: null },
        ...(floor ? { occurredAt: floor } : {}),
      },
      _sum: { amount: true },
    });
    const listedOf = new Map(listedSums.map((row) => [row.accountId, row._sum.amount?.toNumber() ?? 0]));

    return {
      collector,
      lastHandoverAt: since?.toISOString() ?? null,
      currencies: wallets.map((wallet) => {
        const held = heldOf.get(wallet.id) ?? 0;
        const listed = roundMoney(listedOf.get(wallet.id) ?? 0, wallet.currency);
        return {
          currency: wallet.currency,
          held,
          listed,
          carriedOver: roundMoney(held - listed, wallet.currency),
        };
      }),
      rows: rows.map((row) => {
        // The bill's citizen, or on a shared unit bill the debtor who paid; the door is the shared unit's own.
        const person = row.payment.citizen ?? row.paidByCitizen;
        const unit = row.payment.unit ?? person?.unitOccupancies[0]?.unit;
        return {
          id: row.id,
          receiptNumber: row.receiptNumber,
          occurredAt: row.occurredAt.toISOString(),
          paymentId: row.paymentId,
          citizenId: row.payment.citizenId ?? row.paidByCitizenId,
          citizenName: person ? [person.firstName, person.middleName, person.lastName].filter(Boolean).join(' ') : null,
          // The same formatter the receipt prints, not the stored copy.
          unitCode: unit ? formatUnitCode(unit.floor, unit.sequence) : null,
          buildingCode: unit?.building.code ?? null,
          amount: row.amount.toNumber(),
          currency: row.currency,
          paymentTitle: row.payment.title,
        };
      }),
    };
  }

  private view(row: TransferRow): TransferView {
    const name = (person: { firstName: string; lastName: string } | null): string | null =>
      person ? `${person.firstName} ${person.lastName}` : null;

    return {
      id: row.id,
      transferNumber: row.transferNumber,
      status: row.voidedAt ? 'VOID' : 'RECORDED',
      kind: transferKindOf(row.from, row.to),
      from: row.from,
      to: row.to,
      amount: row.amount.toNumber(),
      receivedAmount: row.receivedAmount.toNumber(),
      fee:
        row.feeAmount && row.feeVoucher
          ? { amount: row.feeAmount.toNumber(), voucherId: row.feeVoucher.id, voucherNumber: row.feeVoucher.voucherNumber }
          : null,
      exchangeRate: row.exchangeRate?.toNumber() ?? null,
      officialExchangeRate: row.officialExchangeRate?.toNumber() ?? null,
      adjustmentReason: row.adjustmentReason,
      moneyChangerName: row.moneyChangerName,
      backdateReason: row.backdateReason,
      description: row.description,
      occurredAt: row.occurredAt.toISOString(),
      recordedByName: name(row.recordedBy),
      review: row.requiresReview
        ? { reviewedAt: row.reviewedAt?.toISOString() ?? null, reviewedByName: name(row.reviewedBy), note: row.reviewNote }
        : null,
      voidedAt: row.voidedAt?.toISOString() ?? null,
      voidedByName: name(row.voidedBy),
      voidReason: row.voidReason,
    };
  }
}
