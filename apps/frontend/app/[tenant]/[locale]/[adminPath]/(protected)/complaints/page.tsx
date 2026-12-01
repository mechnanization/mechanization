'use client';

import Link from 'next/link';
import { use } from 'react';
import { useTranslations } from 'next-intl';
import { ChartColumn, MessageSquareWarning, SlidersHorizontal } from 'lucide-react';
import { navLabel } from '@/components/admin/nav';
import { ComplaintsGate } from '@/components/admin/complaints/complaints-gate';
import { ReportQueue } from '@/components/admin/complaints/report-queue';
import { buttonVariants } from '@/components/ui/button';
import { PageHeader } from '@/components/ui/page-header';

/**
 * «الشكاوى» — the reports residents send from Day3ati's app, handled here
 * (D3-404). Reached by an account switched on to handle complaints, where the
 * municipality has Complaints (`ComplaintsGate`, and the nav row). The
 * statistics and the setup open from the header: they have no row of their own.
 */
export default function ComplaintsPage({
  params,
}: {
  params: Promise<{ tenant: string; locale: string; adminPath: string }>;
}) {
  const { tenant, locale, adminPath } = use(params);
  const base = `/${tenant}/${locale}/${adminPath}`;
  const t = useTranslations('complaints.queue');

  return (
    <div className="w-full space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <PageHeader
        icon={MessageSquareWarning}
        title={navLabel('complaints', locale)}
        actions={
          <>
            <Link href={`${base}/complaints/stats`} className={buttonVariants({ variant: 'outline' })}>
              <ChartColumn className="size-4" aria-hidden />
              {t('statsLink')}
            </Link>
            <Link href={`${base}/complaints/settings`} className={buttonVariants({ variant: 'outline' })}>
              <SlidersHorizontal className="size-4" aria-hidden />
              {t('settingsLink')}
            </Link>
          </>
        }
      />
      <ComplaintsGate tenant={tenant} base={base}>
        {({ token, staffId }) => (
          <ReportQueue tenant={tenant} base={base} locale={locale} token={token} staffId={staffId} />
        )}
      </ComplaintsGate>
    </div>
  );
}
