'use client';

import { useTranslations } from 'next-intl';
import { Ban, CheckCircle2, CircleAlert, Loader2 } from 'lucide-react';
import type { PlatformTenantStatus } from '@mechanization/shared-schemas';
import { CellTag, type CellTone } from '@/components/ui/cell-tag';

const LOOK: Record<PlatformTenantStatus, { tone: CellTone; Icon: typeof Ban; spin?: boolean }> = {
  ACTIVE: { tone: 'success', Icon: CheckCircle2 },
  INACTIVE: { tone: 'muted', Icon: Ban },
  PROVISIONING: { tone: 'warning', Icon: Loader2, spin: true },
  FAILED: { tone: 'destructive', Icon: CircleAlert },
};

/** A municipality's state in the words of `platform.tenants.status`, with a glyph so colour is never the only cue. */
export function TenantStatus({ status }: { status: PlatformTenantStatus }) {
  const t = useTranslations('platform.tenants.status');
  const { tone, Icon, spin } = LOOK[status];
  return (
    <CellTag tone={tone}>
      <Icon className={spin ? 'size-3.5 motion-safe:animate-spin' : 'size-3.5'} aria-hidden />
      {t(status)}
    </CellTag>
  );
}
