'use client';

import { use, useEffect } from 'react';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  Building2,
  Coins,
  Map as MapIcon,
  Settings as SettingsIcon,
  ShieldCheck,
  type LucideIcon,
} from 'lucide-react';
import { useStaffSession } from '@/lib/use-staff-session';
import { hasRole, SETTINGS_ROLES } from '@/lib/staff-roles';
import { param, useUrlState } from '@/lib/use-url-state';
import { PageHeader } from '@/components/ui/page-header';
import { ProfileSection } from '@/components/admin/settings/profile-section';
import { FinanceSection } from '@/components/admin/settings/finance-section';
import { CadastreSection } from '@/components/admin/settings/cadastre-section';
import { SettingsTabs } from '@/components/admin/settings/settings-ui';
import { Skeleton } from '@/components/ui/skeleton';
import { navLabel } from '@/components/admin/nav';
import { useFeatureShown } from '@/lib/tenant-features';
import type { PageFeature } from '@/lib/feature-gate';

const SECTION_IDS = ['profile', 'finance', 'cadastre'] as const;
type SectionId = (typeof SECTION_IDS)[number];

interface SectionDef {
  id: SectionId;
  icon: LucideIcon;
  /** The feature the section belongs to (D3-201): its tab is drawn only while the platform has it on. */
  feature: PageFeature;
}

/**
 * The settings sections, in the order a municipality sets them up.
 *
 * No backup section (backups are the pipeline's, on the AWS side; the in-app
 * snapshot page was deleted in DEAD-10) and no «تسلسل الترقيم» (nothing read
 * it since 0079; retired in DEAD-12). An old `?tab=numbering` link opens the
 * profile, `URL_STATE`'s default.
 */
const SECTIONS: SectionDef[] = [
  { id: 'profile', icon: Building2, feature: 'core' },
  { id: 'finance', icon: Coins, feature: 'core' },
  { id: 'cadastre', icon: MapIcon, feature: 'cadastre' },
];

/**
 * The open section, as `?tab=`, so a reload stays on it. Every section is
 * shown to every reader of this page (it is SUPER_ADMIN only), so the one list
 * is the whole check. A switch unmounts the section either way — unsaved edits
 * are dropped exactly as a click on another tab always dropped them.
 */
const URL_STATE = { tab: param.oneOf(SECTION_IDS, 'profile') };

/**
 * إعدادات البلدية — every configuration surface the municipality owns.
 *
 * Restricted to SUPER_ADMIN. Personal account security (passwords, 2FA,
 * email) has its own dedicated page at `/account` available to all staff.
 */
export default function SettingsPage({
  params,
}: {
  params: Promise<{ tenant: string; locale: string; adminPath: string }>;
}) {
  const { tenant, locale, adminPath } = use(params);
  const router = useRouter();
  const base = `/${tenant}/${locale}/${adminPath}`;
  // PAGE-15 (2026-12-01): the page's and its sections' words are `settings.*` messages; `settingsCopy` is gone.
  const t = useTranslations('settings');

  const staff = useStaffSession(tenant, base);
  // SUPER_ADMIN's alone: anyone else is sent to the dashboard and given no token meanwhile.
  const isAdmin = staff.user === null ? null : hasRole(SETTINGS_ROLES, staff.user.role);
  const token = isAdmin ? staff.token : null;
  const [{ tab: requested }, setUrl] = useUrlState(URL_STATE);
  // D3-201: no tab of a feature the platform has not enabled, and an old `?tab=cadastre` link opens the profile.
  const cadastreShown = useFeatureShown('cadastre');
  const sections = SECTIONS.filter((section) => section.feature !== 'cadastre' || cadastreShown);
  const active = sections.some((section) => section.id === requested) ? requested : 'profile';

  useEffect(() => {
    if (isAdmin === false) router.replace(base);
  }, [isAdmin, base, router]);

  if (!token) {
    return (
      <div className="w-full space-y-6 px-4 py-6 sm:px-6 lg:px-8">
        <div className="flex items-center gap-3">
          <Skeleton className="size-10 rounded-xl" />
          <div className="space-y-1.5">
            <Skeleton className="h-6 w-48" />
            <Skeleton className="h-4 w-72" />
          </div>
        </div>
        <div className="space-y-4">
          <Skeleton className="h-10 w-full rounded-lg" />
          <Skeleton className="h-[28rem] w-full rounded-xl" />
        </div>
      </div>
    );
  }

  return (
    <div className="w-full space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <PageHeader
          icon={SettingsIcon}
          title={navLabel('settings', locale)}
        />

        {/* Quick link to personal account security */}
        <Link
          href={`${base}/account`}
          className="inline-flex items-center gap-2 rounded-lg border border-border/80 bg-muted/40 px-3 py-2 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground transition-colors shadow-2xs"
        >
          <ShieldCheck className="size-4 text-primary" />
          <span>{t('accountLink')}</span>
        </Link>
      </div>

      <div className="space-y-4">
        <SettingsTabs
          items={sections.map((section) => ({
            id: section.id,
            icon: section.icon,
            label: t(`nav.${section.id}`),
          }))}
          active={active}
          onSelect={(id) => setUrl({ tab: id })}
          label={t('nav.label')}
        />

        <div className="min-w-0">
          {active === 'profile' ? <ProfileSection tenant={tenant} token={token} base={base} /> : null}
          {active === 'finance' ? (
            <FinanceSection tenant={tenant} token={token} base={base} locale={locale} />
          ) : null}
          {active === 'cadastre' ? <CadastreSection tenant={tenant} token={token} /> : null}
        </div>
      </div>
    </div>
  );
}
