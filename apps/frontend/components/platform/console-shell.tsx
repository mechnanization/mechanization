'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Loader2, LogOut, ShieldCheck } from 'lucide-react';
import { LanguageSwitcher } from '@/components/language-switcher';
import { ThemeToggle } from '@/components/theme-toggle';
import { Button, buttonVariants } from '@/components/ui/button';
import { HeaderBackContext, type HeaderBack } from '@/components/admin/header-back-link';
import { ConsoleNav } from '@/components/platform/console-nav';
import { BackLink } from '@/components/ui/back-link';
import { ErrorState, LoadingState } from '@/components/ui/states';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useToast } from '@/components/ui/toast';
import { logApiError } from '@/lib/api/core';
import { signOutPlatform } from '@/lib/platform-api-client';
import { CONSOLE_TAB_STORE, consoleHref, consoleLoginHref } from '@/lib/platform-paths';
import { clearTabSearches } from '@/lib/tab-search';
import { usePlatformGate } from '@/lib/use-platform-session';
import { cn } from '@/lib/utils';
import type { Locale } from '@/i18n/routing';

/**
 * The frame of every console page behind the sign-in: the gate, then a header with the brand, who is
 * signed in, the language, the theme and «تسجيل الخروج», and under it the console's sections
 * (`ConsoleNav`; docs/platform-admin-plan.md §9.5).
 *
 * The gate (`usePlatformGate`) asks the server for a session with the refresh cookie when the tab has none,
 * and sends the operator to the sign-in page when there is none to be had. A server that cannot be reached
 * is told as that, with a retry: it is not a sign-out. Nothing here reads the staff session or any storage.
 *
 * Sign-out ends the server's session and the one in memory; if the server could not be reached the memory is
 * cleared anyway and the operator is told so, since the server's idle limit ends the rest. One press is one
 * request.
 */
export function ConsoleShell({ locale, children }: { locale: Locale; children: React.ReactNode }) {
  const t = useTranslations('platform');
  const router = useRouter();
  const toast = useToast();
  const { status, session, retry } = usePlatformGate(locale);
  const [signingOut, setSigningOut] = useState(false);
  /** The open page's way back, if it declared one (`HeaderBackLink`); the header draws it, as the staff portal's does (PRIM-2). */
  const [back, setBack] = useState<HeaderBack | null>(null);
  const inFlight = useRef(false);

  async function signOut() {
    if (inFlight.current) return;
    inFlight.current = true;
    setSigningOut(true);
    try {
      await signOutPlatform();
    } catch (caught) {
      logApiError(caught);
      toast.warning(t('shell.signOutUnreachable'));
    }
    // The lists' remembered searches belong to this operator's visit, as a municipality's do to a staff session.
    clearTabSearches(CONSOLE_TAB_STORE);
    router.replace(consoleLoginHref(locale));
  }

  if (status === 'checking') {
    return <LoadingState fullHeight label={t('gate.checking')} />;
  }
  if (status === 'unreachable') {
    return (
      <ErrorState
        offline
        title={t('gate.unreachableTitle')}
        description={t('gate.unreachableBody')}
        onRetry={retry}
        retryLabel={t('gate.retry')}
      />
    );
  }

  return (
    <div className="flex min-h-dvh flex-col bg-muted/30">
      <div className="sticky top-0 z-30">
      <header className="flex h-14 items-center justify-between gap-3 border-b bg-background px-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-1">
          {back ? (
            <>
              <Tooltip>
                <TooltipTrigger asChild>
                  <BackLink
                    fallbackHref={back.fallbackHref}
                    label={back.label}
                    labelClassName="sr-only md:not-sr-only"
                    className={cn(buttonVariants({ variant: 'ghost' }), 'shrink-0 px-3 text-muted-foreground coarse:px-4')}
                  />
                </TooltipTrigger>
                <TooltipContent className="md:hidden">{back.label}</TooltipContent>
              </Tooltip>
              <span aria-hidden className="mx-1 h-5 w-px shrink-0 bg-border" />
            </>
          ) : null}
          <Link href={consoleHref(locale)} className="flex min-w-0 items-center gap-2 text-sm font-semibold">
            <ShieldCheck className="size-5 shrink-0 text-primary" aria-hidden />
            <span className="truncate">{t('brand')}</span>
          </Link>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <span className="hidden max-w-48 truncate px-2 text-sm text-muted-foreground sm:block">{session?.operator.displayName}</span>
          <LanguageSwitcher currentLocale={locale} variant="toggle" />
          <ThemeToggle />
          <Button variant="ghost" size="sm" onClick={() => void signOut()} disabled={signingOut} aria-label={t('shell.signOut')}>
            {signingOut ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <LogOut className="size-4 rtl:-scale-x-100" aria-hidden />}
            <span className="hidden sm:inline">{signingOut ? t('shell.signingOut') : t('shell.signOut')}</span>
          </Button>
        </div>
      </header>
      <ConsoleNav locale={locale} />
      </div>
      <main className="w-full flex-1 space-y-6 px-4 py-6 sm:px-6 lg:px-8">
        <HeaderBackContext.Provider value={setBack}>{children}</HeaderBackContext.Provider>
      </main>
    </div>
  );
}
