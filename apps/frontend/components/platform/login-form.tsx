'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Eye, EyeOff, Loader2, ShieldCheck } from 'lucide-react';
import { LanguageSwitcher } from '@/components/language-switcher';
import { ThemeToggle } from '@/components/theme-toggle';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { ApiRequestError, logApiError } from '@/lib/api/core';
import { signInPlatform } from '@/lib/platform-api-client';
import { consoleDestination } from '@/lib/platform-paths';
import { usePlatformSession } from '@/lib/use-platform-session';
import type { Locale } from '@/i18n/routing';

/**
 * The console's sign-in (docs/platform-admin-plan.md §4.4): email, password and the current authenticator
 * code, in one step, because the server answers one refusal whichever of the three was wrong and never says
 * which. A refusal is shown as the words for its code (`error.message`: the wrong details, a locked second
 * factor and its minutes, an origin the API does not trust), never the server's own text.
 *
 * One press is one request (the in-flight ref is set before the busy state), and after a sign-in the form
 * stays locked until the page moves on. The code is cleared after a refusal, since it is good once. A
 * session already in this tab's memory sends the visitor straight on.
 */
export function LoginForm({ locale, next }: { locale: Locale; next?: string }) {
  const t = useTranslations('platform.login');
  const brand = useTranslations('platform')('brand');
  const router = useRouter();
  const session = usePlatformSession();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);

  useEffect(() => {
    if (session) router.replace(consoleDestination(locale, next));
  }, [session, locale, next, router]);

  async function submit() {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError(null);
    try {
      await signInPlatform({ email: email.trim(), password, totpCode: code });
      router.replace(consoleDestination(locale, next));
    } catch (caught) {
      logApiError(caught);
      setError(caught instanceof ApiRequestError ? caught.message : t('failed'));
      setCode('');
      inFlight.current = false;
      setBusy(false);
    }
  }

  const ready = email.trim() !== '' && password !== '' && code.length === 6;

  return (
    <div className="flex min-h-dvh flex-col bg-muted/30">
      <header className="flex items-center justify-between gap-3 px-4 py-4 sm:px-6">
        <span className="flex items-center gap-2 text-sm font-semibold">
          <ShieldCheck className="size-5 text-primary" aria-hidden />
          {brand}
        </span>
        <div className="flex items-center gap-1">
          <LanguageSwitcher currentLocale={locale} variant="toggle" />
          <ThemeToggle />
        </div>
      </header>

      <main className="flex flex-1 items-center justify-center px-4 pb-16">
        <Card className="w-full max-w-sm">
          <CardContent className="space-y-6 p-6 sm:p-8">
            <div className="space-y-1.5">
              <h1 className="text-xl font-bold tracking-tight">{t('title')}</h1>
              <p className="text-sm text-muted-foreground">{t('description')}</p>
            </div>

            {error ? (
              <Alert variant="destructive" live="alert">
                {error}
              </Alert>
            ) : null}

            <form
              className="space-y-4"
              onSubmit={(event) => {
                event.preventDefault();
                if (ready) void submit();
              }}
            >
              <Field label={t('email')} htmlFor="platform-email" required>
                <Input
                  id="platform-email"
                  type="email"
                  autoComplete="username"
                  autoFocus
                  required
                  dir="ltr"
                  className="text-start"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                />
              </Field>

              <Field label={t('password')} htmlFor="platform-password" required>
                <div className="relative">
                  <Input
                    id="platform-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    required
                    dir="ltr"
                    className="pe-11 text-start"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((shown) => !shown)}
                    aria-label={showPassword ? t('hidePassword') : t('showPassword')}
                    aria-pressed={showPassword}
                    className="absolute inset-y-0 end-0 flex w-11 items-center justify-center rounded-e-md text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {showPassword ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
                  </button>
                </div>
              </Field>

              <Field label={t('code')} htmlFor="platform-code" required>
                <Input
                  id="platform-code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  required
                  dir="ltr"
                  className="text-center text-lg font-semibold tabular-nums tracking-widest"
                  value={code}
                  onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
                />
              </Field>

              <Button type="submit" className="w-full" disabled={busy || !ready}>
                {busy ? (
                  <>
                    <Loader2 className="size-4 animate-spin" aria-hidden />
                    {t('submitting')}
                  </>
                ) : (
                  t('submit')
                )}
              </Button>
            </form>

            <p className="border-t pt-4 text-xs leading-relaxed text-muted-foreground">{t('help')}</p>
          </CardContent>
        </Card>
      </main>
    </div>
  );
}
