'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { PiggyBank } from 'lucide-react';
import { getMyCredits, logApiError, type CitizenCredits } from '@/lib/api-client';
import { CreditBalance, CreditList } from '@/components/credit-list';
import { Alert } from '@/components/ui/alert';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

/**
 * «رصيدك الدائن» on the portal (0131, BF-74): what the municipality holds for the signed-in citizen after one of
 * their paid charges was lowered, and what became of it. Its own read, so a failure here never takes the file down;
 * a failure says so rather than drawing nothing, and a person who never had a credit sees no card at all.
 */
export function MyCredits({
  tenant,
  token,
  onSignedOut,
}: {
  tenant: string;
  token: string | null;
  /** The page's own check: a 401 here ends the session as it does for the file's read. */
  onSignedOut: (caught: unknown) => boolean;
}): React.JSX.Element | null {
  const t = useTranslations('credits.portal');
  const [credits, setCredits] = useState<CitizenCredits | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!token) return;
    let live = true;
    getMyCredits(tenant, token)
      .then((answer) => {
        if (!live) return;
        setCredits(answer);
        setFailed(false);
      })
      .catch((caught: unknown) => {
        logApiError(caught);
        if (!live || onSignedOut(caught)) return;
        setFailed(true);
      });
    return () => {
      live = false;
    };
  }, [tenant, token, onSignedOut]);

  if (failed && !credits) return <Alert variant="warning">{t('loadFailed')}</Alert>;
  if (!credits || credits.credits.length === 0) return null;

  return (
    <Card>
      <CardHeader className="border-b">
        <CardTitle className="flex items-center gap-2 text-lg">
          <PiggyBank className="size-5" aria-hidden />
          {t('title')}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 p-4">
        <p className="text-sm text-muted-foreground">{t('hint')}</p>
        {credits.balance.length > 0 ? (
          <p className="text-sm">
            {t('open')} <CreditBalance balance={credits.balance} className="font-semibold text-success" />
          </p>
        ) : null}
        <CreditList credits={credits.credits} />
      </CardContent>
    </Card>
  );
}
