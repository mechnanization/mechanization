'use client';

import { useTranslations } from 'next-intl';
import { billOwesNothing } from '@mechanization/shared-schemas';
import { useCallback, useState } from 'react';
import { useParams } from 'next/navigation';
import {
  Clock3,
  History,
  Wallet,
} from 'lucide-react';
import type { PriorHolderDebt } from '@mechanization/shared-schemas';
import { priorDebtPayHref } from '@/lib/third-party-payer';
import { PriorHolderDebtList } from '@/components/prior-holder-debts';
import { CitizenCreditsSection } from '@/components/admin/fees/credits/citizen-credits-section';
import type {
  CitizenFeeTotals,
  CitizenProfile,
  CitizenProfilePayment,
} from '@/lib/api-client';
import { CollapsibleSection } from '@/components/ui/collapsible-section';
import { BillsPanel, BILLS_PAGE_SIZE } from '@/components/admin/citizen-file/bills-panel';
import { StatItem, StatStrip } from '@/components/ui/stat-strip';
import { Money } from '@/components/ui/money';
import { PaymentReceipt } from '@/components/admin/payment-receipt';
import { EmptyState } from '@/components/ui/states';
import { cn } from '@/lib/utils';
import { param, useUrlState } from '@/lib/use-url-state';
import { type BulkSelection } from '@/lib/use-bulk-selection';

/**
 * The open bill page, in the URL as `?feesPage=` (1-based) so a reload — or
 * coming back from settling a bill on its own page — lands on the same bills.
 * Its own key: `page` would collide with whatever list linked here.
 */
const FEES_URL = { feesPage: param.page() };

/**
 * The citizen's ledger — totals, then every invoice, each settleable on its own.
 *
 * "Clear them one by one" is the point of the list below. A citizen three
 * periods behind owes three separate debts, and a clerk taking cash for one of
 * them must not be forced to settle all three or none: every row carries its
 * own «تسجيل دفعة» and its own receipt. Bulk-only settlement is exactly what
 * made arrears impossible to work down gradually.
 *
 * So «تسديد الفواتير المحددة» is added beside those, never in their place: for
 * the finance roles a box on each settleable bill, and «تحديد الكل» over the
 * page, tick the bills the citizen is paying today; the bar and the dialog that
 * settle them live at the page's root (`selection`). A bill left unticked stays
 * owed, and settleable on its own as before.
 */
export function FeesPanel({
  citizen,
  payments,
  fees,
  canManage,
  canTakeCash,
  selection,
  municipalityName,
  governorate,
  councilDecisionRef,
  district,
  contactPhone,
  officeWhatsapp,
  locale = 'ar',
}: {
  citizen: CitizenProfile;
  payments: CitizenProfilePayment[];
  fees: CitizenFeeTotals;
  canManage: boolean;
  /** Whether a bill's own button opens the cash page (`CASH_COUNTER_ROLES`) or, for a collector, the counter settle page. */
  canTakeCash: boolean;
  /** The bills ticked for «تسديد الفواتير المحددة», or null for a role that may not settle several at once. */
  selection: BulkSelection | null;
  municipalityName: string;
  governorate?: string | null;
  councilDecisionRef?: string | null;
  district?: string | null;
  contactPhone?: string | null;
  officeWhatsapp?: string | null;
  locale?: string;
}) {
  const { tenant, adminPath } = useParams<{ tenant: string; adminPath: string }>();
  /**
   * The bill's own page, payments/[paymentId]: «تسجيل دفعة نقدية» — ليرة, dollars,
   * the rate — while it is owed, and under it «وصولات الفاتورة», every receipt
   * on the bill with «عكس الوصل» for the manager. A bill paid in full has no
   * cash to take, so its row links there by the receipts' name instead.
   *
   * That page always takes cash into the safe, which the server refuses a
   * collector (D13), so a collector's button opens the counter settle page
   * instead: his own collection, or a Whish transfer.
   */
  const t = useTranslations('citizenFile');
  const settleHref = (paymentId: string) =>
    canTakeCash
      ? `/${tenant}/${locale}/${adminPath}/citizens/${encodeURIComponent(citizen.id)}/payments/${encodeURIComponent(paymentId)}`
      : `/${tenant}/${locale}/${adminPath}/fees/payments/${encodeURIComponent(paymentId)}/settle`;
  const tPrior = useTranslations('priorHolderDebts');
  const priorDebts = citizen.priorHolderDebts ?? [];
  // A previous holder's bill stays theirs: it opens on their file's cash page, or the counter settle page for a collector, with
  // this file's citizen named as the payer (D15), so the payment is recorded as his, on their debt.
  const priorBillHref = (debt: PriorHolderDebt) =>
    priorDebtPayHref({ base: `/${tenant}/${locale}/${adminPath}`, debt, ownerId: citizen.id, canTakeCash });
  const [receipt, setReceipt] = useState<{
    payment: CitizenProfilePayment;
    received: number;
  } | null>(null);

  // A cancelled bill, or one written off («شطب»), owes nothing.
  const outstanding = payments.filter(
    (payment) => payment.paymentStatus !== 'PAID' && !billOwesNothing(payment.paymentStatus),
  );
  const [{ feesPage: page }, setFeesUrl] = useUrlState(FEES_URL);
  const setPage = useCallback((next: number) => setFeesUrl({ feesPage: next }), [setFeesUrl]);
  // Back inside the list when a reload (or a stale link) leaves fewer pages than the one open.
  const lastPage = Math.max(0, Math.ceil(payments.length / BILLS_PAGE_SIZE) - 1);
  const shownPage = Math.min(page, lastPage);

  return (
    <>
      <CollapsibleSection
        id="fees"
        /*
          Open on arrival. With «العقارات» moved to its own page, the bills are
          what this file is opened for at the counter — «شو عليّي؟» — and a
          fold in front of them was one tap between the question and the answer.
        */
        defaultOpen
        title={t('fees.title')}
        icon={Wallet}
        summary={
          fees.outstandingTotal > 0 ? (
            <span
              className={cn(
                'font-semibold',
                fees.overdueTotal > 0 ? 'text-destructive' : undefined,
              )}
            >
              <Money amount={fees.outstandingTotal} /> {t('fees.due')}
            </span>
          ) : (
            <span className="text-success">
              {t('fees.noBalanceDue')}
            </span>
          )
        }
      >
        <div className="space-y-6">
          <StatStrip>
            <StatItem value={<Money amount={fees.feesTotal} />} label={t('fees.totalBilled')} />
            <StatItem
              value={<Money amount={fees.paidTotal} />}
              label={t('fees.paid')}
              className={fees.paidTotal > 0 ? 'text-success' : undefined}
            />
            <StatItem value={<Money amount={fees.outstandingTotal} />} label={t('fees.unpaid')} />
            <StatItem
              value={<Money amount={fees.overdueTotal} />}
              label={t('fees.overdue', { count: fees.overdueCount })}
              className={fees.overdueTotal > 0 ? 'text-destructive' : undefined}
            />
          </StatStrip>

          {fees.pendingReviewCount > 0 ? (
            <p className="flex items-center gap-2 rounded-lg border border-info/30 bg-info/5 p-3 text-sm">
              <Clock3 className="size-4 shrink-0 text-info" aria-hidden />
              {t('fees.pendingReview', { count: fees.pendingReviewCount })}
            </p>
          ) : null}

          {payments.length === 0 ? (
            <EmptyState
              compact
              icon={Wallet}
              title={t('fees.emptyTitle')}
              description={
                t('fees.emptyHint')
              }
            />
          ) : (
            <BillsPanel
              citizen={citizen}
              payments={payments}
              page={shownPage}
              onPageChange={setPage}
              canManage={canManage}
              canTakeCash={canTakeCash}
              selection={selection}
              settleHref={settleHref}
              onReceipt={(payment) => setReceipt({ payment, received: payment.paidAmount })}
              locale={locale}
            />
          )}

          {outstanding.length > 1 ? (
            <p className="text-xs text-muted-foreground">
              {t('fees.unpaidClaims', { count: outstanding.length })}
            </p>
          ) : null}

          {/*
            «ديون على الوحدة من مالك سابق» (D15, BF-14): charges on this citizen's flats owed
            by an earlier holder. Not in the totals above, which are this citizen's own; named,
            and each opens its bill on its debtor's file, for a money role.
          */}
          {priorDebts.length > 0 ? (
            <section aria-labelledby="prior-holder-debts" className="space-y-2 border-t pt-4">
              <h3 id="prior-holder-debts" className="flex items-center gap-2 text-sm font-semibold">
                <History className="size-4 text-muted-foreground" aria-hidden />
                {tPrior('title')}
              </h3>
              <p className="text-xs text-muted-foreground">{tPrior('staffHint')}</p>
              <PriorHolderDebtList debts={priorDebts} billHref={canManage ? priorBillHref : undefined} />
            </section>
          ) : null}

          {/* «رصيد دائن» (0131, BF-74): what the municipality holds for this person, beside their bills, never netted off them. */}
          <CitizenCreditsSection tenant={tenant} base={`/${tenant}/${locale}/${adminPath}`} locale={locale} citizenId={citizen.id} />
        </div>
      </CollapsibleSection>

      <PaymentReceipt
        open={receipt !== null}
        onOpenChange={(next) => {
          if (!next) setReceipt(null);
        }}
        tenant={tenant}
        // The receipt opens here only for the money roles (`canManage`), each of them a working role.
        canSend={canManage}
        citizen={citizen}
        payment={receipt?.payment ?? null}
        receivedAmount={receipt?.received}
        municipalityName={municipalityName}
        governorate={governorate}
        councilDecisionRef={councilDecisionRef}
        district={district}
        contactPhone={contactPhone}
        officeWhatsapp={officeWhatsapp}
      />
    </>
  );
}
