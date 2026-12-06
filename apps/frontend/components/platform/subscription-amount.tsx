import { MINUS, formatAmount } from '@/lib/platform-subscription';

/**
 * A subscription amount: the figure the server returned, exact (`formatAmount`), then its currency's code. The
 * figure is read left to right whatever the page's direction, and a negative one (a reversal) carries its minus.
 * A sign is shown for a positive figure only when asked (`signed`, a ledger's movement).
 */
export function SubscriptionAmount({ amount, currency, signed = false }: { amount: number; currency: string; signed?: boolean }) {
  const sign = amount < 0 ? MINUS : signed && amount > 0 ? '+' : '';
  return (
    <span className="whitespace-nowrap tabular-nums">
      <bdi dir="ltr">
        {sign}
        {formatAmount(amount)}
      </bdi>{' '}
      <span dir="ltr" className="text-xs text-muted-foreground">
        {currency}
      </span>
    </span>
  );
}
