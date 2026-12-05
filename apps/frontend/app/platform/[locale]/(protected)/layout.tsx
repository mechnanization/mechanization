import { ConsoleShell } from '@/components/platform/console-shell';
import { QueryProvider } from '@/components/query-provider';
import { ToastProvider } from '@/components/ui/toast';
import { TooltipProvider } from '@/components/ui/tooltip';
import { defaultLocale, isLocale } from '@/i18n/routing';

/**
 * Wraps every console page except the sign-in in the console's frame and its gate, with the read cache
 * (`QueryProvider`, discarded when the tab leaves the console) and the tooltips the kit's tables use.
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
    <QueryProvider>
      <TooltipProvider>
        <ToastProvider>
          <ConsoleShell locale={locale}>{children}</ConsoleShell>
        </ToastProvider>
      </TooltipProvider>
    </QueryProvider>
  );
}
