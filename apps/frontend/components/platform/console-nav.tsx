'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Building2, ScrollText, UserRound, type LucideIcon } from 'lucide-react';
import { consoleHref } from '@/lib/platform-paths';
import { cn } from '@/lib/utils';
import type { Locale } from '@/i18n/routing';

/**
 * The console's sections, one row each. A section is added here with its page and its `platform.nav` word,
 * and nowhere else; a page with no row is reached from another page (a municipality's, from the list).
 */
const SECTIONS: ReadonlyArray<{ key: 'tenants' | 'audit' | 'account'; href: string; icon: LucideIcon }> = [
  { key: 'tenants', href: '/tenants', icon: Building2 },
  { key: 'audit', href: '/audit', icon: ScrollText },
  { key: 'account', href: '/account', icon: UserRound },
];

/**
 * The strip of sections under the header. It scrolls sideways on a phone rather than wrapping, and the
 * current section is marked for the eye (the underline) and for a screen reader (`aria-current`).
 */
export function ConsoleNav({ locale }: { locale: Locale }) {
  const t = useTranslations('platform.nav');
  const pathname = usePathname();

  return (
    <nav aria-label={t('label')} className="flex gap-1 overflow-x-auto border-b bg-background px-2 sm:px-4">
      {SECTIONS.map(({ key, href, icon: Icon }) => {
        const target = consoleHref(locale, href);
        const current = pathname === target || pathname.startsWith(`${target}/`);
        return (
          <Link
            key={key}
            href={target}
            aria-current={current ? 'page' : undefined}
            className={cn(
              'inline-flex min-h-11 shrink-0 items-center gap-2 border-b-2 px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              current ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground',
            )}
          >
            <Icon className="size-4" aria-hidden />
            {t(key)}
          </Link>
        );
      })}
    </nav>
  );
}
