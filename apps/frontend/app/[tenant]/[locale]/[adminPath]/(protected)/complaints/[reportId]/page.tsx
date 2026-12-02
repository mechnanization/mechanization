'use client';

import { use } from 'react';
import { useTranslations } from 'next-intl';
import { ComplaintsGate } from '@/components/admin/complaints/complaints-gate';
import { ReportDetail } from '@/components/admin/complaints/report-detail';
import { HeaderBackLink } from '@/components/admin/header-back-link';

/** One complaint, opened from the queue (`ReportDetail`); reached as the queue is. */
export default function ComplaintReportPage({
  params,
}: {
  params: Promise<{ tenant: string; locale: string; adminPath: string; reportId: string }>;
}) {
  const { tenant, locale, adminPath, reportId } = use(params);
  const base = `/${tenant}/${locale}/${adminPath}`;
  const t = useTranslations('complaints');

  return (
    <div className="w-full space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <HeaderBackLink fallbackHref={`${base}/complaints`} label={t('back')} />
      <ComplaintsGate tenant={tenant} base={base}>
        {({ token }) => (
          // Keyed by report: moving to a nearby one starts its page afresh.
          <ReportDetail key={reportId} tenant={tenant} base={base} locale={locale} token={token} reportId={reportId} />
        )}
      </ComplaintsGate>
    </div>
  );
}
