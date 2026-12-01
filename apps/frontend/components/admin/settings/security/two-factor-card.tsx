'use client';

import { useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Check, Copy, Loader2, Lock, QrCode, ShieldCheck, Smartphone } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { ApiRequestError, confirmStaffTotpEnrolment, logApiError } from '@/lib/api-client';
import { signInAfterSecondFactorChange } from '@/lib/password-change';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/components/ui/toast';
import { SettingsCard } from '../settings-ui';
import { DisableTwoFactorDialog, EnrolTwoFactorDialog } from './two-factor-dialogs';
import { useSignOutAndGo } from './use-sign-out-and-go';

/** The refusals said in the server's own words; anything else reads as a wrong code, as it did. */
const WORDED_REFUSALS = new Set(['TOTP_CODE_REUSED', 'TOTP_LOCKED', 'TOTP_ENROLMENT_NOT_STARTED', 'TOTP_ENROLMENT_CHANGED']);

/**
 * «التحقق بخطوتين» on «أمان الحساب»: whether a second factor is on, setting one up (the confirmation dialog, then
 * the key and the code that confirms it), and removing it (PAGE-15: moved out of `security-section.tsx`, its words in
 * `accountSecurity.twoFactor` and `settings.ownAccount`). Confirming or removing a factor ends every session.
 */
export function TwoFactorCard({
  tenant,
  token,
  base,
  email,
  enabled,
}: {
  tenant: string;
  token: string;
  base: string;
  /** The account's address as read; '' while it is not. Names the account in a key URI the server did not send. */
  email: string;
  /**
   * Whether a factor is confirmed, or null until the account has been read. Until it is the card offers nothing:
   * shown as off, its «إعداد» would enrol a new secret over a confirmed one.
   */
  enabled: boolean | null;
}): React.JSX.Element {
  const t = useTranslations('accountSecurity.twoFactor');
  const tAccount = useTranslations('settings.ownAccount');
  const toast = useToast();
  const signOutAndGo = useSignOutAndGo(tenant, token);
  const known = enabled !== null;
  const on = enabled === true;

  const [showSetup, setShowSetup] = useState(false);
  const [secret, setSecret] = useState('');
  const [keyUri, setKeyUri] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [copied, setCopied] = useState(false);
  const [enrolling, setEnrolling] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  // SUBMIT-04: checked and set before the state, released when the write fails.
  const confirmingRef = useRef(false);
  const [enrolOpen, setEnrolOpen] = useState(false);
  const [disableOpen, setDisableOpen] = useState(false);

  const confirm = async () => {
    if (code.length !== 6 || confirming || confirmingRef.current) return;
    confirmingRef.current = true;
    setConfirming(true);
    setConfirmError(null);
    try {
      await confirmStaffTotpEnrolment(tenant, token, { token: code });
    } catch (caught) {
      logApiError(caught);
      const message =
        caught instanceof ApiRequestError && caught.code && WORDED_REFUSALS.has(caught.code)
          ? caught.message
          : t('invalidCode');
      setConfirmError(message);
      toast.error(message);
      setConfirming(false);
      confirmingRef.current = false;
      return;
    }
    // Every session of the account ended, this one included; the button stays busy until the page moves.
    await signOutAndGo(signInAfterSecondFactorChange(base, 'on'));
  };

  return (
    <>
      <SettingsCard
        icon={ShieldCheck}
        title={t('heading')}
        hint={t('hint')}
        actions={
          !known ? null : on ? (
            <Badge variant="soft-success">{t('protected')}</Badge>
          ) : (
            <Badge variant="soft-warning">{t('recommended')}</Badge>
          )
        }
      >
        <div className="space-y-4">
          <div className="flex flex-col gap-4 rounded-lg border border-border/70 bg-muted/20 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3.5">
              <div
                className={cn(
                  'flex size-10 shrink-0 items-center justify-center rounded-lg',
                  on ? 'bg-success/15 text-success' : 'bg-primary/10 text-primary',
                )}
              >
                <Smartphone className="size-5" />
              </div>
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <p className="text-sm font-semibold text-foreground">{t('app')}</p>
                  {on ? (
                    <Badge variant="soft-success" className="px-1.5 py-0 text-xs">
                      {t('active')}
                    </Badge>
                  ) : null}
                </div>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {on ? t('onDescription') : t('offDescription')}
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <Button
                type="button"
                variant={on ? 'outline' : 'default'}
                size="sm"
                disabled={enrolling || !known}
                onClick={() => {
                  if (showSetup) {
                    setShowSetup(false);
                    return;
                  }
                  // Through the confirmation dialog either way (SEC-02).
                  setEnrolOpen(true);
                }}
              >
                {enrolling ? <Loader2 className="me-2 size-3.5 animate-spin" /> : <QrCode className="me-2 size-3.5" />}
                {showSetup ? t('closeSetup') : on ? t('reconfigure') : t('setUp')}
              </Button>

              {on ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                  onClick={() => setDisableOpen(true)}
                >
                  {t('disable')}
                </Button>
              ) : null}
            </div>
          </div>

          {showSetup && (
            <div className="space-y-5 rounded-lg border border-primary/20 bg-muted/20 p-5">
              <div className="grid items-center gap-6 md:grid-cols-[168px_1fr]">
                <div className="flex flex-col items-center justify-center gap-2.5 rounded-lg border border-border bg-white p-3 text-center shadow-sm">
                  <div className="flex min-h-[136px] min-w-[136px] items-center justify-center rounded-lg bg-white p-1">
                    {enrolling || !secret ? (
                      <Skeleton className="size-[136px] rounded-lg" />
                    ) : (
                      <QRCodeSVG
                        value={
                          keyUri ||
                          `otpauth://totp/Mechanization:${encodeURIComponent(email || 'Admin')}?secret=${secret}&issuer=Mechanization&algorithm=SHA1&digits=6&period=30`
                        }
                        size={136}
                        level="M"
                        bgColor="#ffffff"
                        fgColor="#0f172a"
                        includeMargin={false}
                      />
                    )}
                  </div>
                  <span className="text-xs font-semibold text-foreground">{t('scan')}</span>
                </div>

                <div className="space-y-3.5">
                  <div>
                    <h4 className="text-sm font-semibold text-foreground">{t('addTitle')}</h4>
                    <p className="mt-0.5 text-xs text-muted-foreground">{t('addHint')}</p>
                  </div>

                  <div className="flex max-w-sm items-center gap-2">
                    {enrolling || !secret ? (
                      <Skeleton className="h-8 flex-1 rounded-lg" />
                    ) : (
                      <>
                        <div className="flex-1 select-all rounded-lg border bg-background px-3 py-1.5 text-center font-mono text-xs font-semibold tracking-widest text-foreground">
                          {secret.match(/.{1,4}/g)?.join(' ') ?? secret}
                        </div>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          aria-label={t('copyKey')}
                          onClick={() => {
                            void navigator.clipboard.writeText(secret);
                            setCopied(true);
                            setTimeout(() => setCopied(false), 2000);
                          }}
                        >
                          {copied ? <Check className="size-3.5 text-success" /> : <Copy className="size-3.5" />}
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              </div>

              <div className="space-y-3 border-t border-border/60 pt-4">
                <div>
                  <h4 className="text-sm font-semibold text-foreground">{t('verifyTitle')}</h4>
                  <p className="mt-0.5 text-xs text-muted-foreground">{t('verifyHint')}</p>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <div className="w-44">
                    <Input
                      id="totp-code"
                      inputMode="numeric"
                      dir="ltr"
                      maxLength={6}
                      value={code}
                      onChange={(e) => {
                        setCode(e.target.value.replace(/\D/g, ''));
                        setConfirmError(null);
                      }}
                      placeholder="000 000"
                      className="text-center font-mono text-base tracking-[0.35em]"
                    />
                  </div>

                  <Button type="button" disabled={code.length !== 6 || confirming || !secret} onClick={() => void confirm()}>
                    {confirming ? (
                      <>
                        <Loader2 className="me-2 size-3.5 animate-spin" />
                        {t('verifying')}
                      </>
                    ) : (
                      <>
                        <Lock className="me-2 size-3.5" />
                        {t('activate')}
                      </>
                    )}
                  </Button>

                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setShowSetup(false);
                      setCode('');
                      setConfirmError(null);
                    }}
                  >
                    {t('cancel')}
                  </Button>
                </div>

                <p className="text-xs text-muted-foreground">{tAccount('confirmSignsOut')}</p>

                {confirmError && <p className="mt-1 text-xs font-medium text-destructive">{confirmError}</p>}
              </div>
            </div>
          )}
        </div>
      </SettingsCard>

      <DisableTwoFactorDialog
        open={disableOpen}
        onOpenChange={setDisableOpen}
        tenant={tenant}
        token={token}
        base={base}
      />
      <EnrolTwoFactorDialog
        open={enrolOpen}
        onOpenChange={setEnrolOpen}
        tenant={tenant}
        token={token}
        enabled={on}
        onBusyChange={setEnrolling}
        onEnrolled={(key) => {
          setSecret(key.secret);
          setKeyUri(key.keyUri);
          setShowSetup(true);
          setCode('');
          setConfirmError(null);
          toast.info(t('ready'), { description: t('readyDescription') });
        }}
      />
    </>
  );
}
