import { Body, Controller, Get, HttpCode, Logger, Param, Patch, Post, Query, Req, type RawBodyRequest } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SkipThrottle } from '@nestjs/throttler';
import type { Request } from 'express';
import {
  BILL_CANCEL_ROLES,
  BILL_WRITE_OFF_ROLES,
  BULK_SETTLE_ROLES,
  CITIZEN_SETTINGS_FIELDS,
  bulkSettlePaymentsSchema,
  cancelBillSchema,
  cancelNoticeSchema,
  type BulkSettlePayments,
  type ReverseTransaction,
  type ReviewPayment,
  FEE_ADMIN_ROLES,
  FEE_ISSUE_ROLES,
  FEE_NOTICES_PAGE_DEFAULT,
  FEE_NOTICES_PAGE_MAX,
  FEE_READ_ROLES,
  FEE_SETTLE_ROLES,
  CHARGE_LOWER_ROLES,
  CREDIT_REFUND_ROLES,
  lowerChargeSchema,
  type LowerChargeInput,
  applyCreditSchema,
  type ApplyCreditInput,
  refundCreditSchema,
  type RefundCreditInput,
  PAYMENT_REVERSE_ROLES,
  PAYMENT_REVIEW_MARK_ROLES,
  PAYMENT_REVIEW_READ_ROLES,
  billBasisReviewSchema,
  chargeCitizenSchema,
  createFeeNoticeSchema,
  declarePaymentSchema,
  feeNoticePreviewSchema,
  feePreviewLeftOutQuerySchema,
  feePreviewPayerChargesSchema,
  feePreviewPayersExportSchema,
  feePreviewPayersQuerySchema,
  noticeActiveSchema,
  PAYMENT_METHOD,
  PAYMENT_STATUS,
  parcelDuesQuerySchema,
  reverseTransactionSchema,
  reviewPaymentSchema,
  settlePaymentSchema,
  systemSettingsSchema,
  writeOffBillSchema,
  type WriteOffBillInput,
  type BillBasisReview,
  type CancelBill,
  type CitizenSettingsField,
  type CancelNotice,
  type ChargeCitizen,
  type CreateFeeNotice,
  type DeclarePayment,
  municipalToday,
  type FeeCitizenUnit,
  type FeeNoticePreviewInput,
  type FeeNoticePreviewResult,
  type FeePreviewChargeRow,
  type FeePreviewLeftOutPage,
  type FeePreviewLeftOutQuery,
  type FeePreviewPayerChargesInput,
  type FeePreviewPayersExport,
  type FeePreviewPayersExportQuery,
  type FeePreviewPayersPage,
  type FeePreviewPayersQuery,
  type ParcelDuesQuery,
  type SettlePayment,
  type SystemSettingsInput,
} from '@mechanization/shared-schemas';
import { FeesService } from '../../application/features/fees/fees.service';
import { CorrectionBillsService } from '../../application/features/fees/correction-bills.service';
import { ParcelDuesService } from '../../application/features/fees/parcel-dues.service';
import { PaymentSettlementService } from '../../application/features/fees/payment-settlement.service';
import { FeeNoticesService } from '../../application/features/fees/fee-notices.service';
import { RecurringBillingService } from '../../application/features/fees/recurring-billing.service';
import { BillLifecycleService } from '../../application/features/fees/bill-lifecycle.service';
import { WhishCheckoutService } from '../../application/features/fees/whish-checkout.service';
import { CitizenCreditsService } from '../../application/features/fees/citizen-credits.service';
import { ZodValidationPipe } from '../../application/common/pipes/zod-validation.pipe';
import { CurrentTenant, CurrentUser } from '../decorators/current-user.decorator';
import { CurrentActor } from '../decorators/current-actor.decorator';
import { StaffActor } from '../../application/common/actor';
import { SelfService } from '../decorators/self-service.decorator';
import { Public } from '../decorators/public.decorator';
import { Roles } from '../decorators/roles.decorator';
import { APP_CONFIG } from '../../application/common/app.config';
import { ForbiddenError } from '../../application/common/exceptions';
import type { SessionClaims } from '../../application/features/identity/identity.service';
import { UuidPipe } from '../pipes/uuid.pipe';
import { optionalInt, optionalOneOf, queryLimit, queryOffset } from './query-params';
import { CoreFeature, Feature } from '../decorators/feature.decorator';

/**
 * Fees, invoices, and the settings the citizen portal quotes.
 *
 * Two audiences share this controller because they share the data, but not the
 * routes: everything under `/payments/mine` is scoped to the signed-in citizen
 * by their own token, and everything else is staff-gated. The split is by path
 * rather than by guard so it is visible in the route table.
 */
@Feature('fees')
@Controller('t/:tenantSlug/fees')
export class FeesController {
  private readonly logger = new Logger(FeesController.name);

  // `RecurringBillingJob` is deliberately not injected here. It is the
  // cross-tenant job, and this controller is mounted under `t/:tenantSlug`;
  // having it in reach is how `recurring/run` came to bill every municipality.
  constructor(
    private readonly fees: FeesService,
    private readonly correctionBills: CorrectionBillsService,
    private readonly parcelDues: ParcelDuesService,
    private readonly settlements: PaymentSettlementService,
    private readonly notices: FeeNoticesService,
    private readonly recurring: RecurringBillingService,
    private readonly billLifecycle: BillLifecycleService,
    private readonly whish: WhishCheckoutService,
    private readonly config: ConfigService,
    private readonly credits: CitizenCreditsService,
  ) {}

  // ───────────────────────────  Settings  ───────────────────────────

  /**
   * Readable by any signed-in user, including citizens: the portal has to
   * print the Whish number and the office hours on the payment instructions.
   * Nothing else lives on this record.
   */
  /**
   * @param includeLogo `'true'` to include the crest.
   *
   * Opt-in, not role-derived. Gating it on "is this staff" was the obvious
   * thing and the wrong one: the crest is a data URI in the hundreds of
   * kilobytes, and the fees screen, the payments screen and every citizen
   * profile also read this endpoint — for a phone number and some opening
   * hours. All three were downloading the logo on every load and using none of
   * it. Only the settings form asks for it now.
   */
  @SelfService("the municipality's payment instructions")
  @CoreFeature()
  @Get('settings')
  async getSettings(
    @CurrentUser() user: SessionClaims,
    @Query('includeLogo') includeLogo?: string,
  ) {
    // Still staff-only when asked for — a citizen cannot opt in.
    const settings = await this.fees.getSettings(includeLogo === 'true' && Boolean(user.role));
    if (user.role) return settings;
    /*
      A citizen reads how to pay, and only that: the fields a portal screen
      reads (`CITIZEN_SETTINGS_FIELDS`, task S13). Stripping a list instead let
      every new field through by default — the treasury's ceilings and exchange
      rule had to be named one by one, and the letterhead, the levels table and
      the numbering never were.
    */
    const record = settings as Record<string, unknown>;
    return Object.fromEntries(
      CITIZEN_SETTINGS_FIELDS.filter((field) => field in record).map((field) => [field, record[field]]),
    ) as Partial<Record<CitizenSettingsField, string | null>>;
  }

  @Roles(...FEE_ADMIN_ROLES)
  @CoreFeature()
  @Patch('settings')
  async updateSettings(
    @Body(new ZodValidationPipe(systemSettingsSchema)) body: SystemSettingsInput,
    @CurrentActor() actor: StaffActor,
  ) {
    return this.fees.updateSettings(body, actor);
  }

  // ──────────────────────────  Fee notices  ──────────────────────────

  /**
   * «إشعارات الرسوم», newest first. Paged since PAG-04: `limit`
   * (`FEE_NOTICES_PAGE_DEFAULT`, at most `FEE_NOTICES_PAGE_MAX`) and `offset`,
   * answered as `{ items, total }`.
   */
  @Roles(...FEE_READ_ROLES)
  @Get('notices')
  async listNotices(@Query('limit') limit?: string, @Query('offset') offset?: string) {
    return this.notices.listNotices({
      limit: queryLimit(limit, FEE_NOTICES_PAGE_DEFAULT, FEE_NOTICES_PAGE_MAX),
      offset: queryOffset(offset),
    });
  }

  /**
   * Issuing a fee bills every matching citizen at once, so it is limited to
   * the roles that own the municipality's billing — SUPER_ADMIN and
   * ACCOUNTANT. A COLLECTOR collects what is billed and bills nothing
   * (2026-10-12); an AUDITOR reads the books, it does not add to them.
   */
  @Roles(...FEE_ISSUE_ROLES)
  @Post('notices')
  async issue(
    @Body(new ZodValidationPipe(createFeeNoticeSchema)) body: CreateFeeNotice,
    @CurrentActor() actor: StaffActor,
  ) {
    return this.notices.issue(body, actor);
  }

  /**
   * «إلغاء الإشعار» (decisions D6 and D12): every bill of the periods named
   * that nothing has been paid on is cancelled, each one as «إلغاء الفاتورة»
   * would; the rest are reported with the reason, and the notice stops. The
   * manager alone, as for one bill (`BILL_CANCEL_ROLES`), with the same required
   * reason and the periods spelled out (`cancelNoticeSchema`).
   */
  @Roles(...BILL_CANCEL_ROLES)
  @Post('notices/:id/cancel')
  @HttpCode(200)
  async cancelNotice(
    @Param('id', new UuidPipe()) id: string,
    @Body(new ZodValidationPipe(cancelNoticeSchema)) body: CancelNotice,
    @CurrentActor() actor: StaffActor,
  ) {
    return this.notices.cancelNoticeBatch(
      id,
      { reason: body.reason, periodKeys: body.periodKeys },
      actor,
    );
  }

  /**
   * What «إلغاء الإشعار» would do, period by period, before the press (D12):
   * the bills, what would be cancelled and for how much, what would be left and
   * why. Counts and sums only, no names; the same roles as the cancel itself.
   */
  @Roles(...BILL_CANCEL_ROLES)
  @Get('notices/:id/periods')
  async noticePeriods(@Param('id', new UuidPipe()) id: string) {
    return { items: await this.notices.noticePeriods(id) };
  }

  /**
   * «معاينة قبل الإصدار»: what `POST notices` would bill for this notice,
   * written nowhere. The same roles as issuing, since it reads what an issue
   * reads, the names of the citizens it could not assess among it. A POST
   * because the notice is a body, not a query; 200 because nothing is created.
   */
  @Roles(...FEE_ISSUE_ROLES)
  @Post('notices/preview')
  @HttpCode(200)
  async previewNotice(
    @Body(new ZodValidationPipe(feeNoticePreviewSchema)) body: FeeNoticePreviewInput,
  ): Promise<FeeNoticePreviewResult> {
    return this.notices.previewNotice(body);
  }

  /**
   * The people the previewed notice would bill, a page of them and searchable by name (BF-33). The same roles as the
   * preview, and for the same reason: it names citizens. A POST because the notice is a body; nothing is created.
   * The names only, never a رقم مرجعي.
   */
  @Roles(...FEE_ISSUE_ROLES)
  @Post('notices/preview/payers')
  @HttpCode(200)
  async previewPayers(
    @Body(new ZodValidationPipe(feePreviewPayersQuerySchema)) body: FeePreviewPayersQuery,
  ): Promise<FeePreviewPayersPage> {
    return this.notices.previewPayers(body);
  }

  /**
   * Every person the previewed notice would bill, in one answer (BF-33a), for the review's CSV: a hundred-row page read the
   * preview again each time, 50 calls and about 85 s at 5,000 people. At most `FEE_PREVIEW_PAYERS_EXPORT_MAX`, else refused. The
   * same roles and the same row as the page: names only, never a رقم مرجعي. Declared before `:citizenId`, which would take it.
   */
  @Roles(...FEE_ISSUE_ROLES)
  @Post('notices/preview/payers/export')
  @HttpCode(200)
  async previewPayersExport(
    @Body(new ZodValidationPipe(feePreviewPayersExportSchema)) body: FeePreviewPayersExportQuery,
  ): Promise<FeePreviewPayersExport> {
    return this.notices.previewPayersExport(body);
  }

  /**
   * The units the previewed notice leaves out under one reason, a page of them and searchable by unit code or رقم العقار
   * (BF-33). Units, not people: it names no citizen. The same roles as the preview it belongs to.
   */
  @Roles(...FEE_ISSUE_ROLES)
  @Post('notices/preview/left-out')
  @HttpCode(200)
  async previewLeftOut(
    @Body(new ZodValidationPipe(feePreviewLeftOutQuerySchema)) body: FeePreviewLeftOutQuery,
  ): Promise<FeePreviewLeftOutPage> {
    return this.notices.previewLeftOut(body);
  }

  /** One of those people's charges, unit by unit (BF-33): who pays what for which unit, and why. */
  @Roles(...FEE_ISSUE_ROLES)
  @Post('notices/preview/payers/:citizenId')
  @HttpCode(200)
  async previewPayerCharges(
    @Param('citizenId', new UuidPipe()) citizenId: string,
    @Body(new ZodValidationPipe(feePreviewPayerChargesSchema)) body: FeePreviewPayerChargesInput,
  ): Promise<{ items: FeePreviewChargeRow[] }> {
    return { items: await this.notices.previewPayerCharges(body, citizenId) };
  }

  /**
   * The units one person holds, for choosing among them on a notice to him (BF-25, BF-32). The notice's own roles: it is his
   * file as billing reads it, and the same people may issue a fee to him. Read-only; names nobody.
   */
  @Roles(...FEE_ISSUE_ROLES)
  @Get('citizens/:citizenId/units')
  async citizenUnits(@Param('citizenId', new UuidPipe()) citizenId: string): Promise<{ items: FeeCitizenUnit[] }> {
    return { items: await this.fees.chargeableUnitsOf(citizenId, municipalToday()) };
  }

  @Roles(...FEE_READ_ROLES)
  @Get('summary')
  async summary() {
    return this.fees.summary();
  }

  /**
   * Stops or resumes the recurring biller for one notice — «إيقاف الإشعار»
   * on the notices page (decision D12). Nothing already billed is touched.
   */
  @Roles(...FEE_ADMIN_ROLES)
  @Patch('notices/:id/active')
  async setNoticeActive(
    @Param('id', new UuidPipe()) id: string,
    @Body(new ZodValidationPipe(noticeActiveSchema)) body: { isActive: boolean },
    @CurrentActor() actor: StaffActor,
  ) {
    return this.notices.setNoticeActive(id, body.isActive, actor);
  }

  /**
   * Runs the recurring biller now for **this municipality**, instead of waiting
   * for tonight's cron.
   *
   * Deliberately safe to press twice: the job is idempotent within a period,
   * so a clerk who clicks it again gets "0 new invoices" rather than a second
   * round of bills.
   *
   * This used to call `runForAllTenants`, on a route that is otherwise
   * tenant-scoped in every respect — the URL carries the municipality, the
   * guard resolves its schema, and every other endpoint on this controller
   * reads and writes only that one. An ACCOUNTANT in Albazourieh pressing it
   * issued invoices in Zahle and in every other municipality on the platform,
   * synchronously, with the audit rows there attributed to SYSTEM rather than
   * to them. Nothing in the UI said so; the button read «إصدار الفواتير». No
   * screen calls this route any more: the fees page lost that button in
   * `d346729`, and `runRecurringBilling` in `lib/api-client.ts` has no caller.
   *
   * The platform-wide run has not been removed, it just is not here: the
   * in-process schedule drives it (`RecurringBillingJob`), with no route and no
   * municipality in a URL to be misread. That is the right shape for a job that
   * crosses tenants, and a staff role is the wrong key for it.
   *
   * `tenants: 1` is kept in the response so the existing client keeps reading
   * it — and because "one" is now the honest answer.
   */
  @Roles(...FEE_ADMIN_ROLES)
  @Post('recurring/run')
  async runRecurring(@CurrentActor() actor: StaffActor) {
    // The staff member who called it is the actor on the run's audit rows; the cron's run has none.
    const result = await this.recurring.runRecurringBilling(new Date(), actor);
    return { tenants: 1, ...result };
  }

  // ──────────────────────  Staff payment ledger  ──────────────────────

  /**
   * Every invoice, filterable by status, method and by who owes it.
   *
   * `transactionsOnly` flips this from the fees ledger's question ("what is
   * owed") to سجل العمليات' question ("what has been paid"), which also
   * re-orders it by when the money moved. One endpoint rather than two because
   * it is the same rows and the same projection — only the WHERE and ORDER BY
   * differ, and a second route would have drifted from this one the first time
   * a field was added.
   */
  /**
   * What the two money screens' filters may offer — read off the ledger.
   *
   * Same roles as the ledger itself: an option the reader cannot then apply
   * is worse than no option.
   */
  @Roles(...FEE_READ_ROLES)
  @Get('filter-options')
  async filterOptions() {
    return this.fees.filterOptions();
  }

  @Roles(...FEE_READ_ROLES)
  @Get('payments')
  async listPayments(
    @Query('status') status?: string,
    @Query('search') search?: string,
    @Query('feeTitle') feeTitle?: string,
    /** Narrows the ledger to one citizen — the «عرض» drill-down. */
    @Query('citizenId', new UuidPipe({ optional: true })) citizenId?: string,
    @Query('method') method?: string,
    @Query('transactionsOnly') transactionsOnly?: string,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
    @CurrentUser() user?: SessionClaims,
  ) {
    // `{ items, total }` — the count is what lets the table say "صفحة 2 من 9"
    // rather than counting the rows it happens to be holding.
    return this.fees.listAllPayments(
      {
        status: optionalOneOf(status, PAYMENT_STATUS),
        search,
        feeTitle,
        citizenId,
        method: optionalOneOf(method, PAYMENT_METHOD),
        transactionsOnly: transactionsOnly === 'true',
        limit: optionalInt(limit),
        offset: optionalInt(offset),
      },
      user ? { role: user.role ?? '' } : undefined,
    );
  }

  /**
   * Raises a one-off charge against one citizen — the counterpart to issuing a
   * notice, for a debt that has no rule behind it.
   */
  @Roles(...FEE_ISSUE_ROLES)
  @Post('payments')
  async charge(
    @Body(new ZodValidationPipe(chargeCitizenSchema)) body: ChargeCitizen,
    @CurrentActor() actor: StaffActor,
  ) {
    return this.fees.chargeIndividual({
      ...body,
      actor,
    });
  }

  /**
   * «تسديد الفواتير المحددة» — several of one citizen's bills in one press,
   * all of them or none, with one consolidated receipt (docs/finance.md §3.7).
   *
   * `BULK_SETTLE_ROLES`, the finance roles only: narrower than the single
   * settle below, so a collector still settles the same bills one at a time.
   * Declared before the `payments/:id/...` routes, static path first.
   */
  @Roles(...BULK_SETTLE_ROLES)
  @Post('payments/bulk-settle')
  async bulkSettle(
    @Body(new ZodValidationPipe(bulkSettlePaymentsSchema)) body: BulkSettlePayments,
    @CurrentActor() actor: StaffActor,
  ) {
    return this.settlements.settle(body, actor);
  }

  /** A consolidated receipt, for a reprint. Readable by whoever reads the fee ledger. */
  @Roles(...FEE_READ_ROLES)
  @Get('settlements/:id')
  async settlement(@Param('id', new UuidPipe()) id: string) {
    return this.settlements.get(id);
  }

  /**
   * Records money taken at the counter — in full, or in part.
   *
   * An omitted `amount` settles the whole outstanding balance, which is both
   * the common case and the pre-partial-payment behaviour.
   *
   * `FEE_SETTLE_ROLES`: the collector settles here, though it raises no bill.
   */
  @Roles(...FEE_SETTLE_ROLES)
  @Patch('payments/:id/settle')
  async settle(
    @Param('id', new UuidPipe()) id: string,
    @Body(new ZodValidationPipe(settlePaymentSchema)) body: SettlePayment,
    @CurrentActor() actor: StaffActor,
  ) {
    return this.fees.settleInPerson({
      paymentId: id,
      amount: body.amount,
      method: body.method,
      whishTransactionRef: body.whishTransactionRef,
      collectedById: body.collectedById,
      paidByCitizenId: body.paidByCitizenId,
      note: body.note,
      tendered: body.tendered,
      paidOn: body.paidOn,
      adjustmentReason: body.adjustmentReason,
      clientRequestId: body.clientRequestId,
      expected: body.expected,
      actor,
    });
  }

  /**
   * The receipt history for one invoice.
   *
   * Registered before the `payments/:id/...` routes that follow it for the
   * same reason `payments/pending` is: Nest matches in registration order.
   *
   * This is what the ledger bought. Until it existed the only record of a
   * settlement was the invoice's running total, so a citizen asking for a copy
   * of March's receipt could be told the balance and nothing else.
   */
  @Roles(...FEE_READ_ROLES)
  @Get('payments/:id/transactions')
  async transactions(@Param('id', new UuidPipe()) id: string) {
    return { items: await this.billLifecycle.listTransactions(id) };
  }

  /**
   * «إلغاء الفاتورة» — the manager withdraws a bill nothing was paid on (finance
   * audit B3). Refused when money is on it or a citizen's claim waits on it; the
   * bill stays on the record, CANCELLED, with who, when and why.
   */
  @Roles(...BILL_CANCEL_ROLES)
  @Post('payments/:id/cancel')
  async cancelBill(
    @Param('id', new UuidPipe()) id: string,
    @Body(new ZodValidationPipe(cancelBillSchema)) body: CancelBill,
    @CurrentActor() actor: StaffActor,
  ) {
    return this.billLifecycle.cancelBill(id, body.reason, actor);
  }

  /**
   * «شطب» — what is left on a bill is written off on a council decision (0107,
   * docs/old-debts-plan.md decision 10): the manager's alone. The amount is not
   * sent; it is what is left when the server looks. No money moves.
   */
  @Roles(...BILL_WRITE_OFF_ROLES)
  @Post('payments/:id/write-off')
  async writeOffBill(
    @Param('id', new UuidPipe()) id: string,
    @Body(new ZodValidationPipe(writeOffBillSchema)) body: WriteOffBillInput,
    @CurrentActor() actor: StaffActor,
  ) {
    return this.billLifecycle.writeOffBill(id, body, actor);
  }

  /**
   * «شطب» of one charge (BF-13): one unit forgiven on a bill that charges
   * several, on the same council decision a bill's «شطب» takes, by the same
   * roles. The amount is not sent: it is what is left of the charge when the
   * server looks. Answers the bill as it now stands.
   */
  @Roles(...BILL_WRITE_OFF_ROLES)
  @Post('charges/:chargeId/write-off')
  async writeOffCharge(
    @Param('chargeId', new UuidPipe()) chargeId: string,
    @Body(new ZodValidationPipe(writeOffBillSchema)) body: WriteOffBillInput,
    @CurrentActor() actor: StaffActor,
  ) {
    return this.billLifecycle.writeOffCharge(chargeId, body, actor);
  }

  // ─────────────────────  Credits on a file (0131, BF-74)  ─────────────────────

  /**
   * «تخفيض البند»: a charge lowered (a correction, an accepted appeal). What it
   * had been paid above its new amount moves off the bill into a credit on the
   * person's file; no money moves. The manager's alone.
   */
  @Roles(...CHARGE_LOWER_ROLES)
  @Post('charges/:chargeId/lower')
  async lowerCharge(
    @Param('chargeId', new UuidPipe()) chargeId: string,
    @Body(new ZodValidationPipe(lowerChargeSchema)) body: LowerChargeInput,
    @CurrentActor() actor: StaffActor,
  ) {
    return this.credits.lowerCharge(chargeId, body, actor);
  }

  /** «استعمال الرصيد الدائن»: the bill's own citizen's credits pay its open charges. No receipt; no money moves. */
  @Roles(...FEE_SETTLE_ROLES)
  @Post('payments/:id/apply-credit')
  async applyCredit(
    @Param('id', new UuidPipe()) id: string,
    @Body(new ZodValidationPipe(applyCreditSchema)) body: ApplyCreditInput,
    @CurrentActor() actor: StaffActor,
  ) {
    return this.credits.apply(id, body, actor);
  }

  /** «صرف رصيد دائن»: the manager's «PV-» voucher pays part of a credit out in cash. Moves treasury money. */
  @Roles(...CREDIT_REFUND_ROLES)
  @Post('credits/:creditId/refund')
  async refundCredit(
    @Param('creditId', new UuidPipe()) creditId: string,
    @Body(new ZodValidationPipe(refundCreditSchema)) body: RefundCreditInput,
    @CurrentActor() actor: StaffActor,
  ) {
    return this.credits.refund(creditId, body, actor);
  }

  /** A person's credits with what became of each, and the open balance per currency: whoever reads their bills. */
  @Roles(...FEE_READ_ROLES)
  @Get('citizens/:citizenId/credits')
  async citizenCredits(@Param('citizenId', new UuidPipe()) citizenId: string) {
    const [credits, balance] = await Promise.all([this.credits.list(citizenId, 'STAFF'), this.credits.balance(citizenId)]);
    return { credits, balance };
  }

  /**
   * Reverses one recorded movement.
   *
   * SUPER_ADMIN only, and deliberately not a delete: it appends an opposing
   * entry, so the original stays on the record with the correction beside it.
   * The ledger refuses updates and deletes at the database, so there is no
   * other shape this could take.
   */
  @Roles(...PAYMENT_REVERSE_ROLES)
  @Post('transactions/:transactionId/reverse')
  async reverseTransaction(
    @Param('transactionId', new UuidPipe()) transactionId: string,
    @Body(new ZodValidationPipe(reverseTransactionSchema)) body: ReverseTransaction,
    @CurrentActor() actor: StaffActor,
  ) {
    return this.billLifecycle.reverseTransaction({
      transactionId,
      note: body.note,
      actor,
    });
  }

  // ────────────────────  Staff verification queue  ────────────────────

  @Roles(...PAYMENT_REVIEW_READ_ROLES)
  @Get('payments/pending')
  async pending(@Query('unseenOnly') unseenOnly?: string) {
    return { items: await this.fees.listPendingReview(unseenOnly === 'true') };
  }

  /** Marks a pending payment notification as seen. */
  @Roles(...PAYMENT_REVIEW_MARK_ROLES)
  @Patch('payments/:id/seen')
  async markAsSeen(@Param('id', new UuidPipe()) id: string) {
    return this.fees.markAsSeen(id);
  }

  /** Marks all pending payment notifications as seen. */
  @Roles(...PAYMENT_REVIEW_MARK_ROLES)
  @Post('payments/pending/mark-all-seen')
  async markAllAsSeen() {
    return this.fees.markAllPendingAsSeen();
  }

  /** Confirming money arrived is a financial act — SUPER_ADMIN and ACCOUNTANT. */
  @Roles(...FEE_ADMIN_ROLES)
  @Patch('payments/:id/review')
  async review(
    @Param('id', new UuidPipe()) id: string,
    @Body(new ZodValidationPipe(reviewPaymentSchema))
    body: ReviewPayment,
    @CurrentActor() actor: StaffActor,
  ) {
    return this.fees.review({
      paymentId: id,
      confirmed: body.confirmed,
      note: body.note,
      actor,
    });
  }

  /**
   * «فواتير تأثّرت بتصحيحات» — open bills whose basis a correction changed,
   * with today's figure and what was recorded since. Read-only for AUDITOR.
   */
  @Roles(...PAYMENT_REVIEW_READ_ROLES)
  @Get('correction-affected')
  async correctionAffected(
    @Query('includeReviewed') includeReviewed?: string,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
  ) {
    return this.correctionBills.list({
      includeReviewed: includeReviewed === 'true',
      limit: queryLimit(limit, APP_CONFIG.pagination.correctionBills.default, APP_CONFIG.pagination.correctionBills.max),
      offset: queryOffset(offset),
    });
  }

  /**
   * «ما المستحق على العقار» — open bills with a line on one رقم العقار, and
   * the part of each that is the parcel's; asked before a براءة ذمّة. Read-only:
   * every role that reads the ledger may ask it.
   */
  @Roles(...FEE_READ_ROLES)
  @Get('parcel-dues')
  async parcelDuesOf(@Query(new ZodValidationPipe(parcelDuesQuerySchema)) query: ParcelDuesQuery) {
    return this.parcelDues.dues(query.propertyNumber);
  }

  /** Recording what was decided about one of them. The bill itself is never changed. */
  @Roles(...FEE_ADMIN_ROLES)
  @Post('payments/:id/basis-review')
  async reviewBasis(
    @Param('id', new UuidPipe()) id: string,
    @Body(new ZodValidationPipe(billBasisReviewSchema)) body: BillBasisReview,
    @CurrentUser() user: SessionClaims,

    @CurrentActor() actor: StaffActor,
  ) {
    return this.correctionBills.review(id, body, actor);
  }

  // ─────────────────────────  Citizen portal  ─────────────────────────

  /**
   * The signed-in citizen's own bills.
   *
   * Scoped by `user.sub`, and refused outright for a staff token: a clerk
   * asking for "my payments" is a bug, and answering it with an empty list
   * would hide that rather than surface it.
   */
  /**
   * «رصيدي الدائن» (BF-74): the signed-in citizen's own credits and their open
   * balance, without the staff member who lowered the charge. Refuses a staff
   * token, as `payments/mine` does.
   */
  @SelfService("a citizen's own credits; refuses staff")
  @Get('credits/mine')
  async myCredits(@CurrentUser() user: SessionClaims) {
    if (user.kind !== 'CITIZEN') {
      throw new ForbiddenError({
        code: 'CITIZENS_ONLY',
        message: 'This is available to citizens only.',
      });
    }
    const [credits, balance] = await Promise.all([this.credits.list(user.sub, 'CITIZEN'), this.credits.balance(user.sub)]);
    return { credits, balance };
  }

  @SelfService("a citizen's own bills; refuses staff")
  @Get('payments/mine')
  async mine(@CurrentUser() user: SessionClaims) {
    if (user.kind !== 'CITIZEN') {
      throw new ForbiddenError({
        code: 'CITIZENS_ONLY',
        message: 'This is available to citizens only.',
      });
    }
    return { items: await this.fees.listForCitizen(user.sub) };
  }

  /**
   * One invoice, for a page loaded directly by id rather than a row already in
   * a fetched list — تسجيل دفعة opens as its own page rather than a dialog, so
   * a refresh, a bookmark, or a link from a receipt has to be able to load it
   * from nothing but this id.
   *
   * Registered after every literal `payments/...` GET route above
   * (`payments/pending`, `payments/mine`) rather than beside `payments/:id/settle`
   * where it reads more naturally — Nest matches routes in registration order,
   * and a `:id` segment ahead of them would swallow `pending` and `mine` as if
   * they were ids, which is exactly the kind of routing bug a test suite run
   * against real HTTP requests catches and a unit test calling the method
   * directly never would.
   */
  @Roles(...FEE_READ_ROLES)
  @Get('payments/:id')
  async getPayment(@Param('id', new UuidPipe()) id: string) {
    return this.fees.getPaymentById(id);
  }

  /**
   * Opens a Whish checkout for one of the signed-in citizen's own bills.
   *
   * The callback and return URLs are built here from configuration rather than
   * taken from the request: a client-supplied `returnUrl` is an open redirect,
   * and a client-supplied `callbackUrl` would let anyone point the provider's
   * confirmation at a server they control.
   */
  @SelfService('a citizen paying their own bill; refuses staff')
  @Post('payments/mine/:id/whish/checkout')
  async whishCheckout(
    @CurrentTenant('slug') tenantSlug: string,
    @Param('id', new UuidPipe()) id: string,
    @CurrentUser() user: SessionClaims,
  ) {
    if (user.kind !== 'CITIZEN') {
      throw new ForbiddenError({
        code: 'CITIZENS_ONLY',
        message: 'This is available to citizens only.',
      });
    }

    // From configuration, never the request (`envSchema`, `PUBLIC_API_URL`).
    const apiBase = this.config.getOrThrow<string>('PUBLIC_API_URL');
    const portalBase = this.config.getOrThrow<string>('PUBLIC_PORTAL_URL');

    return this.whish.startWhishCheckout({
      paymentId: id,
      citizenId: user.sub,
      callbackUrl: `${apiBase}/t/${tenantSlug}/fees/whish/callback`,
      returnUrl: `${portalBase}/${tenantSlug}/ar/my-file?whish=done`,
    });
  }

  /**
   * Whish's server-to-server confirmation.
   *
   * `@Public()` because the provider holds no session — the signature over the
   * raw body is the authentication, and `parseCallback` returns nothing at all
   * unless it verifies. Answers 200 whenever the outcome is decided — banked, set
   * aside as MISMATCHED, ignored, or a payload that was never genuine — since a
   * provider that gets an error retries. Two causes are not caught, on purpose: a
   * database failure, and a bill whose currency has no Whish wallet after go-live
   * (`TREASURY_ACCOUNT_MISSING`). The money can still be banked once either is
   * fixed, so the provider's retry is the right answer to both.
   *
   * Not throttled (SEC-07): every callback comes from the provider's few
   * addresses, and one turned away at a busy minute is money Whish took and the
   * bill does not show until a retry lands. The signature is checked over the
   * bytes before anything is read, so a forgery costs one HMAC.
   */
  @Public()
  @SkipThrottle()
  @Post('whish/callback')
  async whishCallback(@Req() request: RawBodyRequest<Request>) {
    const raw = request.rawBody?.toString('utf8') ?? '';
    const signature = request.header('x-whish-signature');

    const callback = this.whish.parseWhishCallback({ rawBody: raw, signature });
    if (!callback) {
      this.logger.warn('Rejected an unverified Whish callback');
      return { received: true };
    }

    await this.whish.settleFromWhishCallback(callback);
    return { received: true };
  }

  /** The citizen declaring they have paid — moves to PENDING_REVIEW only. */
  @SelfService('a citizen declaring their own payment; refuses staff')
  @Post('payments/mine/:id/declare')
  async declare(
    @Param('id', new UuidPipe()) id: string,
    @Body(new ZodValidationPipe(declarePaymentSchema)) body: DeclarePayment,
    @CurrentUser() user: SessionClaims,
  ) {
    if (user.kind !== 'CITIZEN') {
      throw new ForbiddenError({
        code: 'CITIZENS_ONLY',
        message: 'This is available to citizens only.',
      });
    }
    return this.fees.declare({
      paymentId: id,
      citizenId: user.sub,
      method: body.method,
      whishTransactionRef: body.whishTransactionRef,
    });
  }
}
