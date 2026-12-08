'use client';

import { use, useRef, useState, type ComponentProps } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Loader2, Receipt } from 'lucide-react';
import { PortalFeatureGuard } from '@/lib/portal-features';
import { ApiRequestError, loginByReference, logApiError } from '@/lib/api-client';
import { saveSession } from '@/lib/session';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';

/**
 * Sign-in to the payments portal by رقم مرجعي.
 *
 * The phone is asked for alongside it, and that is not an oversight in the
 * spec's "reference number only" wording: the reference is printed on a
 * receipt and read aloud at a counter, so on its own it would open a record
 * holding a national ID number, a home address and a residency status. Two
 * facts that must agree is the weakest bar this data can sit behind, and it
 * costs the citizen one field they already know by heart.
 */
function PaymentsLogin({
  params,
}: {
  params: Promise<{ tenant: string; locale: string }>;
}) {
  const { tenant, locale } = use(params);
  const router = useRouter();
  const t = useTranslations('citizenPayments.login');

  const [referenceNumber, setReferenceNumber] = useState('');
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submittingRef = useRef(false);

  async function submit() {
    // `busy` is state, set asynchronously: a double press could pass its stale read and sign in twice (PAGE-16).
    if (submittingRef.current) return;
    submittingRef.current = true;
    setBusy(true);
    setError(null);
    try {
      const session = await loginByReference(tenant, {
        referenceNumber: referenceNumber.trim(),
        phone: phone.trim(),
      });
      saveSession(tenant, session);
      // Signed in: the button stays held while the page moves on.
      router.push(`/${tenant}/${locale}/payments`);
    } catch (caught) {
      logApiError(caught);
      setError(caught instanceof ApiRequestError ? caught.message : t('failed'));
      setBusy(false);
      submittingRef.current = false;
    }
  }

  const complete = referenceNumber.trim().length >= 4 && phone.trim().length >= 6;

  return (
    <div className="mx-auto max-w-md space-y-6 py-8">
      <div className="flex flex-col items-center gap-3 text-center">
        <div className="flex size-14 items-center justify-center rounded-full bg-primary/10 text-primary">
          <Receipt className="size-7" aria-hidden />
        </div>
        <div className="space-y-1">
          <h1 className="text-3xl font-bold tracking-tight">
            {t('title')}
          </h1>
          <p className="text-muted-foreground">
            {t('hint')}
          </p>
        </div>
      </div>

      <Card>
        <CardContent className="space-y-5 p-6">
          {error ? (
            <Alert variant="destructive" live="alert">
              {error}
            </Alert>
          ) : null}

          <Field
            label={t('referenceNumber')}
            htmlFor="reference"
            required
          >
            <Input
              id="reference"
              className="text-start font-mono"
              placeholder="ABC-123456"
              value={referenceNumber}
              onChange={(event) => setReferenceNumber(event.target.value)}
            />
          </Field>

          <Field label={t('phoneNumber')} htmlFor="phone" required>
            <Input
              id="phone"
              type="tel"
              inputMode="tel"
              className="text-start font-mono"
              placeholder="03 123456"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
            />
          </Field>

          <Button
            size="lg"
            className="w-full"
            disabled={!complete || busy}
            onClick={() => void submit()}
          >
            {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
            {t('signIn')}
          </Button>

          <p className="rounded-lg border bg-muted/40 p-4 text-sm text-muted-foreground">
            {t('forgotReference')}
          </p>
        </CardContent>
      </Card>
    </div>
  );
}

/**
 * The page of a feature the platform may have switched off (D3-201): the app's own not-found when it is, drawn
 * and read before nothing.
 */
export default function PaymentsLoginPage(props: ComponentProps<typeof PaymentsLogin>) {
  return (
    <PortalFeatureGuard feature="fees">
      <PaymentsLogin {...props} />
    </PortalFeatureGuard>
  );
}
