import type { Prisma } from '../../generated/tenant-client';

/**
 * The order that makes a citizen's first registration "the newest filing": the
 * one billing, the edit form, the census sync and the review queue read.
 *
 * `submittedAt` alone is not enough. An import writes two filings with the same
 * instant, and Postgres then returns either one, so two readers can disagree
 * about which filing is current. «دمج ملفين» (`newestOf` in
 * `citizen-merge.plan.ts`) breaks the tie by the larger id and moves the
 * cards there. Every reader breaks it the same way, so billing reads the
 * filing the merge filled (BF-86). Raw SQL writes the same order as
 * `r."submittedAt" DESC, r.id DESC`; `newest-filing.spec.ts` holds both forms.
 */
export const NEWEST_FILING_FIRST: Prisma.RegistrationOrderByWithRelationInput[] = [
  { submittedAt: 'desc' },
  { id: 'desc' },
];
