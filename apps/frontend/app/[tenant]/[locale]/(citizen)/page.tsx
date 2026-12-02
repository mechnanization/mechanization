'use client';

import { use, useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowLeft, FileSearch, Loader2 } from 'lucide-react';
import { ApiRequestError, logApiError, openByReference } from '@/lib/api-client';
import { loadSession, saveSession } from '@/lib/session';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { useTranslations } from 'next-intl';

import {
  formatReference,
  isCompleteReference,
  nextReferenceValue,
  REFERENCE_RAW_LENGTH,
  toRawReference,
} from '@/lib/reference';

/**
 * The municipality's front door: one field, the citizen's رقم مرجعي.
 *
 * Everything else that used to sit here — the sign-in card, the "what to bring
 * to the counter" checklist — is gone on purpose. This page is opened by a
 * person holding a slip of paper who wants to know what they owe, and every
 * additional element on it is something between them and that answer.
 *
 * Signing in with the reference alone is a decision the municipality took
 * knowingly; `referenceOnlyLoginSchema` records what it rests on and what it
 * gives up. The phone-code sign-in at `/login` is retired (PAGE-03) and the
 * payments portal still asks for a phone alongside the number.
 */
export default function TenantHome({
  params,
}: {
  params: Promise<{ tenant: string; locale: string }>;
}) {
  const { tenant, locale } = use(params);
  const router = useRouter();
  const base = `/${tenant}/${locale}`;
  const tCitizen = useTranslations('citizen');

  const [reference, setReference] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submittingRef = useRef(false);

  // Already signed in — go straight through rather than asking again.
  useEffect(() => {
    const session = loadSession(tenant);
    if (session?.user.kind === 'CITIZEN') router.replace(`${base}/my-file`);
  }, [tenant, base, router]);

  const complete = isCompleteReference(reference);

  const submit = useCallback(async () => {
    // Checked and set before the state: `submitting` is set asynchronously, so a double
    // press (two taps, or a tap and the field's Enter key) could pass its stale read.
    if (!isCompleteReference(reference) || submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    setError(null);
    try {
      const session = await openByReference(tenant, formatReference(toRawReference(reference)));
      // Not remembered: a municipality's front door is opened on borrowed and
      // shared phones as often as on personal ones, so the session dies with
      // the tab rather than waiting there for whoever picks it up next.
      saveSession(tenant, session);
      router.replace(`${base}/my-file`);
    } catch (caught) {
      logApiError(caught);
      setError(caught instanceof ApiRequestError ? caught.message : tCitizen('openFailed'));
      submittingRef.current = false;
      setSubmitting(false);
    }
  }, [tenant, base, router, reference, tCitizen]);

  return (
    <div className="mx-auto flex min-h-[60dvh] max-w-md flex-col justify-center space-y-6">
      <div className="space-y-3 text-center">
        <span
          aria-hidden
          className="mx-auto flex size-16 items-center justify-center rounded-full bg-primary/10 text-primary"
        >
          <FileSearch className="size-8" />
        </span>
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
          {tCitizen('enterReference')}
        </h1>
        <p className="text-muted-foreground">
          {tCitizen('enterReferenceHint')}
        </p>
      </div>

      <Card>
        <CardContent className="space-y-4 p-6">
          {error ? (
            <Alert variant="destructive" live="alert">
              {error}
            </Alert>
          ) : null}

          <div className="space-y-2">
            <label htmlFor="reference" className="sr-only">
              {tCitizen('referenceNumber')}
            </label>
            <Input
              id="reference"
              dir="ltr"
              autoFocus
              autoComplete="off"
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              inputMode="text"
              maxLength={REFERENCE_RAW_LENGTH + 2}
              className="h-14 text-center font-mono text-base tracking-[0.15em] sm:h-16 sm:text-xl sm:tracking-[0.2em]"
              placeholder="BZR-2608-5HLQBM"
              value={reference}
              onChange={(event) => {
                setReference((previous) => nextReferenceValue(event.target.value, previous));
                if (error) setError(null);
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') void submit();
              }}
            />
          </div>

          <Button
            size="lg"
            className="w-full"
            disabled={!complete || submitting}
            onClick={() => void submit()}
          >
            {submitting ? (
              <Loader2 className="size-4 animate-spin" aria-hidden />
            ) : (
              <ArrowLeft className="size-4 rtl:rotate-0 ltr:rotate-180" aria-hidden />
            )}
            {tCitizen('viewMyFile')}
          </Button>

          {/*
            No link to the retired phone-code sign-in (`/login`, PAGE-03): there is no SMS provider, so the code never
            arrives (open-decisions §21). The reference is the way in; whoever does not have it asks
            the municipality, as `/payments/login` already says.
          */}
          <p className="text-center text-sm text-muted-foreground">
            {tCitizen('dontKnowReference')} {tCitizen('askAtMunicipality')}
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
