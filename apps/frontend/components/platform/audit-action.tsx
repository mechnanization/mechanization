'use client';

import { useTranslations } from 'next-intl';

/**
 * An audit action in words: `tenant.deactivate` is read from `platform.audit.actions.tenant_deactivate` (a dot is
 * next-intl's path separator, so the key swaps it for an underscore). An action this build has no words for is
 * shown as its code, in monospace: the log is a record, and a line it could not word is still a line.
 */
export function AuditAction({ action }: { action: string }) {
  const t = useTranslations('platform.audit.actions');
  const key = action.replace(/\./g, '_');
  return t.has(key) ? <>{t(key)}</> : <code dir="ltr" className="font-mono text-xs">{action}</code>;
}
