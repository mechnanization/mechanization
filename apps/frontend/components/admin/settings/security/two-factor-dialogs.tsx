'use client';

import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Loader2, ShieldAlert, ShieldCheck } from 'lucide-react';
import { ApiRequestError, beginStaffTotpEnrolment, disableStaffTotp, logApiError } from '@/lib/api-client';
import { signInAfterSecondFactorChange } from '@/lib/password-change';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { SettingsField } from '../settings-ui';
import { useSignOutAndGo } from './use-sign-out-and-go';

/** Six digits typed into a code box, anything else dropped. */
const digitsOnly = (value: string) => value.replace(/\D/g, '');

/**
 * The confirmation in front of a new authenticator key, first or again (SEC-02): the server asks for the password
 * before it issues a secret, and for the current code too while a factor is confirmed. Its fields are cleared each
 * time it opens (PAGE-15: moved out of `security-section.tsx`).
 */
export function EnrolTwoFactorDialog({
  open,
  onOpenChange,
  tenant,
  token,
  enabled,
  onEnrolled,
  onBusyChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tenant: string;
  token: string;
  /** A factor is confirmed: the current code is asked as well. */
  enabled: boolean;
  onEnrolled: (key: { secret: string; keyUri: string }) => void;
  onBusyChange: (busy: boolean) => void;
}): React.JSX.Element {
  const t = useTranslations('accountSecurity.twoFactor');
  const tAccount = useTranslations('settings.ownAccount');
  const tCommon = useTranslations('common');
  const [password, setPassword] = useState('');
  /** The code from the app in use, asked only while a factor is confirmed (SEC-02). */
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // SUBMIT-04: checked and set before the state, released when the write settles.
  const reconfiguringRef = useRef(false);

  useEffect(() => {
    if (!open) return;
    setPassword('');
    setCode('');
    setError(null);
  }, [open]);

  const setWorking = (working: boolean) => {
    setBusy(working);
    onBusyChange(working);
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (reconfiguringRef.current) return;
    if (!password || busy) {
      setError(t('passwordRequired'));
      return;
    }
    reconfiguringRef.current = true;
    setWorking(true);
    setError(null);
    try {
      const key = await beginStaffTotpEnrolment(tenant, token, {
        currentPassword: password,
        totpToken: enabled ? code || undefined : undefined,
      });
      onEnrolled({ secret: key.secret, keyUri: key.keyUri });
      onOpenChange(false);
      setPassword('');
      setCode('');
    } catch (caught) {
      logApiError(caught);
      // The API's own words: a wrong password, a missing or wrong code, a lockout.
      setError(caught instanceof ApiRequestError ? caught.message : t('reconfigureFailed'));
    } finally {
      setWorking(false);
      reconfiguringRef.current = false;
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent closeLabel={tCommon('close')} className="sm:max-w-md">
        <form onSubmit={submit}>
          <DialogHeader>
            <div className="flex items-center gap-3">
              <div className="flex size-10 items-center justify-center rounded-full bg-primary/10 text-primary">
                <ShieldCheck className="size-5" />
              </div>
              <div>
                <DialogTitle>{enabled ? t('reconfigureTitle') : tAccount('setupTitle')}</DialogTitle>
                <DialogDescription className="mt-1">
                  {enabled ? tAccount('reconfigureDescription') : tAccount('setupDescription')}
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          <div className="my-5 space-y-3">
            <SettingsField label={t('currentPassword')} htmlFor="reconfigure-2fa-password" error={error ?? undefined}>
              <Input
                id="reconfigure-2fa-password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  setError(null);
                }}
                placeholder="••••••••"
                autoFocus
                required
              />
            </SettingsField>
            {enabled ? (
              <SettingsField label={tAccount('currentCode')} htmlFor="reconfigure-2fa-code">
                <Input
                  id="reconfigure-2fa-code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  dir="ltr"
                  maxLength={6}
                  value={code}
                  onChange={(e) => {
                    setCode(digitsOnly(e.target.value));
                    setError(null);
                  }}
                  placeholder="000 000"
                  className="text-center font-mono tracking-[0.35em]"
                  required
                />
              </SettingsField>
            ) : null}
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button type="button" variant="ghost" disabled={busy} onClick={() => onOpenChange(false)}>
              {t('cancel')}
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? (
                <>
                  <Loader2 className="me-2 size-4 animate-spin" />
                  {t('unlocking')}
                </>
              ) : (
                t('unlock')
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Removing the second factor: the password and the current code, then every session of the account ends and the
 * page goes to sign-in (SEC-02). Its fields are cleared each time it opens (PAGE-15: moved out of
 * `security-section.tsx`).
 */
export function DisableTwoFactorDialog({
  open,
  onOpenChange,
  tenant,
  token,
  base,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tenant: string;
  token: string;
  base: string;
}): React.JSX.Element {
  const t = useTranslations('accountSecurity.twoFactor');
  const tAccount = useTranslations('settings.ownAccount');
  const tCommon = useTranslations('common');
  const signOutAndGo = useSignOutAndGo(tenant, token);
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const disablingRef = useRef(false);

  useEffect(() => {
    if (!open) return;
    setPassword('');
    setCode('');
    setError(null);
  }, [open]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (disablingRef.current) return;
    if (!password || busy) {
      setError(t('passwordRequired'));
      return;
    }
    disablingRef.current = true;
    setBusy(true);
    setError(null);
    try {
      await disableStaffTotp(tenant, token, { currentPassword: password, totpToken: code || undefined });
    } catch (caught) {
      logApiError(caught);
      // The API's own words: a wrong password, a missing or wrong code, a lockout.
      setError(caught instanceof ApiRequestError ? caught.message : t('disableFailed'));
      setBusy(false);
      disablingRef.current = false;
      return;
    }
    // Every session of the account ended, this one included; the form stays locked until the page moves.
    await signOutAndGo(signInAfterSecondFactorChange(base, 'off'));
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent closeLabel={tCommon('close')} className="sm:max-w-md">
        <form onSubmit={submit}>
          <DialogHeader>
            <div className="flex items-center gap-3">
              <div className="flex size-10 items-center justify-center rounded-full bg-destructive/10 text-destructive">
                <ShieldAlert className="size-5" />
              </div>
              <div>
                <DialogTitle>{t('disableTitle')}</DialogTitle>
                <DialogDescription className="mt-1">{tAccount('disableDescription')}</DialogDescription>
              </div>
            </div>
          </DialogHeader>

          <div className="my-5 space-y-3">
            <SettingsField label={t('currentPassword')} htmlFor="disable-2fa-password" error={error ?? undefined}>
              <Input
                id="disable-2fa-password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  setError(null);
                }}
                placeholder="••••••••"
                autoFocus
                required
              />
            </SettingsField>
            <SettingsField label={tAccount('currentCode')} htmlFor="disable-2fa-code">
              <Input
                id="disable-2fa-code"
                inputMode="numeric"
                autoComplete="one-time-code"
                dir="ltr"
                maxLength={6}
                value={code}
                onChange={(e) => {
                  setCode(digitsOnly(e.target.value));
                  setError(null);
                }}
                placeholder="000 000"
                className="text-center font-mono tracking-[0.35em]"
                required
              />
            </SettingsField>
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button type="button" variant="ghost" disabled={busy} onClick={() => onOpenChange(false)}>
              {t('cancel')}
            </Button>
            <Button type="submit" variant="destructive" disabled={busy}>
              {busy ? (
                <>
                  <Loader2 className="me-2 size-4 animate-spin" />
                  {t('disabling')}
                </>
              ) : (
                t('confirmDisable')
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
