'use client';

import { usePathname, useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  BadgeDollarSign,
  ChevronLeft,
  Languages,
  LogOut,
  Menu,
  Monitor,
  Moon,
  Search,
  ShieldCheck,
  Sun,
  User,
} from 'lucide-react';
import { useTheme } from 'next-themes';
import { useEffect, useState } from 'react';
import type { HeaderBack } from '@/components/admin/header-back-link';
import { canAccessPath, localizedLabel, pageNavItem } from '@/components/admin/nav';
import { NotificationsBell } from '@/components/admin/notifications-bell';
import { LanguageSwitcher } from '@/components/language-switcher';
import { BackLink } from '@/components/ui/back-link';
import { Button, buttonVariants } from '@/components/ui/button';
import { ActionTooltip, Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { getLabels } from '@mechanization/shared-schemas';
import { enabledFeaturesOf, useFeatureShown, useTenantFeatures } from '@/lib/tenant-features';
import { logoutStaff, type Session } from '@/lib/api-client';
import { clearSession } from '@/lib/session';
import { cn } from '@/lib/utils';

/**
 * The bar across the top of every staff screen.
 *
 * There was no header at all before this: the sidebar carried navigation, the
 * theme toggle, the language switch and sign-out, and each page re-stated its
 * own name in its `PageHeader` with nothing above it. That left three problems
 * this fixes together — a phone had no way to reach navigation once the rail
 * was hidden, there was no persistent place for a search that spans sections,
 * and "which municipality am I signed into, as whom" was answerable only by
 * opening a page that happened to say so.
 *
 * Sticky rather than fixed: the sidebar is a flex sibling, so a fixed header
 * would need its inset-inline-start hard-coded to the rail's width and kept in
 * sync with the collapse toggle. Sticky inside the scrolling column costs none
 * of that and behaves correctly at every rail width.
 */
export function AdminHeader({
  tenant,
  locale,
  adminPath,
  tenantName,
  session,
  back,
  onOpenDrawer,
  onOpenSearch,
}: {
  tenant: string;
  locale: string;
  adminPath: string;
  tenantName: string | undefined;
  session: Session | null;
  /** The open page's way back, if it declared one (`HeaderBackLink`). */
  back: HeaderBack | null;
  onOpenDrawer: () => void;
  /** Opens the command palette — the record search a clerk reaches for most. */
  onOpenSearch: () => void;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { theme, setTheme } = useTheme();
  const base = `/${tenant}/${locale}/${adminPath}`;
  const role = session?.user.role;
  const features = enabledFeaturesOf(useTenantFeatures());
  const active = pageNavItem(pathname, base, role, features);
  // The bell's work is the payments waiting for review: Fees'. Unmounted with Fees off, so it does not poll an API that answers 404.
  const feesShown = useFeatureShown('fees');

  // Nothing theme-dependent renders until after hydration: the server cannot
  // know the stored choice, so marking the current radio item on the first
  // render is a guaranteed mismatch.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  /** A detail route — `/citizens/:id` — sits one level under its section. */
  const onDetailRoute = Boolean(active && pathname !== `${base}${active.path}`);

  /*
   * What the last crumb says.
   *
   * It read «التفاصيل» for every sub-route, which is wrong on exactly the two
   * that are not details: `/citizens/new` is a blank form and
   * `/citizens/:id/edit` is that form filled in. A clerk halfway through
   * entering a resident was told they were looking at that resident's details,
   * which is the one thing the page is not.
   */
  const leafLabel = ((): string => {
    const last = (pathname ?? '').split('/').filter(Boolean).pop();
    if (last === 'new') return locale === 'en' ? 'New' : 'جديد';
    if (last === 'edit') return locale === 'en' ? 'Edit' : 'تعديل';
    return locale === 'en' ? 'Details' : 'التفاصيل';
  })();

  function switchLanguage(): void {
    const other = locale === 'ar' ? 'en' : 'ar';
    // Swaps only the locale segment, so switching language keeps whatever page
    // (and sub-route, e.g. a citizen's id) is open rather than bouncing back
    // to the dashboard.
    router.push((pathname ?? base).replace(`/${tenant}/${locale}/`, `/${tenant}/${other}/`));
  }

  /*
   * Ends the session on the server first, then here — and here always.
   *
   * Clearing storage alone used to be the whole of signing out. With a refresh
   * cookie it would leave a live session behind on the API — the access token
   * good for the rest of its idle window, and the cookie able to renew it for
   * any tab still holding one. So the server is asked to end it, with the token
   * this header was rendered with: this tab's account as of its last
   * navigation, rather than whatever storage holds by the time the menu is
   * pressed, which another account's sign-in may have replaced. Whatever that
   * request does — times out, finds no route on an older API — the local
   * sign-out still happens: a clerk who pressed «تسجيل الخروج» on a shared PC
   * must never be left signed in because the network was down.
   */
  async function signOut(): Promise<void> {
    try {
      await logoutStaff(tenant, session?.accessToken);
    } catch {
      // Deliberately ignored; see above.
    }
    clearSession(tenant);
    router.replace(`${base}/login`);
  }

  const rawDisplayName = session?.user.name ?? '';
  const labels = getLabels(locale);
  // If the stored username is the default 'مدير النظام' or blank, translate it
  const displayName =
    locale === 'en' && (rawDisplayName === 'مدير النظام' || !rawDisplayName)
      ? (role ? labels.staffRole?.[role as never] ?? 'System Administrator' : 'Administrator')
      : (rawDisplayName || (locale === 'en' ? 'User' : 'مستخدم'));

  return (
    <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center gap-1 border-b bg-background/95 px-3 backdrop-blur supports-[backdrop-filter]:bg-background/80 sm:px-4">
      <Button
        variant="ghost"
        size="icon"
        className="shrink-0 lg:hidden"
        onClick={onOpenDrawer}
        aria-label={locale === 'en' ? 'Open Menu' : 'فتح القائمة'}
      >
        <Menu className="size-5" />
      </Button>

      {/*
        The page's way back, at the start of the bar where it stays while the
        page scrolls. The arrow alone below `xl`, where the search field, the
        account name and the crumbs already fill the bar: the label stays in
        the link for a screen reader and shows as the tooltip. Written out from
        `xl`, where the tooltip would only repeat it.
      */}
      {back ? (
        <>
          <Tooltip>
            <TooltipTrigger asChild>
              <BackLink
                fallbackHref={back.fallbackHref}
                label={back.label}
                labelClassName="sr-only xl:not-sr-only"
                className={cn(buttonVariants({ variant: 'ghost' }), 'shrink-0 px-3 text-muted-foreground coarse:px-4')}
              />
            </TooltipTrigger>
            <TooltipContent className="xl:hidden">{back.label}</TooltipContent>
          </Tooltip>
          <span aria-hidden className="mx-1 h-5 w-px shrink-0 bg-border" />
        </>
      ) : null}

      {/* Breadcrumb. The municipality's own name is the root rather than a
          generic "الرئيسية": with one portal per tenant, the thing a clerk
          needs confirmed at a glance is *which* municipality's records are on
          screen — the answer to "am I about to edit the wrong town".

          On a phone only the last crumb shows, so the separators hide with the
          crumbs they sit between — left visible, they drew «> >» in front of
          «التفاصيل» with nothing between them. */}
      <nav aria-label={locale === 'en' ? 'Breadcrumb' : 'مسار التنقل'} className="flex min-w-0 items-center gap-1.5 text-sm">
        <Link
          // The admin index, which sends each role to its own landing page: `/dashboard` is the Reporting feature's, and a
          // municipality without it must not be linked to a page that is not there (D3-201).
          href={base}
          className="hidden shrink-0 truncate text-muted-foreground transition-colors hover:text-foreground sm:inline"
        >
          {tenantName ?? (locale === 'en' ? 'Municipality' : 'البلدية')}
        </Link>
        {active ? (
          <>
            <ChevronLeft className="hidden size-4 shrink-0 text-muted-foreground/60 rtl:rotate-180 sm:block" aria-hidden />
            <Link
              href={`${base}${active.path}`}
              className={
                onDetailRoute
                  ? 'hidden shrink-0 text-muted-foreground transition-colors hover:text-foreground sm:inline'
                  : 'truncate font-medium text-foreground'
              }
            >
              {localizedLabel(active, locale)}
            </Link>
          </>
        ) : null}
        {onDetailRoute ? (
          <>
            <ChevronLeft className="hidden size-4 shrink-0 text-muted-foreground/60 rtl:rotate-180 sm:block" aria-hidden />
            <span className="truncate font-medium text-foreground">{leafLabel}</span>
          </>
        ) : null}
      </nav>

      <div className="flex-1" />

      {/*
        Record search: citizens by name, phone or file number, properties by
        cadastral number, and pages. A visible control, not only Ctrl/⌘+K — a
        shortcut is no affordance at all on a phone, and a clerk who has never
        been told it exists never finds it. Full launcher from md up; an icon
        on a phone, where the bar has no room for a field.
      */}
      <Button
        variant="outline"
        size="sm"
        onClick={onOpenSearch}
        className="hidden h-9 w-64 items-center justify-between text-muted-foreground hover:text-foreground md:flex"
        aria-label={locale === 'en' ? 'Search the register' : 'بحث في السجل'}
      >
        <span className="flex items-center gap-2 text-xs">
          <Search className="size-3.5" aria-hidden />
          <span>{locale === 'en' ? 'Search…' : 'بحث في السجل…'}</span>
        </span>
        <kbd className="pointer-events-none inline-flex h-5 select-none items-center gap-1 rounded border bg-muted px-1.5 font-mono text-xs font-medium text-muted-foreground">
          <span className="text-xs">Ctrl</span>K
        </kbd>
      </Button>
      <ActionTooltip label={locale === 'en' ? 'Search the register' : 'بحث في السجل'}>
        <Button
          variant="ghost"
          size="icon"
          onClick={onOpenSearch}
          className="md:hidden"
          aria-label={locale === 'en' ? 'Search the register' : 'بحث في السجل'}
        >
          <Search className="size-4" aria-hidden />
        </Button>
      </ActionTooltip>

      {/* Language Switcher */}
      <LanguageSwitcher variant="toggle" currentLocale={locale} />

      {/* Sits before the account menu rather than after it: this is work
          arriving, and the account menu is the one control on this bar
          that is never about the municipality's records. */}
      {feesShown ? (
        <NotificationsBell
          tenant={tenant}
          token={session?.accessToken}
          role={role}
          base={base}
          locale={locale}
        />
      ) : null}

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" className="shrink-0 gap-2 px-2" aria-label={locale === 'en' ? 'My Account' : 'حسابي'}>
            <span
              aria-hidden
              className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary"
            >
              <User className="size-4" />
            </span>
            <span className="hidden max-w-[12rem] truncate text-sm md:inline">{displayName}</span>
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-60">
          <DropdownMenuLabel className="space-y-0.5">
            <span className="block truncate text-sm font-semibold text-foreground">
              {displayName}
            </span>
            {role ? (
              <span className="block text-xs font-normal">
                {labels.staffRole?.[role as never] ?? role}
              </span>
            ) : null}
          </DropdownMenuLabel>
          <DropdownMenuSeparator />

          {/*
            Only for the roles the sidebar row admits (NAV-09): «مشاهد فقط» has no
            such page, and the menu showed it anyway. `canAccessPath` reads the
            row's own role list, so the two cannot drift; an unknown role sees nothing.
          */}
          {canAccessPath(`${base}/inspector/profile`, base, role) ? (
            <DropdownMenuItem onSelect={() => router.push(`${base}/inspector/profile`)}>
              <BadgeDollarSign className="size-4" aria-hidden />
              <span>{locale === 'en' ? 'Field Work Earnings' : 'أرباح المسح الميداني'}</span>
            </DropdownMenuItem>
          ) : null}

          <DropdownMenuItem onSelect={() => router.push(`${base}/account`)}>
            <ShieldCheck className="size-4" aria-hidden />
            <span>{locale === 'en' ? 'Account Security' : 'أمان الحساب'}</span>
          </DropdownMenuItem>

          <DropdownMenuSeparator />

          <DropdownMenuLabel>{locale === 'en' ? 'Theme' : 'المظهر'}</DropdownMenuLabel>
          <DropdownMenuRadioGroup
            value={mounted ? (theme ?? 'system') : undefined}
            onValueChange={setTheme}
          >
            {[
              { value: 'light', label: locale === 'en' ? 'Light' : 'فاتح', icon: Sun },
              { value: 'dark', label: locale === 'en' ? 'Dark' : 'داكن', icon: Moon },
              { value: 'system', label: locale === 'en' ? 'System' : 'النظام', icon: Monitor },
            ].map((option) => {
              const Icon = option.icon;
              return (
                <DropdownMenuRadioItem key={option.value} value={option.value}>
                  <Icon className="size-4" aria-hidden />
                  <span>{option.label}</span>
                </DropdownMenuRadioItem>
              );
            })}
          </DropdownMenuRadioGroup>

          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={switchLanguage}>
            <Languages aria-hidden />
            <span>{locale === 'ar' ? 'English' : 'عربي'}</span>
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem destructive onSelect={() => void signOut()}>
            <LogOut aria-hidden />
            <span>{locale === 'en' ? 'Sign out' : 'تسجيل الخروج'}</span>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </header>
  );
}

