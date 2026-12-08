import { redirect } from 'next/navigation';
import { defaultLocale, isLocale } from '@/i18n/routing';
import { consoleHref } from '@/lib/platform-paths';

/**
 * The console's landing page is the list of municipalities (D3-199): every municipality at a glance, with
 * the write actions beside it. A server redirect, so the gate above still decides who may see what it
 * lands on, and a visitor with no session goes to the sign-in with the list remembered.
 */
export default async function ConsoleHomePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale: requested } = await params;
  redirect(consoleHref(isLocale(requested) ? requested : defaultLocale, '/tenants'));
}
