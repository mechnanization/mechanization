'use client';

import { useTranslations } from 'next-intl';
import { UserRound } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/page-header';
import { SummaryList, SummaryRow } from '@/components/ui/summary-list';
import { usePlatformSession } from '@/lib/use-platform-session';

/**
 * The console's first page: who is signed in, read from the session in memory. The gate above guarantees one
 * exists by the time this draws; the page still reads it as nullable, since it is a store the sign-out clears.
 */
export default function ConsoleHomePage() {
  const t = useTranslations('platform.home');
  const session = usePlatformSession();

  return (
    <>
      <PageHeader icon={UserRound} title={t('title')} />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t('operator')}</CardTitle>
          </CardHeader>
          <CardContent>
            <SummaryList>
              <SummaryRow label={t('name')}>{session?.operator.displayName}</SummaryRow>
              <SummaryRow label={t('email')}>{session?.operator.email}</SummaryRow>
            </SummaryList>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t('session')}</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm leading-relaxed text-muted-foreground">{t('sessionNote')}</p>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
