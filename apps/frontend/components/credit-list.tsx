'use client';

import { useLocale, useTranslations } from 'next-intl';
import type { CitizenCreditView } from '@mechanization/shared-schemas';
import { formatDate } from '@/lib/dates';
import { Money } from '@/components/ui/money';

/**
 * A person's credits (0131, BF-74), newest first: where each came from (the bill whose charge was lowered, from what
 * to what, and why), what is left of it, and what became of the rest: used on a bill, or paid out by a voucher. The
 * file and the portal share it; the portal's view carries no staff name (`raisedBy` null), so none is shown there.
 *
 * `action` renders beside a credit that still holds something: the manager's «صرف رصيد دائن» on the file.
 */
export function CreditList({
  credits,
  action,
}: {
  credits: readonly CitizenCreditView[];
  action?: (credit: CitizenCreditView) => React.ReactNode;
}): React.JSX.Element {
  const t = useTranslations('credits.list');
  const locale = useLocale();

  return (
    <ul className="divide-y rounded-lg border">
      {credits.map((credit) => (
        <li key={credit.id} className="space-y-2 p-3 text-sm">
          <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
            <div className="min-w-0 space-y-0.5">
              <p className="font-medium">
                {credit.sourceInvoiceNumber
                  ? t.rich('fromBill', {
                      number: credit.sourceInvoiceNumber,
                      code: (chunks) => (
                        <bdi dir="ltr" className="font-mono">
                          {chunks}
                        </bdi>
                      ),
                    })
                  : t('fromBillUnnumbered')}
              </p>
              <p className="text-xs text-muted-foreground">
                {t('lowered')} <Money amount={credit.chargeAmountBefore} currency={credit.currency} exact locale={locale} />{' '}
                {t('to')} <Money amount={credit.chargeAmountAfter} currency={credit.currency} exact locale={locale} />
                {' · '}
                {formatDate(credit.at)}
                {credit.raisedBy ? ` · ${t('by', { name: credit.raisedBy })}` : null}
              </p>
              <p className="break-words text-xs text-muted-foreground">
                {t('reason')} <bdi>{credit.reason}</bdi>
              </p>
            </div>
            <div className="shrink-0 space-y-0.5 text-end">
              <p className="text-xs text-muted-foreground">{t('left')}</p>
              <p className={credit.balance > 0 ? 'font-semibold text-success' : 'font-semibold text-muted-foreground'}>
                <Money amount={credit.balance} currency={credit.currency} exact locale={locale} />
              </p>
              <p className="text-xs text-muted-foreground">
                {t('of')} <Money amount={credit.amount} currency={credit.currency} exact locale={locale} />
              </p>
            </div>
          </div>

          {credit.uses.length > 0 ? (
            <ul aria-label={t('usesLabel')} className="space-y-0.5 border-s-2 ps-3 text-xs text-muted-foreground">
              {credit.uses.map((use) => (
                <li key={use.id} className="flex flex-wrap items-baseline justify-between gap-x-3">
                  <span>
                    {use.amount < 0
                      ? t('useReturned', { voucher: use.voucherNumber ?? '—' })
                      : use.kind === 'APPLIED'
                        ? t('useApplied', { invoice: use.invoiceNumber ?? '—' })
                        : t('useRefunded', { voucher: use.voucherNumber ?? '—' })}
                    {' · '}
                    {formatDate(use.at)}
                  </span>
                  <Money amount={use.amount} currency={credit.currency} exact signed={use.amount < 0} locale={locale} />
                </li>
              ))}
            </ul>
          ) : null}

          {action && credit.balance > 0 ? <div className="flex justify-end">{action(credit)}</div> : null}
        </li>
      ))}
    </ul>
  );
}

/** «150,000 ل.ل · 20 $» — a person's open credit, every currency it is held in. */
export function CreditBalance({
  balance,
  className,
}: {
  balance: ReadonlyArray<{ currency: string; balance: number }>;
  className?: string;
}): React.JSX.Element {
  const locale = useLocale();
  return (
    <span className={className}>
      {balance.map((entry, index) => (
        <span key={entry.currency}>
          {index > 0 ? ' · ' : null}
          <Money amount={entry.balance} currency={entry.currency} exact locale={locale} />
        </span>
      ))}
    </span>
  );
}
