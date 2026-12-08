# Gotchas

Last verified against the code: `fix/billing-newest-filing-tie-break` (on `chore/billing-matrix-slice-5`): two filings sharing one `submittedAt` (BF-86), 2026-12-08; `fix/billing-unit-delete-fines` (on `fix/billing-card-census-add-type`): `violation_fines.unitId`
asked on every delete path (BF-81), 2026-12-06; `fix/billing-unit-delete-charges` (on `feat/billing-late-penalty`): the RESTRICT keys
of 0104, 0129 and 0130 onto `units` in "A new RESTRICT key turns an existing delete into a 500" (BF-75, BF-81), 2026-12-06;
`feat/billing-late-penalty` (on `fix/billing-supplementary-due-date`): a receipt dated earlier lowers a late penalty already raised (BF-42), 2026-12-06; `feat/billing-owed-reads-charges` (on `feat/billing-payments-settle`): a رقم العقار compared digit-normalised on a charge's line too (BF-14), 2026-12-05; `feat/billing-foundation` (on `develop@e503633c`): a due date is a day, compared with the municipal day and never the clock (BF-43), 2026-12-03; `feat/day3ati-staff-roles` (on `chore/migration-0124`, `develop@c453c379`): the staff-columns spec renamed `staff-day3ati.integration.spec.ts`, 2026-12-02; `feat/complaints-integration` (on `develop@a0bfcec9`): a complaint photo's expiring link (`shownLink`), 2026-12-01; a new `users` column read by the hand-mapped repository (0123), 2026-12-01; `chore/migration-0112` (on `develop@90cebdc`): the in-app backup carries no request form, version, field or answer, and cannot restore requests, 2026-11-22; `fix/citizen-form-scroll-timer` (on `develop@a0bfcec9`): a component's timer that outlives its jsdom test, 2026-12-01; `refactor/cleanup-page-13-finding-compare` (on `refactor/cleanup-page-13-findings-list`, cleanup sprint PAGE-13): `ConfirmDialog` reads a resolved `onConfirm` as success, so a guard that returns early closes it, 2026-11-26; `refactor/cleanup-page-13-review-queue` (on `refactor/cleanup-page-12-transfer-form`, cleanup sprint PAGE-13): a stand-in for `useSearchParams` has to follow `history.replaceState`, 2026-11-25; `refactor/cleanup-page-12-expense-form` (on `feat/time-picker-u8`, cleanup sprint PAGE-12): the two entries about the expense form name where its code is now, and the retry-key advice no longer names a helper that is gone, 2026-11-25; `refactor/cleanup-god-21-building-editor-phase-3` (on `refactor/cleanup-god-21-building-editor-phase-2`, cleanup sprint GOD-21, phase 3, the last): a mocked `useRouter` that is not stable loops a load effect, 2026-11-24; `chore/test-renderer-jsdom` (on `refactor/cleanup-god-22-citizen-form-phase-2c`, GOD-22 follow-up): a jsdom test of a component needs four things a node test does not, 2026-11-24; `refactor/cleanup-low-god-23-ux-04-08-10-24-nav-12` (on `refactor/cleanup-arch-20-23-cache-03-err-07`, cleanup sprint GOD-23, UX-04, UX-08, UX-22, UX-24, NAV-12): `Tabs` and Radix's reading direction, 2026-11-24; `refactor/cleanup-arch-20-23-cache-03-err-07` (on `chore/cleanup-dead-06-07-14`, cleanup sprint ARCH-20, ARCH-23, CACHE-03, ERR-07): the service worker's `VERSION` read from its address (ARCH-23), 2026-11-24; `refactor/cleanup-dry-13-14-15` (cleanup sprint DRY-15): the «two default locales disagree» entry removed — `defaultLocale` is `ar` in `i18n/routing.ts` and the middleware takes it, 2026-11-24; `chore/cleanup-dead-08-12` (on `chore/cleanup-dead-01-05-15-17`, #260): the in-app backup's old-debts trap removed with `BackupService` (DEAD-10), the cascade trap's example and the scheduler's default reworded (DEAD-09), `SUPABASE_*` out of the local-env advice (DEAD-08), 2026-11-29; `refactor/cleanup-arch-15-16-21-22-24` (on `refactor/cleanup-arch-10-14-err-03`, #258): the Node entry rewritten for `.nvmrc` (ARCH-21), 2026-11-28; `fix/cleanup-sec-04-06-07-09-12` (on `refactor/cleanup-god-11-13-pag-06-07`, #255): a named throttler counts every route, and `String.replace` reads `$` in its replacement (SEC-04, SEC-09), 2026-11-28; `refactor/cleanup-god-11-13-pag-06-07` (on `refactor/cleanup-god-06-10`, #254): two controllers on one path and the order Nest matches them in, the profile named by `CitizenProfileService`, 2026-11-28; `refactor/cleanup-god-06-10` (on `refactor/cleanup-god-01-05-arch-03`, #253, with #198 merged in): the duplicate and unit methods named by their services after GOD-06 to GOD-10, 2026-11-27; `refactor/cleanup-god-01-05-arch-03` (on `develop@5bf5856a` with #228, #230, #236, #239 and #252 merged in): the methods named by their services after GOD-01 to GOD-05, 2026-11-27; `fix/cleanup-dry-07-11` (on `develop@5bf5856`): the production migration cannot import `@mechanization/shared-schemas`, 2026-11-27; `fix/cleanup-sec-10-dead-18-dry-01` (on `develop@5bf5856`): knip and a lower-case drive letter on Windows (DEAD-18), 2026-11-24; `fix/sec-08-dockerignore-env` (on `develop@5bf5856a`): the `.dockerignore` entry rewritten as fixed, with the rule that keeps it so (audit SEC-08), 2026-11-23; `fix/cache-01-l1-ttl` (on `develop@5bf5856a`): an L2 hit's L1 life is capped by its Redis PTTL, in «Caches are per process» (audit CACHE-01), 2026-11-23; `feat/arrears-approval` (review, 2026-11-21): take `<schema>:arrears-lines` before any citizen's row (`lockArrearsLines`), 2026-11-21; `chore/merge-abed-review-batch` (on `develop@68f4ae8`): a Tier 2 audit row is not there when the call returns (`notice-duplicate.integration.spec.ts`), 2026-11-20; `fix/token-config-hardening` (on `develop@e9e79ff`): session tokens HS256 with issuer and audience and their two-phase rollout (`session-token.ts`), the cron secret compared in constant time (`bearerMatches`), `WHISH_*` declared behind `WHISH_PROVIDER_WIRED`, `CORS_ORIGINS` https in production and `credentials` kept for the refresh cookie (task S18), 2026-11-16; `fix/dependency-audit` (on `develop@b2c18dd`): a `.default()` on a citizen form flag under zod 4 (`partialKeepingAbsent`), 2026-10-28; `fix/fee-wizard-review` (on `feat/tiered-fees-cancel-and-wizard@aa35d4a`): a category on a notice to all citizens, a cast that hides a nullable column, a labelled button in a `DataTable` phone card, 2026-10-26; `fix/unit-area-edit` (on `develop@0f54fcca`, uncommitted): a locked census field that validates the card's own value, 2026-10-21; `feat/earnings-by-actor` (on `develop@149e458a`, uncommitted): a registration's officer is not who filed the lines on it, and a line's `createdAt` is not when it was filed, 2026-10-21; `feat/unit-levels` (stacked on `chore/migration-0095`, on `develop@a7e62087`): duplexes and the per-roof factor, a house that grows, D28, 2026-10-17; `fix/pr116-review` (PR #116 merged with `fix/pr115-review`, which stacks #123, #124 and #115 on `develop@5e8f5c3`, with its review fixes): Escape inside a dialog, Tailwind 4 class names on 3.4; digit-normalised cadastre lookups, Latin digits on write, what still compares as stored; a window count on an empty page, 2026-10-15; the previous build and a new enum value against `chore/migration-0090-0091` (on `develop@5e8f5c3`), 2026-10-13, rebased onto `develop@3211140`, 2026-10-15; the Prisma `now()` clock trap in invoice numbering against `fix/finance-audit-remediation` (on `develop@5e8f5c3`), 2026-10-12; JavaScript and Postgres on `trim` and lower case against `fix/finance-audit-remediation` (rebased on `chore/migration-0090-0091@8d386b5`), 2026-10-13; a new RESTRICT key and an existing delete (0092) against `chore/migration-0092` rebased on `fix/finance-audit-remediation@9f7b12b`, 2026-10-13; the CRLF working tree and Enter inside a nested editor added on `fix/fees-page-ux` (uncommitted), 2026-10-12; a Radix dialog with no trigger losing the focus on close, the same day; a `replaceState` made while a page mounts, found on the request wizard (uncommitted), 2026-10-13; the reference-only sign-in recorded as the decided one, and an undeclared env var set only in `.env` never reaching the code of a deployed build (verified in `@nestjs/config`; a locally generated Prisma client loads the file itself), the same day; and, on `fix/fees-page-ux` rebased onto `chore/migration-0092@16473f0` (2026-10-13), the review of PR #122: a request cancelled with its bill (`cancelRequestOfCancelledBill`), a card or a flat a request names never deleted (`PROPERTY_NAMED_BY_REQUEST`, `HAS_REQUESTS`), request bills stamp `issuedById`, the API's log lines without query strings, and the isolation tests; and, on `fix/pr122-review` (2026-10-15), the review's blocker and majors: `ParcelDuesService.dues` normalising its own argument, a request on a cancelled bill cancelled by `reconcile` too (an IN_REVIEW one through AWAITING_PAYMENT), and a request's `fee` null once it will never be billed; and an `absolute` box escaping the admin shell's scroller, measured on `develop@4634bdb` (uncommitted), 2026-10-15, and the warnings of `next dev --turbo`, the same day; and, on `develop@a7e62087` (uncommitted), the two census-counting traps — `property_entries` counting filings rather than structures, and the trigger columns beside the `units` table — both measured against production, 2026-10-16.
Last verified against the code: `feat/billing-late-penalty` (on `fix/billing-supplementary-due-date`): a receipt dated earlier lowers a late penalty already raised (BF-42), 2026-12-06; `feat/billing-owed-reads-charges` (on `feat/billing-payments-settle`): a رقم العقار compared digit-normalised on a charge's line too (BF-14), 2026-12-05; `feat/billing-foundation` (on `develop@e503633c`): a due date is a day, compared with the municipal day and never the clock (BF-43), 2026-12-03; `feat/day3ati-staff-roles` (on `chore/migration-0124`, `develop@c453c379`): the staff-columns spec renamed `staff-day3ati.integration.spec.ts`, 2026-12-02; `feat/complaints-integration` (on `develop@a0bfcec9`): a complaint photo's expiring link (`shownLink`), 2026-12-01; a new `users` column read by the hand-mapped repository (0123), 2026-12-01; `chore/migration-0112` (on `develop@90cebdc`): the in-app backup carries no request form, version, field or answer, and cannot restore requests, 2026-11-22; `fix/citizen-form-scroll-timer` (on `develop@a0bfcec9`): a component's timer that outlives its jsdom test, 2026-12-01; `refactor/cleanup-page-13-finding-compare` (on `refactor/cleanup-page-13-findings-list`, cleanup sprint PAGE-13): `ConfirmDialog` reads a resolved `onConfirm` as success, so a guard that returns early closes it, 2026-11-26; `refactor/cleanup-page-13-review-queue` (on `refactor/cleanup-page-12-transfer-form`, cleanup sprint PAGE-13): a stand-in for `useSearchParams` has to follow `history.replaceState`, 2026-11-25; `refactor/cleanup-page-12-expense-form` (on `feat/time-picker-u8`, cleanup sprint PAGE-12): the two entries about the expense form name where its code is now, and the retry-key advice no longer names a helper that is gone, 2026-11-25; `refactor/cleanup-god-21-building-editor-phase-3` (on `refactor/cleanup-god-21-building-editor-phase-2`, cleanup sprint GOD-21, phase 3, the last): a mocked `useRouter` that is not stable loops a load effect, 2026-11-24; `chore/test-renderer-jsdom` (on `refactor/cleanup-god-22-citizen-form-phase-2c`, GOD-22 follow-up): a jsdom test of a component needs four things a node test does not, 2026-11-24; `refactor/cleanup-low-god-23-ux-04-08-10-24-nav-12` (on `refactor/cleanup-arch-20-23-cache-03-err-07`, cleanup sprint GOD-23, UX-04, UX-08, UX-22, UX-24, NAV-12): `Tabs` and Radix's reading direction, 2026-11-24; `refactor/cleanup-arch-20-23-cache-03-err-07` (on `chore/cleanup-dead-06-07-14`, cleanup sprint ARCH-20, ARCH-23, CACHE-03, ERR-07): the service worker's `VERSION` read from its address (ARCH-23), 2026-11-24; `refactor/cleanup-dry-13-14-15` (cleanup sprint DRY-15): the «two default locales disagree» entry removed — `defaultLocale` is `ar` in `i18n/routing.ts` and the middleware takes it, 2026-11-24; `chore/cleanup-dead-08-12` (on `chore/cleanup-dead-01-05-15-17`, #260): the in-app backup's old-debts trap removed with `BackupService` (DEAD-10), the cascade trap's example and the scheduler's default reworded (DEAD-09), `SUPABASE_*` out of the local-env advice (DEAD-08), 2026-11-29; `refactor/cleanup-arch-15-16-21-22-24` (on `refactor/cleanup-arch-10-14-err-03`, #258): the Node entry rewritten for `.nvmrc` (ARCH-21), 2026-11-28; `fix/cleanup-sec-04-06-07-09-12` (on `refactor/cleanup-god-11-13-pag-06-07`, #255): a named throttler counts every route, and `String.replace` reads `$` in its replacement (SEC-04, SEC-09), 2026-11-28; `refactor/cleanup-god-11-13-pag-06-07` (on `refactor/cleanup-god-06-10`, #254): two controllers on one path and the order Nest matches them in, the profile named by `CitizenProfileService`, 2026-11-28; `refactor/cleanup-god-06-10` (on `refactor/cleanup-god-01-05-arch-03`, #253, with #198 merged in): the duplicate and unit methods named by their services after GOD-06 to GOD-10, 2026-11-27; `refactor/cleanup-god-01-05-arch-03` (on `develop@5bf5856a` with #228, #230, #236, #239 and #252 merged in): the methods named by their services after GOD-01 to GOD-05, 2026-11-27; `fix/cleanup-dry-07-11` (on `develop@5bf5856`): the production migration cannot import `@mechanization/shared-schemas`, 2026-11-27; `fix/cleanup-sec-10-dead-18-dry-01` (on `develop@5bf5856`): knip and a lower-case drive letter on Windows (DEAD-18), 2026-11-24; `fix/sec-08-dockerignore-env` (on `develop@5bf5856a`): the `.dockerignore` entry rewritten as fixed, with the rule that keeps it so (audit SEC-08), 2026-11-23; `fix/cache-01-l1-ttl` (on `develop@5bf5856a`): an L2 hit's L1 life is capped by its Redis PTTL, in «Caches are per process» (audit CACHE-01), 2026-11-23; `feat/arrears-approval` (review, 2026-11-21): take `<schema>:arrears-lines` before any citizen's row (`lockArrearsLines`), 2026-11-21; `chore/merge-abed-review-batch` (on `develop@68f4ae8`): a Tier 2 audit row is not there when the call returns (`notice-duplicate.integration.spec.ts`), 2026-11-20; `fix/token-config-hardening` (on `develop@e9e79ff`): session tokens HS256 with issuer and audience and their two-phase rollout (`session-token.ts`), the cron secret compared in constant time (`bearerMatches`), `WHISH_*` declared behind `WHISH_PROVIDER_WIRED`, `CORS_ORIGINS` https in production and `credentials` kept for the refresh cookie (task S18), 2026-11-16; `fix/dependency-audit` (on `develop@b2c18dd`): a `.default()` on a citizen form flag under zod 4 (`partialKeepingAbsent`), 2026-10-28; `fix/fee-wizard-review` (on `feat/tiered-fees-cancel-and-wizard@aa35d4a`): a category on a notice to all citizens, a cast that hides a nullable column, a labelled button in a `DataTable` phone card, 2026-10-26; `fix/unit-area-edit` (on `develop@0f54fcca`, uncommitted): a locked census field that validates the card's own value, 2026-10-21; `feat/earnings-by-actor` (on `develop@149e458a`, uncommitted): a registration's officer is not who filed the lines on it, and a line's `createdAt` is not when it was filed, 2026-10-21; `feat/unit-levels` (stacked on `chore/migration-0095`, on `develop@a7e62087`): duplexes and the per-roof factor, a house that grows, D28, 2026-10-17; `fix/pr116-review` (PR #116 merged with `fix/pr115-review`, which stacks #123, #124 and #115 on `develop@5e8f5c3`, with its review fixes): Escape inside a dialog, Tailwind 4 class names on 3.4; digit-normalised cadastre lookups, Latin digits on write, what still compares as stored; a window count on an empty page, 2026-10-15; the previous build and a new enum value against `chore/migration-0090-0091` (on `develop@5e8f5c3`), 2026-10-13, rebased onto `develop@3211140`, 2026-10-15; the Prisma `now()` clock trap in invoice numbering against `fix/finance-audit-remediation` (on `develop@5e8f5c3`), 2026-10-12; JavaScript and Postgres on `trim` and lower case against `fix/finance-audit-remediation` (rebased on `chore/migration-0090-0091@8d386b5`), 2026-10-13; a new RESTRICT key and an existing delete (0092) against `chore/migration-0092` rebased on `fix/finance-audit-remediation@9f7b12b`, 2026-10-13; the CRLF working tree and Enter inside a nested editor added on `fix/fees-page-ux` (uncommitted), 2026-10-12; a Radix dialog with no trigger losing the focus on close, the same day; a `replaceState` made while a page mounts, found on the request wizard (uncommitted), 2026-10-13; the reference-only sign-in recorded as the decided one, and an undeclared env var set only in `.env` never reaching the code of a deployed build (verified in `@nestjs/config`; a locally generated Prisma client loads the file itself), the same day; and, on `fix/fees-page-ux` rebased onto `chore/migration-0092@16473f0` (2026-10-13), the review of PR #122: a request cancelled with its bill (`cancelRequestOfCancelledBill`), a card or a flat a request names never deleted (`PROPERTY_NAMED_BY_REQUEST`, `HAS_REQUESTS`), request bills stamp `issuedById`, the API's log lines without query strings, and the isolation tests; and, on `fix/pr122-review` (2026-10-15), the review's blocker and majors: `ParcelDuesService.dues` normalising its own argument, a request on a cancelled bill cancelled by `reconcile` too (an IN_REVIEW one through AWAITING_PAYMENT), and a request's `fee` null once it will never be billed; and an `absolute` box escaping the admin shell's scroller, measured on `develop@4634bdb` (uncommitted), 2026-10-15, and the warnings of `next dev --turbo`, the same day; and, on `develop@a7e62087` (uncommitted), the two census-counting traps — `property_entries` counting filings rather than structures, and the trigger columns beside the `units` table — both measured against production, 2026-10-16.
Last verified against the code: `feat/billing-owed-reads-charges` (on `feat/billing-payments-settle`): a رقم العقار compared digit-normalised on a charge's line too (BF-14), 2026-12-05; `feat/billing-foundation` (on `develop@e503633c`): a due date is a day, compared with the municipal day and never the clock (BF-43), 2026-12-03; `feat/day3ati-staff-roles` (on `chore/migration-0124`, `develop@c453c379`): the staff-columns spec renamed `staff-day3ati.integration.spec.ts`, 2026-12-02; `feat/complaints-integration` (on `develop@a0bfcec9`): a complaint photo's expiring link (`shownLink`), 2026-12-01; a new `users` column read by the hand-mapped repository (0123), 2026-12-01; `chore/migration-0112` (on `develop@90cebdc`): the in-app backup carries no request form, version, field or answer, and cannot restore requests, 2026-11-22; `fix/citizen-form-scroll-timer` (on `develop@a0bfcec9`): a component's timer that outlives its jsdom test, 2026-12-01; `refactor/cleanup-page-13-finding-compare` (on `refactor/cleanup-page-13-findings-list`, cleanup sprint PAGE-13): `ConfirmDialog` reads a resolved `onConfirm` as success, so a guard that returns early closes it, 2026-11-26; `refactor/cleanup-page-13-review-queue` (on `refactor/cleanup-page-12-transfer-form`, cleanup sprint PAGE-13): a stand-in for `useSearchParams` has to follow `history.replaceState`, 2026-11-25; `refactor/cleanup-page-12-expense-form` (on `feat/time-picker-u8`, cleanup sprint PAGE-12): the two entries about the expense form name where its code is now, and the retry-key advice no longer names a helper that is gone, 2026-11-25; `refactor/cleanup-god-21-building-editor-phase-3` (on `refactor/cleanup-god-21-building-editor-phase-2`, cleanup sprint GOD-21, phase 3, the last): a mocked `useRouter` that is not stable loops a load effect, 2026-11-24; `chore/test-renderer-jsdom` (on `refactor/cleanup-god-22-citizen-form-phase-2c`, GOD-22 follow-up): a jsdom test of a component needs four things a node test does not, 2026-11-24; `refactor/cleanup-low-god-23-ux-04-08-10-24-nav-12` (on `refactor/cleanup-arch-20-23-cache-03-err-07`, cleanup sprint GOD-23, UX-04, UX-08, UX-22, UX-24, NAV-12): `Tabs` and Radix's reading direction, 2026-11-24; `refactor/cleanup-arch-20-23-cache-03-err-07` (on `chore/cleanup-dead-06-07-14`, cleanup sprint ARCH-20, ARCH-23, CACHE-03, ERR-07): the service worker's `VERSION` read from its address (ARCH-23), 2026-11-24; `refactor/cleanup-dry-13-14-15` (cleanup sprint DRY-15): the «two default locales disagree» entry removed — `defaultLocale` is `ar` in `i18n/routing.ts` and the middleware takes it, 2026-11-24; `chore/cleanup-dead-08-12` (on `chore/cleanup-dead-01-05-15-17`, #260): the in-app backup's old-debts trap removed with `BackupService` (DEAD-10), the cascade trap's example and the scheduler's default reworded (DEAD-09), `SUPABASE_*` out of the local-env advice (DEAD-08), 2026-11-29; `refactor/cleanup-arch-15-16-21-22-24` (on `refactor/cleanup-arch-10-14-err-03`, #258): the Node entry rewritten for `.nvmrc` (ARCH-21), 2026-11-28; `fix/cleanup-sec-04-06-07-09-12` (on `refactor/cleanup-god-11-13-pag-06-07`, #255): a named throttler counts every route, and `String.replace` reads `$` in its replacement (SEC-04, SEC-09), 2026-11-28; `refactor/cleanup-god-11-13-pag-06-07` (on `refactor/cleanup-god-06-10`, #254): two controllers on one path and the order Nest matches them in, the profile named by `CitizenProfileService`, 2026-11-28; `refactor/cleanup-god-06-10` (on `refactor/cleanup-god-01-05-arch-03`, #253, with #198 merged in): the duplicate and unit methods named by their services after GOD-06 to GOD-10, 2026-11-27; `refactor/cleanup-god-01-05-arch-03` (on `develop@5bf5856a` with #228, #230, #236, #239 and #252 merged in): the methods named by their services after GOD-01 to GOD-05, 2026-11-27; `fix/cleanup-dry-07-11` (on `develop@5bf5856`): the production migration cannot import `@mechanization/shared-schemas`, 2026-11-27; `fix/cleanup-sec-10-dead-18-dry-01` (on `develop@5bf5856`): knip and a lower-case drive letter on Windows (DEAD-18), 2026-11-24; `fix/sec-08-dockerignore-env` (on `develop@5bf5856a`): the `.dockerignore` entry rewritten as fixed, with the rule that keeps it so (audit SEC-08), 2026-11-23; `fix/cache-01-l1-ttl` (on `develop@5bf5856a`): an L2 hit's L1 life is capped by its Redis PTTL, in «Caches are per process» (audit CACHE-01), 2026-11-23; `feat/arrears-approval` (review, 2026-11-21): take `<schema>:arrears-lines` before any citizen's row (`lockArrearsLines`), 2026-11-21; `chore/merge-abed-review-batch` (on `develop@68f4ae8`): a Tier 2 audit row is not there when the call returns (`notice-duplicate.integration.spec.ts`), 2026-11-20; `fix/token-config-hardening` (on `develop@e9e79ff`): session tokens HS256 with issuer and audience and their two-phase rollout (`session-token.ts`), the cron secret compared in constant time (`bearerMatches`), `WHISH_*` declared behind `WHISH_PROVIDER_WIRED`, `CORS_ORIGINS` https in production and `credentials` kept for the refresh cookie (task S18), 2026-11-16; `fix/dependency-audit` (on `develop@b2c18dd`): a `.default()` on a citizen form flag under zod 4 (`partialKeepingAbsent`), 2026-10-28; `fix/fee-wizard-review` (on `feat/tiered-fees-cancel-and-wizard@aa35d4a`): a category on a notice to all citizens, a cast that hides a nullable column, a labelled button in a `DataTable` phone card, 2026-10-26; `fix/unit-area-edit` (on `develop@0f54fcca`, uncommitted): a locked census field that validates the card's own value, 2026-10-21; `feat/earnings-by-actor` (on `develop@149e458a`, uncommitted): a registration's officer is not who filed the lines on it, and a line's `createdAt` is not when it was filed, 2026-10-21; `feat/unit-levels` (stacked on `chore/migration-0095`, on `develop@a7e62087`): duplexes and the per-roof factor, a house that grows, D28, 2026-10-17; `fix/pr116-review` (PR #116 merged with `fix/pr115-review`, which stacks #123, #124 and #115 on `develop@5e8f5c3`, with its review fixes): Escape inside a dialog, Tailwind 4 class names on 3.4; digit-normalised cadastre lookups, Latin digits on write, what still compares as stored; a window count on an empty page, 2026-10-15; the previous build and a new enum value against `chore/migration-0090-0091` (on `develop@5e8f5c3`), 2026-10-13, rebased onto `develop@3211140`, 2026-10-15; the Prisma `now()` clock trap in invoice numbering against `fix/finance-audit-remediation` (on `develop@5e8f5c3`), 2026-10-12; JavaScript and Postgres on `trim` and lower case against `fix/finance-audit-remediation` (rebased on `chore/migration-0090-0091@8d386b5`), 2026-10-13; a new RESTRICT key and an existing delete (0092) against `chore/migration-0092` rebased on `fix/finance-audit-remediation@9f7b12b`, 2026-10-13; the CRLF working tree and Enter inside a nested editor added on `fix/fees-page-ux` (uncommitted), 2026-10-12; a Radix dialog with no trigger losing the focus on close, the same day; a `replaceState` made while a page mounts, found on the request wizard (uncommitted), 2026-10-13; the reference-only sign-in recorded as the decided one, and an undeclared env var set only in `.env` never reaching the code of a deployed build (verified in `@nestjs/config`; a locally generated Prisma client loads the file itself), the same day; and, on `fix/fees-page-ux` rebased onto `chore/migration-0092@16473f0` (2026-10-13), the review of PR #122: a request cancelled with its bill (`cancelRequestOfCancelledBill`), a card or a flat a request names never deleted (`PROPERTY_NAMED_BY_REQUEST`, `HAS_REQUESTS`), request bills stamp `issuedById`, the API's log lines without query strings, and the isolation tests; and, on `fix/pr122-review` (2026-10-15), the review's blocker and majors: `ParcelDuesService.dues` normalising its own argument, a request on a cancelled bill cancelled by `reconcile` too (an IN_REVIEW one through AWAITING_PAYMENT), and a request's `fee` null once it will never be billed; and an `absolute` box escaping the admin shell's scroller, measured on `develop@4634bdb` (uncommitted), 2026-10-15, and the warnings of `next dev --turbo`, the same day; and, on `develop@a7e62087` (uncommitted), the two census-counting traps — `property_entries` counting filings rather than structures, and the trigger columns beside the `units` table — both measured against production, 2026-10-16.
Last verified against the code: `feat/billing-foundation` (on `develop@e503633c`): a due date is a day, compared with the municipal day and never the clock (BF-43), 2026-12-03; `feat/day3ati-staff-roles` (on `chore/migration-0124`, `develop@c453c379`): the staff-columns spec renamed `staff-day3ati.integration.spec.ts`, 2026-12-02; `feat/complaints-integration` (on `develop@a0bfcec9`): a complaint photo's expiring link (`shownLink`), 2026-12-01; a new `users` column read by the hand-mapped repository (0123), 2026-12-01; `chore/migration-0112` (on `develop@90cebdc`): the in-app backup carries no request form, version, field or answer, and cannot restore requests, 2026-11-22; `fix/citizen-form-scroll-timer` (on `develop@a0bfcec9`): a component's timer that outlives its jsdom test, 2026-12-01; `refactor/cleanup-page-13-finding-compare` (on `refactor/cleanup-page-13-findings-list`, cleanup sprint PAGE-13): `ConfirmDialog` reads a resolved `onConfirm` as success, so a guard that returns early closes it, 2026-11-26; `refactor/cleanup-page-13-review-queue` (on `refactor/cleanup-page-12-transfer-form`, cleanup sprint PAGE-13): a stand-in for `useSearchParams` has to follow `history.replaceState`, 2026-11-25; `refactor/cleanup-page-12-expense-form` (on `feat/time-picker-u8`, cleanup sprint PAGE-12): the two entries about the expense form name where its code is now, and the retry-key advice no longer names a helper that is gone, 2026-11-25; `refactor/cleanup-god-21-building-editor-phase-3` (on `refactor/cleanup-god-21-building-editor-phase-2`, cleanup sprint GOD-21, phase 3, the last): a mocked `useRouter` that is not stable loops a load effect, 2026-11-24; `chore/test-renderer-jsdom` (on `refactor/cleanup-god-22-citizen-form-phase-2c`, GOD-22 follow-up): a jsdom test of a component needs four things a node test does not, 2026-11-24; `refactor/cleanup-low-god-23-ux-04-08-10-24-nav-12` (on `refactor/cleanup-arch-20-23-cache-03-err-07`, cleanup sprint GOD-23, UX-04, UX-08, UX-22, UX-24, NAV-12): `Tabs` and Radix's reading direction, 2026-11-24; `refactor/cleanup-arch-20-23-cache-03-err-07` (on `chore/cleanup-dead-06-07-14`, cleanup sprint ARCH-20, ARCH-23, CACHE-03, ERR-07): the service worker's `VERSION` read from its address (ARCH-23), 2026-11-24; `refactor/cleanup-dry-13-14-15` (cleanup sprint DRY-15): the «two default locales disagree» entry removed — `defaultLocale` is `ar` in `i18n/routing.ts` and the middleware takes it, 2026-11-24; `chore/cleanup-dead-08-12` (on `chore/cleanup-dead-01-05-15-17`, #260): the in-app backup's old-debts trap removed with `BackupService` (DEAD-10), the cascade trap's example and the scheduler's default reworded (DEAD-09), `SUPABASE_*` out of the local-env advice (DEAD-08), 2026-11-29; `refactor/cleanup-arch-15-16-21-22-24` (on `refactor/cleanup-arch-10-14-err-03`, #258): the Node entry rewritten for `.nvmrc` (ARCH-21), 2026-11-28; `fix/cleanup-sec-04-06-07-09-12` (on `refactor/cleanup-god-11-13-pag-06-07`, #255): a named throttler counts every route, and `String.replace` reads `$` in its replacement (SEC-04, SEC-09), 2026-11-28; `refactor/cleanup-god-11-13-pag-06-07` (on `refactor/cleanup-god-06-10`, #254): two controllers on one path and the order Nest matches them in, the profile named by `CitizenProfileService`, 2026-11-28; `refactor/cleanup-god-06-10` (on `refactor/cleanup-god-01-05-arch-03`, #253, with #198 merged in): the duplicate and unit methods named by their services after GOD-06 to GOD-10, 2026-11-27; `refactor/cleanup-god-01-05-arch-03` (on `develop@5bf5856a` with #228, #230, #236, #239 and #252 merged in): the methods named by their services after GOD-01 to GOD-05, 2026-11-27; `fix/cleanup-dry-07-11` (on `develop@5bf5856`): the production migration cannot import `@mechanization/shared-schemas`, 2026-11-27; `fix/cleanup-sec-10-dead-18-dry-01` (on `develop@5bf5856`): knip and a lower-case drive letter on Windows (DEAD-18), 2026-11-24; `fix/sec-08-dockerignore-env` (on `develop@5bf5856a`): the `.dockerignore` entry rewritten as fixed, with the rule that keeps it so (audit SEC-08), 2026-11-23; `fix/cache-01-l1-ttl` (on `develop@5bf5856a`): an L2 hit's L1 life is capped by its Redis PTTL, in «Caches are per process» (audit CACHE-01), 2026-11-23; `feat/arrears-approval` (review, 2026-11-21): take `<schema>:arrears-lines` before any citizen's row (`lockArrearsLines`), 2026-11-21; `chore/merge-abed-review-batch` (on `develop@68f4ae8`): a Tier 2 audit row is not there when the call returns (`notice-duplicate.integration.spec.ts`), 2026-11-20; `fix/token-config-hardening` (on `develop@e9e79ff`): session tokens HS256 with issuer and audience and their two-phase rollout (`session-token.ts`), the cron secret compared in constant time (`bearerMatches`), `WHISH_*` declared behind `WHISH_PROVIDER_WIRED`, `CORS_ORIGINS` https in production and `credentials` kept for the refresh cookie (task S18), 2026-11-16; `fix/dependency-audit` (on `develop@b2c18dd`): a `.default()` on a citizen form flag under zod 4 (`partialKeepingAbsent`), 2026-10-28; `fix/fee-wizard-review` (on `feat/tiered-fees-cancel-and-wizard@aa35d4a`): a category on a notice to all citizens, a cast that hides a nullable column, a labelled button in a `DataTable` phone card, 2026-10-26; `fix/unit-area-edit` (on `develop@0f54fcca`, uncommitted): a locked census field that validates the card's own value, 2026-10-21; `feat/earnings-by-actor` (on `develop@149e458a`, uncommitted): a registration's officer is not who filed the lines on it, and a line's `createdAt` is not when it was filed, 2026-10-21; `feat/unit-levels` (stacked on `chore/migration-0095`, on `develop@a7e62087`): duplexes and the per-roof factor, a house that grows, D28, 2026-10-17; `fix/pr116-review` (PR #116 merged with `fix/pr115-review`, which stacks #123, #124 and #115 on `develop@5e8f5c3`, with its review fixes): Escape inside a dialog, Tailwind 4 class names on 3.4; digit-normalised cadastre lookups, Latin digits on write, what still compares as stored; a window count on an empty page, 2026-10-15; the previous build and a new enum value against `chore/migration-0090-0091` (on `develop@5e8f5c3`), 2026-10-13, rebased onto `develop@3211140`, 2026-10-15; the Prisma `now()` clock trap in invoice numbering against `fix/finance-audit-remediation` (on `develop@5e8f5c3`), 2026-10-12; JavaScript and Postgres on `trim` and lower case against `fix/finance-audit-remediation` (rebased on `chore/migration-0090-0091@8d386b5`), 2026-10-13; a new RESTRICT key and an existing delete (0092) against `chore/migration-0092` rebased on `fix/finance-audit-remediation@9f7b12b`, 2026-10-13; the CRLF working tree and Enter inside a nested editor added on `fix/fees-page-ux` (uncommitted), 2026-10-12; a Radix dialog with no trigger losing the focus on close, the same day; a `replaceState` made while a page mounts, found on the request wizard (uncommitted), 2026-10-13; the reference-only sign-in recorded as the decided one, and an undeclared env var set only in `.env` never reaching the code of a deployed build (verified in `@nestjs/config`; a locally generated Prisma client loads the file itself), the same day; and, on `fix/fees-page-ux` rebased onto `chore/migration-0092@16473f0` (2026-10-13), the review of PR #122: a request cancelled with its bill (`cancelRequestOfCancelledBill`), a card or a flat a request names never deleted (`PROPERTY_NAMED_BY_REQUEST`, `HAS_REQUESTS`), request bills stamp `issuedById`, the API's log lines without query strings, and the isolation tests; and, on `fix/pr122-review` (2026-10-15), the review's blocker and majors: `ParcelDuesService.dues` normalising its own argument, a request on a cancelled bill cancelled by `reconcile` too (an IN_REVIEW one through AWAITING_PAYMENT), and a request's `fee` null once it will never be billed; and an `absolute` box escaping the admin shell's scroller, measured on `develop@4634bdb` (uncommitted), 2026-10-15, and the warnings of `next dev --turbo`, the same day; and, on `develop@a7e62087` (uncommitted), the two census-counting traps — `property_entries` counting filings rather than structures, and the trigger columns beside the `units` table — both measured against production, 2026-10-16.
Last verified against the code: `feat/tenant-cache-eviction` (on `develop@0659e90f`): `RedisCacheService.delete` and the `localMaxSeconds` option (`CacheEntryOptions`) on `get` and `set`; a municipality kept at most `APP_CONFIG.cache.tenantLocalMaxSeconds` in a process's memory, `TenantService.evict`, `lastKnownGood` refreshed on a cache hit, 2026-12-04; `feat/day3ati-staff-roles` (on `chore/migration-0124`, `develop@c453c379`): the staff-columns spec renamed `staff-day3ati.integration.spec.ts`, 2026-12-02; `feat/complaints-integration` (on `develop@a0bfcec9`): a complaint photo's expiring link (`shownLink`), 2026-12-01; a new `users` column read by the hand-mapped repository (0123), 2026-12-01; `chore/migration-0112` (on `develop@90cebdc`): the in-app backup carries no request form, version, field or answer, and cannot restore requests, 2026-11-22; `fix/citizen-form-scroll-timer` (on `develop@a0bfcec9`): a component's timer that outlives its jsdom test, 2026-12-01; `refactor/cleanup-page-13-finding-compare` (on `refactor/cleanup-page-13-findings-list`, cleanup sprint PAGE-13): `ConfirmDialog` reads a resolved `onConfirm` as success, so a guard that returns early closes it, 2026-11-26; `refactor/cleanup-page-13-review-queue` (on `refactor/cleanup-page-12-transfer-form`, cleanup sprint PAGE-13): a stand-in for `useSearchParams` has to follow `history.replaceState`, 2026-11-25; `refactor/cleanup-page-12-expense-form` (on `feat/time-picker-u8`, cleanup sprint PAGE-12): the two entries about the expense form name where its code is now, and the retry-key advice no longer names a helper that is gone, 2026-11-25; `refactor/cleanup-god-21-building-editor-phase-3` (on `refactor/cleanup-god-21-building-editor-phase-2`, cleanup sprint GOD-21, phase 3, the last): a mocked `useRouter` that is not stable loops a load effect, 2026-11-24; `chore/test-renderer-jsdom` (on `refactor/cleanup-god-22-citizen-form-phase-2c`, GOD-22 follow-up): a jsdom test of a component needs four things a node test does not, 2026-11-24; `refactor/cleanup-low-god-23-ux-04-08-10-24-nav-12` (on `refactor/cleanup-arch-20-23-cache-03-err-07`, cleanup sprint GOD-23, UX-04, UX-08, UX-22, UX-24, NAV-12): `Tabs` and Radix's reading direction, 2026-11-24; `refactor/cleanup-arch-20-23-cache-03-err-07` (on `chore/cleanup-dead-06-07-14`, cleanup sprint ARCH-20, ARCH-23, CACHE-03, ERR-07): the service worker's `VERSION` read from its address (ARCH-23), 2026-11-24; `refactor/cleanup-dry-13-14-15` (cleanup sprint DRY-15): the «two default locales disagree» entry removed — `defaultLocale` is `ar` in `i18n/routing.ts` and the middleware takes it, 2026-11-24; `chore/cleanup-dead-08-12` (on `chore/cleanup-dead-01-05-15-17`, #260): the in-app backup's old-debts trap removed with `BackupService` (DEAD-10), the cascade trap's example and the scheduler's default reworded (DEAD-09), `SUPABASE_*` out of the local-env advice (DEAD-08), 2026-11-29; `refactor/cleanup-arch-15-16-21-22-24` (on `refactor/cleanup-arch-10-14-err-03`, #258): the Node entry rewritten for `.nvmrc` (ARCH-21), 2026-11-28; `fix/cleanup-sec-04-06-07-09-12` (on `refactor/cleanup-god-11-13-pag-06-07`, #255): a named throttler counts every route, and `String.replace` reads `$` in its replacement (SEC-04, SEC-09), 2026-11-28; `refactor/cleanup-god-11-13-pag-06-07` (on `refactor/cleanup-god-06-10`, #254): two controllers on one path and the order Nest matches them in, the profile named by `CitizenProfileService`, 2026-11-28; `refactor/cleanup-god-06-10` (on `refactor/cleanup-god-01-05-arch-03`, #253, with #198 merged in): the duplicate and unit methods named by their services after GOD-06 to GOD-10, 2026-11-27; `refactor/cleanup-god-01-05-arch-03` (on `develop@5bf5856a` with #228, #230, #236, #239 and #252 merged in): the methods named by their services after GOD-01 to GOD-05, 2026-11-27; `fix/cleanup-dry-07-11` (on `develop@5bf5856`): the production migration cannot import `@mechanization/shared-schemas`, 2026-11-27; `fix/cleanup-sec-10-dead-18-dry-01` (on `develop@5bf5856`): knip and a lower-case drive letter on Windows (DEAD-18), 2026-11-24; `fix/sec-08-dockerignore-env` (on `develop@5bf5856a`): the `.dockerignore` entry rewritten as fixed, with the rule that keeps it so (audit SEC-08), 2026-11-23; `fix/cache-01-l1-ttl` (on `develop@5bf5856a`): an L2 hit's L1 life is capped by its Redis PTTL, in «Caches are per process» (audit CACHE-01), 2026-11-23; `feat/arrears-approval` (review, 2026-11-21): take `<schema>:arrears-lines` before any citizen's row (`lockArrearsLines`), 2026-11-21; `chore/merge-abed-review-batch` (on `develop@68f4ae8`): a Tier 2 audit row is not there when the call returns (`notice-duplicate.integration.spec.ts`), 2026-11-20; `fix/token-config-hardening` (on `develop@e9e79ff`): session tokens HS256 with issuer and audience and their two-phase rollout (`session-token.ts`), the cron secret compared in constant time (`bearerMatches`), `WHISH_*` declared behind `WHISH_PROVIDER_WIRED`, `CORS_ORIGINS` https in production and `credentials` kept for the refresh cookie (task S18), 2026-11-16; `fix/dependency-audit` (on `develop@b2c18dd`): a `.default()` on a citizen form flag under zod 4 (`partialKeepingAbsent`), 2026-10-28; `fix/fee-wizard-review` (on `feat/tiered-fees-cancel-and-wizard@aa35d4a`): a category on a notice to all citizens, a cast that hides a nullable column, a labelled button in a `DataTable` phone card, 2026-10-26; `fix/unit-area-edit` (on `develop@0f54fcca`, uncommitted): a locked census field that validates the card's own value, 2026-10-21; `feat/earnings-by-actor` (on `develop@149e458a`, uncommitted): a registration's officer is not who filed the lines on it, and a line's `createdAt` is not when it was filed, 2026-10-21; `feat/unit-levels` (stacked on `chore/migration-0095`, on `develop@a7e62087`): duplexes and the per-roof factor, a house that grows, D28, 2026-10-17; `fix/pr116-review` (PR #116 merged with `fix/pr115-review`, which stacks #123, #124 and #115 on `develop@5e8f5c3`, with its review fixes): Escape inside a dialog, Tailwind 4 class names on 3.4; digit-normalised cadastre lookups, Latin digits on write, what still compares as stored; a window count on an empty page, 2026-10-15; the previous build and a new enum value against `chore/migration-0090-0091` (on `develop@5e8f5c3`), 2026-10-13, rebased onto `develop@3211140`, 2026-10-15; the Prisma `now()` clock trap in invoice numbering against `fix/finance-audit-remediation` (on `develop@5e8f5c3`), 2026-10-12; JavaScript and Postgres on `trim` and lower case against `fix/finance-audit-remediation` (rebased on `chore/migration-0090-0091@8d386b5`), 2026-10-13; a new RESTRICT key and an existing delete (0092) against `chore/migration-0092` rebased on `fix/finance-audit-remediation@9f7b12b`, 2026-10-13; the CRLF working tree and Enter inside a nested editor added on `fix/fees-page-ux` (uncommitted), 2026-10-12; a Radix dialog with no trigger losing the focus on close, the same day; a `replaceState` made while a page mounts, found on the request wizard (uncommitted), 2026-10-13; the reference-only sign-in recorded as the decided one, and an undeclared env var set only in `.env` never reaching the code of a deployed build (verified in `@nestjs/config`; a locally generated Prisma client loads the file itself), the same day; and, on `fix/fees-page-ux` rebased onto `chore/migration-0092@16473f0` (2026-10-13), the review of PR #122: a request cancelled with its bill (`cancelRequestOfCancelledBill`), a card or a flat a request names never deleted (`PROPERTY_NAMED_BY_REQUEST`, `HAS_REQUESTS`), request bills stamp `issuedById`, the API's log lines without query strings, and the isolation tests; and, on `fix/pr122-review` (2026-10-15), the review's blocker and majors: `ParcelDuesService.dues` normalising its own argument, a request on a cancelled bill cancelled by `reconcile` too (an IN_REVIEW one through AWAITING_PAYMENT), and a request's `fee` null once it will never be billed; and an `absolute` box escaping the admin shell's scroller, measured on `develop@4634bdb` (uncommitted), 2026-10-15, and the warnings of `next dev --turbo`, the same day; and, on `develop@a7e62087` (uncommitted), the two census-counting traps — `property_entries` counting filings rather than structures, and the trigger columns beside the `units` table — both measured against production, 2026-10-16.

Traps specific to this repository, each confirmed in the code. Every entry
gives what happens, why, what to do, and where to look. The rules themselves
live in their canonical docs; this file is for the behaviour that surprises.
Found a new one? Add it here ([CLAUDE.md](../CLAUDE.md#keeping-the-docs-true)).

Sections: [Toolchain](#toolchain) · [Database and migrations](#database-and-migrations) ·
[Backend runtime](#backend-runtime) · [Auth](#auth) · [Frontend](#frontend)

## Toolchain

### On Windows the working tree is CRLF, so a scripted edit that matches `\n` finds nothing

- **What happens:** with `core.autocrlf=true` (the Windows default this repo is cloned with),
  sources and message files are checked out with CRLF line endings. A script that replaces a
  multi-line string written with `\n` matches nothing and exits cleanly, and a JSON file
  rewritten with `JSON.stringify` turns every line ending to LF.
- **Why:** git stores LF and converts on checkout; the editor tools convert for you, a plain
  `fs.readFileSync` does not.
- **Do this:** edit through the editor tools, or normalise in the script: match on
  `text.replace(/\r\n/g, '\n')` and write back with `\r\n`. A message-file rewrite is safe only
  if `(JSON.stringify(data, null, 2) + '\n').replace(/\n/g, '\r\n')` reproduces the file
  byte for byte before you change it.
- **Where:** every file under `apps/frontend` on a Windows clone, `messages/*.json` included.
  The workflows under `.github/workflows` too, although Git Bash's `grep -c $'$'` reports 0 for them:
  ask node (`text.includes('
')`), not grep.

### A scripted replace duplicates the file when the new text holds `$` and a backtick

- **What happens:** `text.replace(old, replacement)` with a string replacement expands `$``
  (everything before the match), `$'` (everything after), `$&` and `$1`. A doc edit whose new
  text quoted a regex ending in `$` followed by a closing backtick inserted the first half of the
  file into itself: about 700 lines, with the exit code 0 (SEC-06's audit note, 2026-11-28).
- **Do this:** pass a function, `text.replace(old, () => replacement)`, or `split(old).join(new)`;
  then compare the line count with `git show HEAD:<file> | wc -l` before you commit.
- **Where:** any node script that edits a doc or a workflow; regexes, shell and `${{ }}` are
  full of `$`.

### pnpm 10 and later ignore `pnpm.overrides` in `package.json`

- **What happens:** a newer pnpm prints `The "pnpm" field in package.json is no
  longer read` and silently drops the security overrides listed there.
- **Why:** pnpm 10 reads settings from `pnpm-workspace.yaml`. The repo pins
  pnpm 9.12.0 (`packageManager`), which reads `package.json`. Both lists exist
  so an upgrade cannot revert the pins.
- **Do this:** change both lists in the same commit and keep them identical.
  Nothing checks that they match; the CI `audit` job is the only backstop.
- **Where:** `package.json` `pnpm.overrides`, `pnpm-workspace.yaml`
  `overrides`, `.github/workflows/ci.yml` job `audit`.

### ESLint does not read `.gitignore`

- **What happens:** `pnpm lint` (`eslint .`) lints every untracked directory
  inside the repo. Agent worktrees checked out under `.claude/worktrees` made it
  lint other branches and fail on their code.
- **Why:** flat config ignores only what its own `ignores` list names.
- **Do this:** when a tool creates an untracked directory inside the repo, add
  it to `ignores`. The agent worktree directory is now listed there.
- **Where:** `eslint.config.mjs`, the first config object's `ignores`.

### knip on Windows calls every shared-schemas export unused when the drive letter is lower case

- **What happens:** run from a shell whose working directory is spelled `c:\…` (VS Code's terminal
  often is), knip reports hundreds of `packages/shared-schemas` exports unused, `EVERY_STAFF_ROLE`
  among them, and `--trace-export` finds no importer.
- **Why:** knip matches a resolved file to its workspace by path prefix. The resolver answers
  `C:\…`, the working directory says `c:\…`, so the apps' imports of
  `@mechanization/shared-schemas` look like an outside package and never reach its source.
- **Do this:** run it through `pnpm lint:unused`, which starts knip from the repo root with the
  drive letter upper-cased. A bare `knip` from such a shell gives a wrong report; CI (Linux) is
  unaffected.
- **Where:** `scripts/lint-unused.mjs`, `ROOT`.

### Shared schemas are consumed from `dist/`

- **What happens:** an edit under `packages/shared-schemas/src` is invisible to
  both apps, which keep typechecking and running against the old contract.
- **Why:** the package's `main` and `types` point at `dist/`. `pnpm dev` does
  not build it; `pnpm start` builds it once and ignores a failed build.
- **Do this:** `pnpm --filter @mechanization/shared-schemas build`, or keep its
  `dev` watch running ([packages/shared-schemas/CLAUDE.md](../packages/shared-schemas/CLAUDE.md)).
- **Where:** `packages/shared-schemas/package.json`, root `package.json`
  `dev`, `scripts/start.mjs`.

### The production migration cannot import `@mechanization/shared-schemas`

- **What happens:** code the tenant migrator reaches (`tenant-migrator.ts`,
  `src/scripts/migrate-all-tenants.ts` and their imports) that imports
  `@mechanization/shared-schemas` typechecks and passes CI, then fails to load
  in `migrate-database.yml`, so the push to `main` migrates nothing.
- **Why:** that workflow runs `pnpm install`, `db:test`, `db:generate` and then
  `tenant:migrate-all` under ts-node. It never builds the shared package, and
  the package resolves to `dist/`. `ci.yml` builds it first, which is why CI
  does not notice. The same holds for the plain-node tools in `scripts/db`.
- **Do this:** keep what the migrator needs in the backend with no package
  imports (the schema-name rule is in `domain/value-objects/tenant-schema-name.ts`
  for this reason, DRY-10), and give `scripts/db` its own pinned copy.
- **Where:** `.github/workflows/migrate-database.yml`, `apps/backend/package.json`
  `tenant:migrate-all`, `scripts/db/tenant-schema-name.mjs`.

### A git worktree has no env files, and its Prisma clients do not look for one

- **What happens:** in a fresh worktree, `pnpm db:check` reports every env
  file "not present", and after `apps/backend/.env` is put in place,
  `pnpm db:seed` still fails with «DATABASE_URL is not set».
- **Why:** env files are gitignored, so a worktree starts without them. The
  seed relies on the generated Prisma client to load `apps/backend/.env`, and
  `prisma generate` records that path only if the file existed when it ran.
- **Do this:** copy the main checkout's `apps/backend/.env` into the worktree
  (never open or print it; it names the local database only), then run
  `pnpm db:generate` again before seeding. Delete the copy when done.
- **Where:** `apps/backend/src/scripts/seed.ts` `runSeed`; the generated
  clients' `relativeEnvPaths` under `apps/backend/src/generated/`.

### `next build` breaks a running `next dev`

- **What happens:** after a build, the running dev server answers 500 with
  `Cannot find module './vendor-chunks/…'`.
- **Why:** both write `.next`.
- **Do this:** verify a production build with `pnpm build:check`, which builds
  into its own `NEXT_DIST_DIR`.
- **Where:** `apps/frontend/next.config.mjs` (`NEXT_DIST_DIR`),
  `apps/frontend/scripts/build-check.mjs`.

### `next dev --turbo` warns about the workspace root and import-in-the-middle

- **What happens:** the frontend dev server (Turbopack since 2026-10-15) can
  print "Next.js inferred your workspace root, but it may not be correct", and
  "Package import-in-the-middle can't be external" (also `require-in-the-middle`)
  once a page compiles. Pages still compile and serve. Seen 2026-10-15 on
  Windows.
- **Why:** Turbopack takes the outermost directory holding a lockfile as the
  root, so a stray `package-lock.json` in a parent folder (the home directory)
  wins over `pnpm-lock.yaml`. The two packages are Sentry's and OpenTelemetry's
  server hooks. pnpm does not hoist them to `apps/frontend`, where Turbopack
  looks for an external package.
- **Do this:** delete a lockfile that does not belong to a project above the
  clone. Treat the second warning as dev-only noise: `next build` compiles with
  webpack, which does not raise it. Server-side Sentry tracing under
  `next dev` is the only thing it can cost.
- **Where:** `apps/frontend/package.json` `dev`, `apps/frontend/next.config.mjs`
  (`withSentryConfig`).

### A running API keeps the old Prisma client after `pnpm db:generate`

- **What happens:** after a schema change and `pnpm db:generate`, the API
  started by `pnpm dev` recompiles the new code and then answers its new
  queries with a 500 (`INTERNAL_ERROR`), while the integration suites, which
  load the client from `src/`, pass. Seen 2026-10-09 with `payeeStaffId` (0081), and again
  2026-10-10 with the 0082 models: every new treasury route answered 500.
- **Why:** `nest start --watch` runs `dist/`, and the Prisma clients reach
  `dist/generated` only as assets. `nest-cli.json` sets `"watchAssets": false`,
  so the watcher recompiles TypeScript but never re-copies the regenerated
  client: the code asks for a column the loaded client does not know.
- **Do this:** restart `pnpm dev` (the initial build copies the assets) after
  every `pnpm db:generate`. `diff -rq apps/backend/src/generated apps/backend/dist/generated`
  shows whether `dist/` is behind.
- **Where:** `apps/backend/nest-cli.json` `compilerOptions.assets` and
  `watchAssets`.

### One Node version in the repo, two outside it

- **What happens:** something that passes CI can behave differently where it
  runs.
- **Why:** the repo writes Node once, `.nvmrc` (24, decided 2026-11-28, ARCH-21):
  CI, the migrations and the deploy build read it (`node-version-file`), and
  `engines` and both Dockerfiles' `ARG NODE_VERSION` are held to it by
  `pnpm check:parity`. But the process that runs the API is the Lightsail box's
  own Node, set up outside the repo, and the portal's is a Vercel project
  setting: neither is in the repo, and both are **Unverified** as 24.
- **Do this:** after changing `.nvmrc`, check `node -v` on the box and the
  Vercel project's Node version. When behaviour depends on the runtime (globals,
  crypto, fetch, `Intl` data), check it on the version the target uses.
- **Where:** `.nvmrc`, `scripts/check-parity.mjs`, the box, the Vercel project.

### `.dockerignore` patterns match from the context root

- **What happens:** a pattern without `**/` matches only at the root, so a
  plain `.env` let `apps/backend/.env`, `apps/frontend/.env.local`,
  `backup-key.txt` and `apps/backend/backups/` into the build context, and
  `COPY . .` put them in the `build` stage. Fixed 2026-11-23 (audit SEC-08).
- **Why:** Docker reads `.dockerignore` from the context root, unlike
  `.gitignore`, whose bare names match at any depth.
- **Do this:** write every secret or data pattern with `**/` (`**/.env`,
  `**/.env.*`, `**/backups/`, `**/*.dump`) and keep the list in step with
  `.gitignore`'s. To check, plant dummy files and build a throwaway image whose
  `RUN` fails if any of them reached the context.
- **Where:** `.dockerignore`, `apps/backend/Dockerfile` and
  `apps/frontend/Dockerfile` stage `build`.

## Database and migrations

### `property_entries` counts filings, not buildings — the census tables count buildings

- **What happens:** `count(*) FROM property_entries WHERE "propertyType" = 'BUILDING'`
  reads like "how many buildings are registered". It is not. On production on
  2026-10-16 it returned 1,236 against a census holding 713 structures, and the
  dashboard showed that number under «مبانٍ مسجّلة» for as long as the tile existed.
- **Why:** a `PropertyEntry` hangs off a `Registration`, so it is a card on **one
  citizen's file**. A block where twelve households have registered is twelve
  `BUILDING` rows and one `buildings` row. The same goes for units: 1,818 live
  `building_units` rows pointed at 1,796 distinct census units, because ten units
  are co-owned and carry an OWNER card each — legitimately, and the card count is
  still 22 too high for the question "how many flats are there".
- **What to do:** for the physical stock — how many structures, how many units,
  how many are surveyed — query `buildings` and `units`. Use `property_entries`
  for what citizens have *declared*, and say so in the label: «بطاقة عقارية»,
  not «مبنى». The dedup in `ReportingService.computeAnalytics` only removes a
  tenant's card on a parcel an owner already filed; it never deduplicates two
  owners on one parcel, and it is not a substitute for counting the census.
- **Where to look:** `apps/backend/src/application/features/reporting/reporting.service.ts`
  (the `census` block and the `countable_entries` CTE above it),
  `apps/backend/src/application/features/buildings/buildings.service.ts` (`list`'s
  `summary`), `PropertyEntry` and `Building` in
  `apps/backend/src/infrastructure/prisma/tenant/schema.prisma`.

### A census figure has two sources, and only one of them is the fact

- **What happens:** `buildings.unitsTotal` / `unitsSurveyed` are maintained by the
  `sync_building_unit_counts` trigger, and «سجل المباني» sums them, while a direct
  count over `units` answers the same question from the rows themselves.
- **Why:** the trigger columns exist so the map can style pins without an N+1
  count. They are a cache of the `units` table, and application code is forbidden
  from writing them (migration 0030).
- **What to do:** both agreed exactly on production when this was checked
  (2,323 units, 2,186 surveyed, 2026-10-16), so prefer the `units` table when you
  want the fact and the trigger columns when you want what the ledger shows. If
  they ever disagree, that is a trigger fault to report — do not paper over it by
  switching the other reader to the cache. Mind that both move under you: a
  reading taken minutes apart changed by one here, because an officer surveyed a
  flat between the two queries.
- **Where to look:** `apps/backend/src/infrastructure/prisma/tenant/migrations/0054_structural_units_excluded_from_counts/migration.sql`,
  and `OCCUPIABLE_LIFECYCLE` / `STRUCTURAL_UNIT_TYPE` in
  `packages/shared-schemas/src/enums.ts` — the SQL spells both sets out literally,
  so a new value means editing the arrays, the trigger and the analytics query.

### Prisma reloads `apps/backend/.env`

- **What happens:** any Prisma command, and any script that builds a Prisma
  client, layers `apps/backend/.env` over the environment it was given.
- **Why:** Prisma autoloads the file next to its schema. dotenv does not
  overwrite variables already set, but that is a library default.
- **Do this:** after a write to a target, reconnect and re-read it, as
  `deploy.mjs` `verifyApplied` does. The scripts in `apps/backend/src/scripts`
  (`staff:create`, `cadastre:import`, the backfills) have no target guard of
  their own: run `pnpm db:check` first, and never with a staging
  `DATABASE_URL` exported.
- **Where:** `scripts/db/deploy.mjs` `verifyApplied`; incident 3 in
  [incidents.md](incidents.md).

### Bare Prisma migrate commands aim at `public`

- **What happens:** `prisma migrate deploy` with the tenant schema runs tenant
  DDL in `public`, then every later deploy stops with P3009.
  `prisma migrate resolve` writes ledger rows the tenant migrator never reads.
- **Why:** both datasources use `DATABASE_URL` without `?schema=`, so Prisma
  targets `public`. Tenant history lives in `"tenant_<slug>"._tenant_migrations`.
- **Do this:** only `pnpm db:deploy:<target>`
  ([database.md](database.md#name-the-target)).
- **Where:** `scripts/db/migration-state.mjs` `missingHistory`;
  [database-environments.md](database-environments.md#when-the-migration-history-is-missing).

### Catalog guards are database-wide

- **What happens:** `IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = …)`
  is true for the first municipality and false for every other, so the
  constraint is silently skipped and the ledger says "applied".
- **Why:** system catalogs ignore `search_path`; constraint names are per schema.
- **Do this:** join `pg_namespace` and filter `nspname = CURRENT_SCHEMA()`.
- **Where:** `migration-guards-are-schema-scoped.spec.ts`,
  `0050_constraints_missed_by_global_guards`, the `DO` block in
  `0066_payment_tender_controls`.

### Two filings can share one `submittedAt`

- **What happens:** a merged flat is charged to nobody. The preview bills 0
  people where it should bill one.
- **Why:** an import writes a person's two filings at the same instant. Ordered
  by `submittedAt` alone, Postgres returns either one, so billing can read the
  filing «دمج ملفين» emptied while the merge (`newestOf`, larger id wins) moved
  the cards to the other.
- **Do this:** `orderBy: NEWEST_FILING_FIRST`, or `"submittedAt" DESC, r.id DESC`
  in raw SQL. CI fails a read without the id key.
- **Where:** `infrastructure/prisma/newest-filing.ts`, `newest-filing.spec.ts`,
  the tie case in `billing-time.integration.spec.ts` (BF-86).

### Unqualified raw SQL fails intermittently

- **What happens:** `42P01 relation "…" does not exist` on a table that exists,
  once, under load. Staging hit it on 2026-09-10 behind the old Supabase pooler.
- **Why:** Prisma qualifies model queries itself, but sends raw SQL as written,
  so a bare table name resolves through the session's `search_path`.
- **Do this:** `FROM ${this.S}table` with `tenantSchemaRef`. CI fails the build
  otherwise.
- **Where:** `tenant-schema-ref.ts`, `raw-sql-is-schema-qualified.spec.ts`.

### plpgsql bodies resolve names when they run

- **What happens:** a function called without the tenant `search_path` fails or
  writes to another schema. Under `pg_restore`'s empty `search_path`, the
  generated column calling `search_compact` failed, so production could not be
  restored from its own dump.
- **Why:** a function body is resolved against the caller's `search_path`, not
  the one it was created under.
- **Do this:** `ALTER FUNCTION … SET search_path = <schema>, pg_catalog`, or
  qualify calls with the schema.
- **Where:** `0030_building_census`, `0048_search_compact_schema_qualified`.

### A closed treasury day is judged in two places, on a calendar written twice

- **What happens:** a back-dated write into a closed day — a voucher, a payment, a
  collector's round, a test fixture — is refused (`CLOSED_DAY_MUTATION_BLOCKED`, or the trigger's
  «treasury day … is closed»), however it reaches `treasury_entries`. Change the municipal time
  zone in one place only and the application and the database disagree about which day an entry
  is on, for the hours between the two midnights.
- **Why:** `TreasuryLedgerService.post` judges the day with `municipalToday` (`MUNICIPAL_TIME_ZONE`,
  shared-schemas), and the 0082 triggers with `AT TIME ZONE 'Asia/Beirut'` written into SQL. The
  count trigger also lets exactly one write through on a closed day — closing's link to its
  closure — by comparing the row minus `closureId`, so a column added to `treasury_counts` that
  closing must also set would be refused.
- **Do this:** change the zone in both, in the same release. Date a late movement on the day it
  is entered and say in its note which day it belongs to; reopen only the latest closed day. A new
  count column that closing writes needs the trigger's exception widened in a new migration.
  Integration fixtures that need old days move money on them before closing them.
- **Where:** `0082_treasury_day_closing` (`reject_closed_day_entry`, `reject_closed_day_count`),
  `0087_treasury_day_closure_written_once` (a closure's day never moves; a count links only to its
  own day's closure; a repair goes through reopening the day, never an `UPDATE` of either),
  `treasury-ledger.service.ts` (`assertDayOpen`), `cash-policy.ts` (`MUNICIPAL_TIME_ZONE`).

### A new enum value cannot be used in its own migration

- **What happens:** a migration that adds a value and then uses it fails.
- **Why:** the migrator wraps every migration in one transaction, and Postgres
  refuses to use a value added in the same transaction.
- **Do this:** `ADD VALUE` alone in one migration, its use in the next.
- **Where:** `0062_status_conflict_case`, `0063_status_conflict_one_open`,
  `tenant-migrator.ts` `migrateTenantSchema`.

### The previous build cannot read a value it does not know

- **What happens:** once a release has written a new enum value, rolling the API
  back to a build from before the value breaks every Prisma read that returns
  such a row: `Value 'CANCELLED' not found in enum 'PaymentStatus'`, a 500. A
  filter on the column (`where: { paymentStatus: { in: […] } }`) still runs;
  returning the column does not.
- **Why:** the generated client checks every enum value it reads against the enum
  it was generated from. `rollback-production.yml` (on `main`) points production
  at an earlier release directory, which carries that release's client, and
  undoes no migration, so the rows stay. Expand/contract keeps the *schema*
  compatible with the previous build, not the *data* the new build has written.
- **Do this:** ship the value, migration and Prisma enum, to `main` in a release
  before the one whose code writes it, so the build a rollback lands on already
  knows it. If the two shipped together and the value has been written, roll
  forward.
- **Where:** confirmed on 2026-10-13 by reading a cancelled bill on a scratch
  schema with `develop@5e8f5c3`'s tenant client; `0090_finance_audit_enum_values`
  (`PaymentStatus.CANCELLED`, `WhishCheckoutState.MISMATCHED`);
  [database.md](database.md#release).

### A CHECK passes on NULL, so `=` against a nullable column lets the row in

- **What happens:** `CHECK ("responsibleOwnerId" IS NULL OR "ownerBillingMode" = 'RESPONSIBLE_OWNER')`
  accepted a responsible owner on a flat with no method chosen. The first draft of
  `0075` did exactly this, and only exercising the CHECK on a seeded row caught it.
- **Why:** with `ownerBillingMode` NULL, `NULL = 'RESPONSIBLE_OWNER'` is NULL, `false
  OR NULL` is NULL, and a CHECK fails only on false.
- **Do this:** compare a nullable column with `IS NOT DISTINCT FROM` (or test `IS NOT
  NULL` first), and prove every CHECK refuses the row it exists for before shipping.
- **Where:** `0075_unit_owner_billing` (`units_responsible_owner_needs_mode`), `0077`'s
  `units_fee_exemption_other_note` (`IS DISTINCT FROM`).

### `count(*) OVER()` is 0 on a page past the end

- **What happens:** «مراجعة السجلات» read `total` off its page rows, so once the last card of the
  last page was decided (or a stale `?page=` pointed past the end) the answer was `{ items: [],
  total: 0 }`: the screen said «لا سجلات تنتظر المراجعة» beside a tab badge of 60, and
  `pageWithRows` sent the reviewer to page one.
- **Why:** a window function is computed over the rows the query returns. A page with no row has
  nowhere to carry the count.
- **Do this:** take a list's total from a count that does not depend on `LIMIT`/`OFFSET` (a second
  query, or counts the screen already reads), as `RecordReviewService.queue` does from its per-state
  counts. Read `total` off the page only where nothing pages past the end.
- **Where:** fixed in `record-review.service.ts` (2026-10-14). `PrismaAuditRepository.query` and
  its grouped read still take `total` from `count(*) OVER()`; `citizens.service.ts` `list` explains
  why it stopped doing so.

### JavaScript and Postgres disagree on `trim` and lower case

- **What happens:** a key folded in JavaScript (`value.trim().toLowerCase()`) and
  compared in SQL with `lower(btrim(column))` misses rows it should match.
  `btrim(E'TXN-1\t')` keeps the tab, and under the `C` collation `lower('É')` is
  `'É'`, where JavaScript gives `'TXN-1'` and `'é'`.
- **Why:** `trim()` removes every Unicode space and line terminator, `btrim()`
  with no second argument removes spaces only; `toLowerCase()` folds all of
  Unicode, `lower()` folds what the database's collation says.
- **Do this:** clean the value once in JavaScript before it is stored, and let
  Postgres fold both sides of the comparison (`lower(btrim(column)) =
  lower(btrim($1))`), in the same expression as any index on it. Build an
  advisory-lock key from the SQL-folded value too, or two values the comparison
  calls one take two locks.
- **Where:** `PaymentLedgerService` `cleanExternalRef`, `assertExternalRefFree`,
  `lockExternalRef`; `payment_transactions_externalRef_lower_idx` (0091); found in
  the review of PR #120, 2026-10-13.

### No `CREATE INDEX CONCURRENTLY`

- **What happens:** it errors inside the migrator.
- **Why:** same transaction wrapper.
- **Do this:** a plain index, with the lock justified by table size in the
  header ([database.md](database.md#how-tenant-migrations-run)).
- **Where:** `tenant-migrator.ts`, the `0066` header.

### The folder name is the ledger key

- **What happens:** an edited applied migration never re-runs, so environments
  diverge silently. A renamed one becomes pending and its SQL runs again. A
  lower number merged late is applied out of order.
- **Why:** `_tenant_migrations` stores folder names only, and the migrator
  sorts folders lexicographically.
- **Do this:** never edit or rename an applied migration; renumber only before
  merge. `deploy.mjs` merely prints "Pending migrations that sort before one
  already applied".
- **Where:** `tenant-migrator.ts` `loadTenantMigrations`,
  `migration-state.mjs` `outOfOrder`.

### Migration numbers collide across branches

- **What happens:** two branches pick the same number and nothing errors.
  `0016_*` and `0017_*` each exist twice; `0059_staff_refresh_tokens` was merged
  to `develop` after `0066`, so it applies out of order (the migrator warns and
  applies it).
- **Why:** numbers are chosen by hand per branch.
- **Do this:** list every unmerged branch's migrations before picking one
  ([database.md](database.md#numbering)).
- **Where:** `apps/backend/src/infrastructure/prisma/tenant/migrations`.

### A transaction client has no `$transaction`

- **What happens:** `this.db.$transaction(...)` throws when the code runs inside
  `runInTenantTransaction`.
- **Why:** the scope swaps in the transaction client, which lacks
  `$transaction`.
- **Do this:** use `runInTenantTransaction`, which joins an open transaction.
- **Where:** `tenant-transaction.ts`; `BuildingsService.atomic` is the
  workaround.
- **The payment ledger is one of them.** `PaymentLedgerService.record` (and
  `reverse`) still open their own `this.db.$transaction`, so calling `record`
  from inside `runInTenantTransaction` throws. To settle a bill inside a larger
  act, call `recordIn(tx, input)` with the scope's client, as
  `PaymentSettlementService` does: same lock, checks and audit, the caller's
  commit.

### `0083` is held by two branches at once

- **What happens:** `develop`'s `0083_treasury_controls` and
  `feat/treasury-inspector-payouts-and-vouchers`'s `0083_inspector_payout_voucher`
  (and the branches cut from it, which add `0082_treasury_day_closing` and
  `0084_treasury_exchange_and_review`) share a number. A local database that ran
  those branches has `0082`–`0084` applied and `develop`'s `0083` pending, so
  `pnpm db:deploy:local` on any branch cut from `develop` applies `0083_treasury_controls`
  out of order on top of them.
- **Why:** the two were numbered on separate branches on the same day (found
  2026-10-10).
- **Do this:** renumber whichever reaches `develop` second before it merges
  ([database.md](database.md#numbering)); before deploying a `develop`-based branch
  to a local database that ran the treasury branches, decide whether to rebuild it.
  On `feat/treasury-day-closing` the payout migration is renumbered
  `0086_inspector_payout_voucher` (2026-10-10), so the clash is gone there; a local
  database that ran the old branch still records `0083_inspector_payout_voucher`, which
  no file matches any more: decide whether to rebuild it, as above.
- **Where:** `apps/backend/src/infrastructure/prisma/tenant/migrations`.

### Side effects inside a transaction are lost or premature

- **What happens:** an audit row written from an event listener near the end of
  the work fails with "Transaction already closed" and is lost; a cache
  invalidated before commit is refilled with stale data for its whole TTL.
- **Why:** listeners run synchronously in the emitting scope, which holds the
  transaction client.
- **Do this:** queue the work on `scope.transaction.afterCommit`, or emit after
  the transaction returns.
- **Where:** `tenant-transaction.ts` `runInTenantTransaction`,
  `AuditService.record`.

### `instanceof` does not cross the two generated clients

- **What happens:** an error from the registry client is not an `instanceof`
  the tenant client's `PrismaClientKnownRequestError`, so a check silently
  misses it.
- **Why:** each generated client has its own error classes.
- **Do this:** match `error.code` structurally.
- **Where:** `with-connection-retry.ts` `isTransientConnectionError`.

### A Radix Select drops a value set while its list is closed

- **What happens:** setting a controlled `Select`'s value from code — after
  creating the option the user should land on, say — appears to work for a
  render or two and then resets to empty, so the trigger falls back to its
  placeholder even though the option is in the list. A value present when the
  Select *mounts* is kept; one assigned later, while the content is closed, is
  not: the item backing it has never mounted, so nothing is registered for it.
- **Do this:** remount the Select when the option set gains the new value
  (`key` on a counter of additions), which hands Radix the value at mount time.
  Passing `SelectValue` children fixes only the visible label, not the value.
  Refetching the options while the form is open makes it worse, not better.
- **Where:** `components/admin/finance/expense-form/voucher-fields.tsx`, the «بند الصرف» select.

### Two requests creating the same singleton row

- **What happens:** `upsert` on a row that does not exist yet (`system_settings`, keyed by `singleton`)
  is a read then an insert. Two requests arriving together both read nothing and both insert; the
  loser fails with a raw unique violation (`P2002`) instead of the domain answer it should give,
  and inside a transaction the violation aborts the whole transaction.
- **Do this:** `INSERT … ON CONFLICT DO NOTHING` (raw, schema-qualified), then read and lock the
  row. `TreasuryService.activate` does; `treasury.integration.spec.ts` pins it with two
  simultaneous activations.
- **And commit it first** when other transactions wait on that row's lock. A row your
  transaction inserted is invisible to them: a `FOR SHARE` reader finds nothing to wait on,
  reads nothing, and goes ahead. A payment taken while the first activation of a
  municipality with no settings row was committing read no go-live stamp and credited no
  wallet. `activate` inserts the singleton in its own statement before its transaction opens
  (`treasury-controls.integration.spec.ts` pins it).
- **Where:** `treasury.service.ts`.

### Append-only triggers fire through cascades

- **What happens:** deleting a `citizen_payments` row cascades into
  `payment_transactions` and raises, so any delete that reaches a paid bill (a
  hand-run fix, a citizen or a staff account removed) is refused. The in-app
  restore died of this before it was deleted (DEAD-10).
- **Why:** `payment_transactions_no_delete` rejects every row delete, including
  cascaded ones.
- **Do this:** treat the abort as the control working. Never `TRUNCATE` or set
  `session_replication_role` to get round it. `treasury_entries` (0073) behaves the same way: its
  foreign keys are RESTRICT, so deleting a staff member or a wallet that moved money is refused.
- **Where:** `0017_payment_ledger`.

### A new RESTRICT key turns an existing delete into a 500

- **What happens:** a migration adds a foreign key `ON DELETE RESTRICT` onto a table some existing
  code hard-deletes from, and that code starts failing with Prisma `P2003` the first time a new row
  points at the one it deletes. Nothing in the application maps `P2003`, so the clerk sees «حدث خطأ غير
  متوقع», and the same save fails on every retry.
- **Why:** every earlier dependent of `property_entries` and `building_units` cascades
  (`building_units_propertyEntryId_fkey`, `documents_propertyEntryId_fkey`); `0092`'s
  `citizen_requests_propertyEntryId_fkey` and `citizen_requests_buildingUnitId_fkey` are the first
  RESTRICT ones. RESTRICT is right there (a certificate keeps the property it was about), but the
  citizen-file save (`CitizensService.update`: `propertyEntry.deleteMany` for a removed card,
  `units.deleteMany` for an unticked flat) and the landlord-link undo (`LandlordLinkService.revertUnits`,
  `removeMintedCard`) delete such rows.
- **Do this:** before adding a RESTRICT key, grep for every `delete`/`deleteMany` of the referenced
  table and its cascades. Each one must refuse first, with a coded error in both locales (as
  `OWNER_HAS_LINKED_TENANTS_ON_SAVE` does), or keep the row. For `0092` (decision of 2026-10-13): the
  save refuses with `PROPERTY_NAMED_BY_REQUEST` and points to «إنهاء الملكية» / «إنهاء الإيجار», and
  the landlord-link undo keeps the row or card and reports `HAS_REQUESTS`.
- **Where:** `0092_citizen_requests`; probed on Postgres 17 in the review of PR #121, 2026-10-13. Onto `units`, which
  the building delete reaches by cascade: `unit_fee_exemptions` (0104, `assertNoFeeExemptionHistory`),
  `fee_charges.unitId` (0129, `assertNoCharges`, BF-75) and `violation_fines.unitId` (0130, `assertNoViolationFines`,
  BF-81). The four paths are `UnitsService.deleteUnit`, `BuildingsService.remove`, «حذف تصحيحي» and «دمج كدوبلكس».

### A Prisma `DateTime` with no `@db` attribute may be a `TIMESTAMPTZ` column

- **What happens:** raw SQL that buckets by day reads the wrong day. `("occurredAt"
  AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Beirut')::date` is right for a bare
  timestamp holding UTC. On a `TIMESTAMPTZ` column it moves every boundary six
  hours, so a collector's 01:00 receipt counted for the day before.
- **Why:** a Prisma field with no native-type attribute says nothing about the
  column. `payment_transactions.occurredAt` is `TIMESTAMPTZ` in 0017, and the model
  carried a bare `DateTime` until the PR #104 review.
- **Do this:** read the column's type in its migration before writing time-zone SQL.
  On `TIMESTAMPTZ` one `AT TIME ZONE 'Asia/Beirut'` gives the wall clock; the two-step
  form is for a bare `TIMESTAMP`.
- **Where:** `transfers.service.ts` `collectedToday`, `audit.repository.ts` (a bare
  timestamp, two steps), `schema.prisma` `PaymentTransaction.occurredAt`.

### A bare `timestamp` compared with a bound `Date` follows the session's zone

- **What happens:** `"createdAt" >= ${since}` in raw SQL matches on a database whose
  zone is UTC and misses by two or three hours on one set to Asia/Beirut. Invoice
  numbering matched no bill there, and every issue rolled back.
- **Why:** Prisma binds a JS `Date` as `timestamptz`. Comparing it with a bare
  `timestamp` (Prisma's default for `DateTime`: `citizen_payments.createdAt` and the
  other pre-treasury columns) converts the column through the session's `TimeZone`.
- **Do this:** bring the value to the column: `"createdAt" >= (${since}::timestamptz AT
  TIME ZONE 'UTC')`. The treasury tables are `TIMESTAMPTZ` and compare safely. To test,
  give one client `options=-c TimeZone=Asia/Beirut` in its URL; changing the database's
  default would move every suite sharing it.
- **Where:** `fees.service.ts` `numberInvoices`, `invoice-numbering.integration.spec.ts`.

### Prisma's `@default(now())` can read earlier than a `new Date()` taken before it (Windows)

- **What happens:** `numberInvoices` numbers the bills whose `createdAt` is at or after
  `since`, a `new Date()` taken just before the `createMany`. On a Windows machine a bill
  can come back stamped a few milliseconds *before* `since` (`createdAt` 06:13:14.962,
  `since` 06:13:14.964, logged 2026-10-12), so the count check finds 0 of 1 and the whole
  issue rolls back. It comes and goes with the machine's timer resolution: the full backend
  suite passed twice and then failed 7 tests on unchanged `develop` (and 33 on the finance
  audit branch) in the same afternoon. A suite run alone passes.
- **Why:** Prisma's query engine stamps `now()` with the operating system's coarse clock,
  while Node's `Date` reads the precise one; on Windows the two can be ~1–16 ms apart. The
  stamp is Prisma's, not the database's (its `INSERT` sends `createdAt` as a parameter).
  On Linux both read the same clock, so CI and the Lightsail API are not known to be affected.
- **Do this:** do not order a just-written row against a JS timestamp. Fix candidates, not
  made yet: write `createdAt: since` in the `createMany` data so the rows carry the
  timestamp the filter reads, or return the inserted ids (`createManyAndReturn`, if the
  installed Prisma has it) and number those. Until then, on Windows, re-run a numbering
  failure alone before suspecting the change under test.
- **Where:** `fees.service.ts` `issue` (`raisedAt`) and `runRecurringBilling` (`startedAt`)
  into `numberInvoices`; seen in the suites that issue notices (`billing-census`,
  `co-owner-billing`, `correction-bills`, `fee-exemption`, `invoice-numbering`, `ownership`,
  `tenancy`, `landlord-link`, `finance-audit`).

### A foreign-key check locks the row it points at

- **What happens:** two transactions that each insert a row referencing the same
  wallet, then lock that wallet `FOR UPDATE`, deadlock. An expense and a collector's
  handover on one safe did, 17 times in 25 rounds.
- **Why:** the insert's foreign-key check takes `FOR KEY SHARE` on the referenced
  row. Upgrading it to `FOR UPDATE` waits for every other holder of the weak lock,
  and each waits for the other.
- **Do this:** take the strong lock first, in id order, before writing anything that
  references the row (`TreasuryLedgerService.lockAccounts`). A row that is not money
  references a wallet too: each line of a daily count (`treasury_counts`) checks its
  foreign key, so a count written line by line in the sheet's order (type, currency,
  name) held one wallet and waited for another that a transfer held — `40P01`. The count
  now calls `lockAccounts` with every wallet it records before it reads their books (review
  of 2026-10-11). Only a day's first count of a wallet is an INSERT; a recount keeps the key
  and takes no lock, so a test must start from no count.
- **Where:** `expenses.service.ts`, `transfers.service.ts`, `daily-count.service.ts`,
  `treasury-ledger.service.ts` (`lockAccounts`, `refundDrafts`);
  `daily-count-lock-order.integration.spec.ts`.

### A balance read with no date is today's balance

- **What happens:** an expense dated three days ago, from a bank account opened and funded
  today, is accepted; the day it is dated on now closes below zero, its count can only be
  recorded as a surplus that never existed, and the signed «تقرير الصندوق اليومي» prints the
  negative close. A back-dated transfer, or a back-dated cash payment's change, does the same.
- **Why:** `balanceOf` sums every entry of the wallet, whatever its date — the balance now.
  An entry dated on an earlier day lands on that day's close and on every close after it,
  which the balance now does not show.
- **Do this:** judge any outflow through `TreasuryLedgerService.assertCanPay` (as `post` and a
  transfer's amount + fee check do), which also checks every close from the dated day on.
  Judge by the day's close, not the instant: a back-dated document sits at a nominal midday
  UTC (`documentOccurredAt`).
- **Where:** `treasury-ledger.service.ts` (`assertCanPay`, `firstShortClose`),
  `transfers.service.ts`; `treasury-backdated-outflow.integration.spec.ts`.

### A table lock taken before the settings row deadlocks with activation

- **What happens:** «أقفل اليومية» pressed while «تفعيل الخزينة» is running failed with a 500
  (`40P01`, deadlock detected), or activation did, whichever Postgres chose. Reproduced on
  Postgres 17 before the PR #106 review fix.
- **Why:** activation holds `system_settings` `FOR UPDATE` and then inserts the opening entries,
  which needs `ROW EXCLUSIVE` on `treasury_entries`. The close took `SHARE` on `treasury_entries`
  first and then read the settings row `FOR SHARE` (`ledger.config`): each waited on the other.
  The advisory day-book lock does not help, because activation never takes it.
- **Do this:** read `ledger.config` before any lock on the ledger table, as every writer does:
  the settings row, then the wallets (`lockAccounts`), then the entries. A new path that locks
  `treasury_entries` keeps that order.
- **Where:** `day-closure.service.ts` (`close`), `treasury.service.ts` (`activate`),
  `treasury-ledger.service.ts` (`config`); pinned by «refuses a close while activation is
  posting» in `day-closing.integration.spec.ts`.

### A statement takes at most 32,767 bind variables

- **What happens:** a raw query built as a `VALUES` list with a parameter or two per
  row fails with `too many bind variables` once the list is long enough. Invoice
  numbering did, from 16,384 bills: a town-wide notice rolled back whole.
- **Why:** a statement is limited to 32,767 bind variables (the error says so). Prisma's
  `createMany` splits itself; a raw query does not.
- **Do this:** pass one array parameter and `unnest(${values}::text[]) WITH
  ORDINALITY`.
- **Where:** `fees.service.ts` `numberInvoices`.

### Integration suites drop schemas wherever `TEST_DATABASE_URL` points

- **What happens:** every `*.integration.spec.ts` runs
  `DROP SCHEMA … CASCADE` and rebuilds a fixed `tenant_*_spec` schema in the
  named database. A later `backup.mjs` run there would discover those schemas.
- **Why:** nothing compares `TEST_DATABASE_URL` with `targets.mjs`.
- **Do this:** a throwaway Postgres 17 container only
  ([database.md](database.md#test-a-migration-on-a-throwaway-postgres-17)).
- **Where:** `tenant-test-client.ts`, each integration spec's `beforeAll`.

### Postgres 17 only

- **What happens:** on Postgres 16 the tenant migrations fail at `0044`.
- **Why:** `0044_mother_name` uses `ALTER COLUMN … SET EXPRESSION`, new in 17.
- **Do this:** use 17 for the local database, test containers and restores.
- **Where:** `docker-compose.yml` `postgres`, the `ci.yml` service,
  `migrate-database.yml`.

### `pg_dump` on a GitHub runner is version 16

- **What happens:** with the 17 client installed, `pg_dump` still resolves to
  16 and refuses to dump a 17 server.
- **Why:** the runner image ships a Postgres 16 server, and Debian's
  `pg_wrapper` picks the client to match it.
- **Do this:** put `/usr/lib/postgresql/17/bin` first on `PATH` and assert the
  version.
- **Where:** `migrate-database.yml`, step "Install Postgres 17 client and age".

### A lock-order test cannot fail while a document number is drawn first

- **What happens:** a test that runs transfers both ways over one pair of
  wallets, to prove they cannot deadlock, passes with the wallet lock order
  removed.
- **Why:** every transfer draws its «TR-» number from `document_counters`,
  which row-locks the month's counter. That queues every concurrent transfer
  before a wallet is touched, so the inversion the test hunts never happens.
  Any act that draws a document number first has the same cover.
- **Do this:** pin a lock by what it changes, not by a deadlock: the transfer
  suite races two transfers for one wallet and checks the loser is refused with
  amount + fee against the balance the winner left, which only holds when both
  wallets are locked before the balance is read. Remove the lock and run it to
  see it fail (docs/code-quality.md, rule 12).
- **Where:** `TransfersService.create`, `TreasuryLedgerService.lockAccounts`,
  `transfers-exchange.integration.spec.ts`.

### Several payments in one transaction lock their wallets bill by bill

- **What happens:** a settlement of a dollar bill and a ليرة bill, pressed while
  an exchange moves money between the two safes, fails with `40P01` (deadlock
  detected) — every round, once the older bill is in the currency of the safe
  with the higher id.
- **Why:** each payment's `post` locks only its own wallets, in id order within
  that payment. Two payments in one transaction therefore take the safes in the
  order the bills fell due; an exchange takes both in id order and draws no
  RECEIPT number, so nothing queues it behind the settlement. The opposite fix
  has its own trap: a single counter payment takes the RECEIPT counter before its
  wallet, so locking the wallets before the counter deadlocks against that.
- **Do this:** an act that records several payments draws the receipt numbers
  first (`PaymentLedgerService.reserveReceiptNumbers`), then locks every wallet
  the set will touch in one call (`TreasuryLedgerService.lockPaymentWallets`),
  then records the bills. To pin a lock order, interleave the two acts by hand
  (a `jest.spyOn` that lets the first act lock, starts the second, and pauses),
  rather than hoping a free-running race lands in the window.
- **Where:** `payment-settlement.service.ts`, `treasury-ledger.service.ts`,
  `payment-settlement.integration.spec.ts` ("one lock order with the other
  treasury writers").

### A new stamp column is refused until the write-once trigger names it

- **What happens:** a column added to a treasury document after `0083` — a
  review stamp, a second approval — is written by an `UPDATE` in the code, and
  every such `UPDATE` fails with «only its stamps may change after it is
  written», reaching the user as a server error. The migration that added the
  column applied cleanly, and a test that inserts the row with the column set
  passes.
- **Why:** `reject_treasury_document_mutation(<stamps>)` (0083) compares the
  whole row before and after, minus the stamps its trigger was created with. A
  new column is outside that list until the trigger is re-created with it.
  PR #111's `0084` added `reviewedAt`/`reviewedById`/`reviewNote` to
  `treasury_transfers` without it, and no exchange could be reviewed until
  `0088`.
- **Do this:** in the migration that adds a column some path UPDATEs — or a new
  one, if that migration may already be applied — `DROP TRIGGER IF EXISTS` and
  `CREATE TRIGGER` the table's `*_written_once` trigger with the column in its
  stamp list, and test the `UPDATE` itself against a migrated schema, not the
  insert. A cancelled document accepts no stamp at all, so refuse the act on a
  cancelled row with a code before the trigger does.
- **Where:** `0083_treasury_controls`, `0088_treasury_transfer_review_stamp`,
  `TransfersService.review`, `transfers-review.integration.spec.ts`.

### Advisory-lock keys must match character for character

- **What happens:** two writers that build the key differently take different
  locks, and the building-suffix race returns. The same happens inside one
  writer when the key carries an id from the path: «صرف عمولة» for
  `3F2A…` and for `3f2a…` took two locks, both read the same balance owed and
  both paid it, and an accountant's own upper-cased id passed
  `COMMISSION_SELF_PAYOUT` (review of 2026-10-11).
- **Why:** the key is a string hashed by `hashtext`, built separately in each
  service. `ParseUUIDPipe` accepts any case and passes the id on as typed, while
  Postgres reads every spelling as the same uuid — so a string comparison with
  `actor.id` (always lower case, from the database) or a lock key built from it
  sees two ids where the database sees one.
- **Do this:** change both together, or extract one helper. Lower-case a path
  id before it is compared or put in a key, as `StaffService.recordInspectorPayout`
  does, or compare the id read back from the row.
- **Where:** `BuildingsService.create`, `ParcelCorrectionService`
  (`<schema>:building-suffix:<parcel>`); `StaffService.recordInspectorPayout`
  (`<schema>:inspector-payout:<inspectorId>`), pinned in
  `inspector-payout.integration.spec.ts`. Still open, both already on `develop`:
  `UnitsService.addUnit` builds `<schema>:unit-sequence:<buildingId>` from
  the path as typed ([code-quality.md](code-quality.md)), and the staff accounts'
  self-guards compare `input.id === input.actor.id`
  ([security.md](security.md#known-gaps)).

### A push to `main` migrates production before CI finishes

- **What happens:** production is migrated and the API redeployed while the CI
  run for the same commit may still fail.
- **Why:** `deploy-backend.yml` has no dependency on `ci.yml`, and branch
  protection on `main` requires one approving review and no status check (read
  from the GitHub API on 2026-10-03).
- **Do this:** do not merge to `main` until CI is green on the release branch.
  **Undecided:** gating the deploy on CI.
- **Where:** `.github/workflows/deploy-backend.yml` job `migrate`.

## Backend runtime

### A new column on `users` must be added to the repository's mapper, and a unit test will not notice

- **What happens:** `PrismaUserRepository` builds the domain `User` field by field. When 0123 added
  `handlesComplaints` and `day3atiUserId`, one of two copies of that mapping missed them:
  `findById` read every officer as switched off, so the Day3ati sync sent them as News editors and
  every complaints route refused them, with every unit test green.
- **Why:** the services' specs fake the repository, so nothing between the row and the entity is run.
- **Do this:** map a staff row only through `toStaff`, and pin a new column in a database spec that
  reads it back (`staff-day3ati.integration.spec.ts`, which since 0124 pins `day3atiRole` and
  `day3atiPermissions` too).
- **Where:** `apps/backend/src/infrastructure/repositories/user.repository.ts`.

### A named throttler counts every route that does not skip it

- **What happens:** `ThrottlerGuard` runs every throttler in `THROTTLERS` on every route. A
  second throttler added for one route (the per-account `staffAccount`) with only a
  `@Throttle({ staffAccount: … })` on that route also counts every other route at its own default
  limit, keyed by its own tracker: with an email tracker, every request without a body would share
  one bucket of ten a quarter hour.
- **Why:** a route's `@Throttle` only overrides the limit of a throttler that already counts it; the
  module's list decides what counts.
- **Do this:** give the throttler a `skipIf` that is false only on the routes that mean it (a marker
  such as `@CountPerStaffAccount()`), and pin it in `throttlers.spec.ts`. `@SkipThrottle()` with no
  argument skips only `default`.
- **Where:** `presentation/http/throttlers.ts`, `AppModule`.

### A category on a notice to all citizens narrows what it charges

- **What happens:** `assessCitizen` filters every unit by the notice's
  `targetCategory` (`unitMatches`), whatever the target. A per-unit notice to
  «جميع المواطنين» that carries «محل تجاري» charges every citizen for their shops
  and nothing else, and the recurring run reads the stored category again every
  period. The issue wizard on `develop` kept its default «محل تجاري» on every
  target and sent it (`targetCategory: values.targetCategory || undefined`), so
  every notice it issued to all citizens or to one carries it.
- **Do this:** a category goes with `BUILDING_CATEGORY` only: `refineFeeNotice`
  refuses it elsewhere and `issue` drops it for a caller that skips the schema
  (decision D13, 2026-10-26). Never "fix" a stored notice by ignoring its
  category in the run: some of them meant it. Find them with
  `SELECT id, title, "targetType", "targetCategory", basis, frequency, "isActive"
  FROM fee_notices WHERE "targetType" <> 'BUILDING_CATEGORY' AND "targetCategory" IS NOT NULL`,
  and have the municipality decide each one (retarget, or clear). Production had
  none on 2026-10-27: it had issued no notice yet.
- **Where:** `fees.service.ts` `unitMatches`, `fee.schema.ts` `refineFeeNotice`,
  `lib/fee-notice-draft.ts` `noticePayload`, docs/fees-system-rearchitecture-specification.md D13.

### A cast on a Prisma read hides a column that became nullable

- **What happens:** `findMany({ select }) as Promise<T[]>` pins the row type by
  hand. When `schema.prisma` makes a column nullable — `citizen_payments."citizenId"`
  in 0099 — every such read still says `string`, and `pnpm typecheck` passes over
  it. `CorrectionBillsService.openBills` did this: the shared and tiered bills
  reached its one-citizen-at-a-time figures and failed «فواتير تأثّرت بتصحيحات»
  with a 500 (review of PR #135).
- **Do this:** when a column's type changes, grep its reads, not only the
  compiler's list: `grep -rn "as Promise<" apps/backend/src` finds the casts. A
  new read lets Prisma infer the row, or names its select with `satisfies`.
- **Where:** `fees/correction-bills.service.ts`, docs/code-quality.md (the debt row).

### A «منزل» card names no unit: the unit count is its claim

- **What happens:** a «منزل» card has no `building_units` row. Five readers —
  `CensusSyncService`, «إنهاء الملكية», «إنهاء الإيجار», the edit form's card
  removal and the matrix's backing check — infer its unit from "the structure
  has exactly one unit". Give the structure a second unit (any type, a «طابق
  أعمدة» too) and every one of them sees nothing: the next file save closed the
  household's occupancy, and recording them on the new unit opened a second card
  beside the first. Production reached that state five times (2026-10-14).
- **Do this:** never add a unit under a house on a file without the
  `houseGrowth` answer — `addUnit`, `generateUnits` and `saveMatrix` refuse
  without it, and `SEPARATE_UNIT` converts the card (`promoteHouseCards`) in the
  same transaction. Never write a «منزل» card onto a structure of several units
  (`houseCardOnMultiUnitBuilding` refuses it at the write).
- **Where:** `buildings/house-growth.ts`, `infrastructure/prisma/house-card-guard.ts`,
  docs/building-census-plan.md §15.

### An optional phone must read an empty box as absent

- **What happens:** two spellings of "optional phone" go wrong. With
  `.or(z.literal(''))`, a malformed number is refused with «Invalid input»
  instead of «رقم الهاتف غير صالح», on an Arabic-first form. With a bare
  `internationalPhone.optional()`, the `''` a cleared box holds is refused as a
  malformed number, on whatever field it sits, including one the form does not
  render. `whatsapp` did this: ticking «لا يملك رقم هاتف» writes `''` there and
  hides the box, so the step went red with no message and a citizen with no
  phone could not be saved or edited (fixed 2026-10-06). A شاغل بتسامح's
  `landlordPhone` did it on a visible box that could not be cleared.
- **Why:** the union fails all three branches, so zod reports the *union's*
  error rather than any branch's. `.optional()` accepts `undefined` and nothing
  else, and a controlled input holds `''`. Nothing is wrong with
  `internationalPhone`.
- **Do this:** use `optionalInternationalPhone`, which preprocesses the empty
  string to `undefined` so one branch remains. Test a form's payload with the
  empty strings the form sends, not an absent key (`no-phone.spec.ts`,
  `landlord-phone.spec.ts`). Send only the boxes the form is using
  (`withoutUnusedWhatsapp`): a value left in a hidden box would otherwise still
  reach validation.
- **Where:** `optionalInternationalPhone` is defined in `primitives.ts`.
  `phone`, `contactPhone` and `whatsapp` in `contactDetailsSchema`, `whatsapp`
  and `localContactPhone` in `nonResidentOwnerContactSchema`, and `landlordPhone`
  of a شاغل بتسامح in `property.schema.ts` use it. `landlordPhone` in
  `building.schema.ts` (the unit matrix) is still a bare
  `internationalPhone.optional()`: its one writer sends no blank
  (`building-unit-forms.tsx`).

### A field relaxed in the strict schema and not in its `partial*` twin throws on save

- **What happens:** a submission the strict schema accepts makes `safeParse`
  *throw* a `ZodError` instead of returning a failure, so the API answers 500
  for a value that should have saved, or been refused with a message.
- **Why:** `shapeSubmission` re-parses each section and card with
  `partialContactDetailsSchema` and `partialPropertyEntrySchema`, whose rules
  restate the field one by one and which throw rather than report. That is safe
  only because the strict pass has already vetted every value that reaches
  them, so the two must accept the same values.
- **Do this:** change a field in both, and test through
  `adminCreateCitizenSubmissionSchema` or `adminUpdateCitizenSubmissionSchema`,
  not the card or section alone (`landlord-phone.spec.ts`).
- **Where:** `admin-citizen.schema.ts` `shapeSubmission`; `property.schema.ts`
  `occupancyBranch` and `partialPropertyEntrySchema`.

### A `.default()` on a citizen form flag arrives absent, not defaulted

- **What happens:** `contact.hasNoPhone` is `undefined` on a parsed submission
  that did not send it, although the schema declares `.default(false)`. Code
  written as `!== false` then reads a plain household record as having no phone.
- **Why:** `shapeSubmission` parses the sections through
  `partialContactDetailsSchema` / `partialPersonalDetailsSchema`. The contact
  one, which holds the defaults, is built with `partialKeepingAbsent`, which
  drops the default along with the requirement (zod 3's `.partial()` did this
  by itself; zod 4's fills the default in, so a plain `.partial()` would now
  send `false` and overwrite the stored flag). The strict
  schemas are used for *reporting* issues, not for the shape that is written.
- **Do this:** read such a flag as `=== true`. Put normalisation that must
  reach the database on the partial schema too — `contactDetailsSchema` alone
  does not run on the save path.
- **Where:** `admin-citizen.schema.ts` `shapeSubmission`; pinned by
  `no-phone.spec.ts`.

### The tenant middleware path must stay `t/:tenantSlug/*`

- **What happens:** with a named wildcard (`*path`) the middleware matches
  nothing, and every tenant route runs without a tenant scope.
- **Why:** path-to-regexp 0.1.x (Express 4) reads `*path` as `(.*)` followed by
  literal text.
- **Do this:** keep the bare `*`.
- **Where:** `PresentationModule.configure`.

### A route outside `t/:tenantSlug` has no tenant

- **What happens:** `TenantContextService.require` throws "Tenant context is
  missing", and an authenticated route answers `TenantMismatchError`.
- **Why:** only `t/:tenantSlug/*` runs `TenantMiddleware`, and `JwtAuthGuard`
  compares the token's tenant with `request.tenant`.
- **Do this:** put tenant controllers under `@Controller('t/:tenantSlug/…')`.
- **Where:** `tenant-context.service.ts` `require`, `JwtAuthGuard.canActivate`.

### `@UsePipes(ZodValidationPipe)` validates every parameter

- **What happens:** the route fails every request, because `tenantSlug` is
  validated against the body schema.
- **Why:** a method-level pipe runs on each parameter.
- **Do this:** put the pipe on `@Body(new ZodValidationPipe(schema))`.
- **Where:** the comment on `AuthController.loginStaff`.

### A pipe passed as a class is not an instance of it

- **What happens:** a test that looks for `ParseUUIDPipe` in a route's parameter metadata with
  `instanceof` fails for `@Param('id', ParseUUIDPipe)`, a route Nest validates correctly.
- **Why:** Nest stores the pipe as it was given: `new ParseUUIDPipe()` is stored as an instance,
  `ParseUUIDPipe` as the class itself, which Nest instantiates per request.
- **Do this:** accept both, `pipe === ParseUUIDPipe || pipe instanceof ParseUUIDPipe`.
- **Where:** `route-inventory.spec.ts` (`checksUuid`, and the probe controller that pins it);
  `StaffController` passes the class.

### A static path after `:id` is read as an id

- **What happens:** `GET review-queue` declared after `@Get(':id')` reaches the
  `:id` handler.
- **Why:** Express matches routes in declaration order.
- **Do this:** declare static paths before `:id`.
- **Where:** `CitizenController`, the comment above `review-queue`.

### A second controller on the same path is matched after the first

- **What happens:** `CitizenLandlordLinksController` listed after `CitizenController` (both on
  `t/:tenantSlug/citizens`) sends `GET citizens/landlord-links` to `getById`, whose `UuidPipe` refuses
  «landlord-links» with a 400. The order inside each controller is right, and the queue is still gone.
- **Why:** Nest registers routes controller by controller in the module's `controllers` order, and
  Express answers with the first that matches. "Static paths before `:id`" holds only inside one class.
- **Do this:** a controller that shares a path takes its place in `PresentationModule` before any
  controller with a `:param` route that would match its literal ones.
- **Where:** `presentation.module.ts`; `citizen-routes-order.spec.ts` checks every pair that shares a path.

### `ApiRequestError.message` is translated; branch on `kind`

- **What happens:** a screen compares `error.payload.code === 'CONFLICT'` and stops
  matching once the throw site is converted to a specific code such as
  `PAYMENT_ALREADY_PAID`.
- **Why:** `code` is now the specific code when there is one; the class is `kind`.
  `ApiRequestError` also builds its `message` from `messages/{ar,en}.json` through
  `localizeApiError`, so the server's text is no longer what a screen shows.
- **Do this:** branch on `error.kind` for the class and on `error.code` for one specific
  case; show `error.message`.
- **Where:** `apps/frontend/lib/api-client.ts` (`ApiRequestError`),
  `apps/frontend/lib/api-errors.ts` (`localizeApiError`).

### A Tier 1 audit row that cannot be written undoes the change

- **What happens:** a payment, an ownership change or a citizen status change fails with
  a 500, and nothing changed, because its audit insert was refused (for example a non-uuid
  `actorId`, or an `actorRole` outside the `StaffRole` enum).
- **Why:** Tier 1 rows are written inside the change's transaction on purpose. Under the
  old after-commit path the same bad row was caught and logged as `AUDIT WRITE FAILED`:
  that is how every Whish settlement went unaudited (`actorId: 'WHISH'`).
- **Do this:** a system actor is `actorType: 'SYSTEM'` with `actorId: null`; name a
  provider in `after`. Run the integration suite for the service you changed.
- **Where:** `AuditService.recordInTransaction`; `audit_log_entries.actorId` (`@db.Uuid`),
  `actorRole` (`StaffRole?`) in the tenant `schema.prisma`.

### Two reference numbers, one format, one credential

- **What happens:** a value shaped like `BZR-2607-4K9QX2` is written into a log or an
  audit row as harmless, and it signs a citizen in; or a filing number is masked for no
  reason.
- **Why:** `ReferenceNumber.generate` mints both `users.referenceNumber`, the citizen's
  رقم مرجعي that `loginByReferenceOnly` accepts on its own, and
  `registrations.referenceNumber`, the filing's own number, which signs nobody in.
  Same format, same key name, different risk.
- **Do this:** treat any `referenceNumber` read from `users` as a credential: in an audit
  row or on an audit screen it goes through `ReferenceNumber.mask`. A registration's
  may be written in full.
- **Where:** `domain/value-objects/reference-number.vo.ts`;
  `RegistrationService.submit` (`citizenReference`, `registrationReference`).

### A field added to the staff profile reaches the citizen portal

- **What happens:** a field added to `CitizenProfileService.getCitizenProfile` for a staff
  screen shows up in «ملفّي», the citizen's own portal page, unless someone thinks to
  take it out. `hasNoPhone` and `contactPhone` added to a flat's owners (2026-10-06) would
  have sent a co-owner's relative's number to the tenant.
- **Why:** `CitizenController.mySummary` builds the portal's properties and units by
  destructuring the named fields out (`landlordCitizenId`, `landlordReferenceNumber`) and
  spreading the rest, so everything not named passes through.
- **Do this:** when you add a field to the profile, decide whether the citizen sees it
  and say so in `mySummary`. A flat's owners are an allowlist there (name and أسهم);
  `citizen-portal.spec.ts` pins it.
- **Where:** `presentation/controllers/citizen.controller.ts` `mySummary`;
  `reporting/citizen-profile.service.ts` `CitizenProfile`.

### Re-recording an owner from the drawer used to wipe their أسهم

- **What happens:** «تعديل» on an owner in the unit drawer, with the أسهم box left
  empty, wrote `shares: null` over the أسهم on file. Harmless while nothing read
  them; since `0075` a flat billed «حسب الأسهم» then refuses to bill.
- **Why:** the drawer sends no `shares` for an empty box, and `recordOccupancy`'s
  update wrote `input.shares ?? null`.
- **Do this:** an absent value keeps what is on file (`input.shares ?? current.shares`);
  أسهم are recorded or corrected beside the billing method, in «توزيع الرسم على المالكين».
- **Where:** `OccupancyWritesService.recordOccupancy`; pinned by
  `co-owner-billing.integration.spec.ts`.

### A registration's officer is not who filed the lines on it

- **What happens:** the pay screens credited every unit line to `registrations.createdById`, so a
  line another officer added to the file later — an owner recorded on the matrix, an owner link, a
  flat added on the edit form — paid whoever registered the citizen first. On production 191 lines
  were credited to the wrong officer (dry run, 2026-10-21). One of them: an officer recorded a
  doctor as owner of a flat and a warehouse in his own building on 2026-10-06, and both dollars went
  to the officer who had registered the doctor as a tenant elsewhere on 2026-09-25.
- **Why:** before `0096` nothing below `registrations` recorded a staff member, and
  `building_units.createdAt` cannot stand in for one: the edit form re-stamps `createdAt` on the
  lines it keeps when it reorders them, and before lines were kept by identity it deleted and
  re-created every line on each save, so a re-save puts old lines at the saver's moment, beside his
  own audit rows.
- **Do this:** read who is paid for a line through `filedByOf` (`building_units.filedById`, else the
  officer of the registration the card was filed on), and load an officer's work through
  `creditedRegistrationsWhere`, which brings the files he only added lines to as well as his own. A
  new path that writes a `building_units` row onto an existing file sets `filedById` to the acting
  staff member; `claimOnFile` requires it. To recover who did something in the past, match the audit
  trail by time, require exactly one actor, and leave alone what happened during a save of the file,
  as `0097` does.
- **Where:** `packages/shared-schemas/src/inspector-earnings.ts` (`filedByOf`, `cardsCreditedTo`),
  `infrastructure/repositories/earnings-registrations.ts`, `OccupancyWritesService.claimOnFile`,
  `CitizensService.update`, migrations `0096` and `0097`; incident 9 in
  [incidents.md](incidents.md).

### Granting an exemption reaches back; lifting one does not

- **What happens:** «معفاة من الرسوم» granted on a unit lists, in «فواتير تأثّرت بتصحيحات»,
  every open bill on it whose figure now differs — raised last week or last year. Lifting the
  same exemption lists none of the bills raised before the lift.
- **Why:** `traceChanges` reads `UNIT_FEE_EXEMPTION_SET` as a CORRECTION (the mosque was a
  mosque before anyone ticked the box, so a bill raised on it was raised on a wrong register)
  and `UNIT_FEE_EXEMPTION_LIFTED` as a DATED_CHANGE on its day, like a damage reading or a
  co-owner billing method (the user's decision, 2026-10-08). A change of reason on a standing
  exemption is also a SET, but leaves the figure as it was, so it lists nothing.
- **Do this:** do not "fix" the asymmetry. The listing never changes a bill; the accountant decides.
- **Where:** `fees/bill-corrections.ts` `traceChanges`; pinned in `bill-corrections.spec.ts`.

### Archiving a co-owner re-divides the flat from then on, and no raised bill is listed for it

- **What happens:** «أرشفة الملف» on one owner of a co-owned flat changes every other owner's part
  from the next bill: four brothers at 1/4 become three at 1/3, and an archived «مالك مسؤول» falls
  back to the equal split. Restoring the file divides it by four again. «فواتير تأثّرت بتصحيحات»
  lists none of the bills already raised at the old part.
- **Why:** billing divides a flat between open files only (`activeOwnerSpells`), so the archive
  moves the division; but the archive is one `CITIZEN_DEACTIVATED` / `CITIZEN_REACTIVATED` row on
  the archived person's own file, which `traceChanges` reads for that person alone and which is not
  in `FILE_ACTIONS`. Deliberately: an archive runs forward, like a sale or a damage reading, and a
  bill raised before it was right when it was raised.
- **Do this:** treat it as a forward change. If a file was archived in error and the other owners
  were billed more in the meantime, that is a manual correction of those bills, not something the
  correction screen will find. «ملاحظات الجودة» flags an archived responsible owner
  (`OWNER_BILLING_BLOCKED`).
- **Where:** `buildings/owner-billing.ts` `activeOwnerSpells`; `fees/bill-corrections.ts`
  `FILE_ACTIONS`, `traceChanges`.

### Events are synchronous strings

- **What happens:** a misspelt event name is dropped silently; a listener on
  `staff.*` never fires. Until it was made Tier 1, `payment.reversed` was emitted with
  no listener, so a reversal wrote no audit row for months without anyone noticing.
- **Why:** `EventEmitterModule` is synchronous with no wildcards, and names are
  free strings. Synchronous is deliberate: listeners run in the emitting
  request's tenant scope, and an async emitter would write audit rows to
  whichever tenant is current.
- **Do this:** grep for an `@OnEvent` handler for every name you emit. Keep
  emission synchronous.
- **Where:** `AppModule` comment on `EventEmitterModule`,
  `BillLifecycleService.reverseTransaction`, `AuditService`.

### A Tier 2 audit row is not there when the call returns

- **What happens:** an integration spec that reads a Tier 2 audit row (`FEE_ISSUED`,
  a `*.changed` row) right after the service call passes or fails on timing.
  `notice-duplicate.integration.spec.ts` passed locally and in its own PR's CI, then
  failed the next CI run with "No AuditLogEntry found" (2026-11-20).
- **Why:** emission is synchronous, but the emitter calls an async listener and does
  not await its promise, so the service call returns before the row is written.
- **Do this:** poll for the row with a deadline (`issuedRowFor` in
  `notice-duplicate.integration.spec.ts`) rather than reading it once. A fixed pause
  (`settleAudit`, `pause`: 300–400 ms) is the older form and can still lose on a
  slow runner. A Tier 1 row is written inside the transaction and can be read at once.
- **Where:** `AuditService.onFeeIssued` and the other `@OnEvent` audit handlers; the
  specs' `settleAudit` / `pause` helpers.

### Every client shares one throttle bucket

- **What happens:** the 5-per-minute staff-login limit applies to all staff of
  all municipalities together, so one person can lock everyone out; login
  audit rows record the proxy's address.
- **Why:** behind nginx with no `trust proxy`, `request.ip` is nginx's address,
  and the throttler stores counters in process memory.
- **Do this:** do not add limits that assume per-user buckets. Fix: `trust proxy`
  set to the exact hop (never `true`) plus a shared store
  ([security.md](security.md)).
- **Where:** `createApiApp` in `presentation/bootstrap.ts`, the
  `MetricsController` class comment, `APP_CONFIG.throttle`.

### `NODE_ENV` defaults to `development`

- **What happens:** a deployed process without `NODE_ENV=production` returns
  the OTP as `devCode`, allows `OTP_ENABLED=false`, and skips the S3
  requirements.
- **Why:** `envSchema` gives `NODE_ENV` a default, and every production check
  keys on it.
- **Do this:** set `NODE_ENV=production` on every deployed process and confirm
  it.
- **Where:** `envSchema` in `presentation/config/env.schema.ts`,
  `OtpService.issue`.

### Every process owns the schedule unless told otherwise

- **What happens:** with `SCHEDULER_ENABLED` unset, every booted process
  registers the `@Cron` jobs, including each pm2 instance and the deploy's
  port-4001 candidate, which boots with the shared `.env`. What that `.env` sets
  is **Unverified**.
- **Why:** `isSchedulerEnabled` treats unset as true (it read "not on Vercel" until DEAD-09).
- **Do this:** set `SCHEDULER_ENABLED` explicitly on every process: `true` on
  exactly one, `false` everywhere else, including the local `.env`.
- **Where:** `isSchedulerEnabled`, the candidate step in `deploy-backend.yml`,
  `RecurringBillingJob`.

### Caches are per process, and some lag by minutes

- **What happens:** `invalidatePrefix` and `delete` clear this process's memory
  tier and Redis, never another process's memory; an entry this process `set`
  stays in its memory for the key's whole TTL, and an L2 hit for up to 30 s,
  never longer than the key has left in Redis (`GET` + `PTTL`, audit CACHE-01,
  2026-11-23), unless the caller passes `localMaxSeconds`; a revoked session
  lives up to 30 s. A municipality is the exception that is bounded: a change
  followed by `TenantService.evict` is seen by every process within
  `APP_CONFIG.cache.tenantLocalMaxSeconds` (5 s), and one made by hand in SQL
  within `TENANT_CACHE_TTL_SECONDS` (300 s) with Redis, 5 s without.
- **Why:** `RedisCacheService` keeps an in-memory L1 per process;
  `SessionRevocationService` and `TenantService` cache on purpose.
- **Do this:** for a key that must be seen to change on every process, write
  and read it with `{ localMaxSeconds }` and `delete` it after the commit;
  otherwise expect the lag, or run one instance, when you test revocation.
- **Where:** `RedisCacheService.get` / `set` / `delete`, `CacheEntryOptions`,
  `TOKEN_VERSION_TTL_SECONDS`, `TenantService.resolve` / `evict`,
  `tenant-cache-across-processes.spec.ts`, `warnOnSecondInstance` in
  `presentation/main.ts`.

### Undeclared env vars are never validated

- **What happens:** a misspelt undeclared variable boots fine and is only logged. And in a
  deployed build a value written only in the `.env` file for a variable `envSchema` does not
  declare never reaches the code at all. `WHISH_*` was the case until S18 declared them
  (2026-11-16): the gateway stayed in sandbox however the file was filled. On a developer machine it does reach it,
  by another road (below), so a local test says nothing about production.
- **Why:** `ConfigService.get` falls back to `process.env` for keys `envSchema`
  does not declare, and `ConfigModule.forRoot({ validate })` copies into `process.env` only
  the keys `validateEnv` returns (`assignVariablesToProcess`, `@nestjs/config` 3). The
  zod object drops the rest, so an undeclared key reaches the code only if the process's own
  environment (pm2, the shell) sets it. Locally, the Prisma client generated with an
  `apps/backend/.env` present records it (`relativeEnvPaths.schemaEnvPath`) and loads it into
  `process.env` when the client is required, before `ConfigModule` runs; CI generates the deployed
  client with no `.env`, so the build that ships carries no such path.
- **Do this:** declare every variable in `envSchema`.
- **Where:** `envSchema`; the variables still read but not declared are listed in apps/backend/CLAUDE.md.

### Billing periods are computed in UTC

- **What happens:** a job run at local midnight on the 1st would bill the
  previous month.
- **Why:** `periodKeyFor` uses `getUTCFullYear` / `getUTCMonth`.
- **Do this:** keep `timeZone: 'UTC'` on the `@Cron` decorators and `TZ=UTC` on
  hosts; `main.ts` only warns on another `TZ`.
- **Where:** `periodKeyFor` in `fees.service.ts`, `RecurringBillingJob`,
  `warnOnNonUtcClock`.

### A due date is a day: compared with the clock, a bill is late on its own due day

- **What happens:** a bill read «متأخرة» from 02:00 or 03:00 Beirut time on the
  day it falls due, and the recurring run (02:00 UTC on the 1st) raised bills due
  that day already overdue (audit finding 16, fixed by BF-43). The art. 109 late
  penalty counts from that day, so it would have charged a day early.
- **Why:** every writer stores a due date as 00:00 UTC of its calendar day
  (`TIMESTAMP(3)`), and the readers compared it with `new Date()` or `now()`.
- **Do this:** ask `isOverdueOn(dueDate, municipalToday(now))` in TypeScript,
  `overdueSql(Prisma.sql\`p."dueDate"\`, municipalToday())` in SQL, or
  `paymentStatusWhere('OVERDUE', now)` for a Prisma filter; read the day with
  `calendarDayOf`. Never `dueDate < now` again: `overdue-day.integration.spec.ts`
  holds the SQL and the TypeScript to the same answer.
- **Where:** `fee.schema.ts` (shared), `fees/overdue.ts`, and every reader of
  «متأخرة»: `fees.service.ts`, `parcel-dues.service.ts`, `correction-bills.service.ts`,
  `citizen-profile.service.ts`, `citizen-requests.service.ts`, `citizens.service.ts`,
  `reporting.service.ts`.

### `cadastre:import` can upload to the real bucket

- **What happens:** with `AWS_REGION` and `S3_CADASTRE_BUCKET` set, a local
  import overwrites the shared cartography assets.
- **Why:** the script uploads whenever both are present.
- **Do this:** keep every `AWS_*` and `S3_*` variable out of the
  local `.env` and your shell. `pnpm db:seed` scrubs them for its own run.
- **Where:** `src/scripts/import-parcels.ts`, `clearRemoteCredentials` in
  `src/scripts/seed.ts`.

### A name joined by hand drops «ورثة المرحوم»

- **What happens:** an estate's bill, roster row or tenant card reads «حسن
  واكد سرور», as if the man who died were the one being billed, while every
  other screen says «ورثة المرحوم حسن واكد سرور».
- **Why:** an estate (`0076`) keeps the deceased's own name in the row; the
  prefix is added when it is shown. `[firstName, lastName].join(' ')` shows the
  row.
- **Do this:** name a citizen through `citizenDisplayName` (shared-schemas),
  with `residence` in the select. It also reads an institution's name, which
  is one line stored across `firstName`/`lastName` (`splitInstitutionName`), so
  a search or a sort on `lastName` alone does not find «وقف مسجد البلدة».
  The opposite holds when a name is **written** into another row (a tenancy
  card's owner name): use `citizenStoredName`, never the display name — the
  heirs' sale once wrote «ورثة المرحوم …» onto a tenant's card. Text someone
  typed is matched through `withoutEstatePrefix` (SQL: `ESTATE_PREFIX_PATTERN`).
  A card's `landlordName` **as submitted** goes through `storedLandlordName`
  on the server, at every write: the owner lookup and the unit matrix answer
  with display names, «نعم، هو المالك» and the sole-owner prefill copy them
  into the card, and a queued offline save carries whatever the form held.
  The form strips it too (`landlordNameToSend`), and `landlordLink` carries
  `name` (stored, the one sent) apart from `displayName` (the one shown).
- **Where:** `fees.service.ts`, `reporting.service.ts`, `citizens.service.ts`,
  `buildings.service.ts` (`toOccupancyRow`), `parcel-dues.service.ts`.

### «ليس مقيماً» is not one value any more

- **What happens:** an estate or a waqf is asked for a mother's name, offered
  «مشغولة من المالك», or billed a per-head flat amount.
- **Why:** «not a household» used to be `residence === 'NON_RESIDENT_OWNER'`,
  and `0076` added `ESTATE` and `INSTITUTION`, which are not households either.
- **Do this:** ask `isOwnerRecord` (not a household) or `isNonPersonRecord`
  (not a living person). A new check against the one value misses two kinds.
- **Where:** `packages/shared-schemas/src/enums.ts`.

### A plain `$transaction` closes after five seconds

- **What happens:** `Transaction already closed ... The timeout for this transaction
  was 5000 ms`, under load, on work that is fine on a quiet machine. A town-wide
  notice's insert and numbering hit it.
- **Why:** Prisma's interactive transactions default to `timeout: 5000`.
  `runInTenantTransaction` passes 60 s; a direct `this.db.$transaction(...)` does
  not.
- **Do this:** pass `{ maxWait: 15_000, timeout: 60_000 }` to a direct
  `$transaction` that does bulk work.
- **Where:** `fees.service.ts` (the two bill-raising transactions).

### `value * 100` is not a two-decimal check

- **What happens:** `Math.abs(v * 100 - Math.round(v * 100)) < 1e-6` refused valid
  amounts from about 134 million and let `1e-9` through. A DECIMAL(14,2) column then
  rounded that to 0.00, and its CHECK refused it with a server error.
- **Why:** float arithmetic. From 2^27 the error in `v * 100` exceeds the tolerance.
- **Do this:** judge the number's decimal form: `hasAtMostTwoDecimals` in
  `packages/shared-schemas/src/money-amount.ts`.
- **Where:** the money fields of `treasury.schema.ts`, `expense.schema.ts` and
  `transfer.schema.ts`.

### Take `<schema>:arrears-lines` before any citizen's row

- **What happens:** an import, an approval and a link take the `arrears-lines` advisory lock and then
  insert lines and bills whose foreign key takes `FOR KEY SHARE` on the citizen's `users` row. «دمج ملفين»
  locked both users `FOR UPDATE` first and took `arrears-lines` later, in `moveArrears`. A merge running
  while the manager approved a batch holding either person waited on the approval, the approval waited on
  the merge, and Postgres ended one with a deadlock error (a 500).
- **Why:** the two orders, lock then row and row then lock, meet in a cycle.
- **Do this:** a writer that moves old-debt lines takes `arrears-lines` first, before any row lock
  (`CitizenMergeService.lockArrearsLines`, at the start of the merge and of its undo).
- **Where:** `apps/backend/src/application/features/citizens/citizen-merge.service.ts`,
  `arrears/arrears-batch.service.ts`, `arrears/arrears.service.ts`.

### A receipt's date, not the day it was entered, decides a late penalty

- **What happens:** a collector's round taken on 31 March and entered on 3 April, dated the day it was taken (any
  clerk may date a receipt up to `BACKDATE_WINDOW_DAYS` back), reaches a bill the 1 April night has already given a
  2% penalty. The fee was paid in time, so the penalty must go. The night job lowers it, and if that leaves the bill
  covered, the bill turns PAID in the night with no receipt that night.
- **Why:** art. 109 counts what was unpaid as each month began, and the receipt's `occurredAt` is when the money was
  taken. The penalty is recomputed from that history, so a receipt dated earlier changes months already counted.
- **Do this:** read a penalty's history by `payment_transactions.occurredAt`, never `createdAt`, and settle a bill only
  through `PaymentLedgerService.settleIfCovered`, which keeps `paidAt` the last receipt that still stands. In a test
  with a frozen calendar, remember that `PaymentLedgerService.reverse` dates its reversal by the real clock: a reversal
  of a receipt dated in a later year sits before it. `scenarios/late-penalty.integration.spec.ts` moves its one
  reversal to its story's moment with the append-only trigger lifted for that statement in its throwaway schema.
- **Where:** `apps/backend/src/application/features/fees/late-penalty.service.ts`, `fees/late-penalty.ts`,
  `fees/payment-ledger.service.ts`; docs/billing-charges-plan.md §8.
### A registry write that changes how a municipality is served must evict the tenant cache after it commits

- **What happens:** a switched-off feature, a deactivation or a changed name keeps being served for as long as
  the tenant's cached `TenantProps` lives, in every API process.
- **Why:** `TenantService` caches the registry row in Redis and, per process, in memory. A Redis eviction alone is
  not enough: the in-process copy (L1) keeps an entry for its full TTL and `invalidatePrefix` is local to the
  process. So tenant keys are capped at **five seconds** in L1 (`APP_CONFIG.cache.tenantLocalMaxSeconds`), and a write
  deletes the exact key (`TenantService.evict(slug)`) **after** the registry transaction commits, never before.
- **Do this:** write through `PlatformTenantRepository.change` (row `FOR UPDATE`, the write and its audit row in one
  `$transaction`) and call `evict` once it returns; never cache a registry-derived value on a longer clock.
- **Where:** `tenant.service.ts`, `redis-cache.service.ts`, `tenant-cache-across-processes.spec.ts`.

### A new controller must say which feature it belongs to

- **What happens:** the route inventory spec fails, naming the controller, and a route that slipped past it would
  be served whether or not the municipality has the feature.
- **Why:** `FeatureGuard` is the first global guard and answers a disabled feature's route with the same 404 Nest
  gives a route that does not exist, from the controller's `@Feature('<key>')` (or `@CoreFeature()` for what no
  switch hides). A handler may override its class's feature. There is no default.
- **Do this:** add `@Feature('<key>')` (one of the ten in `FEATURE_KEYS`) or `@CoreFeature()` to the class, and a
  `JOB_FEATURES` entry to a background job; the frontend row that opens it needs `feature` too
  (`components/admin/nav.ts`). A feature's routes must not also match a core `:param` route (`citizens/landlord-links`
  vs `citizens/:id`): see the gap in [security.md](security.md).
- **Where:** `feature.decorator.ts`, `feature.guard.ts`, `route-inventory.spec.ts`, `feature-gate-routes.spec.ts`.

## Auth

### A route without `@Roles` is open to citizens

- **What happens:** any authenticated token of the municipality, citizen
  included, reaches the handler.
- **Why:** `RolesGuard` returns true when there is no `@Roles` metadata.
- **Do this:** give every non-public route `@Roles(...)`, or an explicit
  `user.kind` check plus `user.sub` scoping ([security.md](security.md)).
- **Where:** `roles.guard.ts` `RolesGuard.canActivate`.

### A method `@Roles` replaces the class `@Roles`

- **What happens:** `StaffController` is `SUPER_ADMIN` at class level, yet
  `t/:tenantSlug/staff/inspector/me/profile` is open to six roles.
- **Why:** `getAllAndOverride` takes the handler's metadata first.
- **Do this:** read the method decorators before assuming the class guard
  applies.
- **Where:** `StaffController.getMyProfile`.

### Starting TOTP enrolment switches 2FA off

- **What happens:** calling `t/:tenantSlug/auth/staff/totp/enrol` leaves
  the account with no confirmed second factor until it is confirmed.
- **Why:** `saveTotpSecret` sets `totpConfirmedAt` to null.
- **Do this:** never call enrol to "look at" a secret.
- **Where:** `PrismaUserRepository.saveTotpSecret`.

### A token signed with `JWT_SECRET` is a session

- **What happens:** any JWT signed with the session key passes `JwtAuthGuard`.
- **Why:** the guard checks no purpose claim.
- **Do this:** sign non-session tokens with a derived key, as password reset
  does.
- **Where:** `IdentityService` `resetSigningKey`.

### `/metrics` answers loosely matched paths

- **What happens:** it also answers `/METRICS` and `/Metrics/`, so an nginx
  `location /metrics` rule does not close it.
- **Why:** Express matching is case-insensitive and ignores a trailing slash.
- **Do this:** rely on `METRICS_TOKEN`; unset, the route answers 404.
- **Where:** `MetricsController`, `APP_CONFIG.metricsPath`.

### Citizen OTP sign-in cannot work in production

- **What happens:** OTP requests fail closed in production, so the
  reference-only route, `t/:tenantSlug/auth/citizen/reference/open`, is the
  real front door. With `OTP_ENABLED=false` (refused in production), a phone
  number alone signs a citizen in.
- **Why:** `SmsProviderService` has no provider; its `deliver` throws.
- **Do this:** treat the reference-only route as the citizen sign-in: it is the decided one
  (the product owner, 2026-10-13, [open-decisions.md §21](open-decisions.md#21-online-payment-citizen-sign-in-and-notifications-decided-2026-10-13):
  no OTP or second factor, no SMS provider). Do not build a portal flow that needs a code, and
  do not add one to sign-in without a new decision.
- **Where:** `SmsProviderService`, `OtpService.issue` and `verify`,
  `envSchema`.

### Staff and citizen sessions share one storage key

- **What happens:** signing in as one kind in a browser silently replaces the
  other kind's session for that municipality.
- **Why:** both use `mechanization.session.<tenant>`.
- **Do this:** use two browser profiles to test both at once.
- **Where:** `apps/frontend/lib/session.ts` `key`.

### A refusal can tell a caller the figure his role may not read

- **What happens:** a route open to a role that may not read a balance still
  answers it. The figure leaks in the refusal's words (the commission payout
  said «المبلغ أكبر من الرصيد المستحق (123.00$)» to an accountant), or in
  the order of the refusals: when the balance is judged before a check that
  does not depend on the amount (the wallet exists, is active, covers it), an
  amount above the balance and one within it answer differently, and a
  bisection reads the figure without paying anything.
- **Why:** the role check is on the route, but the refusals were written for
  the manager, who sees the figure anyway.
- **Do this:** word the refusal without the figure for a caller the read route
  refuses, and judge the hidden balance last, inside the transaction that
  rolls the write back with it. Test both: the words, and that a bad wallet
  answers alike either side of the balance.
- **Where:** `StaffService.recordInspectorPayout`, `payoutRefusal`'s
  `showOwed` (`packages/shared-schemas/src/payout-policy.ts`); PR #109 review,
  2026-10-10.

## Frontend

### A complaint photo's link expires within minutes: never keep one to load later

- **What happens:** Day3ati sends a complaint photo as a path (`/api/v1/files/private/…`) whose link
  stops working a few minutes after the read that gave it (404, as if the file did not exist). A link kept
  in a cache, a store or a component and loaded later shows a broken picture. Day3ati's own dashboard
  shipped this bug (Fedaa, 2026-12-01).
- **Why:** the link is the permission, so it is short-lived and written anew on every read.
- **Do this:** the API puts the Day3ati origin in front of the path (`Day3atiVillageClient.fileUrl`) and
  stores nothing. On screen, `PrivateImage` loads only the newest link (`shownLink`), keeps one only
  after it has loaded, and on a failure takes the newest, then asks the page to read the report again
  (`onExpired`).
- **Where:** `apps/frontend/components/admin/complaints/private-image.tsx`, `apps/frontend/lib/complaints.ts`.

### A locked census field shows one value and validates another

- **What happens:** on a card linked to a surveyed flat, «مساحة الوحدة» shows the unit's own
  area, read-only. The save validates the card line's stored area. An owner line stored with
  none failed «المساحة يجب أن تكون رقماً» under a box reading 20 that nobody could edit, and the
  whole file stopped saving (B-1-1626-A, production, 2026-10-21).
- **Why:** `UnitFields` renders `census.unitArea` when the census has one (`censusValue`), but
  the draft and `toPayloadUnit` carry the line's own `unitArea`, and `areaField` requires it.
- **Do this:** a value shown locked has to be the value submitted. `PropertyCard` copies the
  census area onto each linked line (`mirrorCensusAreas`, `lib/census-area.ts`), the way the
  picker mirrors the building name and parcel. Type, floor and side are locked the same way and
  are not mirrored. The area is corrected on the unit itself, in the matrix page's «مساحة الوحدة»
  panel (`components/admin/unit-area-panel.tsx`).
- **Where:** `components/citizen/unit-fields.tsx` (`censusValue`),
  `components/citizen/property-card.tsx`.

### A Radix dialog opened from state gives the focus to nobody when it closes

- **What happens:** close a `Dialog` (or the `Sheet`) that was opened by setting `open`
  rather than by a `Dialog.Trigger`, and the focus lands on the page's body: a keyboard user
  starts again from the top of the page instead of on the row they opened it from.
- **Why:** Radix's modal content prevents the focus scope's own restore and focuses
  `context.triggerRef` instead (`DialogContentModal`'s `onCloseAutoFocus`), and with no trigger
  that ref is empty.
- **Do this:** remember `document.activeElement` when it opens and give the focus back in
  `onCloseAutoFocus` (calling `preventDefault()` first), as `components/ui/sheet.tsx` does.
  `DialogContent` (`components/ui/dialog.tsx`) does not yet: its controlled users lose the
  focus the same way.
- **Where:** `components/ui/sheet.tsx`; `@radix-ui/react-dialog` 1.1.x.

### Enter in an editor inside a money form submits the money form

- **What happens:** the inline «بند جديد» editor of the income form sat inside the voucher's
  `<form>`. Enter in one of its inputs submitted the voucher — recording the money — instead
  of saving the category. The expense form's `NewCategoryFields` already caught it; the income
  editor did not until 2026-10-12.
- **Why:** an `<input>` inside a `<form>` submits that form on Enter (implicit submission), and
  a nested component cannot have a `<form>` of its own (forms do not nest).
- **Do this:** a sub-editor rendered inside another form catches Enter on its root
  (`onKeyDown`: `event.key === 'Enter'` on an `HTMLInputElement` → `preventDefault()`, then its
  own save), as `income-category-editor.tsx` and `new-category-fields.tsx` do.
- **Where:** `components/admin/finance/income-category-editor.tsx`,
  `components/admin/finance/new-category-fields.tsx`.

### A form moved from a dialog to a page stays mounted after it succeeds

- **What happens:** the fee wizard, once a dialog that closed itself on success, became the
  page `fees/new`. After a successful issue, `router.push` started the navigation, `finally`
  re-enabled the button, and the page stayed on screen until the next route was ready.
  A second press there issued the notice again and billed every household twice.
- **Why:** a dialog's `onOpenChange(false)` removes the form at once; a page is replaced
  only when the next route has loaded, which can take seconds on a village connection.
- **Do this:** guard with a synchronous `useRef` in-flight flag and release it only on
  failure. A form that has succeeded stays locked until it leaves.
- **Where:** `app/[tenant]/[locale]/[adminPath]/(protected)/fees/new/page.tsx` `issue`.

### A retry key thrown away on failure pays twice

- **What happens:** a money form that regenerated its `clientRequestId` in every `catch` sent
  a new key when the clerk pressed again after a dropped connection. The server had already
  recorded the first press, and recorded the second as a new voucher.
- **Why:** a network error, or a 5xx, says nothing about whether the write happened.
- **Do this:** one key per act, from `heldKey(tenant, scope)` (`apps/frontend/lib/request-id.ts`).
  Keep it across every failure and every edit, and spend it (`spendKey`) only on a 2xx or a
  refusal `keyIsSpent` names; mark a lost answer with `markInDoubt`.
- **Where:** `components/admin/finance/expense-form/use-record-expense.ts`,
  `collector-custody-panel.tsx`, and the citizen payment page that first did it right.

### A size passed to `CurrencyInput`'s `inputClassName` stops at 640px

- **What happens:** `inputClassName="text-xl font-bold"` draws the figure large on a phone and at
  14px from `sm` up. `twMerge('… text-base sm:text-sm', '… text-xl')` returns
  `sm:text-sm … text-xl` (checked 2026-10-12): the unprefixed size replaces `text-base`, and
  `sm:text-sm` — another variant — survives and wins from 640px.
- **Why:** `Input` sets `text-base sm:text-sm` (16px on phones so Safari does not zoom, TYP-6), and
  tailwind-merge only drops a class of the same group **and** the same variant.
- **Do this:** give the size at both breakpoints, `text-xl sm:text-xl`, as the treasury's record
  forms do. Six callers still pass it once (UI §17.4).
- **Where:** `components/ui/input.tsx`, `components/ui/currency-input.tsx`.

### `cn()` uses tailwind-merge 3 on Tailwind 3.4

- **What happens:** `cn('min-h-9', 'min-h-touch')` keeps both classes, and
  `cn('shadow-sm', 'shadow-xs')` keeps only `shadow-xs`, which Tailwind 3.4
  does not generate, so the shadow disappears.
- **Why:** tailwind-merge 3.x targets Tailwind 4's theme. It does not know the
  custom `touch` spacing, and it knows `shadow-xs`.
- **Do this:** do not rely on `cn` to resolve `*-touch` conflicts, and do not
  use `shadow-xs`. **Undecided:** pin tailwind-merge 2.6 or extend its config.
- **Where:** `apps/frontend/lib/utils.ts` `cn`, `tailwind.config.ts`
  `spacing.touch`.

### Tailwind 4 class names compile to nothing on 3.4

- **What happens:** `outline-hidden` and `focus:outline-hidden` leave the
  browser's own focus outline on the input, and `shadow-xs`/`shadow-2xs` draw no
  shadow. No build step or lint rule says so.
- **Why:** these are Tailwind 4 names (3.4 spells the first `outline-none`);
  Tailwind 3.4.19 generates no rule for a class it does not know. Seen
  2026-10-11 by compiling a probe with the app's config.
- **Do this:** use the 3.4 name. Before trusting a class you remember from
  Tailwind 4 docs, compile it (`npx tailwindcss --content <file> -c tailwind.config.ts`).
- **Where:** `outline-hidden` was 7 times in `bill-type-select.tsx` and
  `fullscreen-map.tsx`, all `outline-none` since 2026-10-15; `shadow-xs` counts
  in [ui-ux-standards.md](ui-ux-standards.md) §17.4.

### An `absolute` box with no positioned ancestor escapes the scroller it sits in

- **What happens:** the page scrolls on past its last section. Once `<main>`
  reaches its end, the wheel moves the whole admin shell up over an empty body.
  On the dashboard this was 196px at 900×800 and 925px at 360×780, enough to
  carry «الانتقال السريع» off the top of the screen.
- **Why:** an `overflow` box clips and scrolls only the `absolute` descendants
  whose containing block it is or contains. With nothing positioned between an
  `sr-only` label and `<html>`, the label is placed against the viewport at its
  static position. It is neither clipped by `<main>` nor by the shell's
  `overflow-hidden`, and it stretches the document to wherever it sits. That was
  each `FoldSection` header's `sr-only` hint, and each `ChartCard` table's
  `sr-only` caption once its table is opened.
- **Do this:** a scroll container is `relative`. The shell's `<main>` is, since
  2026-10-15, which covers every staff page. A scroller of your own (a pane, a
  drawer body) needs the same, or its `sr-only` and popovers escape it too. To
  find an escapee, list the `position: absolute` elements with no non-static
  ancestor below `<html>` and compare `document.scrollingElement.scrollHeight`
  with `innerHeight`.
- **Where:** `apps/frontend/components/admin/admin-shell.tsx` (`<main>`), the
  dashboard's `FoldSection`, `components/admin/charts.tsx` `ChartCard`.

### A labelled button in a `DataTable` phone card is a 36px square

- **What happens:** at 360px the notices page drew «إيقاف الإشعار» and «إلغاء الإشعار» over
  each other: each button measured 36px wide, its label 65–69px (2026-10-26). One labelled
  button alone spills out of its box the same way, with nothing beside it to collide with.
- **Why:** the phone card pins a `meta.mobile: 'actions'` column to a footer whose
  `[&_button]:size-9` makes every `<button>` inside it a 36px square, sized for the icon-only
  row actions (PRIM-19). The selector is a class plus an element, so it outranks a plain
  utility on the button: `w-auto` and `max-sm:w-full` lose. A `<Link>` drawn as a button is an
  `<a>` and escapes it, and `max-sm:flex-1` grows past it.
- **Do this:** an icon-only action is `size="icon*"` with `aria-label` and `ActionTooltip`. A
  labelled one carries `!w-auto`, as `finding-parts.tsx` and the notices page do. The pages
  still squeezed are in [ui-ux-standards.md](ui-ux-standards.md) §17.4.
- **Where:** `apps/frontend/components/ui/data-table.tsx` (the phone card's footer),
  `components/admin/quality/finding-parts.tsx`.

### Escape in a popover closes the dialog around it

- **What happens:** an officer opens the calendar in a dialog and presses
  Escape to close it; the whole dialog closes, and a dialog that resets on
  close (`end-tenancy-dialog`) loses what was typed in it.
- **Why:** Radix closes a dialog from a `keydown` listener on `document` in the
  capture phase. A popover drawn in the tree that listens on `document` — in
  the bubble phase, or in the capture phase but added after the dialog's —
  hears the key after the dialog has already closed.
- **Do this:** while the popover is open, listen on `window` in the capture
  phase, which runs before anything on `document`, and stop the key there.
  A list inside the popover listens on `window` too, after it, so Escape
  closes the innermost open thing first.
- **Where:** `components/ui/date-picker.tsx` (`DatePicker` and its
  `JumpDropdown`), since 2026-10-15. `bill-type-select.tsx` and
  `notifications-bell.tsx` are hand-rolled popovers as well (CTL-11, [ui-ux-standards.md](ui-ux-standards.md) §17.1) and were
  not checked.

### `toISOString().slice(0, 10)` is the UTC date

- **What happens:** a record dated "today" between 00:00 and 03:00 Beirut time
  gets yesterday's date.
- **Why:** `toISOString` is UTC. Eight call sites in seven files do this
  (`audit-daily.tsx` subtracts the timezone offset first, so its call is
  local and correct).
- **Do this:** use `municipalToday` from `@mechanization/shared-schemas`, the
  municipality's calendar day whatever the browser's zone, as the damage form
  does (`lib/damage-reading.ts` `today`).
- **Where:** for example `building-unit-forms.tsx`, `end-tenancy-dialog.tsx`,
  `quality/checks-panel.tsx` `isoDaysAgo`; the full list is in
  [code-quality.md](code-quality.md#frontend-code-level).

### A payout from before go-live is dated by day, not by the moment it was paid

- **What happens:** the inspector's payout history read «زيادة $15» for a payout of exactly what
  he was owed that day: the registrations he filed that afternoon counted as earned after it.
  Fixed for one payout, it still did for two on one day: the earlier one was charged with the
  later one's money, «زيادة» on one row and a debt on the other, whenever the server sent the
  later one first. On go-live day a figure recorded at 07:30 sorted after a voucher paid at 10:00.
- **Why:** before the treasury is live «صرف عمولة» is a figure dated with a day picker, and
  `payoutRequest` stamps the picked day at local noon, so `inspector_payouts.paidAt` reads
  midday whatever the hour of the payout. Once live, a payout's `paidAt` is its voucher's own
  moment. Every figure of one day therefore ties on `paidAt`, and `getInspectorProfile` orders
  by `paidAt` alone, so Postgres returns a tie in whatever order its plan gives: insertion order
  under a sort of few rows, often the newest written first otherwise.
- **Do this:** judge a payout with no voucher by the municipality's calendar day
  (`municipalToday`), bounded by the moment its row was written (`createdAt`), and a voucher
  payout by its instant, as `payoutHistory` does (`earnedBy`). Sum them in the order the money
  moved, never by `paidAt` alone: by day, then a voucher's moment or a figure's `createdAt`
  (`byWhenPaid`). A tie-break on the server would not fix go-live day, where the noon stamp
  itself is out of order; test any such order with the rows fed both ways round.
- **Where:** `lib/commission-payout.ts` (`payoutRequest`),
  `StaffService.recordPayoutWithoutTreasury`, `StaffService.getInspectorProfile`,
  `lib/inspector-payouts.ts`; `lib/inspector-payouts.test.ts`.

### A re-read that did not answer still hands back the old list

- **What happens:** «عكس الوصل» pressed with the network down told the manager «the receipts read
  again do not show it», though nothing had been read again: the list it judged was the one from
  before the press.
- **Why:** `await queryClient.invalidateQueries(...)` resolves when the re-read fails (after its
  retries) and at once when it is paused for want of a connection, and TanStack keeps the last
  data in both cases: `getQueryData` returns the list from before the press, with the query's
  `status` at `'error'` or its `fetchStatus` at `'paused'`.
- **Do this:** read `getQueryState` after the invalidation and take the data only when `status`
  is `'success'`, `fetchStatus` is `'idle'` and `dataUpdatedAt` is after the press, as
  `receiptsReadAgain` does; otherwise say the list could not be read again.
- **Where:** `lib/bill-receipts.ts` (`receiptsReadAgain`, `reversalFailure`),
  `components/admin/finance/reverse-receipt-dialog.tsx`; `lib/bill-receipts.test.ts` runs the
  dialog's sequence on TanStack's real cache.

### Toasts, tooltips and staff queries exist only under `(protected)`

- **What happens:** `useToast`, `Tooltip` and `useStaffQuery` throw or fail on
  citizen pages.
- **Why:** `ToastProvider`, `TooltipProvider` and `QueryProvider` are mounted
  only in the protected admin layout.
- **Do this:** use them only under `(protected)`, or add the providers to the
  citizen layout first.
- **Where:** `app/[tenant]/[locale]/[adminPath]/(protected)/layout.tsx`.

### `useStaffSession` returns no token on the first paint

- **What happens:** a page flashes "not signed in", or fires reads without a
  token.
- **Why:** the session is read in an effect.
- **Do this:** render a skeleton while `token` is null; `useStaffQuery` waits
  for it (`enabled: Boolean(token)`).
- **Where:** `lib/use-staff-session.ts`, `lib/use-staff-query.ts`.

### `router.replace` refetches the page's server payload

- **What happens:** every filter click refetches, or filter state goes stale.
- **Why:** `router.replace` re-requests the RSC payload; a non-null
  `history.state` skips Next's patch.
- **Do this:** use `useUrlState`, which writes with
  `history.replaceState(null, …)`, with its schema declared at module scope.
  Never put a search term in the URL.
- **Where:** `lib/use-url-state.ts`, `lib/tab-search.ts`.

### `window.location` is the previous page while a `<Link>` target renders

- **What happens:** something read from the URL during render matches the
  page the officer came from. The unit panel's «افتح ملفاً جديداً» opened the
  registration form with an empty name and phone, because its tab-storage
  seed is bound to a link that never matched.
- **Why:** on a client-side navigation Next pushes the new URL into history in
  an insertion effect after the commit, so the new page's first render (and
  its `useState` initialisers) still see the old `window.location`. A reload
  hides the bug, because a full load has the right URL from the start.
- **Do this:** read the current path and query during render with
  `usePathname()` and `useSearchParams()`, never `window.location`.
- **Where:** `app/[tenant]/[locale]/[adminPath]/(protected)/citizens/new/page.tsx`,
  `readLinkSeed` in `lib/tab-search.ts`.

### `navigator.onLine` is undefined under Node

- **What happens:** offline tests pass a drain that sends nothing.
- **Why:** Node 21+ has a global `navigator` with no `onLine`.
- **Do this:** keep the stub in `vitest.setup.ts` and flip it in tests.
- **Where:** `apps/frontend/vitest.setup.ts`.

### The service worker is never exercised in development

- **What happens:** a broken `sw.js` silently turns offline support off. A
  duplicate `const VERSION` did exactly that (`81930f1`).
- **Why:** development unregisters the worker, and its fetch handler skips
  localhost.
- **Do this:** `VERSION` is read from the worker's address (`/sw.js?v=<sha>`, `lib/service-worker-url.ts`); never write it
  back as a constant. Test on a non-localhost origin.
- **Where:** `public/sw.js` `VERSION`, `lib/use-service-worker.ts`.

### `Tabs` moves focus the wrong way on an Arabic page

- **What happens:** ArrowLeft goes to the previous tab and ArrowRight to the next, which is the reverse of what a
  right-to-left reader expects.
- **Why:** Radix takes its direction from a `dir` prop or a `DirectionProvider` and otherwise assumes left-to-right
  (`localDir || globalDir || 'ltr'`); it does not read the page's `<html dir>`.
- **Do this:** pass `dir={en ? 'ltr' : 'rtl'}` to `Tabs`, as the case queues and the review queue do. **Unverified:**
  whether the kit's other Radix parts (`DropdownMenu`, `Select`), which pass no `dir` either, have the same problem.
- **Where:** `components/ui/tabs.tsx`.

### A new inline script or style is blocked in production

- **What happens:** it works in development and is refused in production; a
  new third-party origin fails to connect.
- **Why:** the CSP uses a per-request nonce with `strict-dynamic`, and
  `connect-src` lists only the app, the API and Mapbox.
- **Do this:** stamp the nonce from `headers().get('x-nonce')`. Never add a
  collector to `connect-src`; Sentry goes through `/monitoring`.
- **Where:** `middleware.ts` `contentSecurityPolicy`, `TenantLayout`.

### Tenant colours must be HSL triples

- **What happens:** a hex brand colour breaks `bg-primary/90`, and an
  unchecked value from tenant config is CSS injection.
- **Why:** tokens are composed as `hsl(var(--x) / a)`.
- **Do this:** pass the value through `safeHslTriple`.
- **Where:** `app/[tenant]/[locale]/layout.tsx`.

### `[adminPath]` is not a control

- **What happens:** any value in that segment renders the staff login and every
  staff page, and Sentry receives it unredacted.
- **Why:** the frontend never checks it against the backend's `admin-config`.
- **Do this:** treat it as obscurity only; the guards are the control.
  **Undecided:** enforce or drop it.
- **Where:** `app/[tenant]/[locale]/[adminPath]`, `TenantController.getAdminConfig`.

### A cancelled request must not look like a network error

- **What happens:** a cancelled read shows «تعذّر الاتصال».
- **Why:** an `AbortError` was once folded into `NETWORK_ERROR`.
- **Do this:** keep the rethrow in `apiFetch`, and always pass `signal` through.
- **Where:** `lib/api-client.ts` `apiFetch`.

### "Remember me" moves between stores on refresh

- **What happens:** a refreshed session lands in the wrong storage.
- **Why:** `saveSession` takes the `remember` flag and picks the store.
- **Do this:** use `updateSession` when refreshing.
- **Where:** `lib/session.ts`.

### Drafts and queued records survive sign-out

- **What happens:** the next clerk on a shared PC sees the previous clerk's
  half-typed citizen and their queued offline registrations.
- **Why:** `clearSession` clears the session and tab searches only; the draft
  is keyed per municipality, not per user; the IndexedDB queue is kept on
  purpose.
- **Do this:** **Undecided** ([security.md](security.md)). Do not widen what is
  stored meanwhile.
- **Where:** `lib/session.ts` `clearSession`, `lib/citizen-draft.ts`,
  `lib/offline-db.ts`.

### A رقم العقار typed in Arabic digits misses its Latin twin

- **What happens:** «ما المستحق على العقار» for 420 answers «لا شيء مستحق»
  although a card and its bill lines say «٤٢٠». Before 2026-10-11 the same
  happened at the cadastre: a card typed «١٥٥٣» was flagged «غير موجود في
  السجل العقاري», got no coordinates, and the live check counted no neighbours.
- **Why:** `propertyNumber` was stored as typed until 2026-10-14, and the fee
  lines copy it; so is a cadastre label (`parcels.parcelNumber`). The query is
  normalised to Latin digits (`parcelDuesQuerySchema`), the older rows are not.
  And a caller inside the API skips that schema: a براءة ذمة's `approve` passed
  the card's own «٤٢٠», matched nothing, and certified a parcel that owed (review
  of PR #122). Since 2026-10-15 `dues()` normalises its argument itself.
  New writes are saved in Latin digits (`propertyNumberField`, docs/database.md),
  which closes it for new data only.
- **Do this:** compare digit-normalised values on both sides, normalised in the
  function that compares rather than trusted to each caller — `normalizeDigits`
  in TypeScript, `translate(btrim(x), ${EASTERN_DIGITS}, ${LATIN_DIGITS})` in
  SQL, both constants bound from `@mechanization/shared-schemas`. A map keyed
  by a رقم العقار is keyed by `parcelNumberKey`
  (`parcel-repository.interface.ts`), and whatever is reported back
  (`cadastreFlags`, a refusal) keeps the number as typed. Over a jsonb array,
  guard with `CASE WHEN jsonb_typeof(…) = 'array' THEN … END`, not
  `AND`/`OR`: Postgres does not promise the order it evaluates them in.
- **Where:** `parcel-dues.service.ts` (a charge's `line.propertyNumber` and
  `line.units` too, BF-14), `parcel-dues.ts` (`parcelShareOf`, `parcelChargesOf`),
  `PrismaParcelRepository` (`findByNumber`, `findManyByNumber`, `suggest`),
  `PrismaRegistrationRepository.countRegistrationsForParcel`, and the callers
  that read the map (`resolveParcels` in `RegistrationService` and
  `CitizensService`, `ZonesService.validateParcels`). Still compared as stored:
  `CitizensService.parcelRoster` («من على هذا العقار») and the building
  matches on `buildings.parcelNumber`, which agree for everything saved since
  2026-10-14 and miss only a pair where one side is older and typed in Arabic
  digits.

### `#` in a plural branch can print Arabic-Indic digits

- **What happens:** «٣ محاولات» on one machine and «3 محاولات» on another, in
  the same message, beside figures that are Latin everywhere else.
- **Why:** inside an ICU plural, `#` is the count formatted with the page's
  locale. The provider's locale is plain `ar`, and whether `ar` formats with
  Arabic-Indic digits depends on the engine's locale data (Node 26 gives Latin
  for `ar` and Arabic-Indic for `ar-LB`). A plain `{count}` is inserted as
  written.
- **Do this:** write `{count}` inside the branches, never `#`. A plain-module
  translator uses `FORMAT_LOCALE` (`ar-u-nu-latn`) from `lib/api-errors.ts`.
- **Where:** `apps/frontend/messages/ar.json`; `lib/messages-parity.test.ts`
  refuses a `#` in any Arabic message outside `errors`.

### A dark theme prints a black sheet

- **What happens:** a voucher or the daily report printed from a dark screen,
  with «Background graphics» ticked (which a clerk does to get the crest in
  colour), comes out as black ink on a black page, margins included.
- **Why:** the print rules forced the document's own text and boxes to black on
  transparent, but the page behind it kept the dark theme's background, and
  Chromium paints the page margins from the root's `color-scheme`, not from any
  background.
- **Do this:** print through `data-print-root`, whose rules in `app/globals.css` set
  `color-scheme: light` and a white `html, body` in print (since PAGE-12, 2026-11-25; before it the treasury's
  documents did this through a per-document stylesheet, `documentPrintCss`, and the statement and the request paper
  did not). Check a new printed document with `page.pdf({ printBackground: true })` from a dark theme.
- **Where:** `app/globals.css`; every printed document is a print root — the daily report, «أمر الصرف», «سند القبض»,
  «سند المناقلة» (`transfer-document.tsx`), the arrears sheet, the account statement, the request paper and the bulk receipt.

### A re-read that tidies a selection can orphan its retry key

- **What happens:** a clerk presses «تسديد الفواتير المحددة», the answer is lost, the settlement
  committed. He switches window and back; the dialog vanishes, the bills read as paid, and no retry
  ever shows him the consolidated receipt.
- **Why:** the lists drop a ticked bill once a read shows it paid (`reconcileSelection`), and the
  window-focus refetch is such a read. The ticked set is also the retry key's scope
  (`bulkKeyScope`): emptying it unmounts the bar and its dialog, and any other set is a new key.
- **Do this:** never drop from a set while a press of it is on the wire or its key is in doubt —
  `selectionHeld` (`beginPress`/`endPress`, `heldInDoubt`). Any screen whose key scope is derived
  from state that a background read can rewrite needs the same hold.
- **Where:** `lib/bulk-settle.ts`, `lib/use-bulk-selection.ts`, `components/admin/bulk-settle/bulk-settle-dialog.tsx`.

### A poll keeps its user «متصل الآن»

- **What happens:** an officer who left the dashboard open and went home reads
  «متصل الآن» on the staff screen all evening.
- **Why:** every authenticated request stamps `users.lastSeenAt`, and a timer
  that re-reads something is a request the person did not make.
- **Do this:** pass `background: true` to `apiFetch` for anything that runs on a
  timer; it sends `x-background-request`, and `JwtAuthGuard` skips the stamp.
- **Where:** `lib/api-client.ts` `apiFetch`; `getStaffPresence` and the
  notifications bell's `getPendingPayments` are the callers today.

### A `replaceState` made while a page mounts is not seen by `useSearchParams`

- **What happens:** the citizen's request wizard, reloaded on `?step=review` with nothing
  chosen, corrected its address to `?step=type` in an effect — and went on showing the empty
  review step. The address said one step, the screen another (found by the render harness).
- **Why:** Next's App Router hears `history.pushState`/`replaceState` through a patch it
  installs in an effect of its own, and a page's effects run before its ancestors'. A
  `replaceState` in the first effect of a page can land before anything listens, so
  `useSearchParams` keeps the old value. The same call made later, from a click, is heard.
- **Do this:** when the URL must be corrected on arrival, derive what the screen shows from
  state (`step = urlStep past firstMissing ? firstMissing : urlStep`) and treat the
  `replaceState` as tidying the address only; never let the screen wait for the URL to change.
- **Where:** `apps/frontend/app/[tenant]/[locale]/(citizen)/my-file/requests/new/page.tsx`;
  any page that redirects within itself from a mount effect.

### A jsdom test of a component needs four things a node test does not

- **What happens:** the first run of `lib/citizen-form-dom.test.ts` mounted the form and failed on
  `doc.scrollTo is not a function`, and a test that typed into a box saw the old value. Both are the
  harness's, not the form's.
- **Why:** (1) React only batches and flushes effects inside `act` when `IS_REACT_ACT_ENVIRONMENT` is
  true; without it a state change warns and an effect may not have run when the next line reads. (2) A
  controlled input ignores `input.value = 'x'`: React reads the value through the prototype's setter, so the
  test sets it there and then dispatches a bubbling `input` event. (3) jsdom has no layout: `scrollTo` and
  `scrollIntoView` are missing and the wizard calls them on a step change or a refused save. (4) `vitest.setup.ts`
  replaced `window` and `navigator` with stubs for every file, which would have taken the DOM away; it now
  does so only where there is no `document`.
- **Do this:** start the file with `// @vitest-environment jsdom`, set `IS_REACT_ACT_ENVIRONMENT`, wrap every
  click, event and render in `await act(async () => …)`, type through the native setter, and stub what jsdom
  lacks in the file. A dialog (Radix) draws into `document.body`, outside the container you mounted: look for
  its buttons there. Check a new test fails by breaking the code it names, as the others here do.
- **Where:** `apps/frontend/lib/citizen-form-dom.test.ts` (the helpers `mount`, `typeInto`, `click`),
  `apps/frontend/vitest.setup.ts`.

### A component's timer that outlives its jsdom test fails the whole run with every test passing

- **What happens:** CI on #271 and #280 ended red with every frontend test passing: «Unhandled Errors … ReferenceError:
  document is not defined» at `citizen-form.tsx`'s scroll to the page with an error. Neither pull request touched the
  form. It came and went from run to run.
- **Why:** a refused save schedules that scroll 50 ms later with a bare `setTimeout`. A test that ends with a refused save
  («an empty record is refused») can finish, and vitest can tear jsdom down, inside those 50 ms; the timer then runs
  in a world with no `document`. Vitest reports an uncaught error after the run and exits 1.
- **Do this:** a component that schedules work holds the timer in a ref and clears it on unmount (`scrollToErrorTimer`
  in `CitizenForm`, `draftTimer` in the citizen editor). Its test unmounts the component, waits past the delay and
  asserts nothing ran; break the cleanup to see it fail.
- **Where:** `apps/frontend/components/admin/citizen-form.tsx`; the test «a refused save whose form is gone before its
  scroll» in `apps/frontend/lib/citizen-form-dom.test.ts`.

### `ConfirmDialog` reads a resolved `onConfirm` as success

- **What happens:** a handler guarded by a ref (`if (inFlight.current) return;`) is called a second time before the
  dialog redraws its button. The second call resolves at once, the dialog closes, and the first write, still on the wire,
  can be refused with nowhere left to say so.
- **Why:** the dialog's own guard is React state (`busy`), and it closes on any resolved promise. In a browser the button
  is usually disabled before a second click arrives; two calls in one tick are not.
- **Do this:** return the same promise to the second call, as `useCitizenCorrection`'s `save` does
  (`saving.current ??= applySave().finally(…)`), rather than returning early.
- **Where:** `components/ui/confirm-dialog.tsx`; `components/admin/quality/compare/use-citizen-correction.ts`. Other
  confirmations still return early from their guard.

### A stand-in for `useSearchParams` that does not follow the address leaves a screen on its first filter

- **What happens:** in a jsdom test, pressing a tab or a filter changes `window.location` but the screen reads the same
  query as before, and the assertion on what it asked the server for fails.
- **Why:** `useUrlState` writes with `history.replaceState`, which Next patches so that `useSearchParams` re-renders its
  readers. A mock that only returns `new URLSearchParams(window.location.search)` tells nobody.
- **Do this:** stand in with a hook that subscribes (`useSyncExternalStore`) and wrap `window.history.replaceState` to
  notify it, as `navigationStandIn` does; keep the router one object (next entry).
- **Where:** `apps/frontend/lib/quality-review-harness.ts`.

### A mocked `useRouter` that returns a new object each render makes a load effect loop

- **What happens:** the first jsdom test of a building correction hung until the test timed out. The editor loaded the
  building, set state, re-rendered, and loaded it again, forever.
- **Why:** `loadDetail` is a `useCallback` whose dependencies include `router`, and the effect that loads is keyed on
  `loadDetail`. The real `useRouter()` returns one object for the life of the page; the test's
  `useRouter: () => ({ push, replace })` returned a new one on every call, so every render rebuilt `loadDetail`, re-ran the
  effect and set state. Production never loops because the router is stable.
- **Do this:** in a test that mocks `next/navigation`, build the router object once (`vi.hoisted`) and return that same
  object, and do the same for any mocked hook whose result is a dependency (`useStaffSession`'s user). If a DOM test times out
  rather than failing an assertion, look for a mock that is not referentially stable.
- **Where:** `apps/frontend/lib/building-editor-dom.test.ts` (`nav`).
