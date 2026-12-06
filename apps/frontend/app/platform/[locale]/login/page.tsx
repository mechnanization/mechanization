import { LoginForm } from '@/components/platform/login-form';
import { defaultLocale, isLocale } from '@/i18n/routing';

/**
 * The operator's sign-in, outside the gated pages and with no chrome of the console's: a page whose whole job
 * is to say nothing about the console to anyone without credentials. `next` is the page the operator was going
 * to; `LoginForm` keeps it only when it is a path of this console and language (`consoleDestination`).
 */
export default async function ConsoleLoginPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ next?: string | string[] }>;
}) {
  const { locale: requested } = await params;
  const { next } = await searchParams;
  const locale = isLocale(requested) ? requested : defaultLocale;
  return <LoginForm locale={locale} next={typeof next === 'string' ? next : undefined} />;
}
