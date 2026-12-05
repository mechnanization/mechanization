# Security

Last verified against the code: `feat/platform-subscriptions-api` (on `feat/platform-tenants-api`): the console's subscription writes: each an insert with its audit row, a payment reversed once by its unique index, retry keys bound to their request, 2026-12-04; `feat/platform-tenants-api` (on `feat/platform-operator-auth` with `feat/tenant-cache-eviction` merged in): the console's municipality writes: each one and its audit row in one registry transaction under `expectedUpdatedAt`, the typed confirmation, the cache evicted after the commit, provisioning's DDL only in the job and the CLI with errors kept as codes, the one read outside the registry, 2026-12-04; `feat/platform-operator-auth` (on `feat/platform-shared-schemas`): the platform operator's realm — `PlatformAuthGuard` and `@PlatformRoute()`, the operator token (its own secret, issuer, audience and `typ`), the TOTP secret encrypted at rest, the refresh rotation with its idle limit and cap, the `platform_refresh` cookie, `platform:create-operator`, `cross-realm-routes.spec.ts`, and the two secrets required in production, 2026-12-04; `chore/migration-registry-0002` (on `develop@0659e90f`): the platform operator's credentials in the registry (`platform_operators`, 0002) among the assets, 2026-12-04; `fix/dompurify-override-3-5` (on `develop@e503633c`): the `dompurify` override raised from `^3.4.17` to `^3.5.1` in both copies (a high SAFE_FOR_TEMPLATES bypass through a nested `<form>`, GHSA-hrxw-jjj6-2g2j, fixed in 3.5.0), so the audit gate is green again; it is reached only through `jspdf` (the PDF receipts), and nothing in `apps/frontend` calls `jsPDF.html()`, the one path that sanitises, so the advisory was never reachable from the app, 2026-12-04; `feat/day3ati-staff-roles` (on `chore/migration-0124`, `develop@c453c379`): the News routes behind `NewsEditorGuard` and the complaints routes behind the account's Day3ati role (0124), `GET staff/day3ati-roles`, the five new codes, 2026-12-02; `feat/complaints-integration` (on `develop@a0bfcec9`): the «الشكاوى» routes and their officer guard, what of a report crosses and what is kept, 2026-12-01; `chore/merge-train-2026-12-01` (on `develop@a0bfcec9`: the cleanup sprint's page passes #270–#285, #286, and the request forms #194 on `0120`–`0122`): `requests/mine/forms` is `@SelfService` (on `SELF_SERVICE`, in place of `mine/types`, which F1 removed with `GET`/`PUT requests/types`), and the request forms' staff routes take `@CurrentActor()`, refusing a non-staff token, 2026-12-01; `feat/request-forms-submit` (on `feat/request-forms-admin-api`): answers on a request on a form are citizen PII — kept out of every audit row and error, a citizen reads only their own with document numbers masked (F8), staff read them on `REQUEST_READ_ROLES`; `requests/mine/forms` is a reviewed self-service route; uploads take three text fields and four parts, 2026-11-22; `feat/request-forms-admin-api` (on `feat/request-forms-contract`): `t/:tenantSlug/request-forms`, read on `REQUEST_READ_ROLES`, written on `REQUEST_SETTINGS_ROLES`, each handler pinned, bodies through `createRequestFormSchema` / `updateRequestFormSchema` / `saveRequestFormDraftSchema`, ids through `UuidPipe`, a Tier 1 audit row with no question text, 2026-11-22; `refactor/cleanup-pag-03-cases-server-paging` (on `refactor/cleanup-page-10-case-editor`, cleanup sprint PAG-03): one new route, `GET t/:tenantSlug/cases/summary`, `EVERY_STAFF_ROLE` as `GET cases` (pinned among «مشاهد فقط»'s reads in `route-inventory.spec.ts`), counts only, no name or row; `GET cases` takes four more query values, each through a helper — `caseTypes` (`optionalListOf`, refused whole for one value the enum lacks), `zoneId` (`UuidPipe`), `buildingCode` and `search` (trimmed, bound as Prisma `contains` parameters, never interpolated) — and still serves `CASES_PAGE_MAX` rows at most, 2026-12-01; `chore/cleanup-decided-dead-13-page-03-cache-02-page-05-06` (on `refactor/cleanup-god-22-citizen-form-phase-2b`, cleanup sprint DEAD-13, PAGE-03, CACHE-02, PAGE-05, PAGE-06, the decisions U-15, U-21, U-3, U-22 and U-23 of 2026-11-24): `ACCENT_INIT_SCRIPT` is no longer among the constants put through `dangerouslySetInnerHTML` (the script is gone), 2026-11-24; `refactor/cleanup-arch-20-23-cache-03-err-07` (on `chore/cleanup-dead-06-07-14`, cleanup sprint ARCH-20, ARCH-23, CACHE-03, ERR-07): the service worker's caches named for the build's commit (ARCH-23), 2026-11-24; `chore/cleanup-dead-08-12` (on `chore/cleanup-dead-01-05-15-17`, #260): the unregistered `BackupController` and its restore deleted, `GET internal/cron/*` and `CRON_SECRET` deleted with the Vercel runtime, the unbound Supabase auth adapter (it logged a raw email) deleted, `dump-tenant.js` and `reset-2fa.ts` deleted (the Medium gap row and its Undecided question removed), «تسلسل الترقيم» retired from `PATCH fees/settings` (the Low row removed) (DEAD-08 to DEAD-12), 2026-11-29; `chore/cleanup-dead-01-05-15-17` (on `refactor/cleanup-arch-15-16-21-22-24`, #259): three authenticated routes no client called deleted — `GET fees/titles`, `GET buildings/units/:unitId/visits`, `PATCH buildings/:id` (DEAD-17; each superseded by another read or by `matrix-save`) — and no guard, token or rule changed, 2026-11-29; `refactor/cleanup-arch-15-16-21-22-24` (on `refactor/cleanup-arch-10-14-err-03`, #258): no route, guard, token or rule changed; what each event carries into its audit row is declared in one module, `application/common/events.ts` (ARCH-15); the comments on SUPER_ADMIN 2FA (`User.requiresTotp`, `challengeTotp`) and on the reset mail now say what the code does — nothing enforces 2FA by role, and an unconfigured mailer refuses (ARCH-16), 2026-11-28; `refactor/cleanup-arch-10-14-err-03` (on `refactor/cleanup-arch-04-05-06-08-09`, #257): `RolesGuard`, `TenantMiddleware`, the staff and quality controllers and the backup controller refuse with codes (`ROLE_NOT_PERMITTED`, `STAFF_ONLY_ACTION`, `TENANT_NOT_FOUND`, `INSPECTOR_PROFILE_FORBIDDEN`, `INVALID_QUERY_VALUE`, `BACKUP_*`); no rule changed (ARCH-14), 2026-11-28; `refactor/cleanup-arch-04-05-06-08-09` (on `fix/cleanup-sec-04-06-07-09-12`, #256): `readInTenantSnapshot` read only, so a write that reaches a snapshot read is refused by Postgres; the dependency rule held by `src/layer-imports.spec.ts` (ARCH-06, ARCH-09), 2026-11-28; `fix/cleanup-sec-04-06-07-09-12` (on `refactor/cleanup-god-11-13-pag-06-07`, #255): `trust proxy` read only from loopback, the throttle counted in Redis when `REDIS_URL` is set, staff sign-in limited per account too (SEC-04, decision U-6); the audit filters and the property-number params bounded (SEC-06); every public route given a throttle decision, held by `route-inventory.spec.ts` (SEC-07); the deploy and rollback workflows on OpenSSH with pinned host keys, actions pinned by SHA, read-only tokens, no `id-token: write`, the deploy behind CI and the audit (SEC-09, decision U-12); config read through `envSchema` only (SEC-12); three gap rows rewritten or removed, 2026-11-28; `refactor/cleanup-god-11-13-pag-06-07` (on `refactor/cleanup-god-06-10`, #254): the owner-link answers and the reset email validate their bodies with shared schemas, the raw-bodies gap row removed, and `route-inventory.spec.ts` holding every body to a `ZodValidationPipe` (SEC-03); the owner-link routes on their own controller, same paths and roles (GOD-13), 2026-11-28; `refactor/cleanup-god-06-10` (on `refactor/cleanup-god-01-05-arch-03`, #253, with #198 merged in): the owner-link and duplicate routes on `CitizenController` and the unit and vacancy routes on `BuildingsController` call their new services (GOD-06 to GOD-10; no route, role or check changed), 2026-11-27; `fix/pag-01-owner-link-page` (on `develop@5bf5856a`): no route, guard or token change; `?offset=1e20` on the owner-link queue is a 400 `INVALID_QUERY_VALUE`, no longer a 500 (audit PAG-01), 2026-11-23; `refactor/cleanup-god-01-05-arch-03` (on `develop@5bf5856a` with #228, #230, #236, #239 and #252 merged in): the fee and occupancy writes named by their new services after GOD-01 to GOD-05 (`FeesController` takes `FeeNoticesService`, `RecurringBillingService`, `BillLifecycleService` and `WhishCheckoutService`; no route, role or check changed), 2026-11-27; `fix/cleanup-dry-07-11` (on `develop@5bf5856`): one schema-name validator (`isTenantSchemaName`, DRY-10; `tenantSchemaRef` no longer accepts any identifier), `TenantRunner` the one scope builder (DRY-09), `APP_CONFIG` in `application/common` with the default throttle and body limit (ARCH-07, DRY-08), 2026-11-27; `fix/cleanup-nav-01-08-err-04-pag-02-04` (on `develop@5bf5856a`): no new route, guard or role; `GET cases` and `GET fees/notices` take `limit` / `offset` through `queryLimit` / `queryOffset` and serve 500 and 200 rows at most (PAG-02, PAG-04), where each was unbounded; a preview block's `refusal` carries a name only where the preview already showed it (an owner, a merged file's name and رقم مرجعي on the SUPER_ADMIN's undo, as `CITIZEN_MERGED_AWAY` does), and the refusal's log message names its code alone (`refusedBy`), 2026-11-25; `fix/cleanup-dry-02-06` (on `develop@5bf5856a`): one Sentry scrubber and one `csvCell`, in shared-schemas, tested from the backend (DRY-04, DRY-05), 2026-11-24; `fix/cleanup-sec-10-dead-18-dry-01` (on `develop@5bf5856`): `RolesGuard` fails closed — a route with neither `@Roles` nor `@SelfService` is a 403 `ROUTE_ACCESS_UNDECLARED`, the 21 self-service routes marked `@SelfService(reason)` and pinned in `route-inventory.spec.ts`, the gap row removed (SEC-10), 2026-11-24; `fix/cleanup-arch-01-sec-05-sec-02` (on `chore/migration-0116`, `develop@5bf5856a`): audit SEC-02 — 2FA enrolment and removal re-authenticated (`totpReauthSchema`, `reauthenticate`, `TOTP_CODE_REQUIRED`), the confirmed factor kept until its replacement is confirmed (`totpPendingSecret`, 0116, `promotePendingTotp`, `TOTP_ENROLMENT_NOT_STARTED` / `TOTP_ENROLMENT_CHANGED`), every session ended after; SEC-05 — the 5xx log line and stack redacted, SMTP recipients masked (`maskEmail`), the dev SMS line without the number or the code; both gap rows removed, 2026-11-24; `fix/cleanup-dry-12-role-lists` (on `develop@5bf5856a`, cleanup sprint DRY-12, SEC-13): a new Low gap added — `property-card.tsx`'s «إلغاء الربط» button is gated only on a token and a card id, not a role; mitigated today by `CitizenEditor`'s own narrower gate (`CITIZEN_EDITOR_ROLES`), 2026-11-23; `fix/cleanup-xs-batch-1` (on `develop@5bf5856a`, cleanup sprint SEC-01): the single-bill receipt's WhatsApp message no longer carries the رقم مرجعي (gap row removed; the line now built by `lib/payment-receipt-message.ts`, whose payer parameter is a name, not a citizen object), 2026-11-23; `fix/sec-08-dockerignore-env` (on `develop@5bf5856a`): the `.dockerignore` gap row removed — nested `.env` files, keys and dumps kept out of the build context (audit SEC-08), 2026-11-23; `fix/sec-11-staff-writes-kind` (on `develop@5bf5856a`): the staff writes in `PrismaUserRepository` pinned to `kind = 'STAFF'` in their WHERE (`updateStaffRow`, `STAFF_NOT_FOUND`, audit SEC-11), 2026-11-23; `feat/arrears-bills-everywhere` (on `develop@90cebdc`): `GET fees/payments/mine` and the portal summary's bills carry an old debt's year, fee and رقم العقار but never the old books' reference (`citizenArrears`, pinned by `bill-arrears.integration.spec.ts`), 2026-11-21; `feat/arrears-report` (on `develop@90cebdc`): `GET arrears/report` and `GET arrears/batches/:batchId/sheet`, `ARREARS_REPORT_ROLES` (the finance reports' readers, «مشاهد فقط» included), pinned in `route-inventory.spec.ts`; sums and رقم العقار only, no citizen, 2026-11-21; `feat/arrears-write-off` (on `develop@67a1ffe`): `POST fees/payments/:id/write-off` («شطب»), `BILL_WRITE_OFF_ROLES` (the manager alone), body `writeOffBillSchema`, id through `UuidPipe`, a Tier 1 audit row, no money moved; `writeOff` on the bill's views carries the decision and the reason, never a رقم مرجعي, 2026-11-21; `feat/arrears-approval` (on `develop@c6e7462`): old debts' eleven new routes — submit, discard, list, a single line, unmatched and link for `ARREARS_PREPARE_ROLES`; review, approve, return, settings and the cutoff for `ARREARS_APPROVE_ROLES` — every id through `UuidPipe`, every body through its shared schema, a Tier 1 audit row per act with no name in it; approval is the manager's and raises bills on citizens' files; a draft is discarded or sent by its preparer or a manager only, 2026-11-21; `feat/arrears-import` (on `feat/arrears-contract`): the old-debts export and import routes, their audience, throttle and audit rows, and what the template may carry, 2026-11-21; `feat/day3ati-news-media` (follow-up, 2026-11-21): no route, guard or token change; `useStaffQuery` exposes `refusal`, the translated words of a specifically coded refusal only, never an uncoded server message, so showing the reason for a refused News read leaks no more than the error codes' own wording; `feat/day3ati-news-media` (on `feat/day3ati-news-articles@bfb9250`): four new routes, `t/:tenantSlug/news/articles/:id/media` (upload, cover, delete) and `t/:tenantSlug/news/availability`, and the page policy's optional `img-src` for Day3ati's media host, 2026-11-21; `feat/day3ati-news-articles` (on `feat/day3ati-news-categories@cef40da`): nine new routes, `t/:tenantSlug/news/articles` (list, create, read, edit, publish, archive, cancel a schedule, placement, delete), 2026-11-20; `feat/day3ati-news-categories` (on `feat/day3ati-news-client@a84d0ef`): six new routes, `t/:tenantSlug/news/{categories,publishers}` (`GET`, `POST`, `PUT :id`), 2026-11-20; `fix/citizen-otp-closed` (on `develop@e9e79ff`): the phone-code sign-in refused while no SMS provider is live (`SmsSender.isLive`, `CITIZEN_OTP_UNAVAILABLE`), `otp/verify` throttled (`APP_CONFIG.throttle.otpVerify`), `NODE_ENV` required with no default, security audit N-2, 2026-11-15; `fix/token-config-hardening` (on `develop@e9e79ff`): session tokens HS256 with issuer and audience and their two-phase rollout (`session-token.ts`), the cron secret compared in constant time (`bearerMatches`), `WHISH_*` declared behind `WHISH_PROVIDER_WIRED`, `CORS_ORIGINS` https in production and `credentials` kept for the refresh cookie (task S18), 2026-11-16; `fix/citizen-sessions` (on `develop@e9e79ff`): a citizen's sign-out ended on the server (`POST auth/citizen/logout`, `endCitizenSessions`, `signOutCitizen`) and the staff reset token in the link's fragment (`password-reset-link`, `parseResetLink`, the Supabase parsing removed), task S14, both gap rows removed, 2026-11-16; `fix/controller-sweep` (on `chore/cross-tenant-route-test@e23fc96`): the controller sweep (task S11, N-7) — `@CurrentTenant('slug')` for every `@Param('tenantSlug')`, every path id through `UuidPipe` (canonical lower case), `sameId` in the self-guards, the global `SingleQueryValuePipe`, `queryLimit` / `queryOffset` / `optionalOneOf`, `MAX_LIST_PAGE` on the paged registers, and `route-inventory.spec.ts` holding it for every controller, 2026-11-16; `chore/cross-tenant-route-test` (on `develop@e9e79ff`): `cross-tenant-routes.spec.ts`, another municipality's token refused 403 `TENANT_MISMATCH` on every mounted non-public route over HTTP, and `discoverRoutes` shared with `route-inventory.spec.ts`, 2026-11-15; `fix/citizen-settings-allowlist` (on `develop@e9e79ff`): `GET fees/settings` gives a citizen only `CITIZEN_SETTINGS_FIELDS` (task S13, N-6), 2026-11-16; `fix/landlord-agreement-roles` (on `develop@e9e79ff`): owner answers carried by a citizen save applied only for `LANDLORD_LINK_ANSWER_ROLES`, and `LandlordMatchHint`'s required `canAnswer` (task S17), the gap row removed, 2026-11-16; `fix/counter-payment-checks` (on `develop@e9e79ff`): no new route, guard or token; `POST fees/payments/:id/settle` now requires its retry key (`clientRequestId`) and `expected` in `settlePaymentSchema`, and the key is bound to the payer and the day (F18, task B11), 2026-11-15; `fix/duplicate-notice-guard` (on `develop@e9e79ff`): no route, guard or token change; `issueFeeNotice` carries `acknowledgedDuplicates`, the ids of the active notices a clerk confirmed issuing beside, 2026-11-15; `fix/charge-retry-key` (on `chore/migration-0102@72f0974`): «تكليف مالي»'s retry key (0102, task B11) — `chargeCitizenSchema.clientRequestId`, `replayCharge`, `FEE_CHARGE_REQUEST_REUSED`, the `charge:new` key scope, and the security gap row removed, 2026-11-15; `docs/security-gaps-recheck` (on `develop@e9e79ff`): the four gaps the 2026-11-14 security audit skipped re-read against the code (task S8) — the numbering sequences, the counter-entered Whish reference, the set-aside Whish checkouts, the dormant upload — and the dead «تسلسل الترقيم» setting, 2026-11-15; `fix/2fa-replay-guard` (on `chore/migration-0101@7466f6d`): the TOTP replay guard burns the code's own step (`matchStep`, security audit N-1), one step either side, wrong codes counted per account with a lockout (`APP_CONFIG.totp`, `TOTP_CODE_INVALID` / `TOTP_CODE_REUSED` / `TOTP_LOCKED`, `TOTP_LOCKED_OUT`), 2026-11-15; `chore/migration-0103` (on `chore/migration-0102@72f0974`): `0103_append_only_no_truncate`, TRUNCATE refused on the append-only and written-once tables, the scanner narrowed to the statement, the local reset tools switching the guards (`truncate-guards.mjs`), applied with `pnpm db:deploy:local` and its integration spec run on a throwaway Postgres 17, and the next free number `0104` (task S19), 2026-11-16; `fix/citizen-otp-closed` (on `develop@e9e79ff`): the phone-code sign-in refused while no SMS provider is live (`SmsSender.isLive`, `CITIZEN_OTP_UNAVAILABLE`), `otp/verify` throttled (`APP_CONFIG.throttle.otpVerify`), `NODE_ENV` required with no default, security audit N-2, 2026-11-15; `fix/token-config-hardening` (on `develop@e9e79ff`): session tokens HS256 with issuer and audience and their two-phase rollout (`session-token.ts`), the cron secret compared in constant time (`bearerMatches`), `WHISH_*` declared behind `WHISH_PROVIDER_WIRED`, `CORS_ORIGINS` https in production and `credentials` kept for the refresh cookie (task S18), 2026-11-16; `fix/citizen-sessions` (on `develop@e9e79ff`): a citizen's sign-out ended on the server (`POST auth/citizen/logout`, `endCitizenSessions`, `signOutCitizen`) and the staff reset token in the link's fragment (`password-reset-link`, `parseResetLink`, the Supabase parsing removed), task S14, both gap rows removed, 2026-11-16; `fix/controller-sweep` (on `chore/cross-tenant-route-test@e23fc96`): the controller sweep (task S11, N-7) — `@CurrentTenant('slug')` for every `@Param('tenantSlug')`, every path id through `UuidPipe` (canonical lower case), `sameId` in the self-guards, the global `SingleQueryValuePipe`, `queryLimit` / `queryOffset` / `optionalOneOf`, `MAX_LIST_PAGE` on the paged registers, and `route-inventory.spec.ts` holding it for every controller, 2026-11-16; `chore/cross-tenant-route-test` (on `develop@e9e79ff`): `cross-tenant-routes.spec.ts`, another municipality's token refused 403 `TENANT_MISMATCH` on every mounted non-public route over HTTP, and `discoverRoutes` shared with `route-inventory.spec.ts`, 2026-11-15; `fix/citizen-settings-allowlist` (on `develop@e9e79ff`): `GET fees/settings` gives a citizen only `CITIZEN_SETTINGS_FIELDS` (task S13, N-6), 2026-11-16; `fix/landlord-agreement-roles` (on `develop@e9e79ff`): owner answers carried by a citizen save applied only for `LANDLORD_LINK_ANSWER_ROLES`, and `LandlordMatchHint`'s required `canAnswer` (task S17), the gap row removed, 2026-11-16; `fix/counter-payment-checks` (on `develop@e9e79ff`): no new route, guard or token; `POST fees/payments/:id/settle` now requires its retry key (`clientRequestId`) and `expected` in `settlePaymentSchema`, and the key is bound to the payer and the day (F18, task B11), 2026-11-15; `fix/duplicate-notice-guard` (on `develop@e9e79ff`): no route, guard or token change; `issueFeeNotice` carries `acknowledgedDuplicates`, the ids of the active notices a clerk confirmed issuing beside, 2026-11-15; `fix/charge-retry-key` (on `chore/migration-0102@72f0974`): «تكليف مالي»'s retry key (0102, task B11) — `chargeCitizenSchema.clientRequestId`, `replayCharge`, `FEE_CHARGE_REQUEST_REUSED`, the `charge:new` key scope, and the security gap row removed, 2026-11-15; `docs/security-gaps-recheck` (on `develop@e9e79ff`): the four gaps the 2026-11-14 security audit skipped re-read against the code (task S8) — the numbering sequences, the counter-entered Whish reference, the set-aside Whish checkouts, the dormant upload — and the dead «تسلسل الترقيم» setting, 2026-11-15; `fix/2fa-replay-guard` (on `chore/migration-0101@7466f6d`): the TOTP replay guard burns the code's own step (`matchStep`, security audit N-1), one step either side, wrong codes counted per account with a lockout (`APP_CONFIG.totp`, `TOTP_CODE_INVALID` / `TOTP_CODE_REUSED` / `TOTP_LOCKED`, `TOTP_LOCKED_OUT`), 2026-11-15; `feat/building-types` (on `feat/unit-fee-whitelist`): the building types' routes, the offline store's building types (`referenceData`, not citizen data), 2026-11-16; `feat/unit-fee-whitelist` (on `chore/migration-0106`): the fee whitelist's routes, their audience and their audit row, 2026-11-16; `fix/review-follow-ups` (on `develop@e8bb71f`): `staff:create --reset-totp` clearing the TOTP lockout and the burned step, the portal's settings read kept out of the staff cache (`getCitizenPortalSettings`), 2026-11-20; `fix/citizen-otp-closed` (on `develop@e9e79ff`): the phone-code sign-in refused while no SMS provider is live (`SmsSender.isLive`, `CITIZEN_OTP_UNAVAILABLE`), `otp/verify` throttled (`APP_CONFIG.throttle.otpVerify`), `NODE_ENV` required with no default, security audit N-2, 2026-11-15; `fix/token-config-hardening` (on `develop@e9e79ff`): session tokens HS256 with issuer and audience and their two-phase rollout (`session-token.ts`), the cron secret compared in constant time (`bearerMatches`), `WHISH_*` declared behind `WHISH_PROVIDER_WIRED`, `CORS_ORIGINS` https in production and `credentials` kept for the refresh cookie (task S18), 2026-11-16; `fix/citizen-sessions` (on `develop@e9e79ff`): a citizen's sign-out ended on the server (`POST auth/citizen/logout`, `endCitizenSessions`, `signOutCitizen`) and the staff reset token in the link's fragment (`password-reset-link`, `parseResetLink`, the Supabase parsing removed), task S14, both gap rows removed, 2026-11-16; `fix/controller-sweep` (on `chore/cross-tenant-route-test@e23fc96`): the controller sweep (task S11, N-7) — `@CurrentTenant('slug')` for every `@Param('tenantSlug')`, every path id through `UuidPipe` (canonical lower case), `sameId` in the self-guards, the global `SingleQueryValuePipe`, `queryLimit` / `queryOffset` / `optionalOneOf`, `MAX_LIST_PAGE` on the paged registers, and `route-inventory.spec.ts` holding it for every controller, 2026-11-16; `chore/cross-tenant-route-test` (on `develop@e9e79ff`): `cross-tenant-routes.spec.ts`, another municipality's token refused 403 `TENANT_MISMATCH` on every mounted non-public route over HTTP, and `discoverRoutes` shared with `route-inventory.spec.ts`, 2026-11-15; `fix/citizen-settings-allowlist` (on `develop@e9e79ff`): `GET fees/settings` gives a citizen only `CITIZEN_SETTINGS_FIELDS` (task S13, N-6), 2026-11-16; `fix/landlord-agreement-roles` (on `develop@e9e79ff`): owner answers carried by a citizen save applied only for `LANDLORD_LINK_ANSWER_ROLES`, and `LandlordMatchHint`'s required `canAnswer` (task S17), the gap row removed, 2026-11-16; `fix/counter-payment-checks` (on `develop@e9e79ff`): no new route, guard or token; `POST fees/payments/:id/settle` now requires its retry key (`clientRequestId`) and `expected` in `settlePaymentSchema`, and the key is bound to the payer and the day (F18, task B11), 2026-11-15; `fix/duplicate-notice-guard` (on `develop@e9e79ff`): no route, guard or token change; `issueFeeNotice` carries `acknowledgedDuplicates`, the ids of the active notices a clerk confirmed issuing beside, 2026-11-15; `fix/charge-retry-key` (on `chore/migration-0102@72f0974`): «تكليف مالي»'s retry key (0102, task B11) — `chargeCitizenSchema.clientRequestId`, `replayCharge`, `FEE_CHARGE_REQUEST_REUSED`, the `charge:new` key scope, and the security gap row removed, 2026-11-15; `docs/security-gaps-recheck` (on `develop@e9e79ff`): the four gaps the 2026-11-14 security audit skipped re-read against the code (task S8) — the numbering sequences, the counter-entered Whish reference, the set-aside Whish checkouts, the dormant upload — and the dead «تسلسل الترقيم» setting, 2026-11-15; `fix/2fa-replay-guard` (on `chore/migration-0101@7466f6d`): the TOTP replay guard burns the code's own step (`matchStep`, security audit N-1), one step either side, wrong codes counted per account with a lockout (`APP_CONFIG.totp`, `TOTP_CODE_INVALID` / `TOTP_CODE_REUSED` / `TOTP_LOCKED`, `TOTP_LOCKED_OUT`), 2026-11-15; `fix/dependency-audit` (on `develop@b2c18dd`): `next` 15.5.28, `@sentry/nextjs` 10.75.3 (the `/monitoring` tunnel), overrides for `dompurify`, `multer` and `body-parser`, and zod 4.6.6 (GHSA-mrhx-c7xc-m3w5), so the audit gate is green again, 2026-10-28; `fix/fee-wizard-review` (on `feat/tiered-fees-cancel-and-wizard@aa35d4a`, uncommitted): no route, guard or token change; `useStaffQuery` gained `fresh` (no cache for the issue preview), and the fee wizard's result panel lists the unassessable citizens by name on screen only, as the preview already did, 2026-10-24; `fix/fee-wizard-review` (on `feat/tiered-fees-cancel-and-wizard@aa35d4a`): one new route, `GET t/:tenantSlug/fees/notices/:id/periods`, `BILL_CANCEL_ROLES` pinned to the cancel's; the cancel's body `cancelNoticeSchema` (`periodKeys`); `PATCH notices/:id/active` audited; a stray `targetCategory` refused; a merged-away payer refused; the payer named on a bill's receipts, 2026-10-26; `feat/tiered-fees-cancel-and-wizard` (on `feat/tiered-fees-debtor-views@61b0e04`, uncommitted): one new route, `POST t/:tenantSlug/fees/notices/:id/cancel`, `BILL_CANCEL_ROLES` pinned to the single cancel's, `ParseUUIDPipe` and `cancelBillSchema`, Tier 1 rows per bill and for the notice, 2026-10-23; `feat/tiered-fees-debtor-views` (on `feat/tiered-fees-shared-bills@a90a70a`, uncommitted): no new route; a debtor's shared bills on the portal (count, never names), the claim and Whish refusal for them, bulk settlement's debtor check, 2026-10-23; `feat/tiered-fees-shared-bills` (on `feat/tiered-fees-matrix-engine@60b00e2`, uncommitted): no new route; `paidByCitizenId` on the settle body, checked against a shared bill's debtors in the ledger, and «المستحق على عقار» counting shared bills before a براءة ذمة, 2026-10-23; `feat/tiered-fees-matrix-engine` (on `chore/migration-0098-0099@a5539a5`, uncommitted): one new route, `POST t/:tenantSlug/fees/notices/preview`, `FEE_ISSUE_ROLES` pinned to the issue's in `route-inventory.spec.ts`, body through `feeNoticePreviewSchema`, nothing written, 2026-10-23; `feat/duplex-merge` (stacked on `feat/unit-levels`): two new routes, `GET/POST t/:tenantSlug/corrections/units/:unitId/merge-upper`, `@Roles('SUPER_ADMIN')` like the rest of `CorrectionsController` (pinned in `route-inventory.spec.ts`), id through `ParseUUIDPipe`, body through `duplexMergeSchema`, audit written inside the transaction, 2026-10-17; `feat/unit-levels` (stacked on `chore/migration-0095`, on `develop@a7e62087`): no new route or role: `houseGrowth`, `levels` and `levelFactors` ride existing endpoints and are validated by the shared zod schemas (`upsertUnitSchema`, `updateUnitSchema`, `saveBuildingMatrixSchema`, the blueprint, `systemSettingsSchema`), the house-growth refusal names holders only (no phone, no ID), 2026-10-17; `fix/pr115-review` (PRs #123, #124 and #115 stacked on `develop@5e8f5c3`, each with its review fixes): `GET auth/staff/me`, the password change and its throttle, the save-path unlink rows, no new filing on an archived file; the offline queue's revised, held and refused records, 2026-10-15; and `bugs-fix` (on `develop@5e8f5c3`; the finance audit remediation: a collector books only into his own custody, one Whish reference one receipt, the Whish callback banked only as quoted, the counter rate band, the finance settings the manager's with a Tier 1 row, bill cancellation, the one-off charge audited), 2026-10-12; the review of PR #120 (a Whish reference cleaned when stored and folded in SQL, a cancelled bill named in every owed filter, the recurring-run route has no screen) against `fix/finance-audit-remediation` rebased on `chore/migration-0090-0091@8d386b5`, 2026-10-13; who raises a bill (`FEE_ISSUE_ROLES`, no collector) and who settles one (`FEE_SETTLE_ROLES`) on `fix/fees-page-ux` from `develop@5e8f5c3` (uncommitted), 2026-10-12; the merged voucher register `GET treasury/movements` on `TREASURY_READ_ROLES`, pinned in `route-inventory.spec.ts`, its `page` capped after review (and the income and transfer registers' unbounded `page` added to the gaps), on `fix/fees-page-ux` (uncommitted), 2026-10-12; the same day, the register's screen moved to «الحركات المالية» and the recording page's nav row narrowed to `TREASURY_WORK_ROLES` (uncommitted); municipal requests (`t/:tenantSlug/requests`, the citizen's `requests/mine/…`, the first upload a citizen can make, `REQUEST_*_ROLES` pinned) and the gap reference-only sign-in opens on them, on `fix/fees-page-ux` (uncommitted), 2026-10-13; the product owner's decisions of the same day (citizen sign-in by reference alone accepted on both rows, the sign-in rule, online Whish payment refused while the gateway is not live, the `WHISH_*` row's consequence) (uncommitted); and, on `fix/fees-page-ux` rebased onto `chore/migration-0092@16473f0` (2026-10-13), the review of PR #122: a request cancelled with its bill (`cancelRequestOfCancelledBill`), a card or a flat a request names never deleted (`PROPERTY_NAMED_BY_REQUEST`, `HAS_REQUESTS`), request bills stamp `issuedById`, the API's log lines without query strings, and the isolation tests; and, on `fix/pr122-review` (2026-10-15), the review's blocker and majors, `PAYMENT_DECLARATION_WHISH_ONLY` (a citizen declares a Whish Money transfer with its reference only), and the profile's bills naming their request, which «ملفّي» receives as the citizen's own.
Last verified against the code: `feat/feature-annotations` (on `feat/platform-shared-schemas`): every tenant route declares the feature it belongs to (`@Feature` / `@CoreFeature`), held by `route-inventory.spec.ts`; not yet enforced, 2026-12-04; `chore/migration-registry-0002` (on `develop@0659e90f`): the platform operator's credentials in the registry (`platform_operators`, 0002) among the assets, 2026-12-04; `fix/dompurify-override-3-5` (on `develop@e503633c`): the `dompurify` override raised from `^3.4.17` to `^3.5.1` in both copies (a high SAFE_FOR_TEMPLATES bypass through a nested `<form>`, GHSA-hrxw-jjj6-2g2j, fixed in 3.5.0), so the audit gate is green again; it is reached only through `jspdf` (the PDF receipts), and nothing in `apps/frontend` calls `jsPDF.html()`, the one path that sanitises, so the advisory was never reachable from the app, 2026-12-04; `feat/day3ati-staff-roles` (on `chore/migration-0124`, `develop@c453c379`): the News routes behind `NewsEditorGuard` and the complaints routes behind the account's Day3ati role (0124), `GET staff/day3ati-roles`, the five new codes, 2026-12-02; `feat/complaints-integration` (on `develop@a0bfcec9`): the «الشكاوى» routes and their officer guard, what of a report crosses and what is kept, 2026-12-01; `chore/merge-train-2026-12-01` (on `develop@a0bfcec9`: the cleanup sprint's page passes #270–#285, #286, and the request forms #194 on `0120`–`0122`): `requests/mine/forms` is `@SelfService` (on `SELF_SERVICE`, in place of `mine/types`, which F1 removed with `GET`/`PUT requests/types`), and the request forms' staff routes take `@CurrentActor()`, refusing a non-staff token, 2026-12-01; `feat/request-forms-submit` (on `feat/request-forms-admin-api`): answers on a request on a form are citizen PII — kept out of every audit row and error, a citizen reads only their own with document numbers masked (F8), staff read them on `REQUEST_READ_ROLES`; `requests/mine/forms` is a reviewed self-service route; uploads take three text fields and four parts, 2026-11-22; `feat/request-forms-admin-api` (on `feat/request-forms-contract`): `t/:tenantSlug/request-forms`, read on `REQUEST_READ_ROLES`, written on `REQUEST_SETTINGS_ROLES`, each handler pinned, bodies through `createRequestFormSchema` / `updateRequestFormSchema` / `saveRequestFormDraftSchema`, ids through `UuidPipe`, a Tier 1 audit row with no question text, 2026-11-22; `refactor/cleanup-pag-03-cases-server-paging` (on `refactor/cleanup-page-10-case-editor`, cleanup sprint PAG-03): one new route, `GET t/:tenantSlug/cases/summary`, `EVERY_STAFF_ROLE` as `GET cases` (pinned among «مشاهد فقط»'s reads in `route-inventory.spec.ts`), counts only, no name or row; `GET cases` takes four more query values, each through a helper — `caseTypes` (`optionalListOf`, refused whole for one value the enum lacks), `zoneId` (`UuidPipe`), `buildingCode` and `search` (trimmed, bound as Prisma `contains` parameters, never interpolated) — and still serves `CASES_PAGE_MAX` rows at most, 2026-12-01; `chore/cleanup-decided-dead-13-page-03-cache-02-page-05-06` (on `refactor/cleanup-god-22-citizen-form-phase-2b`, cleanup sprint DEAD-13, PAGE-03, CACHE-02, PAGE-05, PAGE-06, the decisions U-15, U-21, U-3, U-22 and U-23 of 2026-11-24): `ACCENT_INIT_SCRIPT` is no longer among the constants put through `dangerouslySetInnerHTML` (the script is gone), 2026-11-24; `refactor/cleanup-arch-20-23-cache-03-err-07` (on `chore/cleanup-dead-06-07-14`, cleanup sprint ARCH-20, ARCH-23, CACHE-03, ERR-07): the service worker's caches named for the build's commit (ARCH-23), 2026-11-24; `chore/cleanup-dead-08-12` (on `chore/cleanup-dead-01-05-15-17`, #260): the unregistered `BackupController` and its restore deleted, `GET internal/cron/*` and `CRON_SECRET` deleted with the Vercel runtime, the unbound Supabase auth adapter (it logged a raw email) deleted, `dump-tenant.js` and `reset-2fa.ts` deleted (the Medium gap row and its Undecided question removed), «تسلسل الترقيم» retired from `PATCH fees/settings` (the Low row removed) (DEAD-08 to DEAD-12), 2026-11-29; `chore/cleanup-dead-01-05-15-17` (on `refactor/cleanup-arch-15-16-21-22-24`, #259): three authenticated routes no client called deleted — `GET fees/titles`, `GET buildings/units/:unitId/visits`, `PATCH buildings/:id` (DEAD-17; each superseded by another read or by `matrix-save`) — and no guard, token or rule changed, 2026-11-29; `refactor/cleanup-arch-15-16-21-22-24` (on `refactor/cleanup-arch-10-14-err-03`, #258): no route, guard, token or rule changed; what each event carries into its audit row is declared in one module, `application/common/events.ts` (ARCH-15); the comments on SUPER_ADMIN 2FA (`User.requiresTotp`, `challengeTotp`) and on the reset mail now say what the code does — nothing enforces 2FA by role, and an unconfigured mailer refuses (ARCH-16), 2026-11-28; `refactor/cleanup-arch-10-14-err-03` (on `refactor/cleanup-arch-04-05-06-08-09`, #257): `RolesGuard`, `TenantMiddleware`, the staff and quality controllers and the backup controller refuse with codes (`ROLE_NOT_PERMITTED`, `STAFF_ONLY_ACTION`, `TENANT_NOT_FOUND`, `INSPECTOR_PROFILE_FORBIDDEN`, `INVALID_QUERY_VALUE`, `BACKUP_*`); no rule changed (ARCH-14), 2026-11-28; `refactor/cleanup-arch-04-05-06-08-09` (on `fix/cleanup-sec-04-06-07-09-12`, #256): `readInTenantSnapshot` read only, so a write that reaches a snapshot read is refused by Postgres; the dependency rule held by `src/layer-imports.spec.ts` (ARCH-06, ARCH-09), 2026-11-28; `fix/cleanup-sec-04-06-07-09-12` (on `refactor/cleanup-god-11-13-pag-06-07`, #255): `trust proxy` read only from loopback, the throttle counted in Redis when `REDIS_URL` is set, staff sign-in limited per account too (SEC-04, decision U-6); the audit filters and the property-number params bounded (SEC-06); every public route given a throttle decision, held by `route-inventory.spec.ts` (SEC-07); the deploy and rollback workflows on OpenSSH with pinned host keys, actions pinned by SHA, read-only tokens, no `id-token: write`, the deploy behind CI and the audit (SEC-09, decision U-12); config read through `envSchema` only (SEC-12); three gap rows rewritten or removed, 2026-11-28; `refactor/cleanup-god-11-13-pag-06-07` (on `refactor/cleanup-god-06-10`, #254): the owner-link answers and the reset email validate their bodies with shared schemas, the raw-bodies gap row removed, and `route-inventory.spec.ts` holding every body to a `ZodValidationPipe` (SEC-03); the owner-link routes on their own controller, same paths and roles (GOD-13), 2026-11-28; `refactor/cleanup-god-06-10` (on `refactor/cleanup-god-01-05-arch-03`, #253, with #198 merged in): the owner-link and duplicate routes on `CitizenController` and the unit and vacancy routes on `BuildingsController` call their new services (GOD-06 to GOD-10; no route, role or check changed), 2026-11-27; `fix/pag-01-owner-link-page` (on `develop@5bf5856a`): no route, guard or token change; `?offset=1e20` on the owner-link queue is a 400 `INVALID_QUERY_VALUE`, no longer a 500 (audit PAG-01), 2026-11-23; `refactor/cleanup-god-01-05-arch-03` (on `develop@5bf5856a` with #228, #230, #236, #239 and #252 merged in): the fee and occupancy writes named by their new services after GOD-01 to GOD-05 (`FeesController` takes `FeeNoticesService`, `RecurringBillingService`, `BillLifecycleService` and `WhishCheckoutService`; no route, role or check changed), 2026-11-27; `fix/cleanup-dry-07-11` (on `develop@5bf5856`): one schema-name validator (`isTenantSchemaName`, DRY-10; `tenantSchemaRef` no longer accepts any identifier), `TenantRunner` the one scope builder (DRY-09), `APP_CONFIG` in `application/common` with the default throttle and body limit (ARCH-07, DRY-08), 2026-11-27; `fix/cleanup-nav-01-08-err-04-pag-02-04` (on `develop@5bf5856a`): no new route, guard or role; `GET cases` and `GET fees/notices` take `limit` / `offset` through `queryLimit` / `queryOffset` and serve 500 and 200 rows at most (PAG-02, PAG-04), where each was unbounded; a preview block's `refusal` carries a name only where the preview already showed it (an owner, a merged file's name and رقم مرجعي on the SUPER_ADMIN's undo, as `CITIZEN_MERGED_AWAY` does), and the refusal's log message names its code alone (`refusedBy`), 2026-11-25; `fix/cleanup-dry-02-06` (on `develop@5bf5856a`): one Sentry scrubber and one `csvCell`, in shared-schemas, tested from the backend (DRY-04, DRY-05), 2026-11-24; `fix/cleanup-sec-10-dead-18-dry-01` (on `develop@5bf5856`): `RolesGuard` fails closed — a route with neither `@Roles` nor `@SelfService` is a 403 `ROUTE_ACCESS_UNDECLARED`, the 21 self-service routes marked `@SelfService(reason)` and pinned in `route-inventory.spec.ts`, the gap row removed (SEC-10), 2026-11-24; `fix/cleanup-arch-01-sec-05-sec-02` (on `chore/migration-0116`, `develop@5bf5856a`): audit SEC-02 — 2FA enrolment and removal re-authenticated (`totpReauthSchema`, `reauthenticate`, `TOTP_CODE_REQUIRED`), the confirmed factor kept until its replacement is confirmed (`totpPendingSecret`, 0116, `promotePendingTotp`, `TOTP_ENROLMENT_NOT_STARTED` / `TOTP_ENROLMENT_CHANGED`), every session ended after; SEC-05 — the 5xx log line and stack redacted, SMTP recipients masked (`maskEmail`), the dev SMS line without the number or the code; both gap rows removed, 2026-11-24; `fix/cleanup-dry-12-role-lists` (on `develop@5bf5856a`, cleanup sprint DRY-12, SEC-13): a new Low gap added — `property-card.tsx`'s «إلغاء الربط» button is gated only on a token and a card id, not a role; mitigated today by `CitizenEditor`'s own narrower gate (`CITIZEN_EDITOR_ROLES`), 2026-11-23; `fix/cleanup-xs-batch-1` (on `develop@5bf5856a`, cleanup sprint SEC-01): the single-bill receipt's WhatsApp message no longer carries the رقم مرجعي (gap row removed; the line now built by `lib/payment-receipt-message.ts`, whose payer parameter is a name, not a citizen object), 2026-11-23; `fix/sec-08-dockerignore-env` (on `develop@5bf5856a`): the `.dockerignore` gap row removed — nested `.env` files, keys and dumps kept out of the build context (audit SEC-08), 2026-11-23; `fix/sec-11-staff-writes-kind` (on `develop@5bf5856a`): the staff writes in `PrismaUserRepository` pinned to `kind = 'STAFF'` in their WHERE (`updateStaffRow`, `STAFF_NOT_FOUND`, audit SEC-11), 2026-11-23; `feat/arrears-bills-everywhere` (on `develop@90cebdc`): `GET fees/payments/mine` and the portal summary's bills carry an old debt's year, fee and رقم العقار but never the old books' reference (`citizenArrears`, pinned by `bill-arrears.integration.spec.ts`), 2026-11-21; `feat/arrears-report` (on `develop@90cebdc`): `GET arrears/report` and `GET arrears/batches/:batchId/sheet`, `ARREARS_REPORT_ROLES` (the finance reports' readers, «مشاهد فقط» included), pinned in `route-inventory.spec.ts`; sums and رقم العقار only, no citizen, 2026-11-21; `feat/arrears-write-off` (on `develop@67a1ffe`): `POST fees/payments/:id/write-off` («شطب»), `BILL_WRITE_OFF_ROLES` (the manager alone), body `writeOffBillSchema`, id through `UuidPipe`, a Tier 1 audit row, no money moved; `writeOff` on the bill's views carries the decision and the reason, never a رقم مرجعي, 2026-11-21; `feat/arrears-approval` (on `develop@c6e7462`): old debts' eleven new routes — submit, discard, list, a single line, unmatched and link for `ARREARS_PREPARE_ROLES`; review, approve, return, settings and the cutoff for `ARREARS_APPROVE_ROLES` — every id through `UuidPipe`, every body through its shared schema, a Tier 1 audit row per act with no name in it; approval is the manager's and raises bills on citizens' files; a draft is discarded or sent by its preparer or a manager only, 2026-11-21; `feat/arrears-import` (on `feat/arrears-contract`): the old-debts export and import routes, their audience, throttle and audit rows, and what the template may carry, 2026-11-21; `feat/day3ati-news-media` (follow-up, 2026-11-21): no route, guard or token change; `useStaffQuery` exposes `refusal`, the translated words of a specifically coded refusal only, never an uncoded server message, so showing the reason for a refused News read leaks no more than the error codes' own wording; `feat/day3ati-news-media` (on `feat/day3ati-news-articles@bfb9250`): four new routes, `t/:tenantSlug/news/articles/:id/media` (upload, cover, delete) and `t/:tenantSlug/news/availability`, and the page policy's optional `img-src` for Day3ati's media host, 2026-11-21; `feat/day3ati-news-articles` (on `feat/day3ati-news-categories@cef40da`): nine new routes, `t/:tenantSlug/news/articles` (list, create, read, edit, publish, archive, cancel a schedule, placement, delete), 2026-11-20; `feat/day3ati-news-categories` (on `feat/day3ati-news-client@a84d0ef`): six new routes, `t/:tenantSlug/news/{categories,publishers}` (`GET`, `POST`, `PUT :id`), 2026-11-20; `fix/citizen-otp-closed` (on `develop@e9e79ff`): the phone-code sign-in refused while no SMS provider is live (`SmsSender.isLive`, `CITIZEN_OTP_UNAVAILABLE`), `otp/verify` throttled (`APP_CONFIG.throttle.otpVerify`), `NODE_ENV` required with no default, security audit N-2, 2026-11-15; `fix/token-config-hardening` (on `develop@e9e79ff`): session tokens HS256 with issuer and audience and their two-phase rollout (`session-token.ts`), the cron secret compared in constant time (`bearerMatches`), `WHISH_*` declared behind `WHISH_PROVIDER_WIRED`, `CORS_ORIGINS` https in production and `credentials` kept for the refresh cookie (task S18), 2026-11-16; `fix/citizen-sessions` (on `develop@e9e79ff`): a citizen's sign-out ended on the server (`POST auth/citizen/logout`, `endCitizenSessions`, `signOutCitizen`) and the staff reset token in the link's fragment (`password-reset-link`, `parseResetLink`, the Supabase parsing removed), task S14, both gap rows removed, 2026-11-16; `fix/controller-sweep` (on `chore/cross-tenant-route-test@e23fc96`): the controller sweep (task S11, N-7) — `@CurrentTenant('slug')` for every `@Param('tenantSlug')`, every path id through `UuidPipe` (canonical lower case), `sameId` in the self-guards, the global `SingleQueryValuePipe`, `queryLimit` / `queryOffset` / `optionalOneOf`, `MAX_LIST_PAGE` on the paged registers, and `route-inventory.spec.ts` holding it for every controller, 2026-11-16; `chore/cross-tenant-route-test` (on `develop@e9e79ff`): `cross-tenant-routes.spec.ts`, another municipality's token refused 403 `TENANT_MISMATCH` on every mounted non-public route over HTTP, and `discoverRoutes` shared with `route-inventory.spec.ts`, 2026-11-15; `fix/citizen-settings-allowlist` (on `develop@e9e79ff`): `GET fees/settings` gives a citizen only `CITIZEN_SETTINGS_FIELDS` (task S13, N-6), 2026-11-16; `fix/landlord-agreement-roles` (on `develop@e9e79ff`): owner answers carried by a citizen save applied only for `LANDLORD_LINK_ANSWER_ROLES`, and `LandlordMatchHint`'s required `canAnswer` (task S17), the gap row removed, 2026-11-16; `fix/counter-payment-checks` (on `develop@e9e79ff`): no new route, guard or token; `POST fees/payments/:id/settle` now requires its retry key (`clientRequestId`) and `expected` in `settlePaymentSchema`, and the key is bound to the payer and the day (F18, task B11), 2026-11-15; `fix/duplicate-notice-guard` (on `develop@e9e79ff`): no route, guard or token change; `issueFeeNotice` carries `acknowledgedDuplicates`, the ids of the active notices a clerk confirmed issuing beside, 2026-11-15; `fix/charge-retry-key` (on `chore/migration-0102@72f0974`): «تكليف مالي»'s retry key (0102, task B11) — `chargeCitizenSchema.clientRequestId`, `replayCharge`, `FEE_CHARGE_REQUEST_REUSED`, the `charge:new` key scope, and the security gap row removed, 2026-11-15; `docs/security-gaps-recheck` (on `develop@e9e79ff`): the four gaps the 2026-11-14 security audit skipped re-read against the code (task S8) — the numbering sequences, the counter-entered Whish reference, the set-aside Whish checkouts, the dormant upload — and the dead «تسلسل الترقيم» setting, 2026-11-15; `fix/2fa-replay-guard` (on `chore/migration-0101@7466f6d`): the TOTP replay guard burns the code's own step (`matchStep`, security audit N-1), one step either side, wrong codes counted per account with a lockout (`APP_CONFIG.totp`, `TOTP_CODE_INVALID` / `TOTP_CODE_REUSED` / `TOTP_LOCKED`, `TOTP_LOCKED_OUT`), 2026-11-15; `chore/migration-0103` (on `chore/migration-0102@72f0974`): `0103_append_only_no_truncate`, TRUNCATE refused on the append-only and written-once tables, the scanner narrowed to the statement, the local reset tools switching the guards (`truncate-guards.mjs`), applied with `pnpm db:deploy:local` and its integration spec run on a throwaway Postgres 17, and the next free number `0104` (task S19), 2026-11-16; `fix/citizen-otp-closed` (on `develop@e9e79ff`): the phone-code sign-in refused while no SMS provider is live (`SmsSender.isLive`, `CITIZEN_OTP_UNAVAILABLE`), `otp/verify` throttled (`APP_CONFIG.throttle.otpVerify`), `NODE_ENV` required with no default, security audit N-2, 2026-11-15; `fix/token-config-hardening` (on `develop@e9e79ff`): session tokens HS256 with issuer and audience and their two-phase rollout (`session-token.ts`), the cron secret compared in constant time (`bearerMatches`), `WHISH_*` declared behind `WHISH_PROVIDER_WIRED`, `CORS_ORIGINS` https in production and `credentials` kept for the refresh cookie (task S18), 2026-11-16; `fix/citizen-sessions` (on `develop@e9e79ff`): a citizen's sign-out ended on the server (`POST auth/citizen/logout`, `endCitizenSessions`, `signOutCitizen`) and the staff reset token in the link's fragment (`password-reset-link`, `parseResetLink`, the Supabase parsing removed), task S14, both gap rows removed, 2026-11-16; `fix/controller-sweep` (on `chore/cross-tenant-route-test@e23fc96`): the controller sweep (task S11, N-7) — `@CurrentTenant('slug')` for every `@Param('tenantSlug')`, every path id through `UuidPipe` (canonical lower case), `sameId` in the self-guards, the global `SingleQueryValuePipe`, `queryLimit` / `queryOffset` / `optionalOneOf`, `MAX_LIST_PAGE` on the paged registers, and `route-inventory.spec.ts` holding it for every controller, 2026-11-16; `chore/cross-tenant-route-test` (on `develop@e9e79ff`): `cross-tenant-routes.spec.ts`, another municipality's token refused 403 `TENANT_MISMATCH` on every mounted non-public route over HTTP, and `discoverRoutes` shared with `route-inventory.spec.ts`, 2026-11-15; `fix/citizen-settings-allowlist` (on `develop@e9e79ff`): `GET fees/settings` gives a citizen only `CITIZEN_SETTINGS_FIELDS` (task S13, N-6), 2026-11-16; `fix/landlord-agreement-roles` (on `develop@e9e79ff`): owner answers carried by a citizen save applied only for `LANDLORD_LINK_ANSWER_ROLES`, and `LandlordMatchHint`'s required `canAnswer` (task S17), the gap row removed, 2026-11-16; `fix/counter-payment-checks` (on `develop@e9e79ff`): no new route, guard or token; `POST fees/payments/:id/settle` now requires its retry key (`clientRequestId`) and `expected` in `settlePaymentSchema`, and the key is bound to the payer and the day (F18, task B11), 2026-11-15; `fix/duplicate-notice-guard` (on `develop@e9e79ff`): no route, guard or token change; `issueFeeNotice` carries `acknowledgedDuplicates`, the ids of the active notices a clerk confirmed issuing beside, 2026-11-15; `fix/charge-retry-key` (on `chore/migration-0102@72f0974`): «تكليف مالي»'s retry key (0102, task B11) — `chargeCitizenSchema.clientRequestId`, `replayCharge`, `FEE_CHARGE_REQUEST_REUSED`, the `charge:new` key scope, and the security gap row removed, 2026-11-15; `docs/security-gaps-recheck` (on `develop@e9e79ff`): the four gaps the 2026-11-14 security audit skipped re-read against the code (task S8) — the numbering sequences, the counter-entered Whish reference, the set-aside Whish checkouts, the dormant upload — and the dead «تسلسل الترقيم» setting, 2026-11-15; `fix/2fa-replay-guard` (on `chore/migration-0101@7466f6d`): the TOTP replay guard burns the code's own step (`matchStep`, security audit N-1), one step either side, wrong codes counted per account with a lockout (`APP_CONFIG.totp`, `TOTP_CODE_INVALID` / `TOTP_CODE_REUSED` / `TOTP_LOCKED`, `TOTP_LOCKED_OUT`), 2026-11-15; `feat/building-types` (on `feat/unit-fee-whitelist`): the building types' routes, the offline store's building types (`referenceData`, not citizen data), 2026-11-16; `feat/unit-fee-whitelist` (on `chore/migration-0106`): the fee whitelist's routes, their audience and their audit row, 2026-11-16; `fix/review-follow-ups` (on `develop@e8bb71f`): `staff:create --reset-totp` clearing the TOTP lockout and the burned step, the portal's settings read kept out of the staff cache (`getCitizenPortalSettings`), 2026-11-20; `fix/citizen-otp-closed` (on `develop@e9e79ff`): the phone-code sign-in refused while no SMS provider is live (`SmsSender.isLive`, `CITIZEN_OTP_UNAVAILABLE`), `otp/verify` throttled (`APP_CONFIG.throttle.otpVerify`), `NODE_ENV` required with no default, security audit N-2, 2026-11-15; `fix/token-config-hardening` (on `develop@e9e79ff`): session tokens HS256 with issuer and audience and their two-phase rollout (`session-token.ts`), the cron secret compared in constant time (`bearerMatches`), `WHISH_*` declared behind `WHISH_PROVIDER_WIRED`, `CORS_ORIGINS` https in production and `credentials` kept for the refresh cookie (task S18), 2026-11-16; `fix/citizen-sessions` (on `develop@e9e79ff`): a citizen's sign-out ended on the server (`POST auth/citizen/logout`, `endCitizenSessions`, `signOutCitizen`) and the staff reset token in the link's fragment (`password-reset-link`, `parseResetLink`, the Supabase parsing removed), task S14, both gap rows removed, 2026-11-16; `fix/controller-sweep` (on `chore/cross-tenant-route-test@e23fc96`): the controller sweep (task S11, N-7) — `@CurrentTenant('slug')` for every `@Param('tenantSlug')`, every path id through `UuidPipe` (canonical lower case), `sameId` in the self-guards, the global `SingleQueryValuePipe`, `queryLimit` / `queryOffset` / `optionalOneOf`, `MAX_LIST_PAGE` on the paged registers, and `route-inventory.spec.ts` holding it for every controller, 2026-11-16; `chore/cross-tenant-route-test` (on `develop@e9e79ff`): `cross-tenant-routes.spec.ts`, another municipality's token refused 403 `TENANT_MISMATCH` on every mounted non-public route over HTTP, and `discoverRoutes` shared with `route-inventory.spec.ts`, 2026-11-15; `fix/citizen-settings-allowlist` (on `develop@e9e79ff`): `GET fees/settings` gives a citizen only `CITIZEN_SETTINGS_FIELDS` (task S13, N-6), 2026-11-16; `fix/landlord-agreement-roles` (on `develop@e9e79ff`): owner answers carried by a citizen save applied only for `LANDLORD_LINK_ANSWER_ROLES`, and `LandlordMatchHint`'s required `canAnswer` (task S17), the gap row removed, 2026-11-16; `fix/counter-payment-checks` (on `develop@e9e79ff`): no new route, guard or token; `POST fees/payments/:id/settle` now requires its retry key (`clientRequestId`) and `expected` in `settlePaymentSchema`, and the key is bound to the payer and the day (F18, task B11), 2026-11-15; `fix/duplicate-notice-guard` (on `develop@e9e79ff`): no route, guard or token change; `issueFeeNotice` carries `acknowledgedDuplicates`, the ids of the active notices a clerk confirmed issuing beside, 2026-11-15; `fix/charge-retry-key` (on `chore/migration-0102@72f0974`): «تكليف مالي»'s retry key (0102, task B11) — `chargeCitizenSchema.clientRequestId`, `replayCharge`, `FEE_CHARGE_REQUEST_REUSED`, the `charge:new` key scope, and the security gap row removed, 2026-11-15; `docs/security-gaps-recheck` (on `develop@e9e79ff`): the four gaps the 2026-11-14 security audit skipped re-read against the code (task S8) — the numbering sequences, the counter-entered Whish reference, the set-aside Whish checkouts, the dormant upload — and the dead «تسلسل الترقيم» setting, 2026-11-15; `fix/2fa-replay-guard` (on `chore/migration-0101@7466f6d`): the TOTP replay guard burns the code's own step (`matchStep`, security audit N-1), one step either side, wrong codes counted per account with a lockout (`APP_CONFIG.totp`, `TOTP_CODE_INVALID` / `TOTP_CODE_REUSED` / `TOTP_LOCKED`, `TOTP_LOCKED_OUT`), 2026-11-15; `fix/dependency-audit` (on `develop@b2c18dd`): `next` 15.5.28, `@sentry/nextjs` 10.75.3 (the `/monitoring` tunnel), overrides for `dompurify`, `multer` and `body-parser`, and zod 4.6.6 (GHSA-mrhx-c7xc-m3w5), so the audit gate is green again, 2026-10-28; `fix/fee-wizard-review` (on `feat/tiered-fees-cancel-and-wizard@aa35d4a`, uncommitted): no route, guard or token change; `useStaffQuery` gained `fresh` (no cache for the issue preview), and the fee wizard's result panel lists the unassessable citizens by name on screen only, as the preview already did, 2026-10-24; `fix/fee-wizard-review` (on `feat/tiered-fees-cancel-and-wizard@aa35d4a`): one new route, `GET t/:tenantSlug/fees/notices/:id/periods`, `BILL_CANCEL_ROLES` pinned to the cancel's; the cancel's body `cancelNoticeSchema` (`periodKeys`); `PATCH notices/:id/active` audited; a stray `targetCategory` refused; a merged-away payer refused; the payer named on a bill's receipts, 2026-10-26; `feat/tiered-fees-cancel-and-wizard` (on `feat/tiered-fees-debtor-views@61b0e04`, uncommitted): one new route, `POST t/:tenantSlug/fees/notices/:id/cancel`, `BILL_CANCEL_ROLES` pinned to the single cancel's, `ParseUUIDPipe` and `cancelBillSchema`, Tier 1 rows per bill and for the notice, 2026-10-23; `feat/tiered-fees-debtor-views` (on `feat/tiered-fees-shared-bills@a90a70a`, uncommitted): no new route; a debtor's shared bills on the portal (count, never names), the claim and Whish refusal for them, bulk settlement's debtor check, 2026-10-23; `feat/tiered-fees-shared-bills` (on `feat/tiered-fees-matrix-engine@60b00e2`, uncommitted): no new route; `paidByCitizenId` on the settle body, checked against a shared bill's debtors in the ledger, and «المستحق على عقار» counting shared bills before a براءة ذمة, 2026-10-23; `feat/tiered-fees-matrix-engine` (on `chore/migration-0098-0099@a5539a5`, uncommitted): one new route, `POST t/:tenantSlug/fees/notices/preview`, `FEE_ISSUE_ROLES` pinned to the issue's in `route-inventory.spec.ts`, body through `feeNoticePreviewSchema`, nothing written, 2026-10-23; `feat/duplex-merge` (stacked on `feat/unit-levels`): two new routes, `GET/POST t/:tenantSlug/corrections/units/:unitId/merge-upper`, `@Roles('SUPER_ADMIN')` like the rest of `CorrectionsController` (pinned in `route-inventory.spec.ts`), id through `ParseUUIDPipe`, body through `duplexMergeSchema`, audit written inside the transaction, 2026-10-17; `feat/unit-levels` (stacked on `chore/migration-0095`, on `develop@a7e62087`): no new route or role: `houseGrowth`, `levels` and `levelFactors` ride existing endpoints and are validated by the shared zod schemas (`upsertUnitSchema`, `updateUnitSchema`, `saveBuildingMatrixSchema`, the blueprint, `systemSettingsSchema`), the house-growth refusal names holders only (no phone, no ID), 2026-10-17; `fix/pr115-review` (PRs #123, #124 and #115 stacked on `develop@5e8f5c3`, each with its review fixes): `GET auth/staff/me`, the password change and its throttle, the save-path unlink rows, no new filing on an archived file; the offline queue's revised, held and refused records, 2026-10-15; and `bugs-fix` (on `develop@5e8f5c3`; the finance audit remediation: a collector books only into his own custody, one Whish reference one receipt, the Whish callback banked only as quoted, the counter rate band, the finance settings the manager's with a Tier 1 row, bill cancellation, the one-off charge audited), 2026-10-12; the review of PR #120 (a Whish reference cleaned when stored and folded in SQL, a cancelled bill named in every owed filter, the recurring-run route has no screen) against `fix/finance-audit-remediation` rebased on `chore/migration-0090-0091@8d386b5`, 2026-10-13; who raises a bill (`FEE_ISSUE_ROLES`, no collector) and who settles one (`FEE_SETTLE_ROLES`) on `fix/fees-page-ux` from `develop@5e8f5c3` (uncommitted), 2026-10-12; the merged voucher register `GET treasury/movements` on `TREASURY_READ_ROLES`, pinned in `route-inventory.spec.ts`, its `page` capped after review (and the income and transfer registers' unbounded `page` added to the gaps), on `fix/fees-page-ux` (uncommitted), 2026-10-12; the same day, the register's screen moved to «الحركات المالية» and the recording page's nav row narrowed to `TREASURY_WORK_ROLES` (uncommitted); municipal requests (`t/:tenantSlug/requests`, the citizen's `requests/mine/…`, the first upload a citizen can make, `REQUEST_*_ROLES` pinned) and the gap reference-only sign-in opens on them, on `fix/fees-page-ux` (uncommitted), 2026-10-13; the product owner's decisions of the same day (citizen sign-in by reference alone accepted on both rows, the sign-in rule, online Whish payment refused while the gateway is not live, the `WHISH_*` row's consequence) (uncommitted); and, on `fix/fees-page-ux` rebased onto `chore/migration-0092@16473f0` (2026-10-13), the review of PR #122: a request cancelled with its bill (`cancelRequestOfCancelledBill`), a card or a flat a request names never deleted (`PROPERTY_NAMED_BY_REQUEST`, `HAS_REQUESTS`), request bills stamp `issuedById`, the API's log lines without query strings, and the isolation tests; and, on `fix/pr122-review` (2026-10-15), the review's blocker and majors, `PAYMENT_DECLARATION_WHISH_ONLY` (a citizen declares a Whish Money transfer with its reference only), and the profile's bills naming their request, which «ملفّي» receives as the citizen's own.
Last verified against the code: `feat/platform-tenants-api` (on `feat/platform-operator-auth` with `feat/tenant-cache-eviction` merged in): the console's municipality writes: each one and its audit row in one registry transaction under `expectedUpdatedAt`, the typed confirmation, the cache evicted after the commit, provisioning's DDL only in the job and the CLI with errors kept as codes, the one read outside the registry, 2026-12-04; `feat/platform-operator-auth` (on `feat/platform-shared-schemas`): the platform operator's realm — `PlatformAuthGuard` and `@PlatformRoute()`, the operator token (its own secret, issuer, audience and `typ`), the TOTP secret encrypted at rest, the refresh rotation with its idle limit and cap, the `platform_refresh` cookie, `platform:create-operator`, `cross-realm-routes.spec.ts`, and the two secrets required in production, 2026-12-04; `chore/migration-registry-0002` (on `develop@0659e90f`): the platform operator's credentials in the registry (`platform_operators`, 0002) among the assets, 2026-12-04; `fix/dompurify-override-3-5` (on `develop@e503633c`): the `dompurify` override raised from `^3.4.17` to `^3.5.1` in both copies (a high SAFE_FOR_TEMPLATES bypass through a nested `<form>`, GHSA-hrxw-jjj6-2g2j, fixed in 3.5.0), so the audit gate is green again; it is reached only through `jspdf` (the PDF receipts), and nothing in `apps/frontend` calls `jsPDF.html()`, the one path that sanitises, so the advisory was never reachable from the app, 2026-12-04; `feat/day3ati-staff-roles` (on `chore/migration-0124`, `develop@c453c379`): the News routes behind `NewsEditorGuard` and the complaints routes behind the account's Day3ati role (0124), `GET staff/day3ati-roles`, the five new codes, 2026-12-02; `feat/complaints-integration` (on `develop@a0bfcec9`): the «الشكاوى» routes and their officer guard, what of a report crosses and what is kept, 2026-12-01; `chore/merge-train-2026-12-01` (on `develop@a0bfcec9`: the cleanup sprint's page passes #270–#285, #286, and the request forms #194 on `0120`–`0122`): `requests/mine/forms` is `@SelfService` (on `SELF_SERVICE`, in place of `mine/types`, which F1 removed with `GET`/`PUT requests/types`), and the request forms' staff routes take `@CurrentActor()`, refusing a non-staff token, 2026-12-01; `feat/request-forms-submit` (on `feat/request-forms-admin-api`): answers on a request on a form are citizen PII — kept out of every audit row and error, a citizen reads only their own with document numbers masked (F8), staff read them on `REQUEST_READ_ROLES`; `requests/mine/forms` is a reviewed self-service route; uploads take three text fields and four parts, 2026-11-22; `feat/request-forms-admin-api` (on `feat/request-forms-contract`): `t/:tenantSlug/request-forms`, read on `REQUEST_READ_ROLES`, written on `REQUEST_SETTINGS_ROLES`, each handler pinned, bodies through `createRequestFormSchema` / `updateRequestFormSchema` / `saveRequestFormDraftSchema`, ids through `UuidPipe`, a Tier 1 audit row with no question text, 2026-11-22; `refactor/cleanup-pag-03-cases-server-paging` (on `refactor/cleanup-page-10-case-editor`, cleanup sprint PAG-03): one new route, `GET t/:tenantSlug/cases/summary`, `EVERY_STAFF_ROLE` as `GET cases` (pinned among «مشاهد فقط»'s reads in `route-inventory.spec.ts`), counts only, no name or row; `GET cases` takes four more query values, each through a helper — `caseTypes` (`optionalListOf`, refused whole for one value the enum lacks), `zoneId` (`UuidPipe`), `buildingCode` and `search` (trimmed, bound as Prisma `contains` parameters, never interpolated) — and still serves `CASES_PAGE_MAX` rows at most, 2026-12-01; `chore/cleanup-decided-dead-13-page-03-cache-02-page-05-06` (on `refactor/cleanup-god-22-citizen-form-phase-2b`, cleanup sprint DEAD-13, PAGE-03, CACHE-02, PAGE-05, PAGE-06, the decisions U-15, U-21, U-3, U-22 and U-23 of 2026-11-24): `ACCENT_INIT_SCRIPT` is no longer among the constants put through `dangerouslySetInnerHTML` (the script is gone), 2026-11-24; `refactor/cleanup-arch-20-23-cache-03-err-07` (on `chore/cleanup-dead-06-07-14`, cleanup sprint ARCH-20, ARCH-23, CACHE-03, ERR-07): the service worker's caches named for the build's commit (ARCH-23), 2026-11-24; `chore/cleanup-dead-08-12` (on `chore/cleanup-dead-01-05-15-17`, #260): the unregistered `BackupController` and its restore deleted, `GET internal/cron/*` and `CRON_SECRET` deleted with the Vercel runtime, the unbound Supabase auth adapter (it logged a raw email) deleted, `dump-tenant.js` and `reset-2fa.ts` deleted (the Medium gap row and its Undecided question removed), «تسلسل الترقيم» retired from `PATCH fees/settings` (the Low row removed) (DEAD-08 to DEAD-12), 2026-11-29; `chore/cleanup-dead-01-05-15-17` (on `refactor/cleanup-arch-15-16-21-22-24`, #259): three authenticated routes no client called deleted — `GET fees/titles`, `GET buildings/units/:unitId/visits`, `PATCH buildings/:id` (DEAD-17; each superseded by another read or by `matrix-save`) — and no guard, token or rule changed, 2026-11-29; `refactor/cleanup-arch-15-16-21-22-24` (on `refactor/cleanup-arch-10-14-err-03`, #258): no route, guard, token or rule changed; what each event carries into its audit row is declared in one module, `application/common/events.ts` (ARCH-15); the comments on SUPER_ADMIN 2FA (`User.requiresTotp`, `challengeTotp`) and on the reset mail now say what the code does — nothing enforces 2FA by role, and an unconfigured mailer refuses (ARCH-16), 2026-11-28; `refactor/cleanup-arch-10-14-err-03` (on `refactor/cleanup-arch-04-05-06-08-09`, #257): `RolesGuard`, `TenantMiddleware`, the staff and quality controllers and the backup controller refuse with codes (`ROLE_NOT_PERMITTED`, `STAFF_ONLY_ACTION`, `TENANT_NOT_FOUND`, `INSPECTOR_PROFILE_FORBIDDEN`, `INVALID_QUERY_VALUE`, `BACKUP_*`); no rule changed (ARCH-14), 2026-11-28; `refactor/cleanup-arch-04-05-06-08-09` (on `fix/cleanup-sec-04-06-07-09-12`, #256): `readInTenantSnapshot` read only, so a write that reaches a snapshot read is refused by Postgres; the dependency rule held by `src/layer-imports.spec.ts` (ARCH-06, ARCH-09), 2026-11-28; `fix/cleanup-sec-04-06-07-09-12` (on `refactor/cleanup-god-11-13-pag-06-07`, #255): `trust proxy` read only from loopback, the throttle counted in Redis when `REDIS_URL` is set, staff sign-in limited per account too (SEC-04, decision U-6); the audit filters and the property-number params bounded (SEC-06); every public route given a throttle decision, held by `route-inventory.spec.ts` (SEC-07); the deploy and rollback workflows on OpenSSH with pinned host keys, actions pinned by SHA, read-only tokens, no `id-token: write`, the deploy behind CI and the audit (SEC-09, decision U-12); config read through `envSchema` only (SEC-12); three gap rows rewritten or removed, 2026-11-28; `refactor/cleanup-god-11-13-pag-06-07` (on `refactor/cleanup-god-06-10`, #254): the owner-link answers and the reset email validate their bodies with shared schemas, the raw-bodies gap row removed, and `route-inventory.spec.ts` holding every body to a `ZodValidationPipe` (SEC-03); the owner-link routes on their own controller, same paths and roles (GOD-13), 2026-11-28; `refactor/cleanup-god-06-10` (on `refactor/cleanup-god-01-05-arch-03`, #253, with #198 merged in): the owner-link and duplicate routes on `CitizenController` and the unit and vacancy routes on `BuildingsController` call their new services (GOD-06 to GOD-10; no route, role or check changed), 2026-11-27; `fix/pag-01-owner-link-page` (on `develop@5bf5856a`): no route, guard or token change; `?offset=1e20` on the owner-link queue is a 400 `INVALID_QUERY_VALUE`, no longer a 500 (audit PAG-01), 2026-11-23; `refactor/cleanup-god-01-05-arch-03` (on `develop@5bf5856a` with #228, #230, #236, #239 and #252 merged in): the fee and occupancy writes named by their new services after GOD-01 to GOD-05 (`FeesController` takes `FeeNoticesService`, `RecurringBillingService`, `BillLifecycleService` and `WhishCheckoutService`; no route, role or check changed), 2026-11-27; `fix/cleanup-dry-07-11` (on `develop@5bf5856`): one schema-name validator (`isTenantSchemaName`, DRY-10; `tenantSchemaRef` no longer accepts any identifier), `TenantRunner` the one scope builder (DRY-09), `APP_CONFIG` in `application/common` with the default throttle and body limit (ARCH-07, DRY-08), 2026-11-27; `fix/cleanup-nav-01-08-err-04-pag-02-04` (on `develop@5bf5856a`): no new route, guard or role; `GET cases` and `GET fees/notices` take `limit` / `offset` through `queryLimit` / `queryOffset` and serve 500 and 200 rows at most (PAG-02, PAG-04), where each was unbounded; a preview block's `refusal` carries a name only where the preview already showed it (an owner, a merged file's name and رقم مرجعي on the SUPER_ADMIN's undo, as `CITIZEN_MERGED_AWAY` does), and the refusal's log message names its code alone (`refusedBy`), 2026-11-25; `fix/cleanup-dry-02-06` (on `develop@5bf5856a`): one Sentry scrubber and one `csvCell`, in shared-schemas, tested from the backend (DRY-04, DRY-05), 2026-11-24; `fix/cleanup-sec-10-dead-18-dry-01` (on `develop@5bf5856`): `RolesGuard` fails closed — a route with neither `@Roles` nor `@SelfService` is a 403 `ROUTE_ACCESS_UNDECLARED`, the 21 self-service routes marked `@SelfService(reason)` and pinned in `route-inventory.spec.ts`, the gap row removed (SEC-10), 2026-11-24; `fix/cleanup-arch-01-sec-05-sec-02` (on `chore/migration-0116`, `develop@5bf5856a`): audit SEC-02 — 2FA enrolment and removal re-authenticated (`totpReauthSchema`, `reauthenticate`, `TOTP_CODE_REQUIRED`), the confirmed factor kept until its replacement is confirmed (`totpPendingSecret`, 0116, `promotePendingTotp`, `TOTP_ENROLMENT_NOT_STARTED` / `TOTP_ENROLMENT_CHANGED`), every session ended after; SEC-05 — the 5xx log line and stack redacted, SMTP recipients masked (`maskEmail`), the dev SMS line without the number or the code; both gap rows removed, 2026-11-24; `fix/cleanup-dry-12-role-lists` (on `develop@5bf5856a`, cleanup sprint DRY-12, SEC-13): a new Low gap added — `property-card.tsx`'s «إلغاء الربط» button is gated only on a token and a card id, not a role; mitigated today by `CitizenEditor`'s own narrower gate (`CITIZEN_EDITOR_ROLES`), 2026-11-23; `fix/cleanup-xs-batch-1` (on `develop@5bf5856a`, cleanup sprint SEC-01): the single-bill receipt's WhatsApp message no longer carries the رقم مرجعي (gap row removed; the line now built by `lib/payment-receipt-message.ts`, whose payer parameter is a name, not a citizen object), 2026-11-23; `fix/sec-08-dockerignore-env` (on `develop@5bf5856a`): the `.dockerignore` gap row removed — nested `.env` files, keys and dumps kept out of the build context (audit SEC-08), 2026-11-23; `fix/sec-11-staff-writes-kind` (on `develop@5bf5856a`): the staff writes in `PrismaUserRepository` pinned to `kind = 'STAFF'` in their WHERE (`updateStaffRow`, `STAFF_NOT_FOUND`, audit SEC-11), 2026-11-23; `feat/arrears-bills-everywhere` (on `develop@90cebdc`): `GET fees/payments/mine` and the portal summary's bills carry an old debt's year, fee and رقم العقار but never the old books' reference (`citizenArrears`, pinned by `bill-arrears.integration.spec.ts`), 2026-11-21; `feat/arrears-report` (on `develop@90cebdc`): `GET arrears/report` and `GET arrears/batches/:batchId/sheet`, `ARREARS_REPORT_ROLES` (the finance reports' readers, «مشاهد فقط» included), pinned in `route-inventory.spec.ts`; sums and رقم العقار only, no citizen, 2026-11-21; `feat/arrears-write-off` (on `develop@67a1ffe`): `POST fees/payments/:id/write-off` («شطب»), `BILL_WRITE_OFF_ROLES` (the manager alone), body `writeOffBillSchema`, id through `UuidPipe`, a Tier 1 audit row, no money moved; `writeOff` on the bill's views carries the decision and the reason, never a رقم مرجعي, 2026-11-21; `feat/arrears-approval` (on `develop@c6e7462`): old debts' eleven new routes — submit, discard, list, a single line, unmatched and link for `ARREARS_PREPARE_ROLES`; review, approve, return, settings and the cutoff for `ARREARS_APPROVE_ROLES` — every id through `UuidPipe`, every body through its shared schema, a Tier 1 audit row per act with no name in it; approval is the manager's and raises bills on citizens' files; a draft is discarded or sent by its preparer or a manager only, 2026-11-21; `feat/arrears-import` (on `feat/arrears-contract`): the old-debts export and import routes, their audience, throttle and audit rows, and what the template may carry, 2026-11-21; `feat/day3ati-news-media` (follow-up, 2026-11-21): no route, guard or token change; `useStaffQuery` exposes `refusal`, the translated words of a specifically coded refusal only, never an uncoded server message, so showing the reason for a refused News read leaks no more than the error codes' own wording; `feat/day3ati-news-media` (on `feat/day3ati-news-articles@bfb9250`): four new routes, `t/:tenantSlug/news/articles/:id/media` (upload, cover, delete) and `t/:tenantSlug/news/availability`, and the page policy's optional `img-src` for Day3ati's media host, 2026-11-21; `feat/day3ati-news-articles` (on `feat/day3ati-news-categories@cef40da`): nine new routes, `t/:tenantSlug/news/articles` (list, create, read, edit, publish, archive, cancel a schedule, placement, delete), 2026-11-20; `feat/day3ati-news-categories` (on `feat/day3ati-news-client@a84d0ef`): six new routes, `t/:tenantSlug/news/{categories,publishers}` (`GET`, `POST`, `PUT :id`), 2026-11-20; `fix/citizen-otp-closed` (on `develop@e9e79ff`): the phone-code sign-in refused while no SMS provider is live (`SmsSender.isLive`, `CITIZEN_OTP_UNAVAILABLE`), `otp/verify` throttled (`APP_CONFIG.throttle.otpVerify`), `NODE_ENV` required with no default, security audit N-2, 2026-11-15; `fix/token-config-hardening` (on `develop@e9e79ff`): session tokens HS256 with issuer and audience and their two-phase rollout (`session-token.ts`), the cron secret compared in constant time (`bearerMatches`), `WHISH_*` declared behind `WHISH_PROVIDER_WIRED`, `CORS_ORIGINS` https in production and `credentials` kept for the refresh cookie (task S18), 2026-11-16; `fix/citizen-sessions` (on `develop@e9e79ff`): a citizen's sign-out ended on the server (`POST auth/citizen/logout`, `endCitizenSessions`, `signOutCitizen`) and the staff reset token in the link's fragment (`password-reset-link`, `parseResetLink`, the Supabase parsing removed), task S14, both gap rows removed, 2026-11-16; `fix/controller-sweep` (on `chore/cross-tenant-route-test@e23fc96`): the controller sweep (task S11, N-7) — `@CurrentTenant('slug')` for every `@Param('tenantSlug')`, every path id through `UuidPipe` (canonical lower case), `sameId` in the self-guards, the global `SingleQueryValuePipe`, `queryLimit` / `queryOffset` / `optionalOneOf`, `MAX_LIST_PAGE` on the paged registers, and `route-inventory.spec.ts` holding it for every controller, 2026-11-16; `chore/cross-tenant-route-test` (on `develop@e9e79ff`): `cross-tenant-routes.spec.ts`, another municipality's token refused 403 `TENANT_MISMATCH` on every mounted non-public route over HTTP, and `discoverRoutes` shared with `route-inventory.spec.ts`, 2026-11-15; `fix/citizen-settings-allowlist` (on `develop@e9e79ff`): `GET fees/settings` gives a citizen only `CITIZEN_SETTINGS_FIELDS` (task S13, N-6), 2026-11-16; `fix/landlord-agreement-roles` (on `develop@e9e79ff`): owner answers carried by a citizen save applied only for `LANDLORD_LINK_ANSWER_ROLES`, and `LandlordMatchHint`'s required `canAnswer` (task S17), the gap row removed, 2026-11-16; `fix/counter-payment-checks` (on `develop@e9e79ff`): no new route, guard or token; `POST fees/payments/:id/settle` now requires its retry key (`clientRequestId`) and `expected` in `settlePaymentSchema`, and the key is bound to the payer and the day (F18, task B11), 2026-11-15; `fix/duplicate-notice-guard` (on `develop@e9e79ff`): no route, guard or token change; `issueFeeNotice` carries `acknowledgedDuplicates`, the ids of the active notices a clerk confirmed issuing beside, 2026-11-15; `fix/charge-retry-key` (on `chore/migration-0102@72f0974`): «تكليف مالي»'s retry key (0102, task B11) — `chargeCitizenSchema.clientRequestId`, `replayCharge`, `FEE_CHARGE_REQUEST_REUSED`, the `charge:new` key scope, and the security gap row removed, 2026-11-15; `docs/security-gaps-recheck` (on `develop@e9e79ff`): the four gaps the 2026-11-14 security audit skipped re-read against the code (task S8) — the numbering sequences, the counter-entered Whish reference, the set-aside Whish checkouts, the dormant upload — and the dead «تسلسل الترقيم» setting, 2026-11-15; `fix/2fa-replay-guard` (on `chore/migration-0101@7466f6d`): the TOTP replay guard burns the code's own step (`matchStep`, security audit N-1), one step either side, wrong codes counted per account with a lockout (`APP_CONFIG.totp`, `TOTP_CODE_INVALID` / `TOTP_CODE_REUSED` / `TOTP_LOCKED`, `TOTP_LOCKED_OUT`), 2026-11-15; `chore/migration-0103` (on `chore/migration-0102@72f0974`): `0103_append_only_no_truncate`, TRUNCATE refused on the append-only and written-once tables, the scanner narrowed to the statement, the local reset tools switching the guards (`truncate-guards.mjs`), applied with `pnpm db:deploy:local` and its integration spec run on a throwaway Postgres 17, and the next free number `0104` (task S19), 2026-11-16; `fix/citizen-otp-closed` (on `develop@e9e79ff`): the phone-code sign-in refused while no SMS provider is live (`SmsSender.isLive`, `CITIZEN_OTP_UNAVAILABLE`), `otp/verify` throttled (`APP_CONFIG.throttle.otpVerify`), `NODE_ENV` required with no default, security audit N-2, 2026-11-15; `fix/token-config-hardening` (on `develop@e9e79ff`): session tokens HS256 with issuer and audience and their two-phase rollout (`session-token.ts`), the cron secret compared in constant time (`bearerMatches`), `WHISH_*` declared behind `WHISH_PROVIDER_WIRED`, `CORS_ORIGINS` https in production and `credentials` kept for the refresh cookie (task S18), 2026-11-16; `fix/citizen-sessions` (on `develop@e9e79ff`): a citizen's sign-out ended on the server (`POST auth/citizen/logout`, `endCitizenSessions`, `signOutCitizen`) and the staff reset token in the link's fragment (`password-reset-link`, `parseResetLink`, the Supabase parsing removed), task S14, both gap rows removed, 2026-11-16; `fix/controller-sweep` (on `chore/cross-tenant-route-test@e23fc96`): the controller sweep (task S11, N-7) — `@CurrentTenant('slug')` for every `@Param('tenantSlug')`, every path id through `UuidPipe` (canonical lower case), `sameId` in the self-guards, the global `SingleQueryValuePipe`, `queryLimit` / `queryOffset` / `optionalOneOf`, `MAX_LIST_PAGE` on the paged registers, and `route-inventory.spec.ts` holding it for every controller, 2026-11-16; `chore/cross-tenant-route-test` (on `develop@e9e79ff`): `cross-tenant-routes.spec.ts`, another municipality's token refused 403 `TENANT_MISMATCH` on every mounted non-public route over HTTP, and `discoverRoutes` shared with `route-inventory.spec.ts`, 2026-11-15; `fix/citizen-settings-allowlist` (on `develop@e9e79ff`): `GET fees/settings` gives a citizen only `CITIZEN_SETTINGS_FIELDS` (task S13, N-6), 2026-11-16; `fix/landlord-agreement-roles` (on `develop@e9e79ff`): owner answers carried by a citizen save applied only for `LANDLORD_LINK_ANSWER_ROLES`, and `LandlordMatchHint`'s required `canAnswer` (task S17), the gap row removed, 2026-11-16; `fix/counter-payment-checks` (on `develop@e9e79ff`): no new route, guard or token; `POST fees/payments/:id/settle` now requires its retry key (`clientRequestId`) and `expected` in `settlePaymentSchema`, and the key is bound to the payer and the day (F18, task B11), 2026-11-15; `fix/duplicate-notice-guard` (on `develop@e9e79ff`): no route, guard or token change; `issueFeeNotice` carries `acknowledgedDuplicates`, the ids of the active notices a clerk confirmed issuing beside, 2026-11-15; `fix/charge-retry-key` (on `chore/migration-0102@72f0974`): «تكليف مالي»'s retry key (0102, task B11) — `chargeCitizenSchema.clientRequestId`, `replayCharge`, `FEE_CHARGE_REQUEST_REUSED`, the `charge:new` key scope, and the security gap row removed, 2026-11-15; `docs/security-gaps-recheck` (on `develop@e9e79ff`): the four gaps the 2026-11-14 security audit skipped re-read against the code (task S8) — the numbering sequences, the counter-entered Whish reference, the set-aside Whish checkouts, the dormant upload — and the dead «تسلسل الترقيم» setting, 2026-11-15; `fix/2fa-replay-guard` (on `chore/migration-0101@7466f6d`): the TOTP replay guard burns the code's own step (`matchStep`, security audit N-1), one step either side, wrong codes counted per account with a lockout (`APP_CONFIG.totp`, `TOTP_CODE_INVALID` / `TOTP_CODE_REUSED` / `TOTP_LOCKED`, `TOTP_LOCKED_OUT`), 2026-11-15; `feat/building-types` (on `feat/unit-fee-whitelist`): the building types' routes, the offline store's building types (`referenceData`, not citizen data), 2026-11-16; `feat/unit-fee-whitelist` (on `chore/migration-0106`): the fee whitelist's routes, their audience and their audit row, 2026-11-16; `fix/review-follow-ups` (on `develop@e8bb71f`): `staff:create --reset-totp` clearing the TOTP lockout and the burned step, the portal's settings read kept out of the staff cache (`getCitizenPortalSettings`), 2026-11-20; `fix/citizen-otp-closed` (on `develop@e9e79ff`): the phone-code sign-in refused while no SMS provider is live (`SmsSender.isLive`, `CITIZEN_OTP_UNAVAILABLE`), `otp/verify` throttled (`APP_CONFIG.throttle.otpVerify`), `NODE_ENV` required with no default, security audit N-2, 2026-11-15; `fix/token-config-hardening` (on `develop@e9e79ff`): session tokens HS256 with issuer and audience and their two-phase rollout (`session-token.ts`), the cron secret compared in constant time (`bearerMatches`), `WHISH_*` declared behind `WHISH_PROVIDER_WIRED`, `CORS_ORIGINS` https in production and `credentials` kept for the refresh cookie (task S18), 2026-11-16; `fix/citizen-sessions` (on `develop@e9e79ff`): a citizen's sign-out ended on the server (`POST auth/citizen/logout`, `endCitizenSessions`, `signOutCitizen`) and the staff reset token in the link's fragment (`password-reset-link`, `parseResetLink`, the Supabase parsing removed), task S14, both gap rows removed, 2026-11-16; `fix/controller-sweep` (on `chore/cross-tenant-route-test@e23fc96`): the controller sweep (task S11, N-7) — `@CurrentTenant('slug')` for every `@Param('tenantSlug')`, every path id through `UuidPipe` (canonical lower case), `sameId` in the self-guards, the global `SingleQueryValuePipe`, `queryLimit` / `queryOffset` / `optionalOneOf`, `MAX_LIST_PAGE` on the paged registers, and `route-inventory.spec.ts` holding it for every controller, 2026-11-16; `chore/cross-tenant-route-test` (on `develop@e9e79ff`): `cross-tenant-routes.spec.ts`, another municipality's token refused 403 `TENANT_MISMATCH` on every mounted non-public route over HTTP, and `discoverRoutes` shared with `route-inventory.spec.ts`, 2026-11-15; `fix/citizen-settings-allowlist` (on `develop@e9e79ff`): `GET fees/settings` gives a citizen only `CITIZEN_SETTINGS_FIELDS` (task S13, N-6), 2026-11-16; `fix/landlord-agreement-roles` (on `develop@e9e79ff`): owner answers carried by a citizen save applied only for `LANDLORD_LINK_ANSWER_ROLES`, and `LandlordMatchHint`'s required `canAnswer` (task S17), the gap row removed, 2026-11-16; `fix/counter-payment-checks` (on `develop@e9e79ff`): no new route, guard or token; `POST fees/payments/:id/settle` now requires its retry key (`clientRequestId`) and `expected` in `settlePaymentSchema`, and the key is bound to the payer and the day (F18, task B11), 2026-11-15; `fix/duplicate-notice-guard` (on `develop@e9e79ff`): no route, guard or token change; `issueFeeNotice` carries `acknowledgedDuplicates`, the ids of the active notices a clerk confirmed issuing beside, 2026-11-15; `fix/charge-retry-key` (on `chore/migration-0102@72f0974`): «تكليف مالي»'s retry key (0102, task B11) — `chargeCitizenSchema.clientRequestId`, `replayCharge`, `FEE_CHARGE_REQUEST_REUSED`, the `charge:new` key scope, and the security gap row removed, 2026-11-15; `docs/security-gaps-recheck` (on `develop@e9e79ff`): the four gaps the 2026-11-14 security audit skipped re-read against the code (task S8) — the numbering sequences, the counter-entered Whish reference, the set-aside Whish checkouts, the dormant upload — and the dead «تسلسل الترقيم» setting, 2026-11-15; `fix/2fa-replay-guard` (on `chore/migration-0101@7466f6d`): the TOTP replay guard burns the code's own step (`matchStep`, security audit N-1), one step either side, wrong codes counted per account with a lockout (`APP_CONFIG.totp`, `TOTP_CODE_INVALID` / `TOTP_CODE_REUSED` / `TOTP_LOCKED`, `TOTP_LOCKED_OUT`), 2026-11-15; `fix/dependency-audit` (on `develop@b2c18dd`): `next` 15.5.28, `@sentry/nextjs` 10.75.3 (the `/monitoring` tunnel), overrides for `dompurify`, `multer` and `body-parser`, and zod 4.6.6 (GHSA-mrhx-c7xc-m3w5), so the audit gate is green again, 2026-10-28; `fix/fee-wizard-review` (on `feat/tiered-fees-cancel-and-wizard@aa35d4a`, uncommitted): no route, guard or token change; `useStaffQuery` gained `fresh` (no cache for the issue preview), and the fee wizard's result panel lists the unassessable citizens by name on screen only, as the preview already did, 2026-10-24; `fix/fee-wizard-review` (on `feat/tiered-fees-cancel-and-wizard@aa35d4a`): one new route, `GET t/:tenantSlug/fees/notices/:id/periods`, `BILL_CANCEL_ROLES` pinned to the cancel's; the cancel's body `cancelNoticeSchema` (`periodKeys`); `PATCH notices/:id/active` audited; a stray `targetCategory` refused; a merged-away payer refused; the payer named on a bill's receipts, 2026-10-26; `feat/tiered-fees-cancel-and-wizard` (on `feat/tiered-fees-debtor-views@61b0e04`, uncommitted): one new route, `POST t/:tenantSlug/fees/notices/:id/cancel`, `BILL_CANCEL_ROLES` pinned to the single cancel's, `ParseUUIDPipe` and `cancelBillSchema`, Tier 1 rows per bill and for the notice, 2026-10-23; `feat/tiered-fees-debtor-views` (on `feat/tiered-fees-shared-bills@a90a70a`, uncommitted): no new route; a debtor's shared bills on the portal (count, never names), the claim and Whish refusal for them, bulk settlement's debtor check, 2026-10-23; `feat/tiered-fees-shared-bills` (on `feat/tiered-fees-matrix-engine@60b00e2`, uncommitted): no new route; `paidByCitizenId` on the settle body, checked against a shared bill's debtors in the ledger, and «المستحق على عقار» counting shared bills before a براءة ذمة, 2026-10-23; `feat/tiered-fees-matrix-engine` (on `chore/migration-0098-0099@a5539a5`, uncommitted): one new route, `POST t/:tenantSlug/fees/notices/preview`, `FEE_ISSUE_ROLES` pinned to the issue's in `route-inventory.spec.ts`, body through `feeNoticePreviewSchema`, nothing written, 2026-10-23; `feat/duplex-merge` (stacked on `feat/unit-levels`): two new routes, `GET/POST t/:tenantSlug/corrections/units/:unitId/merge-upper`, `@Roles('SUPER_ADMIN')` like the rest of `CorrectionsController` (pinned in `route-inventory.spec.ts`), id through `ParseUUIDPipe`, body through `duplexMergeSchema`, audit written inside the transaction, 2026-10-17; `feat/unit-levels` (stacked on `chore/migration-0095`, on `develop@a7e62087`): no new route or role: `houseGrowth`, `levels` and `levelFactors` ride existing endpoints and are validated by the shared zod schemas (`upsertUnitSchema`, `updateUnitSchema`, `saveBuildingMatrixSchema`, the blueprint, `systemSettingsSchema`), the house-growth refusal names holders only (no phone, no ID), 2026-10-17; `fix/pr115-review` (PRs #123, #124 and #115 stacked on `develop@5e8f5c3`, each with its review fixes): `GET auth/staff/me`, the password change and its throttle, the save-path unlink rows, no new filing on an archived file; the offline queue's revised, held and refused records, 2026-10-15; and `bugs-fix` (on `develop@5e8f5c3`; the finance audit remediation: a collector books only into his own custody, one Whish reference one receipt, the Whish callback banked only as quoted, the counter rate band, the finance settings the manager's with a Tier 1 row, bill cancellation, the one-off charge audited), 2026-10-12; the review of PR #120 (a Whish reference cleaned when stored and folded in SQL, a cancelled bill named in every owed filter, the recurring-run route has no screen) against `fix/finance-audit-remediation` rebased on `chore/migration-0090-0091@8d386b5`, 2026-10-13; who raises a bill (`FEE_ISSUE_ROLES`, no collector) and who settles one (`FEE_SETTLE_ROLES`) on `fix/fees-page-ux` from `develop@5e8f5c3` (uncommitted), 2026-10-12; the merged voucher register `GET treasury/movements` on `TREASURY_READ_ROLES`, pinned in `route-inventory.spec.ts`, its `page` capped after review (and the income and transfer registers' unbounded `page` added to the gaps), on `fix/fees-page-ux` (uncommitted), 2026-10-12; the same day, the register's screen moved to «الحركات المالية» and the recording page's nav row narrowed to `TREASURY_WORK_ROLES` (uncommitted); municipal requests (`t/:tenantSlug/requests`, the citizen's `requests/mine/…`, the first upload a citizen can make, `REQUEST_*_ROLES` pinned) and the gap reference-only sign-in opens on them, on `fix/fees-page-ux` (uncommitted), 2026-10-13; the product owner's decisions of the same day (citizen sign-in by reference alone accepted on both rows, the sign-in rule, online Whish payment refused while the gateway is not live, the `WHISH_*` row's consequence) (uncommitted); and, on `fix/fees-page-ux` rebased onto `chore/migration-0092@16473f0` (2026-10-13), the review of PR #122: a request cancelled with its bill (`cancelRequestOfCancelledBill`), a card or a flat a request names never deleted (`PROPERTY_NAMED_BY_REQUEST`, `HAS_REQUESTS`), request bills stamp `issuedById`, the API's log lines without query strings, and the isolation tests; and, on `fix/pr122-review` (2026-10-15), the review's blocker and majors, `PAYMENT_DECLARATION_WHISH_ONLY` (a citizen declares a Whish Money transfer with its reference only), and the profile's bills naming their request, which «ملفّي» receives as the citizen's own.

Binding for every change that touches authentication, roles, tokens, validation, uploads, logging,
headers, client storage or secrets. The rules below are correct practice. Where the code differs today,
the difference is a row in [Known gaps](#known-gaps), not a precedent. Backend structure and conventions:
[apps/backend/CLAUDE.md](../apps/backend/CLAUDE.md). Frontend structure: [apps/frontend/CLAUDE.md](../apps/frontend/CLAUDE.md).

Moving data between environments is not covered here. Citizen data never leaves staging or production;
the rules are in [docs/database.md](database.md#moving-data-between-environments).

## Threat model

**Assets.**
- Citizen rows in the tenant schemas: national and identity document numbers, civil record number,
  phone, mother's name, home location, `residentStatus` (residency and refugee status), nationality,
  marital status, household composition.
- Scanned identity documents in the private S3 bucket (`S3_DOCUMENTS_BUCKET`).
- The رقم مرجعي (`users.referenceNumber`). It is a **login credential**, stored in plaintext.
- Staff `passwordHash` (bcrypt) and `totpSecret` (plaintext); `JWT_SECRET`.
- The platform operator's `passwordHash` and `totpSecret` in the registry (`public.platform_operators`,
  registry migration 0002), one account that reaches every municipality. No row exists until
  `platform:create-operator` makes one, and the TOTP secret is stored encrypted (AES-256-GCM under
  `PLATFORM_TOTP_KEY`, [platform-admin-plan.md](platform-admin-plan.md) §4.4), so a copy of the registry alone
  does not hold the factor. The registry is in the
  production backup, and `claude_ro` cannot read it.
- Database dumps and the age key that decrypts them; the integrity of `audit_log_entries`.

**Actors.**
- An anonymous caller: guessing references, abusing OTP and SMS, enumerating public endpoints.
- A citizen with a valid token: reading or changing another citizen's records through the `mine` routes.
- A staff member of municipality A: reaching municipality B, or acting above their role.
- A script injected into the portal: reading tokens from Web Storage.
- Whoever next uses a shared or stolen municipal device: Web Storage, the offline queue, drafts.
- A CI or supply-chain attacker: the SSH deploy key (a repository secret until it is moved into the
  environments; Known gaps), a workflow's token, an action that is not pinned.
- An operator or agent mistake: the wrong target, `NODE_ENV` unset, a dump left on a laptop.

**Trust boundaries.**
- Browser → portal (Next.js on Vercel) and browser → API (nginx → Node under pm2 on Lightsail).
- nginx → Node: `trust proxy` is `loopback` (`APP_CONFIG.http.trustProxy`), so `request.ip` is the
  client nginx forwarded, and a forwarded address is believed only from this machine. **Unverified:** that
  nginx sends `X-Forwarded-For` (Known gaps).
- API → Postgres: one role per environment spans every tenant schema, so isolation is enforced by the
  application (connection-per-schema), not by database grants.
- CI → the box over SSH. Every job that reaches it (the migration tunnel, the deploy, the rollback) runs
  OpenSSH against the pinned host keys in `SSH_KNOWN_HOSTS`, never learning one on the fly.
- App → Sentry (scrubbed before sending), app → S3 (presigned reads), Whish → app (HMAC callback).

## Rules

### Authentication and authorisation

- `JwtAuthGuard` MUST stay global. A route opts out only with `@Public()`, and every public route MUST
  either carry its own credential check (an HMAC as in `WhishGatewayService.parseCallback`, a bearer
  secret compared in constant time as in `MetricsController`, a signed token) or be deliberately
  anonymous with a comment saying why. Its throttle rule is under
  [Transport, headers and rate limits](#transport-headers-and-rate-limits).
- Every route under `t/:tenantSlug` MUST declare the feature it belongs to (`@Feature` or `@CoreFeature`,
  [platform-admin-plan.md](platform-admin-plan.md) §5.2). Nothing enforces it yet: `FeatureGuard`, which will answer a
  disabled feature's route as a route that does not exist and fail an undeclared one closed, comes in a later change,
  and `route-inventory.spec.ts` holds the declarations so that change finds none missing.
- Deny by default. Every non-public handler MUST declare who may call it with `@Roles(...)`, or, for
  the caller acting on their own record, `@SelfService('<reason>')`. `RolesGuard` refuses a route that
  declares neither (403, SEC-10). A `@SelfService` route admits any authenticated token, staff or
  citizen, so it MUST check `user.kind` itself and scope every query by `user.sub`, and it is added to
  the reviewed `SELF_SERVICE` list in `route-inventory.spec.ts`.
- A handler's `@Roles` replaces the class's (`getAllAndOverride`). Read the method decorators before
  assuming the class-level role applies.
- `JwtAuthGuard` MUST NOT be given work that can refuse a request for a reason unrelated to
  authentication. It stamps `users.lastSeenAt` (`StaffPresenceService`, `0070`) only after every
  check has passed, without awaiting it, and that call swallows its own errors by contract: a failed
  presence write must never become a 401 or a 500 on an officer's save, nor a delay on it. Anything
  added there follows the same rule, or it does not belong in a guard. A request carrying
  `x-background-request` (`BACKGROUND_REQUEST_HEADER`, sent by the portal's own polls) is not stamped:
  a screen left open is not a person at work. Staff presence is readable only through `/staff` and
  `GET staff/presence`, both `@Roles('SUPER_ADMIN')` — when it is surfaced anywhere else, that is a
  new decision, because who was at their desk and when is surveillance of staff and not a
  general-purpose field.
- «مشاهد فقط» (`VIEWER`) is the municipality head's account (decision of 2026-10-05): it reads the
  dashboard, the reports and the register with its citizens' data, and changes nothing. Role sets live
  in `@mechanization/shared-schemas`: `role-sets.ts`, except the treasury's (`TREASURY_READ_ROLES`,
  `TREASURY_WORK_ROLES`, `TREASURY_ADMIN_ROLES`, `TREASURY_REVIEW_ROLES`, in `treasury.schema.ts`) and
  `FINANCE_OVERRIDE_ROLES` (`cash-policy.ts`), which `role-sets.ts` points to; an audit of who may
  write or review money reads all three. VIEWER is in none that writes.
  It MUST NOT be given a رقم مرجعي: `ViewerCredentialMaskInterceptor` (an `APP_INTERCEPTOR`) masks, in
  every response to that role, the value of each key known to carry one (`referenceNumber`,
  `citizenReferenceNumber`, `citizenReference`, `landlordReferenceNumber`) and, by the reference's own
  pattern, any reference inside any other string (`ReferenceNumber.maskWithin`), so a key nobody listed
  cannot leak it. Nor can a search confirm one: for VIEWER the register, the review queue and the
  payments list search a citizen's text with the رقم مرجعي taken out (`citizenSearchText`,
  `application/common/citizen-search.ts`), so typing a guessed reference finds nobody, while a name or
  a phone still does. A session that cannot write the register never sends a device's offline queue and is
  offered no control that sends, changes or discards it (a refused building's «إعادة المحاولة» and
  «حذف» included), and a write page reached by its address sends
  it back. It does not export the
  register (`REGISTER_EXPORT_ROLES`), open identity-document scans (`WORKING_STAFF_ROLES` on the
  documents routes), or read the audit log (`AuditController`, `AUDIT_READ_ROLES`); it does read a
  record's own «سجل التعديلات» (`GET citizens/:id/history`, `GET buildings/:id/history`), which shows
  changes and never who viewed what. `route-inventory.spec.ts` pins all of this over every
  controller on disk: every non-public route has `@Roles` or a reviewed `@SelfService`, none has both, no
  write and no side-effecting GET (`SIDE_EFFECT_GETS`) admits VIEWER, and no route deletes a citizen.
- «قائمة الإعفاء من الرسوم» (`t/:tenantSlug/fee-exemptions`, 0104): every read names the people on the units,
  so it is `FEE_EXEMPTION_READ_ROLES` — the manager, the administrative officer, the accountant, the auditor —
  never «مشاهد فقط», a collector, a field inspector or the portal. The list's name search goes through
  `citizenSearchText` like the register's; its query is `feeExemptionListQuerySchema` (page capped), every id
  `ParseUUIDPipe`. Granting and lifting (`PUT buildings/units/:unitId/fee-exemption`) are
  `FEE_EXEMPTION_GRANT_ROLES`, the manager. The exemption's note is free text about a place and its people:
  it is in no audit row (decision of 2026-11-16), no log and no Sentry event; the audit row carries the
  decision number, the last day and a lift's reason, and the people on the unit by id only. Building types
  (`t/:tenantSlug/building-types`, 0106) are read by every staff role and written by the manager
  (`BUILDING_TYPE_ADMIN_ROLES`); they hold no citizen data. All are pinned in `route-inventory.spec.ts`.
- Old debts, «متأخرات سنوات سابقة» (`t/:tenantSlug/arrears`, 0108, docs/old-debts-plan.md): `POST
  batches/export` and `POST batches/:batchId/import` are `ARREARS_PREPARE_ROLES` — the manager and the
  accountant — never «مشاهد فقط», a collector, an inspector or the portal; a DRAFT batch and its lines are
  seen by no citizen. The export moves citizen names off the system into a file, so it carries only names,
  رقم العقار and unit codes: never a رقم مرجعي, phone, ID number, residency status or citizen id (each row
  is known by a `rowKey` that means something only inside its batch), the integration spec checks the rows'
  keys and that no reference or phone reaches them, and every export leaves a Tier 1
  `ARREARS_TEMPLATE_EXPORTED` row with the batch and the count, no names. An import's Tier 1
  `ARREARS_LINES_IMPORTED` row carries counts and sums only. Bodies through `exportArrearsTemplateSchema` and
  `importArrearsSchema` (unknown columns refused, at most `ARREARS_IMPORT_MAX_ROWS` rows), the batch id
  through `UuidPipe`; both routes are throttled per session (`APP_CONFIG.throttle.arrearsBulk`, 20 a minute,
  keyed by the hashed `Authorization` header). Rows are never matched to a citizen by name: an unknown row
  waits for a clerk in «للمطابقة». The report (`GET report`) and a batch's sheet (`GET batches/:batchId/sheet`) are
  `ARREARS_REPORT_ROLES`, the same readers as the other finance reports, «مشاهد فقط» included, because neither names a person:
  the report is sums, the sheet is sums and the lines a batch dropped by رقم العقار. The sheet is built from the review's totals and
  never its `flagged` lines, which carry names, and `arrears-report.integration.spec.ts` checks that no citizen's name reaches it.
- «الأخبار» (`t/:tenantSlug/news/categories` and `…/publishers`: `GET`, `POST`, `PUT :id`; `NewsController`) is
  `NEWS_EDITOR_ROLES` (every working role, never «مشاهد فقط») and, on every route but `GET news/availability`,
  `NewsEditorGuard`, which reads the account's row on each request: its Day3ati role writes News (`isNewsEditor`,
  `news.write` among `users.day3atiPermissions`, 0124), so a role an administrator changes takes effect at once
  (`NEWS_NOT_AN_EDITOR`, 403, otherwise; pinned in `route-inventory.spec.ts`). Nothing is stored here: each call is made on Day3ati **as the signed-in user** (their own staff
  token, their municipality's village, never a village, tenant or user id taken from the client), so Day3ati
  checks its own role on top of ours. Ids go through `UuidPipe`, bodies through `createNewsCategorySchema` and
  its three siblings, `?lang=` through `optionalOneOf`. Day3ati's answers are read into our own views
  (`news-views.ts`), so a field it adds never reaches the browser, and what its refusals say is passed on only
  as one of eight `NEWS_*` codes plus the per-field messages of a refused form (cut to 20 of 300 characters).
  No citizen data crosses: the lists are municipal content. Each accepted change leaves a `news.changed`
  audit row (ids and switches, never a name). Its own two limits: the staff token and the client secret live in
  memory in the API only, and a user Day3ati has no account for is refused `NEWS_NOT_A_MEMBER`, never
  provisioned by a News call.
- News articles (`t/:tenantSlug/news/articles`, `NewsArticlesController`: `GET`, `POST`, `GET :id`, `PUT :id`,
  `POST :id/publish`, `POST :id/archive`, `POST :id/draft`, `PUT :id/placement`, `DELETE :id`) are `NEWS_EDITOR_ROLES`
  only, made on Day3ati as the signed-in user exactly as the categories are, so Day3ati checks its own role
  (`news.publish` among them) on top of ours. Ids go through `UuidPipe`; bodies through `saveNewsArticleSchema`,
  `publishNewsArticleSchema` and `newsPlacementSchema` (an instant must be an ISO date-time with a zone); `?status=`
  through `optionalOneOf`, `?limit=` through `queryLimit` (50 at most), `?cursor=` bounded and refused when it holds
  a control character. An article's text is municipal content a person wrote, shown to the public once published:
  it is never logged and never put in an audit row (ids and statuses only), and Day3ati removes HTML from the
  body. Deleting an article is final and is audited by id. All are pinned in `route-inventory.spec.ts`.
- News photos and PDFs (`t/:tenantSlug/news/articles/:id/media`: `POST`, `PUT :mediaId/cover`, `DELETE :mediaId`,
  `NewsMediaController`) are `NEWS_EDITOR_ROLES` only and the first upload staff make to Day3ati. They keep the uploads
  rule: `FileInterceptor` caps the size (`NEWS_PDF_MAX_BYTES`, 15 MB) and the count (one file, six fields of at most
  2 KB) before the handler runs, so a body cannot grow in memory; the type is **sniffed from the bytes**
  (`sniffNewsMedia`: JPEG, PNG, WebP, HEIC, PDF), never the declared MIME or the file's name, and a photo is then
  held to 10 MB; Day3ati receives a file name of ours (`photo.jpg`, `file.pdf`), so the device's name, which can
  carry a person's name or a path, is neither passed on nor logged; nothing is stored here. The audit row names
  the article and the kind, never the file or its caption. Day3ati's file addresses are passed to the editor as
  sent, are never logged, and are opened only when https. The page's `img-src` lets thumbnails in from one host,
  named by `NEXT_PUBLIC_DAY3ATI_MEDIA_ORIGIN` (an https origin; unset, malformed or http leaves the policy as it
  was, `httpsOrigin`), so an injected script still has nowhere new to load from. `GET news/availability` answers
  only whether the municipality's village lists the News module.
- «الشكاوى» (`t/:tenantSlug/complaints/…`: `ComplaintsController`, `ComplaintsSetupController`,
  `ComplaintsReportsController`) are `COMPLAINTS_OFFICER_ROLES` (every working role, never «مشاهد فقط»), and every
  route but `GET availability` also passes `ComplaintsOfficerGuard`, which reads the account's row on each request:
  its Day3ati role manages complaints (`isComplaintsOfficer`, `complaints.manage` among `users.day3atiPermissions`,
  0124), active, and accepted by Day3ati (`day3atiUserId`), so taking the role off takes effect at once. The role is
  the administrator's to give (`POST staff`, `PATCH staff/:id` with `day3atiRole`; a key Day3ati does not list for the
  municipality refused, `STAFF_DAY3ATI_ROLE_NOT_OFFERED`, and any role on «مشاهد فقط», `STAFF_DAY3ATI_ROLE_NOT_ELIGIBLE`),
  as are `GET staff/day3ati-roles` (Day3ati's own role names and permissions, no person) and
  `POST staff/:id/day3ati-sync`. The permissions are stored as Day3ati listed them when the role was given or last
  synced, and decide only our screens: Day3ati checks its own on every call. Each call is made on Day3ati as the
  signed-in user (their token, their municipality's village; never a tenant, village or user id of theirs from the
  client). **A report is citizen data**: the resident's name, words, photos and place pass through the API to the
  officer's browser and are never stored, logged or put in an audit row, which names the report and the officer by id
  and carries switches and ids only. Ids go through `UuidPipe`, bodies through the shared `complaints` schemas,
  query values through `optionalOneOf` / `queryLimit`; the search and the page cursor are bounded. The «after»
  photo keeps the uploads rule: one file, capped by the interceptor and held to 10 MB, its type sniffed from the
  bytes, sent on under our own file name. Day3ati's photo links are private and expire: passed on, never stored,
  and drawn only from the origin `NEXT_PUBLIC_DAY3ATI_MEDIA_ORIGIN` lets into `img-src`. The report's place is drawn
  with Mapbox, which receives its coordinates as any map view does. All routes are pinned in
  `route-inventory.spec.ts`.
- «المستحق على عقار» (`GET fees/parcel-dues`) is read-only and gated like the ledger it reads
  (`FEE_READ_ROLES`); its one query value goes through `parcelDuesQuerySchema`. It names each debtor
  and the remaining amount, nothing a ledger reader does not already see, and never a رقم مرجعي.
- Raising a bill — issuing a fee notice (`POST fees/notices`) or charging one citizen (`POST fees/payments`) —
  is `FEE_ISSUE_ROLES`, the manager and the accountant. A collector settles (`FEE_SETTLE_ROLES`, the
  single settle) and raises no bill: decided 2026-10-12, when the collector was taken off the issue
  set it had shared with the settle. Both routes are pinned in `route-inventory.spec.ts`.
- Withdrawing a notice's bills (`POST fees/notices/:id/cancel`, «إلغاء الإشعار») is `BILL_CANCEL_ROLES`, the
  manager alone, pinned to the single cancel's roles in `route-inventory.spec.ts`; the id through
  `ParseUUIDPipe`, the body through `cancelNoticeSchema` (the same required reason, and `periodKeys`: the
  periods named, 1–240 distinct period keys, never implied — decision D12, 2026-10-26). It cancels only
  what one «إلغاء الفاتورة» would, in those periods — never a bill with money on it or a claim waiting —
  writes a Tier 1 row per bill (one statement) and one for the notice naming the periods, and stops the
  notice. What it would do is read first by `GET fees/notices/:id/periods`, the same roles (pinned): counts
  and sums per period, no names. Stopping a notice without cancelling a bill stays
  `PATCH fees/notices/:id/active` (`FEE_ADMIN_ROLES`), now a Tier 1 row (`FEE_NOTICE_STOPPED` /
  `FEE_NOTICE_RESUMED`) under the notice's row lock.
- A notice's `targetCategory` is refused unless it targets a category (`refineFeeNotice`, decision D13),
  and `issue` drops it for a caller inside the server: the assessment filters every unit by it, so a
  stray one silently narrowed what a notice to all citizens charged.
- Previewing a notice (`POST fees/notices/preview`, «معاينة قبل الإصدار») is `FEE_ISSUE_ROLES` too, pinned
  to the issue's roles in `route-inventory.spec.ts`: it reads what an issue reads, and its answer names
  the citizens it could not assess, as the issue's own answer does. Body through `feeNoticePreviewSchema`;
  it writes nothing, so it records no audit row and emits no event; 200, not 201.
- A shared unit bill (0099) is paid at the counter by one of its debtors, named in the settle body
  (`paidByCitizenId`, a UUID in `settlePaymentSchema`). The ledger checks it is one of the bill's
  debtors under the bill's lock and refuses a payer on a citizen's own bill, so no receipt on a shared
  bill names someone with no part in it. Staff lists show a shared bill's unit and how many may pay
  it, never the debtors' names beside it (open question O2); the one bill the counter opens
  (`GET fees/payments/:id`, `sharedDebtors`) names them, so the clerk can record which one paid. The citizen portal shows a debtor the
  shared bills they owe the same way — the unit and the number of others, never who they are — and
  refuses a claim or a Whish payment on one (`SHARED_BILL_PAY_AT_OFFICE`) while answering a citizen
  who is not a debtor as for any bill not theirs (`PAYMENT_NOT_FOUND`), so a bill id discloses nothing.
  A bulk settlement may include a shared bill only for one of its debtors, who is named its payer.
  A file merged into another is neither offered (`sharedDebtors` lists live files only) nor taken as a
  payer (`recordIn` refuses it, `CITIZEN_MERGED_AWAY`, decision D14). A bill's receipts
  (`GET fees/payments/:id/transactions`, `FEE_READ_ROLES`) name each shared-bill payment's payer
  (`paidByName`) for the per-payment reprint (D9): a staff read, as `sharedDebtors` is.
- Settling several bills at once (`POST fees/payments/bulk-settle`) is `BULK_SETTLE_ROLES` (manager and
  accountant), narrower than the single settle's `FEE_SETTLE_ROLES`; its body is `bulkSettlePaymentsSchema`
  (1–50 distinct UUIDs, each method's one fact, a required retry key, and `expectedDue`, the sums the
  clerk was shown). Every bill must belong to the citizen named, be neither paid nor waiting for review,
  and owe what the clerk was shown, all checked under the bills' locks; a COLLECTOR settlement names
  active, non-view-only staff (`live-collector.ts`, the single settle's own rule — the review of PR #112
  found the bulk path took any user, a citizen included). Both routes' role lists are pinned in
  `route-inventory.spec.ts`, and so, by name, are the single fee routes that post wallet entries once
  the treasury is live — `FeesController.settle` (`FEE_SETTLE_ROLES`), `review` (`FEE_ADMIN_ROLES`, a
  Whish confirmation), `reverseTransaction` (`PAYMENT_REVERSE_ROLES`, the manager alone) and the public, HMAC-checked
  `whishCallback` — so widening one fails CI (review of 2026-10-11). The reprint, `GET fees/settlements/:id`, is
  `FEE_READ_ROLES` with `ParseUUIDPipe`. The consolidated receipt names the citizen with father's name and
  phone, never the رقم مرجعي — on paper, in the PDF or in the WhatsApp text — and an integration test pins
  the citizen block's key set (docs/finance.md §3.7). The WhatsApp text is built by
  `apps/frontend/lib/bulk-receipt-message.ts`, whose test feeds it a citizen carrying a reference and
  asserts it never appears; the button is `RECEIPT_SEND_ROLES` (`lib/staff-roles.ts`: every working role,
  not «مشاهد فقط»), which only hides it — the receipt itself is `FEE_READ_ROLES`.
- A citizen file is never hard-deleted (decision of 2026-10-05). It is archived — `isActive: false`
  through `PATCH citizens/:id/active` — with a written reason and who asked (`setCitizenActiveSchema`
  requires both), recorded on the Tier 1 audit row, and restored the same way. An archived file takes
  no new filing until it is restored: a filing whose passport attaches it to the same person's
  archived file (`PrismaRegistrationRepository.submit`), a save that would mint an archived
  file's first filing (`CitizensService.update`), and a person put in a flat or a sale's buyer
  (`assertFileOpen` in `OccupancyWritesService.recordOccupancy` and `OwnershipService`) are refused with
  `CITIZEN_FILE_ARCHIVED` (`details.citizenId`; the message names nobody).
- What the citizen portal sends about the municipality's own books is named too: an old debt's bill reaches the portal with its
  year, fee and رقم العقار, and with `oldReference` (the books' page or receipt book) cleared — `mySummary` runs every bill through
  `citizenArrears`, and the portal's list and the consolidated receipt never read it.
- What the citizen portal sends about anyone else is named, never passed through: `mySummary` sends a
  flat's owners as name and أسهم only (an allowlist, pinned by `citizen-portal.spec.ts`) and drops the
  landlord link's id and رقم مرجعي. A co-owned flat's billing goes as the method and this citizen's own
  part (under «مالك مسؤول», 1/1 or 0/1 says whether they pay for all), never the responsible owner's
  register id (same spec). A unit's fee exemption goes as its reason only; the officer's note stays on the
  staff screens, and `heldUnits` (a house's flat, a card's census flats) go through the same
  `portalOwnerBilling` mapper. Its property and unit fields still pass through by spread, so a
  field added to the staff profile reaches «ملفّي» unless it is named out
  ([docs/gotchas.md](gotchas.md#a-field-added-to-the-staff-profile-reaches-the-citizen-portal)).
- Scope citizen reads and writes by `user.sub` in the WHERE clause: `findFirst({ where: { id, citizenId } })`
  as in `FeesService.declare`. Where a row is fetched first and compared (`WhishCheckoutService.startWhishCheckout`),
  another citizen's row MUST get exactly the not-found answer, so ids cannot be probed.
- Online payment through Whish is paused ([open-decisions.md §21](open-decisions.md#21-online-payment-citizen-sign-in-and-notifications-decided-2026-10-13), 2026-10-13):
  `POST fees/payments/mine/:id/whish/checkout` answers `ONLINE_PAYMENT_UNAVAILABLE` while the gateway
  is not live, before any read or write. Without credentials the gateway runs a sandbox, and that route
  used to move the bill to PENDING_REVIEW under a `WSH-` reference of our own with no money taken — a
  claim a clerk could confirm against nothing. The citizen's declaration of a transfer made in their own
  Whish app (`declare`) stays, and is the only claim a citizen can make: `declarePaymentSchema` takes
  `WHISH_MONEY` with its reference and nothing else, and `FeesService.declare` refuses any other method,
  or no reference, before any read (`PAYMENT_DECLARATION_WHISH_ONLY`). A cash "declaration" put the bill
  in PENDING_REVIEW with no money taken, which the counter cannot settle until a clerk rejects it.
- Every query on `users` MUST filter `kind`, in the WHERE of writes as well as reads
  (`PrismaUserRepository.findCitizenByReference` does; the four staff writes `updateStaff`,
  `setStaffActive`, `restoreStaff` and `hideStaff` go through `updateStaffRow`, which writes only where
  `kind = 'STAFF'` and refuses anything else with `STAFF_NOT_FOUND`, pinned by `staff-writes-kind.spec.ts`).
- The token's tenant MUST equal the URL's tenant (`JwtAuthGuard`, `TenantMismatchError`). MUST NOT
  accept a tenant, slug or schema from a body or query string. `cross-tenant-routes.spec.ts` holds it
  route by route: it boots the real `AppModule` and sends a live SUPER_ADMIN token and a citizen token
  of one municipality to every non-public route of another (the routes `discoverRoutes()` reads off
  the controllers on disk, filtered to those the app mounts), and each must answer 403
  `TENANT_MISMATCH`. A new controller is covered the day it is registered, and one left unregistered
  fails the spec (the one exception, `BackupController`, was deleted in DEAD-10).
- Any change to a password, role, active flag or second factor MUST bump `tokenVersion` and call
  `SessionRevocationService.forget`, as `IdentityService.changeStaffPassword` does. That ends the
  caller's own session too, so «أمان الحساب» signs out after a password change (`logoutStaff`, then
  `clearSession`) and opens sign-in with `?notice=password-changed`, a fixed value the page
  compares and never shows or follows (`lib/password-change.ts`).
- The own-account writes that check the current password — change password, change email, start a
  2FA enrolment, disable 2FA — have their own throttle (`APP_CONFIG.throttle.ownAccount`, 5 a minute, keyed by the hashed
  `Authorization` header like the session routes), so a stolen session cannot guess the password at
  the default 120 a minute. A wrong current password answers 401 `STAFF_CURRENT_PASSWORD_INCORRECT`,
  which `apiFetch` takes as the answer (`ANSWERED_401`), never as an expired session to renew and
  replay.
- A staff member reads their own account through `GET auth/staff/me` (`EVERY_STAFF_ROLE`, scoped by
  `user.sub`, no id in the path), which answers id, email, role and `hasConfirmedTotp` only: no hash,
  no secret, no presence. The roster (`GET staff`) stays `SUPER_ADMIN`'s.
- Changing a second factor (enrol, confirm, disable) MUST require re-authentication: the current
  password and a current TOTP code. A confirmed factor MUST stay active until its replacement is confirmed.
  Since audit SEC-02 (2026-11-24): `staff/totp/enrol` and `staff/totp/disable` take `totpReauthSchema`
  (the password, and the current code while a factor is confirmed, else `TOTP_CODE_REQUIRED`), checked
  by `IdentityService.reauthenticate`, the code counted toward the lockout like a sign-in's. An
  enrolment writes `users.totpPendingSecret` (0116), never over the confirmed factor; the confirmation
  checks its code against that secret and moves it in one conditional write
  (`UserRepository.promotePendingTotp`, `TOTP_ENROLMENT_CHANGED` when another enrolment replaced it).
  Confirming or disabling bumps `tokenVersion`, which ends every session of the account, this one
  included: «أمان الحساب» signs out and opens sign-in with `?notice=second-factor-on` / `-off`.
- Non-session tokens MUST be signed with a derived purpose key (`IdentityService.resetSigningKey`),
  never with `JWT_SECRET` itself: the guard would accept them as sessions.
- Sign-out MUST end the session on the server (revoke), not only clear the browser. Staff: the refresh
  family (`POST auth/staff/logout`). Citizens, since task S14 (2026-11-16): `POST auth/citizen/logout`
  (`IdentityService.logoutCitizen`) bumps `tokenVersion` — every session the citizen holds ends — and
  clears the revocation cache; the portal's «خروج» calls it before clearing the browser
  (`signOutCitizen`, `lib/citizen-sign-out.ts`), best effort, so a sign-out always finishes.
- A password-reset token travels in the link's fragment, never its query string: a fragment reaches
  no access log and no `Referer`. The server writes it and the page reads it with one shared pair,
  `resetTokenFragment` / `resetTokenFromFragment` (`password-reset-link.ts`), each side tested
  through it (task S14; the link used to carry `?token=` while the page parsed a Supabase fragment).
- An answer to an owner claim is taken from `LANDLORD_LINK_ANSWER_ROLES` alone, on its own routes and when
  a citizen save carries it (`landlordCitizenId` from «نعم، هو»): `LandlordLinkService.applyAgreements`
  sets aside the answers on a save by any other role, logging how many, and the claims stay open on the
  queue (task S17, 2026-11-16). A collector files the registration; he does not link the owner. The form
  offers the question only to a session that may answer it: `LandlordMatchHint`'s `canAnswer` is
  required, from the editor's `canAnswerLinks` through `CitizenForm` and `PropertyCard`.
- **The platform operator's realm** (the System Admin console, [platform-admin-plan.md](platform-admin-plan.md)
  §4.3). Every controller under `platform/`, and no other, carries `@PlatformRoute()` on its class
  (`route-inventory.spec.ts`). `JwtAuthGuard` and `RolesGuard` step aside for such a route only when
  `TenantMiddleware` did not run. `PlatformAuthGuard` (global, after `JwtAuthGuard`, before `RolesGuard`) then
  refuses a platform route behind `TenantMiddleware` outright, answers every platform route as Nest answers a
  route that does not exist (404 `Cannot <METHOD> <url>`) while the realm's secrets are unset, admits
  `@Public()` (sign-in, refresh, sign-out: each behind `TrustedOriginGuard` and
  `APP_CONFIG.throttle.platformLogin`, 5 a minute per address), and otherwise wants an operator's bearer token,
  read against the registry on every request (`PlatformAuthService.authenticate`: not disabled, the same
  `tokenVersion`, the refresh family live). A platform route takes no `@Roles` and no `@SelfService`.
  `cross-realm-routes.spec.ts` boots the real app and sends an operator token to every non-public
  `t/:tenantSlug` route (401 `SESSION_INVALID`), and a staff token, a citizen token and none to every
  non-public platform route (401).
- **What the operator may do to a municipality** (`PlatformTenantsService`, plan §4.5, §8.3). Every write carries
  the `updatedAt` its screen loaded and is refused once another write moved it; deactivating and reactivating need
  the slug typed again (`PLATFORM_CONFIRMATION_MISMATCH`). Each write and its `platform_audit_log` row (registry
  fields only, the operator, the address and the user agent) commit in one transaction, so a write never stands
  without its row. A deactivation is refused on the next request, staff, citizen or public, of every process
  (`TenantService.evict` after the commit, then `tenantLocalMaxSeconds`), and the jobs skip it (`listActive`).
  No request runs DDL: creating and retrying only mark the row PENDING, and the schema is built by
  `ProvisioningJob` or `tenant:provision` over `DIRECT_URL`. A failed build keeps a code from a fixed list
  (`provisioningErrorOf`), never the database's own message, which can carry a host or a connection string, and
  a row whose schema name is not its slug's gets no DDL at all. The operator reads the registry, never a
  municipality's rows: the one read in its schema is whether a رقم مرجعي exists (one id, read as a yes or no).
- **A municipality's subscription** (`PlatformSubscriptionsService`, plan §8.5) is the operator's alone: no route of
  the municipality's reads it (P13). Its two registry tables are written once (triggers refuse UPDATE, DELETE and
  TRUNCATE): a mistake in a plan is corrected by another version and a payment by a reversal, made once per payment by
  the database (UNIQUE `reversesId`), and every insert commits with its audit row. A payment's free-text note is the one place
  an operator could type personal data; the screen is to warn against it (P14).

### Validation

- Every `@Body()` MUST go through `new ZodValidationPipe(schema)` with a schema from
  `@mechanization/shared-schemas`, on the parameter, never in `@UsePipes`. MUST NOT take a raw
  `@Body()` or `@Body('field')`. Since SEC-03 (2026-11-28) none does, and `route-inventory.spec.ts`
  («the bodies of every route») fails on the next one.
- Id params MUST go through `new UuidPipe()` (`presentation/pipes/uuid.pipe.ts`: `ParseUUIDPipe` returning the
  id lower-cased, so a guard or a lock key compares one spelling; `sameId` in `application/common/ids.ts`
  where ids are compared), and an optional id in a query string through `new UuidPipe({ optional: true })`.
  `route-inventory.spec.ts` fails on any path id without it, on any handler reading `@Param('tenantSlug')`
  (use `@CurrentTenant('slug')`, the row TenantMiddleware resolved), and on a new path parameter that is
  neither an id nor reviewed. A named query value is one string or absent: the global `SingleQueryValuePipe`
  refuses an array or an object with `INVALID_QUERY_VALUE`. Query strings MUST be
  parsed and clamped by a zod schema or the helpers in `presentation/controllers/query-params.ts`.
- MUST NOT add `.passthrough()` or `z.record(z.unknown())` unless a later strict parse re-validates the
  payload, as `unexcusedIssues` does for the admin citizen submission.
- Uploads MUST cap size in the interceptor (`FileInterceptor` limits from `APP_CONFIG`), check the
  content rather than the client-declared MIME type, and write under a tenant-specific key.

### Errors and logging

- Throw domain errors and let `DomainExceptionFilter` map them. MUST NOT put Prisma or provider error
  text into a client-facing message. The filter already sends a generic 500 with a correlation id.
- MUST NOT log, to stdout or Sentry: a secret, a token, a رقم مرجعي, a phone number, a national or
  document number, an email address, a request body, or a URL with its query string. Use
  `PhoneNumber.masked`, and pass text through `redactText` / `redactUrl`
  (`sentry-redaction.ts` in `@mechanization/shared-schemas`, one copy for both apps since DRY-05;
  the portal calls `scrubEvent` with `{ request: 'url-only' }`, the API keeps the allowlisted headers;
  spec `apps/backend/src/presentation/config/sentry-redaction.spec.ts`). Since audit SEC-05 (2026-11-24) the
  filter's 5xx log line and its stack go through `redactText` (never the whole line: the correlation id
  is a UUID it would mask), `SmtpEmailSender` logs a failure with the recipient masked (`maskEmail`) in
  its own words and in the server's, and the development SMS line masks the number and logs the body's
  length only, never the code. `AppLogger` itself redacts nothing.
- Sentry stays allowlist-based. Backend: `sendDefaultPii: false` and `beforeSend` running `scrubEvent`.
  Frontend: `SHARED_SENTRY_OPTIONS` (`apps/frontend/lib/sentry-options.ts`) with `tracesSampleRate: 0`,
  no Replay, and `beforeBreadcrumb` dropping `console`, `fetch`, `xhr` and every `ui.*` crumb (a click
  crumb carries the clicked text, which on a register is a name). Identify a request by its
  correlation id, never by a citizen's name.
- Search terms never go in a URL; they live in tab sessionStorage (`useTabSearch` in
  `lib/use-url-state.ts`, over `lib/tab-search.ts`).

### Tokens, passwords and TOTP

- Passwords: bcrypt cost 12 (`BcryptPasswordHasher`); staff passwords at least 10 characters
  (`staffPassword` in `packages/shared-schemas/src/auth.schema.ts`).
- Staff login MUST spend the same work and return the same sentence for an unknown email and a wrong
  password (`ABSENT_PASSWORD_HASH`).
- Staff login is limited per address (`APP_CONFIG.throttle.staffLogin`, 5 a minute) and per account
  (`staffLoginAccount`, 10 a quarter hour, keyed by the municipality and the email folded as the schema
  folds it, hashed), so a password spray spread over many addresses is slowed too (decision U-6). The
  price, accepted: whoever knows a staff email can keep that person from signing in for 15 minutes at a
  time.
- TOTP: the step a code was *generated in* is burned (`TotpService.matchStep`, then
  `recordTotpStep`), never the clock's step, so a code is accepted once for as long as it verifies.
  Burning the clock's step let a code accepted at step S be accepted again at S+1 (security audit
  N-1, fixed 2026-11-15). The verifier accepts one step either side (`WINDOW_STEPS` in
  `OtplibTotpService`), on a clone of otplib's `authenticator` with the instant pinned, never by
  changing the shared instance. Enrolment's confirmation burns its code too.
- Wrong codes are counted per account in Postgres (`users.totpFailedAttempts`, 0101): the one that
  reaches `APP_CONFIG.totp.maxFailures` (5) sets `totpLockedUntil` for `lockSeconds` (15 minutes),
  writes a `TOTP_LOCKED_OUT` audit row and answers 403 `TOTP_LOCKED`. While locked no code is
  checked, right or wrong, and the conditional write that accepts a code checks the lockout too. A
  code is only checked after the password matched, so only someone holding the password can lock an
  account. An accepted code, disabling the factor and `staff:create --reset-totp` clear both columns
  (the reset also clears `lastTotpStep`, since its new secret starts clean). A wrong code is 401
  `TOTP_CODE_INVALID` (in `ANSWERED_401` for the enrolment confirmation), a spent one 409
  `TOTP_CODE_REUSED`.
- The phone-code sign-in (`citizen/otp/request`, `citizen/otp/verify`) is refused with 409
  `CITIZEN_OTP_UNAVAILABLE` while no SMS provider is live (`SmsSender.isLive`: `deliver()` written,
  `SmsProviderService.providerWired`, and `SMS_PROVIDER_API_KEY` set), in every environment, before
  the number is parsed or a row is read or written (`OtpService.assertAvailable`; security audit N-2,
  2026-11-15). Before it a request wrote a challenge and sent nothing, and wherever `NODE_ENV` was not
  `production` returned the code as `devCode`; with `OTP_ENABLED` off, verify took the phone alone.
  `otp/verify` has its own throttle (`APP_CONFIG.throttle.otpVerify`, 5 a minute).
- `NODE_ENV` MUST be set on every process: `envSchema` has no default and refuses to boot without it
  (N-2). The default was `development`, which relaxed every check that keys on it.
- OTP codes and references come from a CSPRNG (`randomInt`, `ReferenceNumber.generate`). OTP codes are
  bcrypt-hashed, single-use and capped (`APP_CONFIG.otp`).
- Citizen sign-in is the رقم مرجعي alone (`POST citizen/reference/open`), by the product owner's
  decision of 2026-10-13 ([open-decisions.md §21](open-decisions.md#21-online-payment-citizen-sign-in-and-notifications-decided-2026-10-13)): no OTP and no second factor, so elderly
  citizens can sign in. The reference is therefore the whole credential: it MUST NOT be logged or sent
  to Sentry, put in a URL, a WhatsApp text, an export or a printed paper. Adding a code or a second
  factor to the portal's sign-in needs a new decision; the front door links no code sign-in.
- One-time tokens travel in a URL fragment or a POST body, never in a query string, and the link format
  MUST match what the landing page parses.
- A session token (staff or citizen) is signed and read through
  `application/features/identity/session-token.ts` (S18, 2026-11-16): HS256 only (`JwtModule` pins it
  for every token it signs or reads, the reset token included), issuer `mechanization-api`, audience
  `mechanization-session`, and a token carrying one claim without the other is refused. The rollout keeps
  live sessions: phase 1 (`SESSION_TOKEN_CLAIMS_REQUIRED` false) still reads a token minted before the
  deploy, which carries neither, because a staff tab refreshes through its expired access token
  (`bindTab`); phase 2 requires them once the deploy is older than the longest session the host allows
  (`JWT_CITIZEN_TTL`, `JWT_STAFF_REMEMBER_TTL`, `JWT_STAFF_TTL`), and signs the guard spec's tokens with
  `sessionSignOptions` in the same change.
- **Staff sessions** (`StaffRefreshTokenService`, `IdentityService.refreshStaffSession`):
  - The access token is short (`JWT_STAFF_IDLE_TTL`, 15 minutes by default) and carries `sid`, its
    refresh family. `JwtAuthGuard` refuses a token whose family is revoked
    (`SessionRevocationService.isFamilyLive`), so signing out stops it at once.
  - The refresh token is opaque, 256 random bits, rotated on every use, and stored only as an HMAC
    keyed from `JWT_SECRET`. It travels only in an `HttpOnly; Secure; SameSite=Strict` cookie with no
    `Path` and no `Domain`, named per account (`staff-refresh-cookie.ts`). It MUST NOT appear in a
    response body, a log, storage or a URL.
  - A refresh needs both the cookie and the tab's own (usually expired) access token, which only
    names the account. Presenting a token after its chain has moved on ends the whole family; a token
    may be exchanged again at most three times while nothing it produced has been used (a lost
    response). The cap `JWT_STAFF_TTL` / `JWT_STAFF_REMEMBER_TTL` is fixed at sign-in.
  - Sign-in, refresh and sign-out run behind `TrustedOriginGuard` (the `Origin` must be in
    `CORS_ORIGINS`) and their own throttle (`APP_CONFIG.throttle.staffSession`, keyed by the hashed
    `Authorization` header).
  - Tabs MUST NOT exchange the cookie concurrently: `apiFetch` serialises exchanges on the
    `mechanization.refresh.<tenant>` Web Lock, and the tab that renews announces the new session on
    the `mechanization.session` `BroadcastChannel` so the tabs queued behind it adopt it instead of
    exchanging again ([apps/frontend/CLAUDE.md](../apps/frontend/CLAUDE.md#session)).
- **Platform operator sessions** (`PlatformAuthService`, `PlatformRefreshTokenService`; plan §4.4):
  - Sign-in is one step: email, password and the current code together. Every wrong part answers the same
    401 `PLATFORM_LOGIN_INVALID`, and an unknown email still spends a bcrypt check. Only after the right
    password can the answer be `TOTP_LOCKED`. The code check is the staff one: the code's own step burned
    (`lastTotpStep`), wrong codes counted, `APP_CONFIG.totp`'s lockout, and no code checked while locked.
  - The operator token: HS256 under `PLATFORM_JWT_SECRET`, issuer `mechanization-platform`, audience
    `mechanization-platform-console`, `typ: 'platform-operator'`, every one required
    (`platform-session-token.ts`), and `sid`, its refresh family. A staff or citizen token fails it on the
    secret, and it fails the staff realm the same way.
  - The access token lives `PLATFORM_JWT_TTL` (10 minutes) and never past the session's cap. The refresh
    family rotates as the staff one does (compare-and-set, three retries, reuse ends the family), stored as an
    HMAC keyed from `PLATFORM_JWT_SECRET`; a token presented after `PLATFORM_SESSION_IDLE_TTL` (15 minutes)
    unused ends the family, and the family ends `PLATFORM_SESSION_TTL` (8 hours) after sign-in. No «تذكّرني».
  - The refresh token travels only in the `platform_refresh` cookie: the staff cookie's attributes and no
    `Path`, so it reaches `/api/v1/platform/auth` alone. It never appears in a body, a log or a URL.
  - The TOTP secret is stored encrypted (`AesTotpSecretCipher`: AES-256-GCM, a fresh 12-byte IV each time,
    `v1:<iv>:<tag>:<ciphertext>` in base64url). A stored value changed by one character, or read under another
    key, is refused.
  - Every sign-in, refusal (its reason: `credentials`, `code`, `code-reused`), lockout, idle end, reuse and
    sign-out is a `platform_audit_log` row with ids, never what was typed.
  - Enrolment, the password and enabling or disabling are the CLI's alone (`platform:create-operator`, P1). It
    writes an operator only after a correct code; a new factor, a new password and a disable each bump
    `tokenVersion`, ending every session.

### Transport, headers and rate limits

- The API sets helmet in `createApiApp`. The portal sets HSTS, nosniff, `X-Frame-Options` and the rest
  in `SECURITY_HEADERS` (`apps/frontend/next.config.mjs`), and a per-request nonce CSP in
  `apps/frontend/middleware.ts` (`contentSecurityPolicy`). Keep both.
- MUST NOT add a third-party host to `connect-src`. Tunnel instead, as Sentry does through `/monitoring`.
  `@sentry/nextjs` stays at 10.75.2 or above: below it the tunnel route bypasses middleware
  (GHSA-mchm-gjx6-7h55, critical).
- `trust proxy` MUST name the proxy, never `true`, which lets any client forge `X-Forwarded-For`. It is
  `loopback` (`APP_CONFIG.http.trustProxy`, set in `createApiApp`): nginx runs on the box, so a forwarded
  address is believed only from 127.0.0.1 or ::1, and the throttle and the sign-in audit read the client
  nginx saw (SEC-04, decision U-6 of 2026-11-28). A proxy added in front of nginx (a CDN, a load
  balancer) changes this setting in the same change. `metrics.spec.ts` pins it over HTTP.
- Every route that checks or mints a credential, sends SMS or mail, or is public MUST carry an explicit
  `@Throttle` with values from `APP_CONFIG.throttle` (`DEFAULT_THROTTLE` when the default is the bar,
  stated), or `@SkipThrottle()` with a stated reason (the liveness check the deploy polls, the token-gated
  `/metrics`, the Whish callback). Do not rely on the 120-per-minute default. `route-inventory.spec.ts`
  fails on a `@Public()` route with neither (SEC-07).
- The throttle counts in Redis when `REDIS_URL` is set (`RedisThrottlerStorage`), so every pm2 process
  and replica shares one count; unset or down, each process counts on its own and a client gets each
  limit once per process ([docs/open-decisions.md](open-decisions.md) §5). A count is never the reason a
  request fails: a Redis error falls back to the in-process count.
- A throttler named in `THROTTLERS` (`presentation/http/throttlers.ts`) counts every route that does
  not skip it. One meant for a few routes skips the rest, as `staffAccount` does
  (`@CountPerStaffAccount()`, docs/gotchas.md).
- Shared secrets MUST be compared in constant time over digests: `bearerMatches`
  (`presentation/http/bearer-secret.ts`), which `/metrics` uses (the cron routes, its other user, went
  with the Vercel runtime in DEAD-09: the jobs run only on the in-process schedule).
- `/metrics` is protected by `METRICS_TOKEN`, not by nginx path rules: Express matches it
  case-insensitively and with a trailing slash.
- CORS lists exact origins in `CORS_ORIGINS`; in production `envSchema` refuses to boot unless each is an
  https origin (scheme, host, port), the localhost default included. `credentials: true` stays (reviewed in
  S18): a Bearer call needs none, but the staff refresh cookie does — the portal posts `auth/staff/refresh`
  and `auth/staff/logout` with `credentials: 'include'`, and without it the browser drops the cross-origin
  `Set-Cookie`.

### Data integrity and transactions

- Multi-step writes run in `runInTenantTransaction`. Reads whose figures must agree (the treasury's
  statement, register and daily sheet, the payments list, the citizen lists) run in `readInTenantSnapshot`:
  Repeatable Read and READ ONLY, so a write that reaches one, through a service called inside, is refused by
  Postgres instead of committing during a read.
- **Audit tiers.** Tier 1 MUST write its audit row inside the transaction of the change, so the change
  rolls back if the row cannot be written: payments (declaration, confirmation, refusal, counter and
  Whish settlement, and a settlement of several bills: each bill's `PAYMENT_CONFIRMED` and the set's
  `PAYMENT_BULK_SETTLED`), payment reversals, activating the treasury (`TREASURY_ACTIVATED`: the opening
  balances and the go-live stamp, one transaction), opening a wallet (`TREASURY_ACCOUNT_CREATED`),
  recording and cancelling an expense, a payment
  order's life (`EXPENSE_REQUESTED`; `EXPENSE_ORDERED`, on a request or after an urgent payment;
  `EXPENSE_REQUEST_REJECTED`; `EXPENSE_REQUEST_WITHDRAWN`), paying an inspector's commission
  (`INSPECTOR_PAYOUT_RECORDED`, before go-live as after), recording and cancelling an income
  voucher (`INCOME_RECORDED`, `INCOME_VOIDED`), adding or editing an expense or income category
  (`EXPENSE_CATEGORY_CREATED`/`_UPDATED`, `INCOME_CATEGORY_CREATED`/`_UPDATED`), receiving a
  collector's custody (`CUSTODY_RECEIVED`), recording a transfer or an exchange (`TRANSFER_RECORDED`,
  `EXCHANGE_RECORDED`), clearing an exchange's review (`TRANSFER_REVIEWED`) and cancelling a transfer
  (`TRANSFER_VOIDED`), counting the treasury and closing, sweeping and
  reopening a day (`TREASURY_COUNT_RECORDED`, `TREASURY_DAY_CLOSED`, `TREASURY_DAY_AUTO_CLOSED`,
  `TREASURY_DAY_REOPENED`), corrections, ownership changes (ending an ownership,
  owner links — including one a citizen save undoes, `LANDLORD_UNLINKED` on the owner's file and on
  the tenant's —, merges), ending a tenancy, review decisions (approve, return, quality check), citizen
  status changes (archive and restore), how a co-owned flat is billed (`UNIT_OWNER_BILLING_SET`,
  `OwnerBillingService`, which moves every co-owner's bill), and a unit's fee exemption
  (`UNIT_FEE_EXEMPTION_SET` / `_LIFTED`, `FeeExemptionService`, SUPER_ADMIN only), a one-off charge
  (`FEE_INDIVIDUAL_LEVIED`), cancelling a bill (`FEE_BILL_CANCELLED`, SUPER_ADMIN only), a Whish
  success set aside unbanked (`WHISH_CHECKOUT_MISMATCHED`, a SYSTEM row), and a settings save
  (`SETTINGS_UPDATED`: the fields sent, and for the treasury's — the rate, the two currencies, the
  ceilings, the exchange rule — the value before and after; Tier 2 with names only until 2026-10-12).
  Everything else is Tier 2: an event
  after the commit, whose failed write is logged and does not undo the change. How:
  [apps/backend/CLAUDE.md](../apps/backend/CLAUDE.md#events-and-audit).
- A receipt is reversed by the manager alone (`POST fees/transactions/:transactionId/reverse`,
  `PAYMENT_REVERSE_ROLES`, pinned with the other fee money routes above), with a written reason
  (`reverseTransactionSchema`), as an opposing row with a Tier 1 `PAYMENT_REVERSED` row. Its id
  and that of `GET fees/payments/:id/transactions` go through `ParseUUIDPipe`. The bill page shows
  «عكس الوصل» by the same set (`mayReverseReceipt`), and not while a transfer the citizen reported
  on the bill waits for review: the reversal would erase the claim. The route refuses such a
  reversal too (`PAYMENT_CLAIM_UNDER_REVIEW`, PR #120).
- A row no person caused (the recurring biller's scheduled run, a Whish settlement) carries
  `actorId` NULL and `actorType` SYSTEM. `actorId` is a uuid column, so a placeholder string is
  refused, and in Tier 2 silently: until 2026-10-11 (M6) no recurring run had left a row. A run
  someone started from the fees page names that staff member.
- An audit row MUST NOT carry a credential (OWASP Logging Cheat Sheet; NIST SP 800-53 AU-3(3), which
  limits what audit records hold to what the record needs). A citizen is named by id, and the audit screen
  resolves the person at read time (`audit-view.ts`). Where a human needs a hint, the رقم مرجعي goes in
  only as `ReferenceNumber.mask`: municipality and issue month, `BZR-2607-••••••`. MUST NOT show the
  last four characters, the usual card and tax-number truncation: the six-character suffix *is* the
  credential, and four of its characters leave 1,024 candidates. The filing's own number
  (`registrations.referenceNumber`) is not a credential and may be written in full.
- MUST NOT bypass the append-only triggers on `audit_log_entries`, `payment_transactions` and
  `treasury_entries` (`0001_init`, `0017_payment_ledger`, `0073_treasury_ledger`), the closed-day
  triggers on `treasury_entries`, `treasury_counts` and `treasury_day_closures` (`0082`, `0087`), or the
  written-once triggers of the treasury documents and the paid commission payouts (`0083`, `0089`),
  MUST NOT `SET session_replication_role`, and MUST NOT reach
  for `TRUNCATE` because a trigger refused a `DELETE` (since `0103` that is refused too, by a
  `<table>_no_truncate` statement trigger on each of these tables). A refusal is an answer
  ([CLAUDE.md](../CLAUDE.md#how-to-work-here)).
- Uniqueness is enforced by a database constraint and surfaces as a `ConflictError`, never by a
  check-then-insert alone.
- **Who books money where (finance audit, 2026-10-12).**
  - A collector records cash only into his own custody: `FeesService.settleInPerson` refuses a
    COLLECTOR the `CASH` method and any collector but himself (`COLLECTOR_CANNOT_SELECT_METHOD`).
    Before, he could book the cash in his pocket as `CASH`, credited to the safe. A Whish transfer
    made at the door he may record (D13); its reference settles one receipt only. No screen sends a
    collector to the cash page (`CASH_COUNTER_ROLES`), which only ever sends `CASH`; he records on the
    settle page, in the bill's currency (decision of 2026-10-13).
  - One Whish reference is one receipt. `PaymentLedgerService.recordIn` refuses a reference
    already on a receipt still standing (`PAYMENT_EXTERNAL_REF_REUSED`), on every path — the counter,
    a claim confirmed, the Whish callback, a settlement of several bills (whose own rows share one) —
    behind an advisory lock on the reference taken before any row lock.
  - A counter retry key is bound to its act (method, collector, reference, notes or sum):
    `PAYMENT_IDEMPOTENCY_KEY_REUSED` names the receipt the key already wrote.
  - A finance role's counter rate stays within the exchange rule's tolerance (3% by default, the
    manager's setting); beyond it only the manager (`EXCHANGE_RATE_OVERRIDE_BEYOND_TOLERANCE`). The
    official rate is read `FOR SHARE` in the payment's own transaction, never from the settings cache.
  - The official rate and the two currencies are the manager's (`FINANCE_SETTINGS_MANAGER_ONLY`), as
    are both ceilings; the currencies are fixed once the treasury is live
    (`CURRENCIES_LOCKED_AFTER_GO_LIVE`). An accountant's save that sends them back unchanged is
    neither refused nor written.
  - A Whish success is banked only for the amount its checkout quoted, keyed by the checkout and
    closed in the same transaction; anything the bill cannot take is set aside, MISMATCHED (0090),
    for a clerk, never retried by the provider for ever. It settles only its own claim
    (`claimRef`): a claim the citizen declared after the checkout's was refused is not settled over.
    A set-aside checkout cannot be confirmed from the review queue as it stands
    (`PAYMENT_CHECKOUT_MISMATCHED`): the clerk refuses the claim and records what the provider shows,
    under the provider's reference, so B2 sees it.
- **The treasury (الخزينة).** Wallet balances are the sum of append-only entries. An outflow takes row
  locks on the wallets in id order and refuses to take one below zero (`TREASURY_INSUFFICIENT_FUNDS`)
  — and, when it is dated on an earlier day, to leave that day's close or any close since below zero
  (`TREASURY_INSUFFICIENT_FUNDS_ON_DAY`, `TreasuryLedgerService.assertCanPay`): a day's close is what is
  counted and signed, and judging a back-dated voucher or transfer by today's balance let a past day
  close negative on the signed register (review of 2026-10-11). The wallet entries of a citizen
  payment commit in the payment's own transaction. Reading is
  `SUPER_ADMIN`, `ACCOUNTANT`, `AUDITOR` and `VIEWER`; activating is `SUPER_ADMIN` only
  (`TREASURY_*_ROLES` in shared-schemas). A payer or payee name on a voucher is personal data: it
  stays out of logs, Sentry and audit rows ([finance.md](finance.md)).
- **Expenses.** Money leaves on the manager's payment order (decree 5595/1982 art. 28 and 33;
  [finance.md §5.1](finance.md)).
  - An accountant's expense is a request that moves nothing until the manager orders it. An
    urgent payment (art. 35) is paid at once with a written reason and waits for the order after
    the fact. The service refuses an accountant's recording that is neither
    (`EXPENSE_ORDER_REQUIRED`), so the rule does not rest on the screen.
  - The urgent path has the manager's ceiling, per currency (decision D6): an accountant's
    urgent voucher above it is refused before anything is written
    (`EXPENSE_URGENT_OVER_CEILING`). It is read in the payment's own transaction, from the
    settings row held `FOR SHARE`. The ceiling is set through `PATCH fees/settings`, whose
    route admits the accountant for the other settings, so the service refuses a change to it
    from anyone outside `TREASURY_ADMIN_ROLES` (`URGENT_EXPENSE_CEILING_FORBIDDEN`) and never
    writes the value an accountant's save sends back. `GET fees/settings` strips both
    ceilings for a citizen: they are the treasury's limits on its own staff.
  - A write that pays is guarded on both sides: an in-flight ref, and an idempotency key the
    server honours and binds to its act. The same key with another wallet, amount or clerk is
    refused, never answered with a different voucher. The key is serialised under a
    schema-scoped advisory lock before it is read, so a raced retry replays rather than failing.
  - The outflow goes through the same locked, never-negative ledger post as everything else.
  - `payee` is free text that may name a citizen, so the audit row carries the voucher number and
    the figures, never the name.
  - A collector's custody is never a paying wallet (`EXPENSE_ACCOUNT_NOT_PAYABLE`).
  - The voucher, the transfer and the request are written once at the database (`0083`): only
    their stamps may change, once, and none is deleted.
  - **Salaries** (`POST treasury/expenses/salaries/:staffId`, `TREASURY_WORK_ROLES`, id through
    `ParseUUIDPipe`, body through `recordStaffSalarySchema`) take neither the payee nor the
    category from the body: the server reads the name from the account, with `kind = 'STAFF'` and
    `deletedAt IS NULL` in the WHERE (a citizen's id answers `SALARY_PAYEE_NOT_FOUND`, pinned by a
    test), and files the voucher under the seeded `SALARIES`. The payment order applies: the
    manager's payout is ordered; an accountant's is paid on the urgent path with a reason the
    server writes (art. 35 names salaries, decision D7), waits for the manager's regularisation,
    and is not held to the urgent ceiling. The body carries no reason, so a client cannot widen
    that exemption to anything but a staff account's salary. Nobody but the manager pays his own
    salary (`SALARY_SELF_PAYOUT`, 403, decision D8). The retry key is also bound to the
    staff account. The audit row names the staff member by id (`payeeStaffId`), never by name. The
    button lives on «الموظفون», which only `SUPER_ADMIN` opens; the route is what decides.
  - **Inspector commissions** (`POST staff/inspectors/:id/payouts`) are `TREASURY_WORK_ROLES`,
    paid like a salary (decision D9, the owner, 2026-10-10; finance.md §5.6, §9). The id goes
    through `ParseUUIDPipe`, the body through `recordInspectorPayoutSchema` (dollars and cents, no
    more than the payout row's `DECIMAL(10,2)` holds; a date only before go-live, never after today,
    `INSPECTOR_PAYOUT_DATE_IN_FUTURE`). `route-inventory.spec.ts` pins the handler by name, though it
    is not on a treasury controller, so widening it fails CI.
    - The service reads the inspector's id in one spelling, lower case, before anything compares
      or locks with it. `ParseUUIDPipe` accepts an upper-cased UUID and passes it on as typed, and
      Postgres reads either spelling as the same row, but the self-payout check and the advisory
      lock key compare strings: an upper-cased id took another lock, so two payouts spent one
      balance, and an accountant paid himself past `COMMISSION_SELF_PAYOUT` (review of 2026-10-11;
      both pinned by integration tests). A new check or lock key built from a path id does the same
      ([gotchas](gotchas.md#advisory-lock-keys-must-match-character-for-character)).
    - Once the treasury is live the manager's payout is the order, and an accountant's is paid
      on the urgent path with a reason the server writes (`COMMISSION_URGENT_REASON`; art. 35
      names salaries and wages), waits for the manager's regularisation, and is not held to the
      urgent ceiling. The exemption is said by the commission path (`exemptFromUrgentCeiling`),
      never inferred from the voucher naming a staff payee, and the body carries no reason. Nobody
      but the manager pays his own commission (`COMMISSION_SELF_PAYOUT`, 403, the D8 rule),
      refused before any figure is read.
    - Before go-live a payout is a figure with no wallet, voucher or order, so nothing would be
      left for the manager to regularise: that path stays his (`INSPECTOR_PAYOUT_BEFORE_LIVE_MANAGER_ONLY`,
      403, before any figure is read). Its audit row is Tier 1, in the transaction, with the amount.
    - The accountant cannot read what an inspector is owed: the profile (`GET
      inspectors/:id/profile`, which lists the citizens he registered) stays `SUPER_ADMIN` or the
      inspector himself. So the payout does not tell him either. Its refusal names no figure to a
      caller the profile refuses (`payoutRefusal`'s `showOwed`), and once live the balance is
      judged last, inside the transaction, so no other refusal (a missing, stopped or short
      wallet) answers differently for an amount within what is owed than for one above it. Both
      pinned by integration tests. The PR #109 review found the figure in the refusal, before the
      wallet check.
    - The payee and the category are the server's, as for a salary, and «تعويضات المسح
      والجباية» is reserved to this path: the expense form, a request and an order refuse it
      (`EXPENSE_CATEGORY_RESERVED`), since a commission paid any other way left the inspector
      owed what he was paid. The wallet must hold dollars (`INSPECTOR_PAYOUT_WALLET_NOT_USD`);
      the amount owed is re-read under a transaction-scoped advisory lock on the inspector, so two
      payouts cannot both spend one balance (pinned by a test that fails without the lock).
    - The retry key is bound to its act (inspector, amount, recorder, statement, and the wallet
      once live): replayed whole it answers with the first payout, marked `replayed`; anything
      else under it is `TREASURY_REQUEST_KEY_REUSED`, a key whose voucher was cancelled since is
      `EXPENSE_ALREADY_VOID`, and a key that paid another inspector or wrote another voucher is
      `INSPECTOR_PAYOUT_REQUEST_REUSED` — also when one key sent for two inspectors at once meets on
      the unique index, never a 500. The key is on the payout row (`0089`), so it holds before
      go-live too, where a lost answer pressed again used to record the payout twice (review of
      2026-10-11). The dialog holds its key per inspector outside the component, on both paths,
      and keeps it across every failure (`lib/request-id.ts`).
    - Both audit rows (`EXPENSE_RECORDED`, `INSPECTOR_PAYOUT_RECORDED`) are Tier 1 and carry ids
      and figures, never the inspector's name; the payout's says whether it came with the order.
    - A payout paid by a voucher is written once at the database (`0089`): what an inspector is
      owed is read from those rows alone, so a stray `UPDATE` repointing or clearing the link, or a
      `DELETE`, would make him owed again while the voucher stays paid. Only a figure-only payout
      from before go-live keeps the cascades its staff accounts need.
    - The dialog lives on screens only `SUPER_ADMIN` opens, since it reads the profile. An
      accountant reaches the route through the API alone.
- **Printed vouchers** (`finance/expenses/:id/print`, `finance/income/:id/print`). Screens, not
  routes: they read `GET treasury/expenses/:id` and `GET treasury/income/:id`, so the finance read
  roles. Their addresses are owned by the «الحركات المالية» nav row through `NavItem.also`
  (`/finance/income`, `/finance/expenses`), so `canAccessPath` guards them by that row's
  `TREASURY_READ_ROLES`; without the `also`, a path under no row would be open to every role
  (`lib/nav.test.ts` pins it). The receipt's QR code carries the voucher number
  and nothing else; there is no public page to verify it against, which would be a new
  unauthenticated surface. A printed «سند قبض» carries the payer's name, as the paper handed to
  them must.
- **Income vouchers** (`t/:tenantSlug/treasury/income`). The expense guards, mirrored: read on
  `TREASURY_READ_ROLES`, record on `TREASURY_WORK_ROLES`, void and the category writes (`POST`,
  `PATCH` on `income/categories`, both Tier 1 audited) on `TREASURY_ADMIN_ROLES`; the body
  and the register's query values through shared zod schemas, ids through `ParseUUIDPipe`. The retry
  key is required and serialised under an advisory lock keyed by schema, so a double press credits
  once; it is bound to its act (wallet, amount, clerk, category, description, payer), and one
  whose voucher was cancelled since is refused (`INCOME_ALREADY_VOID`). The wallet is locked
  (`lockAccounts`) before the voucher references it, and the voucher is written once at the
  database (`0083`). `route-inventory.spec.ts` pins every handler's role list. `payerName` (a fine, a rent) may name a citizen: the audit row carries the voucher number and
  figures only. The register's search term goes to the API in the query string, as the other
  registers' do. The API's own log lines drop the query string (`DomainExceptionFilter`, `redactUrl`, since
  PR #122's review); the reverse proxy's access log is outside this repository (a row of the gaps below).
- **«الحركات المالية»** (`GET t/:tenantSlug/treasury/movements`, `TreasuryController.movements`,
  2026-10-12; the screen is `finance/transactions`). The income and expense vouchers in one read-only register, on `TREASURY_READ_ROLES`:
  exactly the readers of `GET treasury/income` and `GET treasury/expenses`, so it shows nobody a
  payer or payee they could not already read, and it lists vouchers only — no citizen payment, no
  expense request. Every query value through `listTreasuryMovementsQuerySchema` (`ZodValidationPipe`:
  days that exist, UUIDs, a three-letter currency, a search of at most 120 characters, `pageSize` at
  most 200, `page` at most 1,000,000 — unbounded, `page=1e20` overflowed the bound offset into a 500
  that logged the URL; a category only with a direction); there is no id in the path. The page and the figures
  are raw SQL, schema-qualified (`${this.S}`) with every value bound, and the search term goes
  through `likePattern`, so `%` and `_` are literals rather than a way to match every row. Each line
  is the voucher view its own register returns. Read only: no audit row, and nothing written. Its
  search term travels in the query string like the income register's; the API's log lines drop it
  (`redactUrl`), the proxy's access log is a row of the gaps below. It is the first search over expense vouchers (payee, description, invoice number): the
  expense register has none, and this one is open to that register's readers only.
  `route-inventory.spec.ts` pins the handler at the read list.
  The recording screen, `finance/movements` («الإيرادات والنفقات»), has its own nav row on
  `TREASURY_WORK_ROLES`. A reader still reaches the address through the `/finance` row's prefix
  (`canAccessPath` matches the longest row the role can see), so the page checks the role itself:
  it shows who records and a link to the register instead of the form, and reads nothing for them.
  `IncomeController` and `ExpensesController` refuse the writes whatever the screen shows (CODE-4).
- **Municipal requests** (`t/:tenantSlug/requests`, `CitizenRequestsController`, 2026-10-13;
  [municipal-requests-plan.md](municipal-requests-plan.md), decisions in
  [open-decisions.md §20](open-decisions.md#20-municipal-requests-and-certificates-decided-2026-10-12-and-2026-10-13)).
  - **Staff routes**, each with its set, pinned in `route-inventory.spec.ts`: reading the queue, a
    request, the request types and a paper's link on `REQUEST_READ_ROLES` (the manager, the
    administrative officer, the accountant and the auditor — **not «مشاهد فقط»**: the papers are
    identity copies); filing at the counter, approving, rejecting, handing over, cancelling and adding a
    paper on `REQUEST_HANDLE_ROLES`; raising the fee's bill on `REQUEST_BILL_ROLES` (the amount is the
    manager's list's, never typed by whoever raises it); the types and fees on
    `REQUEST_SETTINGS_ROLES` (the manager).
  - **Request forms** (`t/:tenantSlug/request-forms`, `RequestFormsController`, 2026-11-22): read on `REQUEST_READ_ROLES`,
    built, published, switched on or off, archived and deleted on `REQUEST_SETTINGS_ROLES`, every handler pinned in
    `route-inventory.spec.ts` and refused for another municipality's token by `cross-tenant-routes.spec.ts`. Bodies are strict
    shared schemas (a key the catalogue does not know, or a pattern, is refused, never carried); the audit rows hold ids, counts
    and settings, never a question's words.
  - **Answers on a request on a form** (2026-11-22) are citizen PII. They are written once with the request and never appear in an
    audit row, a log line or an error: `REQUEST_ANSWERS_INVALID` carries field keys and issue codes only. A linked question copies
    the citizen's own file (`users`, by the token's subject or the clerk's chosen citizen) and the client's value for it is refused.
    Staff read the answers on `REQUEST_READ_ROLES`; the citizen reads only their own, with a document number masked to its last
    three characters, and never a paper. `requests/mine/forms` is on `SELF_SERVICE` (a citizen only, their own file values); the
    counter's `requests/forms` and `requests/forms/:formId/prefill` are `REQUEST_HANDLE_ROLES`, the prefill taking the citizen from a
    validated query id. A paper for a question is typed from its bytes and held to the question's own kinds and count.
  - **The citizen's routes**, `requests/mine/…`, are `@SelfService` (on the reviewed `SELF_SERVICE` list): each refuses a
    staff token (`CITIZENS_ONLY`) and reads only the token's subject — the citizen id is never taken
    from a body or a path, and a request id that is not the caller's answers `REQUEST_NOT_FOUND`.
    Filing, uploading and raising the fee are throttled per session (`APP_CONFIG.throttle.submission`
    with a tracker on the `Authorization` header), because per-IP buckets are shared behind nginx (gap
    below). Every id goes through `ParseUUIDPipe`, every body through its `citizen-request` schema.
    While online payment is paused ([open-decisions.md §21](open-decisions.md#21-online-payment-citizen-sign-in-and-notifications-decided-2026-10-13)) the citizen's own
    `requests/mine/:id/bill` answers `ONLINE_PAYMENT_UNAVAILABLE` before anything is locked, numbered
    or written; the counter raises the fee.
  - **Uploads**, the first a citizen can make: `FileInterceptor` caps the size
    (`REQUEST_ATTACHMENT_MAX_BYTES`, 5 MB) and the count (one file) before the handler runs; the type
    is sniffed from the bytes (`sniffAttachment`: JPEG, PNG, WebP, PDF), never the declared MIME or the
    file's name; the object goes to the private documents bucket under
    `{tenantSlug}/requests/{requestId}/{uuid}{ext}` through `REQUEST_FILE_STORAGE` (`IfNoneMatch`, never
    overwritten), and is removed again if its row cannot be written.
  - **Papers are never served back to the portal** (a citizen sees their type and date only). Staff
    open one through a five-minute signed URL, and each opening writes `REQUEST_ATTACHMENT_VIEWED`.
  - Every step writes a Tier 1 audit row. The free text — the purpose, the clerk's statement, a
    rejection reason — stays on the request and out of the audit rows; the rows carry ids, numbers and
    statuses. A rejection after payment moves no money (D5).
- **Transfers and exchange** (`t/:tenantSlug/treasury/transfers`, 2026-10-10). `GET` (the register,
  query through `listTransfersQuerySchema`) and `GET :id` on `TREASURY_READ_ROLES`; `POST` (body
  through `createTransferSchema`, a union on `kind`) on `TREASURY_WORK_ROLES`. Every date in both is a
  day that exists (`businessDay`, the rule the expense, income and day-closing contracts share):
  checked by pattern alone, «2026-10-00» and «2026-13-45» reached the server and answered with a 500
  (review of 2026-10-11); `POST :id/review` on
  `TREASURY_REVIEW_ROLES` — the auditor and the manager, never the accountant who booked it; `POST
  :id/void` stays `TREASURY_ADMIN_ROLES`. Every id through `ParseUUIDPipe`; `GET :id` is declared
  last so `custody/...` is never read as one. The server takes nothing about money from the client
  that it can read itself: the currencies come from the wallets, the rate is derived from the two
  amounts, the official rate and the tolerance from `system_settings`. A custody wallet or a stopped
  one is refused as either end (`TRANSFER_ACCOUNT_NOT_ALLOWED`); the handover keeps its own route.
  The retry key is serialised under a schema-scoped advisory lock and bound to its act
  (`replayTransfer`: wallets, amounts, fee, statement, clerk — another act under it, a handover's
  key included, is `TREASURY_REQUEST_KEY_REUSED`, a cancelled one `TRANSFER_ALREADY_VOID`, a unique
  violation a replay); until the PR #111 review any reuse was answered as a replay of whatever the
  key had produced. The settings row, then both wallets in ascending id order, are locked before
  the fee and the move post, so amount + fee is judged under the lock (pinned by a race test that
  fails without it); a cancellation takes them in the same order. The fee voucher is held to the
  payment order like every voucher (D3). An exchange is judged only against the official rate of
  its own currency (`EXCHANGE_PAIR_UNSUPPORTED` otherwise). Audit rows carry ids, figures and
  rates; the money changer's name and the free-text reasons stay on the document. A fee voucher
  cannot be cancelled alone from the expense register (`EXPENSE_IS_TRANSFER_FEE`). The review is a
  stamp the database writes once (0088); a cancelled transfer is refused before it.
  `route-inventory.spec.ts` pins all four new handlers, and that the accountant never reviews.
- **Opening a wallet** (`POST /treasury/accounts`) is `TREASURY_ADMIN_ROLES`, like activation. The
  wallet opens at zero — nothing posts an opening balance after go-live — and only in the base or
  secondary currency. One wallet per name, kind and currency, serialised
  (`TREASURY_ACCOUNT_NAME_TAKEN`): the dialog's answer can be lost, and a wallet is never deleted.
- **The exchange rule** (the tolerance and the large-exchange threshold) travels with `PATCH
  fees/settings`, whose `FEE_ADMIN_ROLES` include the accountant — the person who books the
  exchanges this rule sends to review. So `FeesService.updateSettings` refuses a change to either by
  anyone but the manager (`EXCHANGE_RULE_MANAGER_ONLY`); the same values sent back pass, so an
  accountant can still save the rest of the section (`exchangeRuleChangeAllowed`, unit-tested), and
  what he sends back is not written, so the settings audit never records him changing it. A citizen
  reads `fees/settings` too, and since task S13 (2026-11-16) `FeesController.getSettings` gives him only
  `CITIZEN_SETTINGS_FIELDS` — the Whish number and the cash office's address and hours, what the portal's
  pay dialog prints — rather than the record less a strip list, which let every field added since
  (the letterhead, the levels table, the numbering, the backup schedule) reach the portal
  (`fees-settings-citizen.spec.ts`). A field joins the list when a portal screen reads it. The portal
  reads it through `getCitizenPortalSettings` (typed `CitizenPortalSettings`, the three fields), never
  through the staff read's cache entry, whose key names the tenant and not who asked.
- **«من حصّل الجابي»** (`GET /treasury/transfers/custody/:collectorId/collections`) names citizens
  and carries their phone and sector, so it stays on the finance *read* roles. That is deliberate and
  it widens nobody's sight: the register itself (`EVERY_STAFF_ROLE`) already shows every staff role
  the same name and number, and treasury-read is a strict subset of it. A relative's number is
  labelled as a relative's, never passed off as the citizen's own. What the row does **not** carry is
  a رقم مرجعي or a national id — those are sign-in credentials, not contact details. The row's exact
  key set is pinned by an integration test, so widening it again stays a decision somebody makes on
  purpose rather than a field that drifts onto a screen.
- **«جولتي»** (`GET /treasury/transfers/custody/mine`) is the only treasury route a collector may
  call, and the only one on `WORKING_STAFF_ROLES` rather than a `TREASURY_*` list. It is safe
  because it is scoped by `user.sub` **in the query** rather than checked afterwards: there is no id
  in the path to tamper with, so it can only ever answer for the person asking. A new route that
  takes a `collectorId` must go back on `TREASURY_READ_ROLES` — `custody/:collectorId/collections`
  does. Granting the collector `TREASURY_READ_ROLES` instead would have handed him the
  municipality's whole ledger to answer a question about his own pocket.
- **Collector custody.** A payment taken at a door credits that collector's own custody wallet, not
  the safe: until someone counts the notes and receives them, the municipality does not have the
  money and its books must not say otherwise.
  - The handover is a transfer, recorded by a different person from the one who collected. The
    service refuses a collector receiving his own custody (`CUSTODY_SELF_RECEIPT`), since anyone
    can be named as the collector on a payment, an accountant included.
  - It cannot exceed what the collector holds, read behind the wallets' locks.
  - The audit row names him by id, never by name, beside what he held before.
  - A refund after he handed the cash in comes out of the safe, never his custody (decision D1).
- **A closed day** (docs/finance.md §7, `t/:tenantSlug/treasury`: `GET counts`, `GET closures`, `GET
  reports/daily` on `TREASURY_READ_ROLES`; `POST counts`, `POST closures` on `TREASURY_WORK_ROLES`;
  `POST closures/reopen` on `TREASURY_ADMIN_ROLES`; every body and query value through a shared zod
  schema). Once the accountant signs a day off, nothing dated on or before it can be written — no
  payment, voucher, transfer or reversal — by the application (`TreasuryLedgerService.post`) or by
  anything else (the 0082 triggers). A closure cannot be deleted, only reopened by the manager with a
  reason that goes into the audit row and onto the printed report, and only the latest closed day. Nor
  can it be rewritten (0087): its day never moves, reopening keeps who closed it, and a count links
  only to its own day's closure. The close carries the counts its dialog showed and is refused
  (`COUNT_CHANGED_SINCE_LOADED`) when someone recounted meanwhile, so the audit row records figures
  the closer saw. `route-inventory.spec.ts` pins the six handlers' roles, reopening among the
  manager-only ones. A
  count is a statement about cash, not a movement of it: a difference is recorded with its reason and
  never posted. The report names staff (who counted, closed, reopened; each collector holding cash)
  and no citizen.
- A money write MUST be safe against double submission on the client (an in-flight guard) and on the
  server (a constraint or idempotent write). A screen keeps its key across every failure and every
  edit, and renews it only when the server confirms the key's act exists (a success, or a code
  saying the key was used — `ACT_RECORDED` in `apps/frontend/lib/request-id.ts`, the one list:
  `TREASURY_REQUEST_KEY_REUSED`, `EXPENSE_ALREADY_VOID`, `INCOME_ALREADY_VOID`, `TRANSFER_ALREADY_VOID`,
  `TRANSACTION_ALREADY_REVERSED`, `PAYMENT_IDEMPOTENCY_KEY_REUSED`, `BULK_SETTLE_REQUEST_REUSED`; the
  commission payout dialog also spends on `INSPECTOR_PAYOUT_REQUEST_REUSED`, `payoutKeyAfterFailure`),
  so a retry is always answered from the first write. A refusal proves only that that attempt wrote
  nothing: renewing on a 429 after a lost answer recorded the payment twice.
  Keys are held outside the form (`heldKey`, per tenant and act, for the life of the tab), so a
  failed background re-read that remounts a screen cannot lose one.
  - A handover is cancelled from its statement row by `SUPER_ADMIN` only (`POST
    /treasury/transfers/:id/void`, `TREASURY_ADMIN_ROLES`; the screen mirrors it with
    `mayVoidTransfer`). The register keeps only ids, days and a flag in its URL, never
    personal data.
  - The server binds a key to its act: wallet, amount and clerk, and for an expense or a
    request also its band, payee and description (a salary also its staff account; income its
    category, description and payer). The same key with anything else is refused
    (`TREASURY_REQUEST_KEY_REUSED`), never answered with somebody else's document.
  - A key whose voucher or handover was cancelled since is refused (`EXPENSE_ALREADY_VOID`,
    `INCOME_ALREADY_VOID`, `TRANSFER_ALREADY_VOID`), so a clerk is never told «سُجّل» for money the register shows as
    returned.

### Tenancy

- The tenant is chosen by the connection, not by a column. Read the client from `TenantContextService`.
  `TenantPrismaFactory` validates schema names (`isTenantSchemaName`, the one rule `tenantSchemaRef`, the
  migrator and the `scripts/db` tools share) and caches one client per schema; `TenantRunner.runAsTenant` is
  the one place a tenant scope is built.
- All raw SQL is schema-qualified with `tenantSchemaRef` / `tenantSchemaPrefix` and binds every value
  as a parameter (`raw-sql-is-schema-qualified.spec.ts`).
- Every cache key carries the tenant slug (`ReportingService` `cacheKey`, `settings:<slug>:…`).
- Background jobs build one tenant scope per tenant through `TenantContextService.run`. They never
  reuse a client across tenants.

### Secrets at rest

- Every env var is declared and validated in `envSchema`; production-only requirements go in its
  `superRefine` after the `NODE_ENV !== 'production'` return.
- MUST NOT commit `.env*` files, keys, dumps or backups. `.gitignore` covers `.env*`, the age key
  names, `*.age` and JSON dumps in `apps/backend/backups`, not every dump format. Agents MUST NOT open
  a `.env` file and MUST NOT print a secret value; work from names.
- `PLATFORM_JWT_SECRET` (at least 32 characters, never equal to `JWT_SECRET`) and `PLATFORM_TOTP_KEY` (32
  random bytes, base64) are set together or not at all, and `envSchema` requires them in production. A person
  makes them and writes them to the server's `.env` ([platform-admin-plan.md](platform-admin-plan.md) §11.5).
  Losing `PLATFORM_TOTP_KEY` loses every operator's factor: re-enrol each with `--reset-totp`.
- There is no `.env.production` on developer machines. Production credentials live only in GitHub
  Environment secrets and on the API host. `JWT_SECRET` MUST differ between staging and production.
- The backup age secret key lives offline, never on a laptop or in a working tree
  ([docs/database-environments.md](database-environments.md), Backups).
- The S3 buckets stay split (private documents, public cadastre; `envSchema` refuses equal names).
  Documents are served only through `createSignedUrl` (300 s) and every view emits `document.viewed`.
- An export or file that carries رقم مرجعي values is a credential dump and is handled as one.

### Client hardening

- Access tokens: `sessionStorage` by default, `localStorage` only with "remember me" (`saveSession`,
  `apps/frontend/lib/session.ts`). Sent as `Authorization: Bearer` by `apiFetch`. MUST NOT put a token
  in a URL. The staff refresh credential is the httpOnly cookie above, which page script cannot read.
- An API read goes through `apiFetch`, never a bare `fetch`, so it carries the token and is renewed
  like the rest. The cadastre map layers (`GET cadastre/assets/:assetName`, not public: any signed-in
  token, `@SelfService`) are read through `fetchCadastreAsset` →
  `getCadastreAsset`, and the API answers them `Cache-Control: private`, so no shared cache keeps a
  signed-in response.
- `dangerouslySetInnerHTML` only with constants or sanitised values (`safeHslTriple`).
- MUST NOT take a redirect target from a query parameter. `window.location.href` only to a URL the
  server built (the Whish checkout) or an internal route.
- The service worker (`apps/frontend/public/sw.js`) caches only same-origin GET shell and static
  assets, and MUST NOT cache API responses. Its caches are named for the build's commit, which the page
  passes in the worker's address (`/sw.js?v=<sha>`; a commit hash is not a secret), so a deploy deletes the
  caches of the one before it.
- Citizen PII is persisted on the device only by design, and whatever is persisted MUST be cleared by
  `clearSession` or explicitly exempted (gap below).
- `NEXT_PUBLIC_*` values are public: they are inlined into the bundle. MUST NOT put a secret there. The
  Mapbox token (`NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN`) is a public token and MUST be URL-restricted
  (**Unverified:** that it is).

## Configuration this repository cannot see

The largest hole is not in the code. `pnpm db:check` cannot see Vercel, GitHub or the API host, and
neither can any test.

- **Vercel hosts the portal only.** The API left Vercel for Lightsail. The portal's `NEXT_PUBLIC_*`
  variables (`NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_SENTRY_DSN`, `NEXT_PUBLIC_SENTRY_ENVIRONMENT`,
  `NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN`) are baked into the bundle at build time, and `SENTRY_AUTH_TOKEN`,
  `SENTRY_ORG`, `SENTRY_PROJECT` are read by the build. Every variable that names an API, a database, a
  bucket or a signing secret MUST be scoped to ONE Vercel environment, so a preview can never reach
  production. **Unverified:** [docs/database-environments.md](database-environments.md) records
  `NEXT_PUBLIC_API_URL` as shared between preview and production, so preview builds call the production
  API. **Unverified:** whether the retired Vercel API project still exists; if it does, its variables
  still name databases and secrets, and they MUST be deleted or scoped.
- **The API host.** The API reads `/var/www/municipality-app-releases/shared/backend/.env`, which
  `deploy-backend.yml` links into each release, plus pm2's ecosystem config. nginx terminates TLS and
  proxies to Node. None of these is in the repository. `NODE_ENV`, `SCHEDULER_ENABLED`,
  `METRICS_TOKEN`, `REDIS_URL`, `CORS_ORIGINS` and the instance count are decided there.
- **GitHub.** Environment secrets in `db-staging` and `db-production` hold the database URLs, the backup
  public key and the backup AWS keys. Repository secrets hold `SSH_HOST`, `SSH_USER`, `SSH_PRIVATE_KEY`
  and `SSH_KNOWN_HOSTS`. Environment reviewers and branch protection decide whether a push to `main`
  migrates and deploys production unattended. As read from the GitHub API on 2026-10-03: `db-production`
  and `db-staging` carry a branch policy and no required reviewer, and branch protection on `main`
  requires one approving review and no status check. Each secret belongs to exactly one environment; a
  production credential MUST NOT be readable by a job that runs for staging or for pull requests.
- **AWS and the rest.** S3 bucket policies (Block Public Access on the documents bucket), the backup IAM
  user's policy, the Mapbox token's URL restrictions, Sentry project settings, DNS.
- **Verify by reading back.** After changing any of these, read the setting back (names, scopes, flags;
  never values) and report what you read. Values are baked in when the process starts or the bundle is
  built: a running Vercel deployment keeps the old values until it is rebuilt, and the API keeps them
  until pm2 reloads it. Check the live deployment, not only the dashboard.
- Changing any of these is a deploy. Do it only when asked. The secrets table is in
  [docs/database-environments.md](database-environments.md); the incident behind this section is
  [docs/incidents.md](incidents.md) #5.

## Checklists

**New endpoint**
1. `@Controller('t/:tenantSlug/<area>')`, so tenant resolution and the token-tenant check apply.
   Copy `CorrectionsController`.
2. `@Roles(...)` on every handler, or `@SelfService('<reason>')` for the caller's own record: that
   route checks `user.kind` and scopes by `user.sub` in the query, and goes on `SELF_SERVICE` in
   `route-inventory.spec.ts`. With neither, `RolesGuard` answers 403. A `@Public()` route has a comment, its own credential check and a `@Throttle`.
3. Body through `ZodValidationPipe` with a shared schema; ids through `ParseUUIDPipe`; query values
   parsed and clamped.
4. `@Throttle` if it checks or mints a credential, sends SMS or mail, or is public.
5. Domain errors only; no PII in log lines; an audit event for every change, and for every read of
   identity documents or export of citizen data.
6. A test proving a citizen token and another tenant's token are refused (`tenant-isolation.spec.ts` style).

**New page or route handler (frontend)**
1. Data through `apiFetch` with the session token, via `useStaffQuery`. Never a token in a URL.
2. No `dangerouslySetInnerHTML`, no redirect target from a query parameter, no new `connect-src` host.
3. Nothing citizen-identifying persisted on the device unless it is cleared by `clearSession`.
4. Role gating in the page only hides controls; the server's `@Roles` is the enforcement.

**New client-to-server call**
1. Request and response types from `packages/shared-schemas`. Errors surface as `ApiRequestError`;
   `logApiError` writes to the console and forwards 5xx and non-API errors to Sentry.
2. Ids are UUIDs or encoded; search terms go in tab sessionStorage, never in `?q=`.
3. The call goes to `NEXT_PUBLIC_API_URL` only. Any other origin needs a CSP change and a review.

**Before release**
1. `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm db:check` pass, and the `ci.yml` job `audit`
   (`pnpm audit --prod --audit-level high`) is green.
2. Every new env var is in `envSchema` and set, scoped, on the host or in Vercel
   ([Configuration this repository cannot see](#configuration-this-repository-cannot-see)).
3. Migrations are additive and their PR merged first ([docs/database.md](database.md#migrations)).
4. No new `@Public()`, and no new route without `@Roles` or a kind check. Grep the diff for
   `@Get`, `@Post`, `@Patch`, `@Put`, `@Delete` against `@Roles`.
5. `NODE_ENV=production` on the target. It decides `devCode`, `OTP_ENABLED` and the S3 requirements,
   and since 2026-11-15 the API refuses to boot without it.

## Known gaps

Verified in the code at the commit above. Fix a gap and remove its row **in the same PR**; find one and
add a row. Severity is the harm if exploited today.

| Severity | Gap | Evidence (path + symbol) | Fix |
|---|---|---|---|
| High | SUPER_ADMIN 2FA is not enforced. `User.requiresTotp` has no readers, and a spec asserts an unenrolled SUPER_ADMIN signs in | `domain/entities/user.entity.ts` `requiresTotp`; `IdentityService` `challengeTotp`; `staff-login.spec.ts` | Decide (Undecided below). If mandatory, issue an enrolment-only session until confirmed |
| Medium | The client address and the shared count rest on the box's configuration, which nothing here can read. `trust proxy` (`loopback`, SEC-04) gives `request.ip` from `X-Forwarded-For`; if nginx does not send it, `request.ip` is still nginx's address, every per-address bucket is one bucket for everyone (staff sign-in: 5 a minute across all staff), and sign-in audit IPs are nginx's. Without `REDIS_URL`, each pm2 process counts on its own. **Unverified:** both | nginx on the Lightsail box (`proxy_set_header`); `/var/www/municipality-app-releases/shared/backend/.env` (`REDIS_URL`); `APP_CONFIG.http.trustProxy`; `RedisThrottlerStorage` | Confirm `proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;` in the API's server block and that `REDIS_URL` names a Redis on the box, then remove this row |
| High | Single-factor citizen login: the رقم مرجعي alone opens a 7-day session that reads phone, mother's name, nationality, resident status and marital status. Distributed guessing needs to hit any one citizen, not a chosen one | `AuthController.openByReference`; `IdentityService.loginByReferenceOnly`; `referenceOnlyLoginSchema` (`fee.schema.ts`); `CitizenController.mySummary` | **Accepted** by the product owner, 2026-10-13 ([open-decisions.md §21](open-decisions.md#21-online-payment-citizen-sign-in-and-notifications-decided-2026-10-13)): no OTP and no second factor, so elderly citizens can sign in; a CAPTCHA or a code would add the step this rules out. Measures that add no step for the citizen (a per-tenant failure budget, alerting, a narrower session) are **Undecided** |
| High | The CSV export carries `reference_number` (a login credential) with `phone`, the relative's `contact_phone_relative` and `resident_status` for every citizen. Narrowed to `SUPER_ADMIN` and `AUDITOR` (`REGISTER_EXPORT_ROLES`; «مشاهد فقط» was admitted until 2026-10-06) | `ReportingService.exportCsv`; `DashboardController.exportCsv` | Drop the column, or gate it behind its own permission and audit |
| Medium | Audit rows written before the masking change still hold citizens' رقم مرجعي in plaintext (`CITIZEN_MERGED` / `CITIZEN_MERGED_INTO` `after.other.referenceNumber`, `CITIZEN_DELETED` `before.referenceNumber`). The table is append-only, so they cannot be edited, and anyone who can read the audit log can sign in as those citizens | `audit_log_entries`, rows with those actions; the append-only trigger from `0001_init` | **Undecided:** reissue the affected citizens' references (the leaked ones then sign nobody in), and whether a documented data correction may redact the old rows |
| High | A gitignored age secret-key file sits in a developer machine's working tree | `.gitignore` age-key entries; confirmed with `git check-ignore`, not opened | Move it offline (password manager) and delete the file. Never open it |
| Medium | Reference-only citizen sign-in (the sign-in decided on 2026-10-13, open-decisions §21) lets whoever holds a citizen's رقم مرجعي act as that citizen on the municipal requests: file a request, upload papers to it, cancel an unbilled one (and raise its fee, once online payment reopens); and, on `/payments`, which «ملفّي» links, report a Whish transfer on any of the citizen's open bills, sending it to review until a clerk answers (the report §21 keeps). Mitigated, not closed: papers are never served back to the portal, an online request carries an identity copy before its fee can be paid, a paper is collected only against the original identity card, and filing is throttled per session | `CitizenRequestsController` `requests/mine/…`; `AuthController` `citizen/reference/open` | **Accepted** with the sign-in decision ([open-decisions.md §21](open-decisions.md#21-online-payment-citizen-sign-in-and-notifications-decided-2026-10-13), 2026-10-13): the mitigations above stay, and no second factor is planned |
| Medium | The reverse proxy's access log records every request line with its query string, so a register or request-queue search for a name, a phone or a رقم مرجعي is written there. **Unverified:** the nginx `log_format` on the host (configured outside this repository) | nginx on the Lightsail box (outside the repo); `GET …?search=` on the register, the payments list, the treasury registers and `GET requests` | Log `$uri` rather than `$request` in the access log, or move searches to a POST body |
| Medium | Field-device PII at rest: the offline queue and the citizen draft hold full records in plaintext and survive sign-out. A queued record revised after a send that may have landed (`inDoubt`), and then answered as already filed, is kept, blocked, with that file's id (`citizenId`), until the officer discards it | `apps/frontend/lib/offline-db.ts` `QueuedSubmission`; `apps/frontend/lib/citizen-draft.ts` `KEY_PREFIX`; `apps/frontend/lib/session.ts` `clearSession` | Decide (Undecided): encrypt per session, and/or clear on sign-out and on user switch |
| Medium | One database role per environment runs both the API and migrations across every tenant schema, so one SQL bug can reach every municipality | `scripts/db/targets.mjs` `TARGETS` (one `user` checked for `DATABASE_URL` and `DIRECT_URL`) | A DML-only runtime role and a separate migration role; consider per-tenant roles (Undecided) |
| Medium | The box's SSH key is still a repository secret: any workflow on any branch could read `SSH_PRIVATE_KEY`, `SSH_HOST`, `SSH_USER` and `SSH_KNOWN_HOSTS`. The workflows are ready for the move (SEC-09: the deploy and the rollback run in `db-production`, the tunnel in `db-production` or `db-staging`), but the secrets are set in GitHub, outside this repository. Branch protection on `main` requires no status check either; the deploy now runs CI and the audit itself before it migrates, so that is defence in depth, not the gate | GitHub repository secrets; `.github/workflows/deploy-backend.yml`, `rollback-production.yml`, `migrate-database.yml` | Add the four `SSH_*` secrets to `db-production` and `db-staging`, delete the repository copies, and read the names back; optionally require the CI and audit checks on `main` |
| Medium | TOTP secrets are stored in plaintext, so every dump carries them | tenant `schema.prisma` `User.totpSecret`; `PrismaUserRepository.saveTotpSecret` | Envelope-encrypt with an app key, or accept and document (Undecided) |
| Medium | 21 of the read-only agent role's 26 views are `SELECT *`, so `readonly_claude.property_entries` exposes `landlordPhone`. `readonly_claude.registrations.referenceNumber` is the filing's own number, minted separately from the citizen's login reference (`RegistrationService.submit`), so it is not a credential | `scripts/db/setup-claude-ro.sql` | Column allowlists per view |
| Medium | `reissue-references` prints `old,new,name,phone` for every citizen to stdout, and its comment expects the run to be redirected to a file: a list of live credentials with phone numbers | `apps/backend/src/scripts/reissue-references.ts` `reissueReferences` | Decide (Undecided below); meanwhile handle the output as a credential dump and delete it once citizens are notified |
| Low | Anonymous property-number lookup returns `registeredCount` and parcel coordinates, enumerable at the default rate | `RegistrationController.checkPropertyNumber` (`@Public()`); `RegistrationService.checkPropertyNumber` | Staff-only with `@Roles` (Undecided: its comment calls the cadastre a public register) |
| Low | «إلغاء الربط» in `CitizenEditor`'s property card is gated only on a token and a card id, not a role — any role that reaches the editor sees the button, though the server's route (`LANDLORD_LINK_ANSWER_ROLES`) refuses a collector. Mitigated today: `CitizenEditor`'s own gate (`CITIZEN_EDITOR_ROLES`) keeps a collector out of the editor entirely, so the button is never reached by a role it would fail for; found 2026-11-23 while replacing the screens' copied role lists (DRY-12, logged as SEC-13 in `docs/cleanup-sprint-2026-11-23/audit.md`) | `apps/frontend/components/citizen/property-card.tsx` (the «إلغاء الربط» `Button`, gated on `token && draft.id` alone); `canAnswerLandlord` is threaded in and used elsewhere on the same card | Gate the button on `canAnswerLandlord` too, then `CITIZEN_EDITOR_ROLES` can widen to match `CITIZEN_RECORD_EDIT_ROLES` (the collector included) |
| Low | `GET cases?propertyNumber=` reads its filter raw: unbounded, and compared as stored, so a رقم العقار typed in Arabic digits misses a case saved in Latin ones (SEC-14, found during SEC-06) | `CasesController.list`; `PrismaCaseRepository` `caseWhere` | Bound it as the path params are (`propertyNumberParamSchema`), and compare digit-folded on both sides (`parcelNumberKey`, docs/gotchas.md) |
| Medium | A collector can keep cash and record the bill as `WHISH_MONEY` with an invented reference (D13 lets him record a Whish transfer made at the door). B2 refuses only a reference already on a receipt, and nothing compares a counter-entered Whish reference with the provider's record, so the bill reads PAID, his custody owes nothing and the Whish wallet is overstated. Re-read 2026-11-15 (task S8): unchanged, and wider than the collector. Every counter role may record `WHISH_MONEY` with a reference nothing checks — the single settle (`FEE_SETTLE_ROLES`) and the settlement of several bills (`BULK_SETTLE_ROLES`, the manager and the accountant) — and cash kept that way is missing from no count: the safe and the custody were never told of it, and only the Whish wallet reads high. A collector is the case that matters most because no one sees him take it | `FeesService.settleInPerson` (the COLLECTOR branch and the rest); `PaymentSettlementService.settle` (`lockExternalRef`, B2 only); no reconciliation of `payment_transactions.externalRef` against Whish | **Undecided** ([open-decisions.md](open-decisions.md) §22.1): send a collector's Whish entry to finance confirmation, or reconcile against the provider |
| Low | A Whish success set aside unbanked (`MISMATCHED`, finance audit B5) is visible only in the audit log (`WHISH_CHECKOUT_MISMATCHED`) and, when the checkout put the bill under review, in the review queue, where confirming it is refused (`PAYMENT_CHECKOUT_MISMATCHED`) but nothing shows why before the press: no screen lists such checkouts, so one whose bill was settled another way meanwhile (the citizen paid twice) waits on someone reading the audit log. Re-read 2026-11-15 (task S8): still no list and no route reads `whish_checkouts` by state. Dormant while online payment is paused: `startWhishCheckout` refuses (`ONLINE_PAYMENT_UNAVAILABLE`), so no checkout starts and none can be set aside | `WhishCheckoutService.markWhishCheckoutMismatched`; `whish_checkouts.state` | A «دفعات Whish تحتاج مراجعة» list for `PAYMENT_REVIEW_READ_ROLES`, with the refund decision, built before online payment reopens ([open-decisions.md](open-decisions.md) §21's steps do not name it yet) |
| Low | A session token without issuer and audience is still accepted: phase 1 of the S18 rollout, so the tokens minted before the deploy keep working (HS256 is pinned, and a wrong issuer or audience is refused) | `session-token.ts` `SESSION_TOKEN_CLAIMS_REQUIRED` | Set it true once the deploy that signs the claims is older than the longest session the host allows, and sign the guard spec's tokens with `sessionSignOptions` |
| Low | `WHISH_API_URL`, `WHISH_API_KEY`, `WHISH_WEBHOOK_SECRET` have no pair rule or URL check at boot. Declared in `envSchema` since S18 (2026-11-16), so a value in a deployed `.env` reaches the gateway; `WHISH_PROVIDER_WIRED` (false until `postCheckout` is written) keeps the gateway closed whatever is set | `envSchema`; `WhishGatewayService` | Add the pair rule (the URL with the key, the webhook secret with them) and the URL check in the change that writes `postCheckout` (open-decisions §21) |
| Low | The dormant document upload trusts the client-declared MIME type; no route calls it today. Re-read 2026-11-15 (task S8): still dormant (`DocumentController` serves two GETs, and nothing calls `attachToRegistration`) and still judged on `file.mimeType`. The key already carries the tenant: `{tenantSlug}/{citizenId}/{registrationId}/…` (`S3StorageService`) | `DocumentService.attachToRegistration`; `Document.assertUploadable` | When revived: type the bytes with `sniffAttachment` (`application/common/file-sniff.ts`), as municipal requests do, and cap the size in the interceptor |

## Done well (keep these)

- Authentication is deny-by-default with an explicit `@Public()` opt-out, and the guards run throttle,
  then JWT, then roles (`PresentationModule`).
- The token's tenant is compared with the URL's on every request (`JwtAuthGuard`), proven by
  `tenant-isolation.spec.ts` on the guard and by `cross-tenant-routes.spec.ts` on every mounted route
  over HTTP.
- Sessions are revocable: `tokenVersion` is checked on every request with a 30 s cache
  (`SessionRevocationService.isCurrent`), deactivated users count as revoked, and refresh re-reads the role.
- Tenant isolation by connection (`TenantPrismaFactory`, `isTenantSchemaName`), with no tenant parameter
  to pass wrongly, and raw SQL that must be schema-qualified (`raw-sql-is-schema-qualified.spec.ts`).
- Staff login: constant work for unknown emails (`ABSENT_PASSWORD_HASH`), one shared error sentence,
  TOTP replay guard on the code's own step (`recordTotpStep`) with a per-account lockout after wrong
  codes, reset tokens on a derived key and single-use through `tokenVersion`.
- OTP: CSPRNG codes, bcrypt-hashed, capped attempts and hourly volume (`APP_CONFIG.otp`), and OTP-off
  refused in production by `envSchema`.
- CSPRNG references (`ReferenceNumber.generate`), with `reissue-references` for the older corpus.
- The error filter never sends stack traces or Prisma text, and every response carries a correlation id.
- Sentry is allowlist-scrubbed (`scrubEvent`, `SAFE_HEADERS`, `redactUrl`), with no Replay and no
  tracing, and the portal reaches it through a tunnel instead of a CSP hole.
- `/metrics` is closed unless `METRICS_TOKEN` is set and compares in constant time; the Whish callback
  is an HMAC over the raw bytes, compared in constant time, and fails closed without a secret.
- S3: split buckets enforced by `envSchema`, 300 s presigned reads after a `HeadObject`, `IfNoneMatch`
  on writes, and a `document.viewed` audit event.
- CSV formula-injection guard (`csvCell`, one copy in `@mechanization/shared-schemas` since DRY-04, spec
  `apps/backend/src/application/common/csv-cell.spec.ts`) in both apps, and the export is audited (`report.exported`).
- Who may reach every route is a test, not a convention: `route-inventory.spec.ts` discovers the
  controllers on disk and checks `@Roles`, the reviewed `@SelfService` routes and the «مشاهد فقط»
  boundary; `RolesGuard` refuses a route that declares neither (SEC-10).
- Portal: nonce CSP with `strict-dynamic`, an enumerated `connect-src`, `frame-ancestors 'none'`, HSTS,
  sessions in `sessionStorage` by default, and a service worker that never caches the API.
- Environment safety: `scripts/db/targets.mjs` pins database and role per target, the seed refuses
  non-local databases, and `migrate-database.yml` uses environment-scoped secrets, pinned host keys, a
  backup before migrating, and shredded credentials.
- Append-only triggers on `audit_log_entries` and the payment ledger; non-root `USER` in both
  Dockerfiles; `pnpm.overrides` for transitive CVEs and a CI `audit` job.

## Undecided

These need a human. Long-running product decisions live in [docs/open-decisions.md](open-decisions.md).

- **Reference-only citizen login, beyond the decision of 2026-10-13.** The single factor stays
  ([open-decisions.md §21](open-decisions.md#21-online-payment-citizen-sign-in-and-notifications-decided-2026-10-13)). Should such a session read less, or should a per-tenant failure
  budget or alerting be added? None of these adds a step for the citizen.
- **SUPER_ADMIN TOTP.** Mandatory with an enrolment-only session, or officially optional? The comments
  (`User.requiresTotp`, `IdentityService.challengeTotp`) say what the code does today and point here (ARCH-16):
  if optional, `requiresTotp` goes; if mandatory, sign-in reads it.
- **Offline PII on field devices.** Encrypt the queue and drafts, clear them on sign-out or user switch,
  or accept the risk because field work must not be lost?
- **Credentials in exports.** Should `exportCsv` carry `reference_number`? Should `reissue-references`
  print credentials to stdout?
- **«مشاهد فقط» and identity documents.** The head's account reads citizens and their data (decision of
  2026-10-05) but is not given the scanned identity documents, which `PR #88` already withheld. Whether
  "their data" includes the scans is for the product owner
  ([docs/open-decisions.md](open-decisions.md)).
- **Credentials at rest.** Hash-index `users.referenceNumber` (receipts need the plaintext)? Encrypt `totpSecret`?
- **Database privileges.** Split the runtime role from the migration role; per-tenant roles?
- **Production data in CI.** The pre-migration restore rehearsal loads a plaintext production dump into
  a GitHub-hosted runner. Acceptable, or rehearse on the box?
- **New SUPER_ADMIN secrets.** A SUPER_ADMIN who creates another receives that admin's TOTP secret.
  Should the new admin self-enrol instead?
- **The retired Supabase production project** still holds a full copy of the register
  (`LEGACY_SUPABASE_REFS` comment in `scripts/db/targets.mjs`). When is it deleted?
- **Self-review of an exchange.** The manager may approve the review of an exchange he booked
  himself. Refuse it, at the cost of a municipality with no auditor never clearing his flags?
  ([docs/open-decisions.md](open-decisions.md) §18.)

## Unverified

- The nginx config and its `X-Forwarded-For` handling; pm2's instance count and cluster mode.
- `NODE_ENV`, `REDIS_URL`, SMTP and `CORS_ORIGINS` values on the production and staging hosts, and
  whether a staging API process exists. Since S18 (2026-11-16) a process with `NODE_ENV=production`
  refuses to boot unless every `CORS_ORIGINS` entry is an https origin: read both hosts' values before
  the release that carries it.
- Whether `reissue-references` was run on production (the pre-CSPRNG corpus is predictable).
- Whether the retired Supabase projects are deleted, and whether the backup IAM user's write-only
  policy is applied.
- S3 Block Public Access on the documents bucket; the Mapbox token's URL restrictions; TLS and HSTS
  settings at nginx.
