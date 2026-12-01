'use client';

import { use } from 'react';
import { useTranslations } from 'next-intl';
import { ChartColumn } from 'lucide-react';
import { navLabel } from '@/components/admin/nav';
import { ComplaintsGate } from '@/components/admin/complaints/complaints-gate';
import { ComplaintStats } from '@/components/admin/complaints/complaint-stats';
import { HeaderBackLink } from '@/components/admin/header-back-link';
import { PageHeader } from '@/components/ui/page-header';

/** «إحصاءات الشكاوى» (D3-439): the numbers of a period, from Day3ati. Opened from the queue's header. */
export default function ComplaintStatsPage({
  params,
}: {
  params: Promise<{ tenant: string; locale: string; adminPath: string }>;
}) {
  const { tenant, locale, adminPath } = use(params);
  const base = `/${tenant}/${locale}/${adminPath}`;
  const t = useTranslations('complaints');

  return (
    <div className="w-full space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <HeaderBackLink fallbackHref={`${base}/complaints`} label={t('back')} />
      <PageHeader icon={ChartColumn} title={navLabel('complaintStats', locale)} />
      <ComplaintsGate tenant={tenant} base={base}>
        {({ token }) => <ComplaintStats tenant={tenant} base={base} locale={locale} token={token} />}
      </ComplaintsGate>
    </div>
  );
}
