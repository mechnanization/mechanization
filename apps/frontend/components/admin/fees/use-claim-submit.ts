'use client';

import { useCallback, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { ApiRequestError, chargeCitizen, issueFeeNotice, logApiError, recordViolationFine } from '@/lib/api-client';
import { CLAIM_KEY_SCOPE, chargePayload, finePayload, type ClaimDraft } from '@/lib/claim-draft';
import { issuePayload, type NoticeDraft } from '@/lib/fee-notice-draft';
import { heldKey, keyIsSpent, spendKey } from '@/lib/request-id';
import type { IssueFeeNoticeResult } from '@/components/admin/fees/issue-result-panel';
import { useToast } from '@/components/ui/toast';

/** The keys of the reads a claim changes: the register's bills and its context, the notices, the titles in use (STA-3). */
const FEE_READS = ['fee-filter-options', 'fee-notices', 'fees-payments', 'fees-context'] as const;
const CHARGE_READS = ['fee-filter-options', 'fees-payments', 'fees-context'] as const;
/** A recorded fine changes the queue and the summary of fines; it owes nothing yet, so no bill list changes. */
const FINE_READS = ['violation-fines', 'violation-fine-summary'] as const;

/**
 * The write behind «إصدار مطالبة»: what a press of «إصدار» sends for each kind, and
 * what follows (the page takes this from the form, as the issue page took its fee's).
 *
 * One press makes one act. The in-flight ref is synchronous, unlike `submitting`,
 * which lands a render after a fast second press, and it is not released by a
 * success: the page stays mounted until the next route is ready, and a second
 * press there would bill again. Only a failure, or «إصدار رسم آخر» after a fee,
 * releases it. Each kind sends the key held for it (`CLAIM_KEY_SCOPE`), kept across
 * every failure and edit and spent once the server confirms the act exists.
 */
export function useClaimSubmit({
  tenant,
  token,
  feesHref,
}: {
  tenant: string;
  token: string | null;
  feesHref: string;
}) {
  const t = useTranslations('fees.issuePage');
  const tCharge = useTranslations('fees.charge');
  const tFine = useTranslations('fees.fine');
  const router = useRouter();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** The fee the server confirmed, shown in place of the wizard. */
  const [issued, setIssued] = useState<{ values: NoticeDraft; result: IssueFeeNoticeResult } | null>(null);
  const inFlight = useRef(false);

  const clearError = useCallback(() => setError(null), []);

  /** A new fee under a new key: the last one's was spent when the server confirmed it. */
  const issueAnother = useCallback(() => {
    inFlight.current = false;
    setIssued(null);
  }, []);

  const reread = useCallback(
    (keys: readonly string[]) => {
      // Not awaited: the answer is already in hand, and a re-read must not hold it back.
      void Promise.all(keys.map((key) => queryClient.invalidateQueries({ queryKey: [key, tenant] })));
    },
    [queryClient, tenant],
  );

  const issueFee = async (token: string, values: NoticeDraft): Promise<void> => {
    const res = await issueFeeNotice(tenant, token, {
      // The notice the preview was read for, field for field, and the scope warnings the clerk confirmed (`issuePayload`).
      ...issuePayload(values),
      // Kept across every failure and edit, spent once the server confirms the notice exists.
      clientRequestId: heldKey(tenant, CLAIM_KEY_SCOPE.fee),
    });
    spendKey(tenant, CLAIM_KEY_SCOPE.fee);
    reread(FEE_READS);
    /*
      A retry the server answered from the first notice: nothing new was
      billed, and the counts are not repeated. Said with a warning, never the
      fresh-success toast, naming the notice the key issued — its title, which
      the server only replays when it matches (`FEE_NOTICE_REQUEST_REUSED`
      otherwise), and its id — and that it stands as first issued.
    */
    if (res.replayed) {
      toast.warning(t('alreadyIssuedTitle', { title: values.title }), {
        description: t('alreadyIssuedBody', { count: res.issued, id: res.noticeId }),
      });
      // The wizard stays locked from here: the page is leaving.
      router.push(feesHref);
      return;
    }
    toast.success(t('issued', { count: res.issued }));
    /*
      The rest — what went unbilled and why, the citizens nobody could
      assess, the shared units — stays on screen in the panel that replaces
      the wizard, rather than in toasts that close themselves (S8). The
      wizard is gone with it, so the press stays held until «إصدار رسم آخر».
    */
    setIssued({ values, result: res });
    setSubmitting(false);
  };

  const chargeOne = async (token: string, draft: ClaimDraft & { kind: 'charge' }): Promise<void> => {
    const charged = await chargeCitizen(tenant, token, {
      ...chargePayload(draft.charge),
      /*
        «تكليف مالي»'s retry key (0102), held for the act across every failure and
        edit, so a press repeated after a lost answer is answered with the first
        bill instead of billing the citizen twice. Spent once the server confirms
        the bill exists.
      */
      clientRequestId: heldKey(tenant, CLAIM_KEY_SCOPE.charge),
    });
    spendKey(tenant, CLAIM_KEY_SCOPE.charge);
    reread(CHARGE_READS);
    if (charged.replayed) {
      // Answered from the first press: nothing new was billed, and the bill it raised stands.
      toast.warning(tCharge('replayed', { number: charged.invoiceNumber ?? '—' }));
    } else {
      toast.success(tCharge('done'));
    }
    // The form stays locked from here: the page is leaving.
    router.push(feesHref);
  };

  const recordOne = async (token: string, draft: ClaimDraft & { kind: 'fine' }): Promise<void> => {
    const recorded = await recordViolationFine(tenant, token, {
      ...finePayload(draft.fine),
      // Held for the act across every failure and edit, so a press repeated after a lost answer is answered with the first
      // fine instead of recording it twice. Spent once the server confirms the fine exists.
      clientRequestId: heldKey(tenant, CLAIM_KEY_SCOPE.fine),
    });
    spendKey(tenant, CLAIM_KEY_SCOPE.fine);
    reread(FINE_READS);
    if (recorded.replayed) {
      // Answered from the first press: nothing new was recorded.
      toast.warning(tFine('replayed', { reference: recorded.referenceNumber }));
    } else {
      toast.success(tFine('recorded'));
    }
    // The form stays locked from here: the page is leaving, for the queue the manager approves from.
    router.push(`${feesHref}/fines`);
  };

  const submit = async (draft: ClaimDraft): Promise<void> => {
    if (!token || inFlight.current) return;
    inFlight.current = true;
    setSubmitting(true);
    setError(null);
    try {
      if (draft.kind === 'fee') await issueFee(token, draft.notice);
      else if (draft.kind === 'fine') await recordOne(token, draft);
      else await chargeOne(token, draft);
    } catch (caught) {
      logApiError(caught);
      // A key whose act exists is spent; every other failure keeps it, so a retry is answered from the first.
      if (keyIsSpent(caught)) spendKey(tenant, CLAIM_KEY_SCOPE[draft.kind]);
      /*
        Another notice bills these people for this period and was not among
        the ones confirmed — issued by someone else since the preview was read
        (F11). The preview is read again, so it lists it with its box, and
        «إصدار» waits for that box. Nothing was written: the key is kept.
      */
      if (caught instanceof ApiRequestError && caught.code === 'FEE_NOTICE_DUPLICATE') {
        void queryClient.invalidateQueries({ queryKey: ['fee-notice-preview', tenant] });
      }
      // The register is read again when a charge exists under the key: whoever sees the bill sees it there.
      if (draft.kind === 'charge' && keyIsSpent(caught)) reread(CHARGE_READS);
      // Shown inside the wizard, on the review step the clerk pressed from (TXT-6).
      setError(caught instanceof ApiRequestError ? caught.message : draft.kind === 'fee' ? t('failed') : tCharge('failed'));
      inFlight.current = false;
      setSubmitting(false);
    }
  };

  return { submit, submitting, error, clearError, issued, issueAnother };
}
