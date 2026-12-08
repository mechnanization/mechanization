'use client';

import { use, useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { FileWarning } from 'lucide-react';
import {
  ApiRequestError,
  billFigureKey,
  getCorrectionAffectedBills,
  logApiError,
  reviewBillBasis,
  type CorrectionAffectedBill,
} from '@/lib/api-client';
import { useRoleGate } from '@/components/admin/use-role-gate';
import { CHARGE_LOWER_ROLES, PAYMENT_REVIEW_READ_ROLES } from '@mechanization/shared-schemas';
import { FEE_ADMIN_ROLES, hasRole } from '@/lib/staff-roles';
import { useStaffQuery } from '@/lib/use-staff-query';
import { usePagerLabels } from '@/lib/use-pager-labels';
import { param, useUrlState } from '@/lib/use-url-state';
import { readView } from '@/lib/read-view';
import { formatLbp, formatMoney } from '@/lib/currency';
import { useQueryClient } from '@tanstack/react-query';
import { LowerChargeDialog } from '@/components/admin/fees/credits/lower-charge-dialog';
import { BillReviewDialog, CorrectionBillCard } from '@/components/admin/correction-bills';
import { RefreshFailedAlert } from '@/components/admin/refresh-failed-alert';
import { Alert } from '@/components/ui/alert';
import { PageHeader } from '@/components/ui/page-header';
import { Pager } from '@/components/ui/pager';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { useToast } from '@/components/ui/toast';
import { navLabel } from '@/components/admin/nav';

const PAGE_SIZE = 20;

const SHOW_VALUES = ['open', 'all'] as const;
type Show = (typeof SHOW_VALUES)[number];

/**
 * Which bills and which page, in the query string so a reload keeps the
 * accountant's place. The review dialog is not: it records a decision, and a
 * reload or a shared link must never reopen a form that writes.
 */
const CORRECTIONS_URL_STATE = {
  status: param.oneOf(SHOW_VALUES, 'open'),
  page: param.page(),
};

/**
 * «فواتير تأثّرت بتصحيحات» — open bills whose basis a correction changed.
 *
 * A correction never changes a bill (the user's decision of 2026-09-27): the
 * bill stays what it was when raised, and it lands here for an accountant to
 * decide. Each card shows the bill's figure, what it would be today, the units
 * behind the difference, and what was recorded on the file since. Recording a
 * decision takes the bill off the list until another correction moves it.
 *
 * PAGE-11 (cleanup sprint, 2026-12-01): its words are `fees.corrections` (they were inline pairs, here and in
 * `correction-bills.tsx`); no «تحديث» over the read (item 2: a decision re-reads it, and so does a refocus); a
 * failed re-read keeps the cards with a notice (`readView`), where it used to swap them for an error.
 */
export default function CorrectionBillsPage({
  params,
}: {
  params: Promise<{ tenant: string; locale: string; adminPath: string }>;
}) {
  const { tenant, locale, adminPath } = use(params);
  const base = `/${tenant}/${locale}/${adminPath}`;
  const toast = useToast();
  const queryClient = useQueryClient();
  const t = useTranslations('fees.corrections');

  /*
    No sidebar row since NAV-07: a path under `/fees` opens to every role that reads the ledger,
    which is wider than `PAYMENT_REVIEW_READ_ROLES`. The page turns the others away itself, and a
    role it turns away gets no token, so nothing below reads for it.
  */
  const { token, role: gateRole } = useRoleGate(tenant, base, PAYMENT_REVIEW_READ_ROLES, {
    to: `${base}/fees`,
    reason: 'feeCorrections',
  });
  const role = gateRole || undefined;
  const [{ status: show, page }, setUrlState] = useUrlState(CORRECTIONS_URL_STATE);
  const [reviewing, setReviewing] = useState<CorrectionAffectedBill | null>(null);
  const [saving, setSaving] = useState(false);
  // `saving` is React state, set asynchronously: a double-click can record the decision twice (SUBMIT-06).
  const savingRef = useRef(false);
  const [reviewError, setReviewError] = useState<string | null>(null);
  /** The top of the list, brought back into view when the page changes. */
  const listTop = useRef<HTMLUListElement>(null);

  // AUDITOR reads the list; recording a decision is the accountant's.
  const canReview = hasRole(FEE_ADMIN_ROLES, role);
  /** «تخفيض البند» (0131, BF-74): the manager's, as the route (`CHARGE_LOWER_ROLES`). */
  const canLower = hasRole(CHARGE_LOWER_ROLES, role);
  const [lowering, setLowering] = useState<CorrectionAffectedBill | null>(null);
  const tCredit = useTranslations('credits.lower');

  const pagerLabels = usePagerLabels();
  const listQuery = useStaffQuery({
    queryKey: ['correction-affected-bills', tenant, show, page],
    queryFn: (accessToken, signal) =>
      getCorrectionAffectedBills(
        tenant,
        accessToken,
        { includeReviewed: show === 'all', limit: PAGE_SIZE, offset: page * PAGE_SIZE },
        signal,
      ),
    tenant,
    base,
    token,
    errorMessage: t('loadFailed'),
    keepPrevious: true,
  });
  const view = readView(listQuery.data, listQuery.error);
  const data = listQuery.data;
  const pages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;

  /*
    A page past the end — a reloaded `?page=` after decisions emptied it, or a
    hand-edited one — goes to the last page rather than showing the empty
    state, which would say no bill is waiting.
  */
  useEffect(() => {
    if (data && page > 0 && page >= pages) setUrlState({ page: pages - 1 });
  }, [data, page, pages, setUrlState]);

  const saveReview = async (note: string) => {
    if (!reviewing || !token || savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    setReviewError(null);
    try {
      await reviewBillBasis(tenant, token, reviewing.paymentId, { note, figure: billFigureKey(reviewing.now) });
      toast.success(t('saved'));
      setReviewing(null);
      listQuery.refetch();
    } catch (caught) {
      logApiError(caught);
      if (caught instanceof ApiRequestError) {
        const code = (caught.payload.details as { code?: string } | undefined)?.code;
        if (code === 'FIGURE_CHANGED' || code === 'NOT_OPEN') {
          toast.error(caught.message);
          setReviewing(null);
          listQuery.refetch();
          return;
        }
        setReviewError(caught.message);
        return;
      }
      setReviewError(t('saveFailed'));
    } finally {
      setSaving(false);
      savingRef.current = false;
    }
  };

  /** «3 فاتورة · 300,000 ل.ل زيادة عمّا يبرّره السجل · …»: what the list holds, by what it would change. */
  const summary = data
    ? [
        t('count', { count: data.total }),
        ...(data.totals.billedTooMuch > 0 ? [t('tooMuch', { amount: formatLbp(data.totals.billedTooMuch, locale) })] : []),
        ...(data.totals.billedTooLittle > 0 ? [t('tooLittle', { amount: formatLbp(data.totals.billedTooLittle, locale) })] : []),
        ...(data.totals.unassessable > 0 ? [t('unassessable', { count: data.totals.unassessable })] : []),
      ].join(' · ')
    : '';

  return (
    <div className="w-full space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <PageHeader icon={FileWarning} title={navLabel('feeCorrections', locale)} />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <SegmentedControl
          aria-label={t('filterLabel')}
          fullWidth={false}
          value={show}
          onChange={(value) => setUrlState({ status: value as Show }, { clear: ['page'] })}
          options={[
            { value: 'open', label: t('showOpen') },
            { value: 'all', label: t('showAll') },
          ]}
        />
        {data && data.total > 0 ? <p className="text-sm text-muted-foreground">{summary}</p> : null}
      </div>

      {/* Bills of a notice this build cannot read (BF-73): left off the list, so say how many. */}
      {data && data.totals.scopeUnreadable > 0 ? (
        <Alert variant="warning">{t('scopeUnreadable', { count: data.totals.scopeUnreadable })}</Alert>
      ) : null}

      {view.state === 'ready' && view.refreshFailed ? (
        <RefreshFailedAlert message={view.refreshFailed} onRetry={() => listQuery.refetch()} />
      ) : null}

      {view.state === 'loading' ? (
        <LoadingState label={t('loading')} />
      ) : view.state === 'failed' ? (
        <ErrorState description={view.error} offline={listQuery.offline} onRetry={() => listQuery.refetch()} />
      ) : view.data.items.length === 0 ? (
        <EmptyState icon={FileWarning} title={show === 'open' ? t('emptyOpen') : t('emptyAll')} description={t('emptyBody')} />
      ) : (
        <>
          <ul ref={listTop} className="space-y-3">
            {view.data.items.map((bill) => (
              <CorrectionBillCard
                key={bill.paymentId}
                bill={bill}
                locale={locale}
                base={base}
                canReview={canReview}
                onLower={canLower ? setLowering : undefined}
                onReview={(target) => {
                  setReviewError(null);
                  setReviewing(target);
                }}
              />
            ))}
          </ul>
          <Pager
            page={page}
            pageSize={PAGE_SIZE}
            total={view.data.total}
            // A step off the live URL, not the render's value, which can trail a
            // quick second click by one write.
            onPageChange={(target) => setUrlState((current) => ({ page: current.page + (target - page) }))}
            labels={pagerLabels}
            disabled={listQuery.fetching}
            scrollTarget={listTop}
          />
        </>
      )}

      {lowering ? (
        <LowerChargeDialog
          key={lowering.paymentId}
          open
          onOpenChange={(next) => {
            if (!next) setLowering(null);
          }}
          tenant={tenant}
          base={base}
          token={token}
          locale={locale}
          billId={lowering.paymentId}
          onLowered={async (result) => {
            toast.success(
              result.credit
                ? tCredit('doneWithCredit', { amount: formatMoney(result.credit.amount, result.credit.currency, locale) })
                : tCredit('done'),
            );
            setLowering(null);
            void queryClient.invalidateQueries({ queryKey: ['citizen-credits', tenant] });
            void queryClient.invalidateQueries({ queryKey: ['fees', tenant] });
            void queryClient.invalidateQueries({ queryKey: ['citizen-profile', tenant] });
            listQuery.refetch();
          }}
        />
      ) : null}

      <BillReviewDialog
        key={reviewing?.paymentId ?? 'none'}
        bill={reviewing}
        open={reviewing !== null}
        saving={saving}
        error={reviewError}
        locale={locale}
        onCancel={() => setReviewing(null)}
        onConfirm={(note) => void saveReview(note)}
      />
    </div>
  );
}
