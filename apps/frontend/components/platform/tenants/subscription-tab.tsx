'use client';

import { useCallback, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { Plus } from 'lucide-react';
import { getLabels, municipalToday, type SubscriptionBalanceView, type SubscriptionLedgerEntryView, type SubscriptionStatementView } from '@mechanization/shared-schemas';
import { SubscriptionAmount } from '@/components/platform/subscription-amount';
import { PaymentDialog } from '@/components/platform/tenants/payment-dialog';
import { PlanDialog } from '@/components/platform/tenants/plan-dialog';
import { ReversePaymentDialog } from '@/components/platform/tenants/reverse-payment-dialog';
import { useLedgerColumns, usePlanColumns } from '@/components/platform/tenants/use-subscription-columns';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { DataTable } from '@/components/ui/data-table';
import { ErrorState, LoadingState } from '@/components/ui/states';
import { SummaryList, SummaryRow } from '@/components/ui/summary-list';
import { formatDay } from '@/lib/dates';
import { getPlatformSubscription } from '@/lib/platform-api';
import { planInForce } from '@/lib/platform-subscription';
import { useTableLabels } from '@/lib/use-table-labels';
import { usePlatformQuery } from '@/lib/use-platform-query';

/**
 * The «الاشتراك» tab: the statement (balances per currency, paid through, overdue), the plan in force with its
 * read-only version history, and the payments ledger. Writes are three dialogs — a new plan version, a payment, a
 * reversal — and nothing is ever edited or deleted. The statement is derived by the server on every read and shown
 * as returned: this tab adds, rounds and converts nothing, and never adds one currency to another.
 */
export function SubscriptionTab({ tenantId }: { tenantId: string }) {
  const t = useTranslations('platform.tenants.subscription');
  const query = usePlatformQuery({
    queryKey: ['tenants', 'subscription', tenantId],
    queryFn: (signal) => getPlatformSubscription(tenantId, undefined, signal),
    errorMessage: t('loadError'),
  });

  if (query.loading) return <LoadingState label={t('loading')} />;
  if (!query.data) return <ErrorState offline={query.offline} title={query.refusal ?? query.error ?? t('loadError')} onRetry={query.refetch} />;
  return <SubscriptionView tenantId={tenantId} statement={query.data} />;
}

function SubscriptionView({ tenantId, statement }: { tenantId: string; statement: SubscriptionStatementView }) {
  const t = useTranslations('platform.tenants.subscription');
  const tPlan = useTranslations('platform.tenants.subscription.plan');
  const tLedger = useTranslations('platform.tenants.subscription.ledger');
  const tableLabels = useTableLabels({ empty: tLedger('empty') });
  const language = useLocale();
  const labels = getLabels(language === 'en' ? 'en' : 'ar');
  const queryClient = useQueryClient();
  const [planOpen, setPlanOpen] = useState(false);
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [reversing, setReversing] = useState<SubscriptionLedgerEntryView | null>(null);

  const today = municipalToday();
  const current = planInForce(statement.plans, today);
  const planColumns = usePlanColumns({ inForceId: current?.id ?? null, today });
  const reverse = useCallback((entry: SubscriptionLedgerEntryView) => setReversing(entry), []);
  const ledgerColumns = useLedgerColumns({ onReverse: reverse });
  const written = useMemo(() => () => void queryClient.invalidateQueries({ queryKey: ['platform', 'tenants'] }), [queryClient]);

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex flex-wrap items-baseline justify-between gap-2 text-base">
            {t('statement.title')}
            <span className="text-xs font-normal text-muted-foreground">{t('statement.asOf', { date: formatDay(statement.asOf) })}</span>
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <SummaryList>
            <SummaryRow label={t('statement.paidThrough')}>{statement.paidThrough ? <span dir="ltr">{formatDay(statement.paidThrough)}</span> : t('statement.nothingPaid')}</SummaryRow>
            <SummaryRow label={t('statement.overdueLabel')}>
              {statement.overdueDays !== null ? <Badge variant="soft-destructive">{t('statement.overdue', { days: statement.overdueDays })}</Badge> : t('statement.notOverdue')}
            </SummaryRow>
          </SummaryList>

          <section aria-labelledby="balances-title" className="space-y-2">
            <h3 id="balances-title" className="text-sm font-semibold">
              {t('statement.balances')}
            </h3>
            {statement.balances.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t('statement.noBalances')}</p>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                {statement.balances.map((balance) => (
                  <BalanceCard key={balance.currency} balance={balance} />
                ))}
              </div>
            )}
          </section>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex flex-wrap items-center justify-between gap-2 text-base">
            {tPlan('title')}
            <Button size="sm" onClick={() => setPlanOpen(true)}>
              <Plus className="size-4" aria-hidden />
              {tPlan('newVersion')}
            </Button>
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {current ? (
            <SummaryList>
              <SummaryRow label={tPlan('columns.effectiveFrom')}>
                <span dir="ltr">{formatDay(current.effectiveFrom)}</span>
              </SummaryRow>
              <SummaryRow label={tPlan('columns.model')}>{labels.subscriptionPaymentModel[current.paymentModel]}</SummaryRow>
              <SummaryRow label={tPlan('columns.cycle')}>{current.cycle ? labels.subscriptionCycle[current.cycle] : tPlan('noCycle')}</SummaryRow>
              <SummaryRow label={tPlan('columns.setupFee')}>
                <SubscriptionAmount amount={current.setupFee} currency={current.currency} />
              </SummaryRow>
              <SummaryRow label={tPlan('columns.recurring')}>
                {current.recurringAmount === null ? tPlan('noCycle') : <SubscriptionAmount amount={current.recurringAmount} currency={current.currency} />}
              </SummaryRow>
            </SummaryList>
          ) : (
            <p className="text-sm text-muted-foreground">{tPlan('none')}</p>
          )}

          {statement.plans.length > 0 ? (
            <section aria-labelledby="history-title" className="space-y-2">
              <h3 id="history-title" className="text-sm font-semibold">
                {tPlan('historyTitle')}
              </h3>
              <p className="text-xs text-muted-foreground">{tPlan('historyNote')}</p>
              <DataTable columns={planColumns} data={statement.plans} labels={tableLabels} getRowId={(plan) => plan.id} searchable={false} sortable={false} paginated={false} />
            </section>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex flex-wrap items-center justify-between gap-2 text-base">
            {tLedger('title')}
            <Button size="sm" onClick={() => setPaymentOpen(true)}>
              <Plus className="size-4" aria-hidden />
              {tLedger('record')}
            </Button>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <DataTable columns={ledgerColumns} data={statement.entries} labels={tableLabels} getRowId={(entry) => entry.id} searchable={false} sortable={false} paginated={false} />
        </CardContent>
      </Card>

      <PlanDialog tenantId={tenantId} statement={statement} open={planOpen} onOpenChange={setPlanOpen} onSaved={written} />
      <PaymentDialog tenantId={tenantId} statement={statement} open={paymentOpen} onOpenChange={setPaymentOpen} onSaved={written} />
      <ReversePaymentDialog tenantId={tenantId} entry={reversing} onOpenChange={(open) => (open ? undefined : setReversing(null))} onDone={written} />
    </div>
  );
}

/** One currency's account: what was due, what was paid and what is left — never added to another currency's. */
function BalanceCard({ balance }: { balance: SubscriptionBalanceView }) {
  const t = useTranslations('platform.tenants.subscription.statement');
  const state = balance.balance > 0 ? t('owed') : balance.balance < 0 ? t('credit') : t('settled');
  return (
    <div className="space-y-2 rounded-lg border bg-muted/30 p-3">
      <p dir="ltr" className="text-xs font-semibold text-muted-foreground">
        {balance.currency}
      </p>
      <dl className="space-y-1 text-sm">
        <div className="flex justify-between gap-3">
          <dt className="text-muted-foreground">{t('due')}</dt>
          <dd>
            <SubscriptionAmount amount={balance.due} currency={balance.currency} />
          </dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt className="text-muted-foreground">{t('paid')}</dt>
          <dd>
            <SubscriptionAmount amount={balance.paid} currency={balance.currency} />
          </dd>
        </div>
        <div className="flex items-baseline justify-between gap-3 border-t pt-1 font-semibold">
          <dt>{t('balance')}</dt>
          <dd className="text-end">
            <SubscriptionAmount amount={Math.abs(balance.balance)} currency={balance.currency} />
            <span className="ms-2 text-xs font-normal text-muted-foreground">{state}</span>
          </dd>
        </div>
      </dl>
    </div>
  );
}
