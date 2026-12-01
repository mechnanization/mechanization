'use client';

import { useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { getMunicipalitySettings, type MunicipalitySettings } from '@/lib/api-client';
import { readView, type ReadView } from '@/lib/read-view';
import { useStaffQuery } from '@/lib/use-staff-query';
import { ErrorState } from '@/components/ui/states';
import { RefreshFailedAlert } from '@/components/admin/refresh-failed-alert';

/**
 * The municipality's settings as a settings section reads them (PAGE-15: through `useStaffQuery`; they were an effect
 * in each section). The finance section reads them under the key every other screen uses,
 * `['municipality-settings', tenant]`; the profile asks for the crest too, under `[…, 'logo']`.
 *
 * `written` takes a save's answer: every other copy is marked stale (so the fees page, the counter and the printed
 * documents read the new values when they next open) and this one becomes the answer, without reading it again.
 */
export function useMunicipalitySettings({
  tenant,
  base,
  token,
  includeLogo = false,
}: {
  tenant: string;
  base: string;
  token: string;
  includeLogo?: boolean;
}): {
  view: ReadView<MunicipalitySettings>;
  offline: boolean;
  refusal: string | null;
  refetch: () => void;
  written: (result: MunicipalitySettings) => void;
} {
  const t = useTranslations('settings.common');
  const queryClient = useQueryClient();
  const query = useStaffQuery({
    queryKey: includeLogo ? ['municipality-settings', tenant, 'logo'] : ['municipality-settings', tenant],
    queryFn: (accessToken) =>
      includeLogo
        ? getMunicipalitySettings(tenant, accessToken, { includeLogo: true })
        : getMunicipalitySettings(tenant, accessToken),
    tenant,
    base,
    token,
    errorMessage: t('loadError'),
  });

  const written = useCallback(
    (result: MunicipalitySettings) => {
      // Marked first, then answered: `setQueryData` clears the mark on the copy it writes.
      void queryClient.invalidateQueries({ queryKey: ['municipality-settings', tenant], refetchType: 'inactive' });
      queryClient.setQueryData(includeLogo ? ['municipality-settings', tenant, 'logo'] : ['municipality-settings', tenant], result);
    },
    [queryClient, tenant, includeLogo],
  );

  return {
    view: readView(query.data, query.error),
    offline: query.offline,
    refusal: query.refusal,
    refetch: query.refetch,
    written,
  };
}

/**
 * What a section draws above its form for its read: nothing while it is fine, the failure with a retry when nothing
 * has loaded, and a notice above the form when a re-read failed (the form and what was typed in it stay).
 */
export function SettingsReadNotice({
  settings,
}: {
  settings: ReturnType<typeof useMunicipalitySettings>;
}): React.JSX.Element | null {
  const t = useTranslations('settings.common');
  const { view } = settings;
  if (view.state === 'failed') {
    return (
      <ErrorState
        offline={settings.offline}
        description={settings.refusal ?? view.error}
        onRetry={settings.refetch}
        retryLabel={t('retry')}
      />
    );
  }
  if (view.state === 'ready' && view.refreshFailed) {
    return <RefreshFailedAlert message={view.refreshFailed} onRetry={settings.refetch} />;
  }
  return null;
}
