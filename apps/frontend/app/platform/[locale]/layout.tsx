import type { Metadata } from 'next';
import { NextIntlClientProvider } from 'next-intl';
import { getMessages, getTranslations, setRequestLocale } from 'next-intl/server';
import { ThemeProvider } from '@/components/theme-provider';
import { defaultLocale, isLocale } from '@/i18n/routing';

/**
 * The System Admin console's root (docs/platform-admin-plan.md §9.5): `/platform/<locale>/…`, a tree of its own
 * beside `app/[tenant]`, because the operator belongs to no municipality. A static `platform` segment is
 * matched before the dynamic `[tenant]`, and the reserved slugs keep a municipality from taking it.
 *
 * It does for the console what `TenantLayout` does for a municipality, minus the municipality: the document's
 * language and direction from the URL (an unrecognised language is the default, in its own direction), the
 * messages of that language, and the theme. There is no tenant config to fetch, no brand colour, and nothing
 * here knows who is signed in: the session lives in the browser's memory, and `ConsoleShell` gates the pages
 * behind it. The console is never indexed.
 */
export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale: requested } = await params;
  const locale = isLocale(requested) ? requested : defaultLocale;
  const t = await getTranslations({ locale, namespace: 'platform.meta' });
  return { title: t('title'), robots: { index: false, follow: false } };
}

export default async function ConsoleLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale: requested } = await params;
  const locale = isLocale(requested) ? requested : defaultLocale;
  setRequestLocale(locale);
  const messages = await getMessages();

  return (
    // `suppressHydrationWarning`: `next-themes` writes the class and `color-scheme` onto <html> before React hydrates.
    <html lang={locale} dir={locale === 'ar' ? 'rtl' : 'ltr'} suppressHydrationWarning>
      <body className="min-h-screen bg-muted/30 font-sans antialiased supports-[height:100dvh]:min-h-[100dvh]">
        <NextIntlClientProvider locale={locale} messages={messages}>
          <ThemeProvider>{children}</ThemeProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
