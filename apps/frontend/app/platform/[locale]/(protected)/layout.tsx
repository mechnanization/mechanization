import { ConsoleShell } from '@/components/platform/console-shell';
import { ToastProvider } from '@/components/ui/toast';
import { defaultLocale, isLocale } from '@/i18n/routing';

/**
 * Wraps every console page except the sign-in in the console's frame and its gate.
 *
 * A route group, so it adds nothing to the URL: `login/page.tsx` sits outside it and renders with no
 * navigation at all. The gate (`ConsoleShell`) lives here once rather than in each page's first effect, so
 * a page added under this layout is gated by being under it.
 */
export default async function ProtectedConsoleLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale: requested } = await params;
  const locale = isLocale(requested) ? requested : defaultLocale;
  return (
    <ToastProvider>
      <ConsoleShell locale={locale}>{children}</ConsoleShell>
    </ToastProvider>
  );
}
