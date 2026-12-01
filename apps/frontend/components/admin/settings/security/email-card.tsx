'use client';

import { useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Loader2, Mail, Send } from 'lucide-react';
import { ApiRequestError, changeStaffEmail, logApiError } from '@/lib/api-client';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/components/ui/toast';
import { AlignedFieldGrid, SettingsCard, SettingsField } from '../settings-ui';

/**
 * «البريد الإلكتروني» on «أمان الحساب»: the address the account signs in with, and changing it with the current
 * password (PAGE-15: moved out of `security-section.tsx`, its words in `accountSecurity.email`).
 */
export function EmailCard({
  tenant,
  token,
  email,
  loading,
  onChanged,
}: {
  tenant: string;
  token: string;
  /** The account's address as read; '' while it is not. */
  email: string;
  loading: boolean;
  /** The address the server now holds, after a change. */
  onChanged: (email: string) => void;
}): React.JSX.Element {
  const t = useTranslations('accountSecurity.email');
  const toast = useToast();
  const [newEmail, setNewEmail] = useState('');
  const [password, setPassword] = useState('');
  const [open, setOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // SUBMIT-04: the button's `disabled` is React state, set asynchronously, so a double-click can pass its stale
  // read. The ref is checked and set first, and released when the write settles.
  const sendingRef = useRef(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!newEmail || !password || sending || sendingRef.current) return;
    sendingRef.current = true;
    setError(null);
    setSending(true);
    try {
      const result = await changeStaffEmail(tenant, token, { newEmail, currentPassword: password });
      onChanged(result.email);
      setNewEmail('');
      setPassword('');
      setOpen(false);
      toast.success(t('updated'), { description: t('updatedDescription') });
    } catch (caught) {
      logApiError(caught);
      setError(caught instanceof ApiRequestError ? caught.message : t('failed'));
    } finally {
      setSending(false);
      sendingRef.current = false;
    }
  };

  return (
    <SettingsCard
      icon={Mail}
      title={t('heading')}
      hint={t('hint')}
      actions={<Badge variant="soft-success">{t('verified')}</Badge>}
    >
      <div className="space-y-4">
        <div className="flex flex-col gap-4 rounded-lg border border-border/70 bg-muted/20 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <p className="text-xs font-medium text-muted-foreground">{t('current')}</p>
            {loading ? (
              <Skeleton className="h-5 w-48 rounded" />
            ) : (
              <p className="font-mono text-sm font-semibold tracking-wide text-foreground">{email || '—'}</p>
            )}
          </div>
          {!open && (
            <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)}>
              <Send className="me-2 size-3.5" />
              {t('change')}
            </Button>
          )}
        </div>

        {open && (
          <form onSubmit={submit} className="space-y-4 rounded-lg border border-primary/20 bg-muted/20 p-4">
            <AlignedFieldGrid>
              <SettingsField label={t('new')} htmlFor="new-email" error={error ?? undefined}>
                <Input
                  id="new-email"
                  type="email"
                  dir="ltr"
                  className="text-start font-mono"
                  value={newEmail}
                  onChange={(e) => {
                    setNewEmail(e.target.value);
                    setError(null);
                  }}
                  placeholder="name@example.com"
                  required
                />
              </SettingsField>

              <SettingsField label={t('confirmPassword')} htmlFor="email-current-password">
                <Input
                  id="email-current-password"
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    setError(null);
                  }}
                  required
                />
              </SettingsField>
            </AlignedFieldGrid>

            <div className="flex items-center gap-3 pt-1">
              <Button
                type="submit"
                disabled={!newEmail || !password || sending || newEmail.toLowerCase() === email.toLowerCase()}
              >
                {sending ? (
                  <>
                    <Loader2 className="me-2 size-4 animate-spin" />
                    {t('sending')}
                  </>
                ) : (
                  <>
                    <Send className="me-2 size-4" />
                    {t('send')}
                  </>
                )}
              </Button>
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  setOpen(false);
                  setError(null);
                }}
              >
                {t('cancel')}
              </Button>
            </div>
          </form>
        )}
      </div>
    </SettingsCard>
  );
}
