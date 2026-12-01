'use client';

import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { KeyRound, Loader2, Lock, Send } from 'lucide-react';
import {
  ApiRequestError,
  changeStaffPassword,
  logApiError,
  sendStaffPasswordResetEmail,
} from '@/lib/api-client';
import { passwordChangeIssues, signInAfterPasswordChange, type PasswordChangeIssues } from '@/lib/password-change';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast';
import { AlignedFieldGrid, SettingsCard, SettingsField } from '../settings-ui';
import { useSignOutAndGo } from './use-sign-out-and-go';

/**
 * «كلمة المرور» on «أمان الحساب»: a reset link sent to the account's address, and a change with the current
 * password, which ends every session of the account (PAGE-15: moved out of `security-section.tsx`, its words in
 * `accountSecurity.password` and `settings.changePassword`).
 */
export function PasswordCard({
  tenant,
  token,
  base,
  email,
  loading,
}: {
  tenant: string;
  token: string;
  /** `/{tenant}/{locale}/{adminPath}` — where the reset-password link lands. */
  base: string;
  /** The account's address as read; '' while it is not. */
  email: string;
  loading: boolean;
}): React.JSX.Element {
  const t = useTranslations('accountSecurity.password');
  const tPassword = useTranslations('settings.changePassword');
  const tAuth = useTranslations('auth');
  const toast = useToast();
  const signOutAndGo = useSignOutAndGo(tenant, token);

  const [sendingReset, setSendingReset] = useState(false);
  /* Set before the state: two presses in one tick both read `sendingReset` as it was, and sent two emails. */
  const sendingResetRef = useRef(false);

  const [open, setOpen] = useState(false);
  const openButton = useRef<HTMLButtonElement | null>(null);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [issues, setIssues] = useState<PasswordChangeIssues>({});
  const [refusal, setRefusal] = useState<string | null>(null);
  const [changing, setChanging] = useState(false);
  const changingRef = useRef(false);

  // The form takes the focus when it opens, and gives it back to its button when it closes (A11Y-6).
  const wasOpen = useRef(false);
  useEffect(() => {
    if (open) document.getElementById('current-password')?.focus();
    else if (wasOpen.current) openButton.current?.focus();
    wasOpen.current = open;
  }, [open]);

  const close = () => {
    setOpen(false);
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setIssues({});
    setRefusal(null);
  };

  const sendResetLink = async () => {
    if (!email || sendingReset || sendingResetRef.current) return;
    sendingResetRef.current = true;
    setSendingReset(true);
    try {
      await sendStaffPasswordResetEmail(tenant, token, `${window.location.origin}${base}/reset-password`);
      toast.success(t('resetSent'), { description: t('resetSentDescription', { email }) });
    } catch (caught) {
      logApiError(caught);
      toast.error(t('resetFailed'), {
        description: caught instanceof ApiRequestError ? caught.message : t('resetFailedDescription'),
      });
    } finally {
      sendingResetRef.current = false;
      setSendingReset(false);
    }
  };

  const changePassword = async (event: React.FormEvent) => {
    event.preventDefault();
    if (changingRef.current) return;
    setRefusal(null);

    const found = passwordChangeIssues({ currentPassword, newPassword, confirmPassword });
    setIssues(found);
    const firstInvalid = found.currentPassword
      ? 'current-password'
      : found.newPassword
        ? 'new-password'
        : found.confirmPassword
          ? 'confirm-password'
          : null;
    if (firstInvalid) {
      document.getElementById(firstInvalid)?.focus();
      return;
    }

    changingRef.current = true;
    setChanging(true);
    try {
      await changeStaffPassword(tenant, token, { currentPassword, newPassword });
    } catch (caught) {
      logApiError(caught);
      if (caught instanceof ApiRequestError && caught.code === 'STAFF_CURRENT_PASSWORD_INCORRECT') {
        setIssues({ currentPassword: 'required' });
        setRefusal(caught.message);
        document.getElementById('current-password')?.focus();
      } else {
        setRefusal(caught instanceof ApiRequestError ? caught.message : tPassword('failed'));
      }
      changingRef.current = false;
      setChanging(false);
      return;
    }

    /*
      The change ended every session of the account, this tab's included (the
      server bumped its token version). The form stays locked until the page moves.
    */
    await signOutAndGo(signInAfterPasswordChange(base));
  };

  const issueText = {
    currentPassword: issues.currentPassword ? (refusal ?? tPassword('currentRequired')) : undefined,
    newPassword:
      issues.newPassword === 'tooLong'
        ? tPassword('tooLong')
        : issues.newPassword === 'tooShort'
          ? tAuth('passwordTooShort')
          : undefined,
    confirmPassword: issues.confirmPassword ? tAuth('passwordsDontMatch') : undefined,
  };

  return (
    <SettingsCard
      icon={KeyRound}
      title={t('heading')}
      hint={t('hint')}
      bodyClassName="space-y-4"
      actions={<Badge variant="soft-success">{t('protected')}</Badge>}
    >
      <div className="flex flex-col gap-4 rounded-lg border border-border/70 bg-muted/20 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <p className="text-sm font-semibold text-foreground">{t('account')}</p>
          <p className="text-xs text-muted-foreground">{t('resetHint')}</p>
        </div>

        <Button type="button" onClick={sendResetLink} disabled={sendingReset || loading || !email}>
          {sendingReset ? (
            <>
              <Loader2 className="me-2 size-4 animate-spin" />
              {t('sendingReset')}
            </>
          ) : (
            <>
              <Send className="me-2 size-4" />
              {t('sendReset')}
            </>
          )}
        </Button>
      </div>

      <div className="flex flex-col gap-4 rounded-lg border border-border/70 bg-muted/20 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <p className="text-sm font-semibold text-foreground">{tPassword('label')}</p>
          <p className="text-xs text-muted-foreground">{tPassword('description')}</p>
        </div>
        {!open && (
          <Button ref={openButton} type="button" variant="outline" size="sm" onClick={() => setOpen(true)}>
            <Lock className="me-2 size-3.5" aria-hidden />
            {tPassword('open')}
          </Button>
        )}
      </div>

      {open && (
        <form noValidate onSubmit={changePassword} className="space-y-4 rounded-lg border border-primary/20 bg-muted/20 p-4">
          <AlignedFieldGrid>
            <SettingsField
              label={tPassword('current')}
              htmlFor="current-password"
              error={issueText.currentPassword}
              required
            >
              <Input
                id="current-password"
                type="password"
                autoComplete="current-password"
                value={currentPassword}
                invalid={Boolean(issueText.currentPassword)}
                aria-required
                onChange={(e) => {
                  setCurrentPassword(e.target.value);
                  setIssues((was) => ({ ...was, currentPassword: undefined }));
                  setRefusal(null);
                }}
              />
            </SettingsField>
            <SettingsField label={tAuth('newPassword')} htmlFor="new-password" error={issueText.newPassword} required>
              <Input
                id="new-password"
                type="password"
                autoComplete="new-password"
                value={newPassword}
                invalid={Boolean(issueText.newPassword)}
                aria-required
                onChange={(e) => {
                  setNewPassword(e.target.value);
                  setIssues((was) => ({ ...was, newPassword: undefined }));
                }}
              />
            </SettingsField>
            <SettingsField
              label={tAuth('confirmPassword')}
              htmlFor="confirm-password"
              error={issueText.confirmPassword}
              required
            >
              <Input
                id="confirm-password"
                type="password"
                autoComplete="new-password"
                value={confirmPassword}
                invalid={Boolean(issueText.confirmPassword)}
                aria-required
                onChange={(e) => {
                  setConfirmPassword(e.target.value);
                  setIssues((was) => ({ ...was, confirmPassword: undefined }));
                }}
              />
            </SettingsField>
          </AlignedFieldGrid>

          <p className="text-xs text-muted-foreground">{tPassword('signsOut')}</p>

          {refusal && !issues.currentPassword ? (
            <Alert variant="destructive" live="alert">
              {refusal}
            </Alert>
          ) : null}

          <div className="flex items-center gap-3 pt-1">
            <Button type="submit" disabled={changing}>
              {changing ? (
                <>
                  <Loader2 className="me-2 size-4 animate-spin" aria-hidden />
                  {tPassword('submitting')}
                </>
              ) : (
                <>
                  <KeyRound className="me-2 size-4" aria-hidden />
                  {tPassword('submit')}
                </>
              )}
            </Button>
            <Button type="button" variant="ghost" disabled={changing} onClick={close}>
              {tPassword('cancel')}
            </Button>
          </div>
        </form>
      )}
    </SettingsCard>
  );
}
