'use client';

import { useEffect, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import type { CitizenCreditView } from '@mechanization/shared-schemas';
import { getTreasuryOverview, logApiError, refundCredit, type RefundCreditResult } from '@/lib/api-client';
import { currencyUnit, formatMoney, formatTypedAmount, parseAmount } from '@/lib/currency';
import { heldKey, keyIsSpent, spendKey } from '@/lib/request-id';
import { useStaffQuery } from '@/lib/use-staff-query';
import { WalletSelect } from '@/components/admin/finance/wallet-select';
import { Alert } from '@/components/ui/alert';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { CurrencyInput } from '@/components/ui/currency-input';
import { Field } from '@/components/ui/field';

/**
 * «صرف رصيد دائن» (0131, BF-74; the manager, `CREDIT_REFUND_ROLES`): part or all of one credit paid out in cash by a
 * «PV-» voucher under «ردّ رصيد دائن», from a wallet in the credit's currency. The only way a credit becomes money
 * again; cancelling the voucher puts the credit back on the file.
 *
 * Moves treasury money, so it carries a retry key held per credit (`credit:refund:<creditId>`): kept across every
 * failure and spent only when the server confirms the voucher. A refusal is thrown on, so `ConfirmDialog` shows the
 * server's coded words and stays open.
 */
export function RefundCreditDialog({
  open,
  onOpenChange,
  tenant,
  base,
  token,
  locale,
  credit,
  onRefunded,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tenant: string;
  base: string;
  token: string | null;
  locale: string;
  credit: CitizenCreditView;
  onRefunded: (result: RefundCreditResult) => Promise<void> | void;
}): React.JSX.Element {
  const t = useTranslations('credits.refund');
  const decimals = credit.currency === 'LBP' ? 0 : 2;
  const [accountId, setAccountId] = useState('');
  const [amountRaw, setAmountRaw] = useState(() => formatTypedAmount(String(credit.balance), decimals));

  // Each opening starts from what the credit holds now.
  useEffect(() => {
    if (open) setAmountRaw(formatTypedAmount(String(credit.balance), decimals));
  }, [open, credit.balance, decimals]);

  const overview = useStaffQuery({
    queryKey: ['treasury', tenant, 'overview'],
    queryFn: (accessToken, signal) => getTreasuryOverview(tenant, accessToken, undefined, signal),
    tenant,
    base,
    token: open ? token : null,
    errorMessage: t('walletsFailed'),
  });
  /** Only a wallet in the credit's currency may pay it (`CREDIT_REFUND_CURRENCY_MISMATCH`). */
  const wallets = useMemo(
    () => (overview.data?.accounts ?? []).filter((account) => account.active && account.currency === credit.currency),
    [overview.data, credit.currency],
  );
  const treasuryOff = overview.data ? !overview.data.active : false;

  const amount = parseAmount(amountRaw);
  const aboveBalance = amount > credit.balance;
  const ready = Boolean(accountId) && amount > 0 && !aboveBalance && !treasuryOff;

  const confirm = async (): Promise<void> => {
    if (!token || !ready) return;
    const scope = `credit:refund:${credit.id}` as const;
    let result: RefundCreditResult;
    try {
      result = await refundCredit(tenant, token, credit.id, {
        accountId,
        amount,
        clientRequestId: heldKey(tenant, scope),
      });
    } catch (caught) {
      logApiError(caught);
      if (keyIsSpent(caught)) spendKey(tenant, scope);
      throw caught;
    }
    spendKey(tenant, scope);
    setAccountId('');
    await onRefunded(result);
  };

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title={t('title')}
      description={t('description', { balance: formatMoney(credit.balance, credit.currency, locale) })}
      confirmLabel={t('confirm')}
      cancelLabel={t('keep')}
      busyLabel={t('busy')}
      destructive={false}
      confirmDisabled={!ready}
      onConfirm={confirm}
    >
      {treasuryOff ? <Alert variant="warning">{t('treasuryOff')}</Alert> : null}
      {overview.error && !overview.data ? <Alert variant="destructive">{overview.error}</Alert> : null}
      {overview.data && wallets.length === 0 ? (
        <Alert variant="warning">{t('noWallet', { unit: currencyUnit(credit.currency, locale) })}</Alert>
      ) : null}
      <Field
        label={t('amount')}
        htmlFor="refund-credit-amount"
        required
        error={aboveBalance ? t('aboveBalance', { balance: formatMoney(credit.balance, credit.currency, locale) }) : undefined}
      >
        <CurrencyInput
          id="refund-credit-amount"
          unit={currencyUnit(credit.currency, locale)}
          value={amountRaw}
          onChange={(raw) => setAmountRaw(formatTypedAmount(raw, decimals))}
          invalid={aboveBalance}
        />
      </Field>
      <Field label={t('wallet')} htmlFor="refund-credit-wallet" required>
        <WalletSelect
          id="refund-credit-wallet"
          placeholder={t('walletPlaceholder')}
          accounts={wallets}
          value={accountId}
          onChange={setAccountId}
          amount={aboveBalance ? 0 : amount}
          direction="out"
          locale={locale}
        />
      </Field>
      <p className="text-xs text-muted-foreground">{t('voucherNote')}</p>
    </ConfirmDialog>
  );
}
