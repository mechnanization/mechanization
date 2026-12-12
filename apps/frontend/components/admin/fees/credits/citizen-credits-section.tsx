'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { useQueryClient } from '@tanstack/react-query';
import { HandCoins, PiggyBank } from 'lucide-react';
import { CREDIT_REFUND_ROLES, type CitizenCreditView } from '@mechanization/shared-schemas';
import { hasRole } from '@/lib/staff-roles';
import { useStaffSession } from '@/lib/use-staff-session';
import { CreditBalance, CreditList } from '@/components/credit-list';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';
import { RefreshFailedAlert } from '@/components/admin/refresh-failed-alert';
import { RefundCreditDialog } from './refund-credit-dialog';
import { useCitizenCredits } from './use-citizen-credits';

/**
 * «رصيد دائن» on a citizen's file (0131, BF-74): money the municipality holds for this person, raised when a charge
 * they had paid was lowered («تخفيض البند»). Shown under their bills, never netted off them: a credit is used on a
 * bill at the counter («استعمال الرصيد الدائن») or paid out by the manager («صرف رصيد دائن»). Nothing is drawn for a
 * person who never had a credit.
 */
export function CitizenCreditsSection({
  tenant,
  base,
  locale,
  citizenId,
}: {
  tenant: string;
  base: string;
  locale: string;
  citizenId: string;
}): React.JSX.Element | null {
  const t = useTranslations('credits.file');
  const toast = useToast();
  const queryClient = useQueryClient();
  const { token, user } = useStaffSession(tenant, base);
  const credits = useCitizenCredits({ tenant, base, token, citizenId });
  const mayRefund = hasRole(CREDIT_REFUND_ROLES, user?.role);
  const [refunding, setRefunding] = useState<CitizenCreditView | null>(null);

  if (credits.error && !credits.data) {
    return (
      <Alert variant="warning" className="mt-4">
        {credits.error}
      </Alert>
    );
  }
  const data = credits.data;
  if (!data || data.credits.length === 0) return null;

  return (
    <section aria-labelledby="citizen-credits" className="space-y-2 border-t pt-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 id="citizen-credits" className="flex items-center gap-2 text-sm font-semibold">
          <PiggyBank className="size-4 text-muted-foreground" aria-hidden />
          {t('title')}
        </h3>
        {data.balance.length > 0 ? (
          <p className="text-sm">
            {t('open')} <CreditBalance balance={data.balance} className="font-semibold text-success" />
          </p>
        ) : (
          <p className="text-sm text-muted-foreground">{t('noneOpen')}</p>
        )}
      </div>
      <p className="text-xs text-muted-foreground">{t('hint')}</p>
      {credits.error ? <RefreshFailedAlert message={credits.error} onRetry={credits.refetch} /> : null}
      <CreditList
        credits={data.credits}
        action={
          mayRefund
            ? (credit) => (
                <Button type="button" size="sm" variant="outline" onClick={() => setRefunding(credit)}>
                  <HandCoins className="size-4" aria-hidden />
                  {t('refund')}
                </Button>
              )
            : undefined
        }
      />
      {refunding ? (
        <RefundCreditDialog
          open
          onOpenChange={(open) => {
            if (!open) setRefunding(null);
          }}
          tenant={tenant}
          base={base}
          token={token}
          locale={locale}
          credit={refunding}
          onRefunded={async (result) => {
            toast.success(t('refunded', { voucher: result.voucherNumber }));
            setRefunding(null);
            void queryClient.invalidateQueries({ queryKey: ['treasury', tenant] });
            await queryClient.invalidateQueries({ queryKey: ['citizen-credits', tenant, citizenId] });
          }}
        />
      ) : null}
    </section>
  );
}
