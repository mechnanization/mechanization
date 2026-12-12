'use client';

import { useState } from 'react';
import { ClaimForm } from '@/components/admin/claim-form';
import { IssueResultPanel } from '@/components/admin/fees/issue-result-panel';
import { useClaimSubmit } from '@/components/admin/fees/use-claim-submit';
import type { ClaimKind } from '@/lib/claim-draft';

/**
 * The flow behind `fees/new`: the form for the kind in the address, the write it
 * makes (`useClaimSubmit`), and, after a fee the server confirmed, the panel that
 * says what it did in place of the form. A charge leaves the page instead, to the
 * register it landed in.
 */
export function ClaimFlow({
  kind,
  tenant,
  base,
  token,
  locale,
  existingTitles,
  feesHref,
}: {
  kind: ClaimKind;
  tenant: string;
  base: string;
  token: string | null;
  locale: string;
  existingTitles: string[];
  feesHref: string;
}) {
  const claim = useClaimSubmit({ tenant, token, feesHref });
  /** A fresh form after «إصدار رسم آخر»: a new key remounts it empty. */
  const [formKey, setFormKey] = useState(0);

  if (claim.issued) {
    return (
      <IssueResultPanel
        title={claim.issued.values.title.trim()}
        frequency={claim.issued.values.frequency}
        result={claim.issued.result}
        noticesHref={`${feesHref}/notices`}
        feesHref={feesHref}
        locale={locale}
        onIssueAnother={() => {
          claim.issueAnother();
          setFormKey((key) => key + 1);
        }}
      />
    );
  }

  return (
    <ClaimForm
      key={formKey}
      kind={kind}
      tenant={tenant}
      base={base}
      token={token}
      submitting={claim.submitting}
      error={claim.error}
      onSubmit={claim.submit}
      onEdit={claim.clearError}
      backHref={feesHref}
      locale={locale}
      existingTitles={existingTitles}
    />
  );
}
