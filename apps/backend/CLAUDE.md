# apps/backend — the NestJS API

Last verified against the code: `feat/feature-annotations` (on `feat/platform-shared-schemas`): `@Feature` and `@CoreFeature` on all 33 tenant controllers and the eleven handlers whose feature is not their controller's, held by `route-inventory.spec.ts`; metadata only, no guard registered, 2026-12-04; `feat/platform-shared-schemas` (on `chore/migration-registry-0002`): `RESERVED_TENANT_SLUGS` and `isReservedTenantSlug` in `domain/value-objects/tenant-schema-name.ts`, held to their two copies by `tenant-schema-name.spec.ts`; nothing refuses a reserved slug yet, 2026-12-04; `feat/day3ati-staff-roles` (on `chore/migration-0124`, `develop@c453c379`): a staff account's Day3ati role chosen and stored (0124/0125): `Day3atiRolesService`, `GET staff/day3ati-roles`, `listRoles`, `planStaffSync` on the stored role, `NewsEditorGuard`, the complaints and News checks on the role's permissions, `staff:create --day3ati-role`, four `STAFF_DAY3ATI_*` codes and `NEWS_NOT_AN_EDITOR`, 2026-12-02; `feat/complaints-integration` (on `develop@a0bfcec9`): «الشكاوى» (the complaints client, services, officer guard and routes), the staff switch (0123), the Day3ati role sync for complaints officers, 2026-12-01; `fix/day3ati-staff-create-sync` (on `develop@a0bfcec9`): `staff:create` sends the new account to Day3ati, 2026-12-01; `chore/merge-train-2026-12-01` (on `develop@a0bfcec9`: the cleanup sprint's page passes #270–#285, #286, and the request forms #194 on `0120`–`0122`): `RequestFormsController` takes `@CurrentActor()` like every staff route (#194 predated DRY-01 and built its actor with a local `staff()`), `requests/mine/forms` is `@SelfService`, and the counter's `POST requests` and staff paper upload take the actor; the request types' service methods and routes gone with F1, 2026-12-01; `feat/request-forms-no-builtins` (on `feat/request-forms-fill`): the built-in request types removed (F1, decided 2026-11-22) — `GET requests/types`, `PUT requests/types/:type`, `GET requests/mine/types` and the typed bodies gone, `POST requests` and `POST requests/mine` take a form body only, the queue filters by `?formId=`, the staff view carries `requiresNoDues`; `feat/request-forms-no-builtins` (on `feat/request-forms-fill`): the dues check as a setting of a form (`request_forms.requiresNoDues`, `0115`, F13): `approve` refuses while the property owes, for the built-in clearance and for any form that sets it, 2026-11-22; `feat/request-forms-fill` (on `feat/request-forms-builder`): the request views carry a paper's question (`fieldLabelAr`/`En`), a choice answer's words (`display`) and, for staff, the form's `statementTemplate`, 2026-11-22; `feat/request-forms-submit` (on `feat/request-forms-admin-api`): a request filed on a form — `RequestAnswersService`, `request-answers.plan.ts`, `CitizenRequestsService` delegating its answers, fee, papers and views, `GET requests/mine/forms`, `GET requests/forms`, `GET requests/forms/:formId/prefill`, `fieldKey` on uploads, the merge's open key and the bill's request reference, 2026-11-22; `feat/request-forms-admin-api` (on `feat/request-forms-contract`): the request form routes (`t/:tenantSlug/request-forms`, `RequestFormsController`, `RequestFormsService`, `request-form.plan.ts`), 2026-11-22; `refactor/cleanup-pag-03-cases-server-paging` (on `refactor/cleanup-page-10-case-editor`, cleanup sprint PAG-03): `GET cases` narrows for the cases page — `caseTypes` (comma-separated, through the new `optionalListOf`), `zoneId` (`UuidPipe`; the sector's `Zone.parcelNumbers`, an unknown sector matching nothing), `buildingCode` (part of it, any case) and `search` (notes, neighbourhood, رقم العقار), composed under `AND` with the old filters (`caseWhere`, `PrismaCaseRepository.zoneParcels`) — and `GET cases/summary` (`CasesService.summary`, `CaseRepository.counts`: the register's cases by type, resolved, and resolved naming a citizen; `EVERY_STAFF_ROLE`, pinned for «مشاهد فقط» in `route-inventory.spec.ts`), suites `cases-server-paging.integration.spec.ts`, `paged-lists.spec.ts`, `query-params.spec.ts`, 2026-12-01; `feat/map-loading-news-gate-quality-tables` (on `develop@671db9e4`): what the frontend does with `GET news/availability` (rows only on a yes), and the News client's stale «still to do», 2026-11-30; `fix/cleanup-submit-08-perf-01-03` (on `chore/cleanup-dead-08-12`, #261, with #262 and #263 merged in): the census retry keys on `CasesService.create`, `UnitVisitsService.logVisit` and `DamageService.record` (0117, SUBMIT-08: `replayed`, three `*_REQUEST_KEY_REUSED` codes, `CaseRepository.findByClientRequestId`); `TransfersService.listBetweenWallets` and `TRANSFER_LIST_ORDER` (PERF-01); `GET treasury/movements` without `totals` and `days` (PERF-02), 2026-11-29; `chore/cleanup-dead-08-12` (on `chore/cleanup-dead-01-05-15-17`, #260): the Supabase adapters, `SUPABASE_AUTH_SERVICE`, `SUPABASE_*` and `@supabase/supabase-js` deleted (DEAD-08); the Vercel runtime (`serverless.ts`, `api/index.js`, `vercel.json`, `public/index.html`), `InternalCronController` and `CRON_SECRET` deleted, `SCHEDULER_ENABLED` unset meaning on (DEAD-09); `BackupController`, `BackupService`, the `backup.restored` event, `APP_CONFIG.transactions.backupRestore` and the eleven `BACKUP_*` codes deleted (DEAD-10); `backups/dump-tenant.js` and `src/scripts/reset-2fa.ts` deleted (DEAD-11); `numberingSequences` and `backupSchedule` out of `FeesService`'s settings (DEAD-12), 2026-11-29; `chore/cleanup-dead-01-05-15-17` (on `refactor/cleanup-arch-15-16-21-22-24`, #259): `qrcode`, `test:e2e` and the `@shared/*` alias gone, `deleteOutDir: true` (DEAD-01, DEAD-03, DEAD-05); `APP_CONFIG.tenantRoutePattern`, `OtpService.pruneExpired` and `OtpRepository.deleteExpired` deleted (DEAD-02); the shared body types on the auth, fees and arrears controllers and `ApiErrorBody` on the filter (DEAD-15); `export` only where something imports it (DEAD-16); `GET fees/titles`, `GET buildings/units/:unitId/visits` and `PATCH buildings/:id`, which no client called, deleted (DEAD-17), 2026-11-29; `refactor/cleanup-arch-15-16-21-22-24` (on `refactor/cleanup-arch-10-14-err-03`, #258): event names and payloads in `application/common/events.ts` (`EVENTS`, `EventPayloads`, `publish`, `publishAll`, `markedAudited`, `@OnAppEvent`), the domain's own two in `domain/entities/domain-events.ts`, held by `events.spec.ts` (ARCH-15); the comments that contradicted the code rewritten, `User.requiresTotp` saying nothing reads it (ARCH-16); the tenant `schema.prisma` held to the migrations by `tenant-schema-drift.integration.spec.ts` (ARCH-24); the Dockerfile's Node from `.nvmrc` (ARCH-21), 2026-11-28; `refactor/cleanup-arch-10-14-err-03` (on `refactor/cleanup-arch-04-05-06-08-09`, #257): every service actor typed `StaffActor` and its role casts gone (ARCH-10); the building services typed against the shared enums, no `as never` left in them (ARCH-11); every refusal coded, `no-prose-throws.spec.ts` in place of the ratchet (ARCH-12 to ARCH-14); `payoutRefusal` a coded refusal (ERR-03), 2026-11-28; `refactor/cleanup-arch-04-05-06-08-09` (on `fix/cleanup-sec-04-06-07-09-12`, #256): `readInTenantSnapshot` for the reads whose figures must agree, the treasury's three, `listAllPayments` and the citizen lists on it (ARCH-06, ARCH-04); `CitizensService.update`, `PrismaDocumentRepository.saveMany` and `PrismaParcelRepository.replaceAll` on `runInTenantTransaction`, the four bare `$transaction` left each named with its reason (ARCH-04, ARCH-05); the search fold in `domain/value-objects/search-terms.ts` (ARCH-08); `CadastreAssetsService`, `kmz-parser` and `parcel-geometry` in `application/features/cadastre`, `house-card-guard` and `earnings-registrations` allowed with their reasons, the rule held by `src/layer-imports.spec.ts` (ARCH-09), 2026-11-28; `fix/cleanup-sec-04-06-07-09-12` (on `refactor/cleanup-god-11-13-pag-06-07`, #255): `trust proxy` `loopback` (`APP_CONFIG.http.trustProxy`), `RedisThrottlerStorage`, `THROTTLERS` with the per-account `staffAccount` and `@CountPerStaffAccount()` on staff sign-in (SEC-04); the audit filters by shape and `propertyNumberParamSchema` on the two property-number params, `isUuid` (SEC-06); `DEFAULT_THROTTLE` or `@SkipThrottle()` on every public route, held by `route-inventory.spec.ts` (SEC-07); `PUBLIC_API_URL` / `PUBLIC_PORTAL_URL` and `NODE_APP_INSTANCE` through `envSchema`, `APP_CONFIG.publicApiUrl` / `publicPortalUrl` gone (SEC-12), 2026-11-28; `refactor/cleanup-god-11-13-pag-06-07` (on `refactor/cleanup-god-06-10`, #254): `CitizenImportService` out of `CitizensService` (GOD-11), `CitizenProfileService` out of `ReportingService` with `dashboardCacheKey` (GOD-12), `CitizenLandlordLinksController` out of `CitizenController`, registered before it (GOD-13), every body through a `ZodValidationPipe` and pinned (SEC-03), `GET arrears/batches` and `GET arrears/lines/unmatched` paged with their totals (PAG-06), `APP_CONFIG.pagination` (PAG-07), 2026-11-28; `refactor/cleanup-god-06-10` (on `refactor/cleanup-god-01-05-arch-03`, #253, with #198 merged in): `UnitVisitsService` and `UnitsService` out of `BuildingsService` (GOD-06, GOD-07), `LandlordUnlinkService` and `LandlordLinkQueueService` out of `LandlordLinkService` (GOD-08, GOD-09), `CitizenDuplicatesService` out of `CitizensService` (GOD-10), 2026-11-27; `fix/pag-01-owner-link-page` (on `develop@5bf5856a`): `GET citizens/landlord-links` reads its page through `queryLimit` / `queryOffset` like every other paged route (audit PAG-01), 2026-11-23; `refactor/cleanup-god-01-05-arch-03` (on `develop@5bf5856a` with #228, #230, #236, #239 and #252 merged in): `FeesService` split into `FeeNoticesService`, `RecurringBillingService`, `BillLifecycleService` and `WhishCheckoutService` (GOD-01 to GOD-04), `OccupancyWritesService` out of `BuildingsService` (GOD-05), `BuildingsService` on `runInTenantTransaction` with `atomic` an alias (ARCH-03), `fee-services.testing.ts`, 2026-11-27; `fix/cleanup-dry-07-11` (on `develop@5bf5856`): `APP_CONFIG` in `application/common` (ARCH-07); schema defaults read with `getOrThrow`, `SMTP_PORT` defaulted in `envSchema` (DRY-07); `APP_CONFIG.throttle.default`, `.http`, `.cache`, `.transactions`, `.locks` and `setLocalLockTimeout`, `TENANT_TRANSACTION_DEFAULTS` (DRY-08); `TenantRunner.runAsTenant` (DRY-09); `isTenantSchemaName` in `domain/value-objects/tenant-schema-name.ts` (DRY-10), 2026-11-27; `fix/cleanup-nav-01-08-err-04-pag-02-04` (on `develop@5bf5856a`): the block-driven refusals coded (ERR-04: `refusedBy`, a block's `refusal`), `GET cases` and `GET fees/notices` paged (PAG-02, PAG-04: `CaseRepository.findPage`, `FeesService.listNotices`'s page), `cases.service.ts`'s throws coded, the ratchet at 184, 2026-11-25; `fix/cleanup-dry-02-06` (on `develop@5bf5856a`): Prisma error codes matched in `infrastructure/prisma/prisma-errors.ts` alone (`treasury/retry-key.ts` deleted), `buildingSuffixLockKey` and tagged `$executeRaw` for the census locks, the Sentry scrubber and `csvCell` from shared-schemas, `municipalDayStart` from `cash-policy` (DRY-02 to DRY-06), 2026-11-24; `fix/cleanup-sec-10-dead-18-dry-01` (on `develop@5bf5856`): `@SelfService` and the fail-closed `RolesGuard` (SEC-10); `StaffActor` and `@CurrentActor()` in place of every inline actor (DRY-01); `pnpm lint:unused` (DEAD-18), 2026-11-24; `fix/cleanup-arch-01-sec-05-sec-02` (on `chore/migration-0116`, `develop@5bf5856a`): `FeesService` off the bare `$transaction` (audit ARCH-01); the 5xx log line and stack redacted, SMTP recipients and the dev SMS line masked (SEC-05); 2FA enrolment and removal re-authenticated, the confirmed factor kept until its replacement is confirmed (`totpPendingSecret`), every session ended after (SEC-02); `LEGACY_PROSE_THROWS` 196, 2026-11-24; `feat/arrears-lump-sum` (on `develop@ff70e839`): «رصيد إجمالي», old debts' decision 15 — a lump sum filed under the year before the cutoff by `planArrearsImport`, one mode per citizen × رقم العقار (`liveModesOf`, `propertyModeKey`, `conflictsWithMode`, the context's `liveModes`), the single line's retry matched without a year, `ARREARS_LINE_MODE_CONFLICT` on a link, `arrearsBillTitle` with no year for a lump, 2026-11-23; `refactor/arch-02-ledger-tx` (on `develop@5bf5856a`): `PaymentLedgerService.record` / `reverse` through `runInTenantTransaction` (audit ARCH-02), 2026-11-23; `feat/arrears-bills-everywhere` (on `develop@90cebdc`): old debts task 10 — `arrears` (`BillArrearsView`, `fees/bill-arrears.ts`: `ARREARS_LINE_SELECT`, `arrearsView`, `citizenArrears`) on the staff bill (`toAdminPaymentItem`), the citizen file's bills (`ReportingService.getCitizenProfile`), the portal's list (`listForCitizen`, which now carries `invoiceNumber` too) and each item of a bulk settlement's receipt; the old books' reference reaches staff only, and `CitizenController.mySummary` clears it with `citizenArrears`, 2026-11-21; `feat/unit-types` (on `chore/migration-0111`): `figureKey` on the unit type view (0111), 2026-11-21; `feat/unit-types` (on `chore/migration-0109`): «أنواع الوحدات» (0109: `UnitTypesService`, `UnitTypesController`, `resolveUnitType` / `loadUnitTypes` in `buildings/unit-types.ts`, the unit writers `create`, `generateUnits`, `addUnit`, `updateUnit` and `saveMatrix`, `unitTypeId` in the audited unit fields), backup version 8, 2026-11-21; `feat/arrears-report` (on `develop@90cebdc`): old debts task 11 — `ArrearsReportService` (`report`, `sheet`), the pure `arrears-report.plan.ts`, `GET arrears/report` and `GET arrears/batches/:batchId/sheet` on `ArrearsController`, `ARREARS_REPORT_ROLES` pinned in `route-inventory.spec.ts`, `ARREARS_BATCH_NOT_APPROVED`, 2026-11-21; `feat/arrears-write-off` (follow-up, 2026-11-21): a municipal request's fee may be written off, and the request goes on to review (`settleRequestOfWrittenOffBill`, `reconcile`, `REQUEST_FEE_WRITTEN_OFF`, the owner's decision of 2026-11-21); `feat/arrears-write-off` (on `develop@67a1ffe`): «شطب» (`POST fees/payments/:id/write-off`, `FeesService.writeOffBill`, `fees/bill-write-off.ts`, `BILL_WRITE_OFF_ROLES` pinned in `route-inventory.spec.ts`) and `WRITTEN_OFF` in every read of what is owed, 2026-11-21; `feat/arrears-fee-guards` (on `develop@c6e7462`): old debts task 6 — a notice whose period is before `arrearsCutoffYear` refused by the wizard's preview and issue and skipped by the recurring run (`FEE_PERIOD_BEFORE_ARREARS_CUTOFF`, `periodBeforeCutoff`), and the totals pinned to count an «ARR-» bill, 2026-11-21; `feat/arrears-approval` (review, 2026-11-21): «دمج ملفين» and its undo take `<schema>:arrears-lines` before the users' rows (`lockArrearsLines`), 2026-11-21; `feat/arrears-approval` (follow-up, 2026-11-21, old debts task 6): the cutoff year is fixed once a batch is approved (`ARREARS_CUTOFF_LOCKED`); `feat/arrears-approval` (on `develop@c6e7462`; follow-up 2026-11-21: the link and a single line refuse an archived file, `FEE_CITIZEN_ARCHIVED`, the owner's decision): old debts task 5 — submit, return, discard, approve (the «ARR-» bills), a single line, the link of a «للمطابقة» line and the cutoff year (`ArrearsBatchService`, `ArrearsController`'s eleven new routes pinned in `route-inventory.spec.ts`, `raiseArrearsBills`, `arrears-approval.plan.ts`), «دمج ملفين» moving old debts, `APP_CONFIG.arrears`, the `arrears.bills.raised` event, 2026-11-21; `feat/arrears-import` (on `feat/arrears-contract`): old debts' export and import (`ArrearsService`, `ArrearsController`, `arrears-import.plan.ts`, `APP_CONFIG.throttle.arrearsBulk`), 2026-11-21; `feat/day3ati-news-media` (on `feat/day3ati-news-articles@bfb9250`): News photos and PDFs (`NewsMediaController`, `NewsMediaService`, `sniffNewsMedia`, the multipart `form` of `Day3atiNewsCall`) and `GET news/availability` (`NewsAvailabilityService`), 2026-11-21; `feat/day3ati-news-articles` (on `feat/day3ati-news-categories@cef40da`): News articles (`NewsArticlesController`, `NewsArticlesService`, the article views in `news-views.ts`, `emitNewsChanged`, `NEWS_ARTICLE_ALREADY_PUBLISHED`), 2026-11-20; `feat/day3ati-news-categories` (on `feat/day3ati-news-client@a84d0ef`): News categories and publishers (`NewsController`, `NewsCatalogService`, `news-views.ts`, the `news.changed` audit row, `NEWS_FIELD_ERROR_CODES`) and the village `modules` read as `[{ key }]`, 2026-11-20; `feat/day3ati-news-client` (on `feat/day3ati-staff-sync@0ff5fc8`): the News client and the village directory (`DAY3ATI_NEWS`, `Day3atiNewsClient`, `DAY3ATI_VILLAGES`, `Day3atiVillageDirectory`, `day3ati-news-errors.ts`, the eight `NEWS_*` codes), 2026-11-20; `feat/day3ati-staff-sync` (on `feat/day3ati-token-service@c10c166`): Day3ati staff provisioning (`DAY3ATI_INTEGRATION`, `Day3atiIntegrationClient`, `Day3atiStaffSyncService`, `planStaffSync`, `NEWS_EDITOR_ROLES`, `day3ati:backfill-staff`), 2026-11-20; `feat/day3ati-token-service` (on `develop@abc8644`): the Day3ati token service (`DAY3ATI_TOKENS`, `Day3atiTokenService`, `Day3atiAuthError`), 2026-11-20; `feat/day3ati-config` (on `develop@578b2e6`): the `DAY3ATI_*` settings in `envSchema` (all four or none), 2026-11-20; `fix/citizen-otp-closed` (on `develop@e9e79ff`): the phone-code sign-in refused while no SMS provider is live (`SmsSender.isLive`, `CITIZEN_OTP_UNAVAILABLE`), `otp/verify` throttled (`APP_CONFIG.throttle.otpVerify`), `NODE_ENV` required with no default, security audit N-2, 2026-11-15; `fix/token-config-hardening` (on `develop@e9e79ff`): session tokens HS256 with issuer and audience and their two-phase rollout (`session-token.ts`), the cron secret compared in constant time (`bearerMatches`), `WHISH_*` declared behind `WHISH_PROVIDER_WIRED`, `CORS_ORIGINS` https in production and `credentials` kept for the refresh cookie (task S18), 2026-11-16; `fix/responsible-owner-billing` (on `develop@e9e79ff`): a «مالك مسؤول» re-checked at billing time — `checkResponsibleOwners`, `FeesService.ownerClaims`, the `RESPONSIBLE_NOT_BILLED` fallback and its quality finding (F13, task B13), 2026-11-16; `fix/citizen-sessions` (on `develop@e9e79ff`): a citizen's sign-out ended on the server (`POST auth/citizen/logout`, `endCitizenSessions`, `signOutCitizen`) and the staff reset token in the link's fragment (`password-reset-link`, `parseResetLink`, the Supabase parsing removed), task S14, both gap rows removed, 2026-11-16; `fix/controller-sweep` (on `chore/cross-tenant-route-test@e23fc96`): the controller sweep (task S11, N-7) — `@CurrentTenant('slug')` for every `@Param('tenantSlug')`, every path id through `UuidPipe` (canonical lower case), `sameId` in the self-guards, the global `SingleQueryValuePipe`, `queryLimit` / `queryOffset` / `optionalOneOf`, `MAX_LIST_PAGE` on the paged registers, and `route-inventory.spec.ts` holding it for every controller, 2026-11-16; `chore/cross-tenant-route-test` (on `develop@e9e79ff`): `cross-tenant-routes.spec.ts`, another municipality's token refused 403 `TENANT_MISMATCH` on every mounted non-public route over HTTP, and `discoverRoutes` shared with `route-inventory.spec.ts`, 2026-11-15; `fix/citizen-settings-allowlist` (on `develop@e9e79ff`): `GET fees/settings` gives a citizen only `CITIZEN_SETTINGS_FIELDS` (task S13, N-6), 2026-11-16; `fix/counter-payment-checks` (on `develop@e9e79ff`): a single counter payment (findings F18 and F19, task B11) — the retry key required and bound to the payer and the day, `expected` and `PAYMENT_FIGURES_CHANGED`, large change needing a reason (`PAYMENT_LARGE_CHANGE_REASON_REQUIRED`, `largeExchangeThreshold` in `ledger.config`), `counterCredit`, 2026-11-15; `fix/duplicate-notice-guard` (on `develop@e9e79ff`): the duplicate notice guard (finding F11, task B8) — `feeNoticeDuplicateSchema`, the preview's `duplicates`, `acknowledgedDuplicates` and `FEE_NOTICE_DUPLICATE`, `duplicateNotices` and the issue lock, the wizard's confirmation in «قبل الإصدار», 2026-11-15; `fix/charge-retry-key` (on `chore/migration-0102@72f0974`): «تكليف مالي»'s retry key (0102, task B11) — `chargeCitizenSchema.clientRequestId`, `replayCharge`, `FEE_CHARGE_REQUEST_REUSED`, the `charge:new` key scope, and the security gap row removed, 2026-11-15; `fix/2fa-replay-guard` (on `chore/migration-0101@7466f6d`): the TOTP replay guard burns the code's own step (`matchStep`, security audit N-1), one step either side, wrong codes counted per account with a lockout (`APP_CONFIG.totp`, `TOTP_CODE_INVALID` / `TOTP_CODE_REUSED` / `TOTP_LOCKED`, `TOTP_LOCKED_OUT`), 2026-11-15; `feat/building-types` (on `feat/unit-fee-whitelist`): «أنواع المباني» (0105/0106: `BuildingTypesService`, `BuildingTypesController`, `resolveBuildingType`, the dashboard's `buildingsByType`, the map pins' type), backup version 7, 2026-11-16; `feat/unit-fee-whitelist` (on `chore/migration-0106`): «قائمة الإعفاء من الرسوم» (0104: `unit_fee_exemptions`, `isFeeExemptOn`/`feeExemptSql`, `holdingsOf`'s `exemptOn` and the billing day, `FeeExemptionsController`, `assertNoFeeExemptionHistory` on every unit delete, `FEE_EXEMPTION_ENDED`), backup version 6, 2026-11-16; `fix/dependency-audit` (on `develop@b2c18dd`): zod 4, 2026-10-28; `fix/fee-wizard-review` (on `feat/tiered-fees-cancel-and-wizard@aa35d4a`, uncommitted): «من يشمل الإشعار» (0100) — `scopeOf`, `inScope`, the scope through targets, assessment, preview, issue, recurring run, retry key and correction bills, the scope on the `FEE_ISSUED` audit row, 2026-10-26; `fix/fee-wizard-review` (on `feat/tiered-fees-cancel-and-wizard@aa35d4a`): the review of PRs #133–#138 — the recurring run's notice lock and `unitsBilledInPeriod` (D8), withheld holders and units outside the table (D10, D11), the cancel by period and `noticePeriods`, `setNoticeActive` audited (D12), a stray category dropped (D13), a merged-away payer refused (D14), `AuditService.recordManyInTransaction`, the register's `owes`, 2026-10-26; `feat/tiered-fees-cancel-and-wizard` (on `feat/tiered-fees-debtor-views@61b0e04`, uncommitted): «إلغاء الإشعار», `cancelNoticeBatch` and `billCancelRefusal`, 2026-10-23; `feat/tiered-fees-debtor-views` (on `feat/tiered-fees-shared-bills@a90a70a`, uncommitted): a debtor's shared bills in every read of what a person owes (`billsOwedBy`), bulk settlement naming the payer, `SHARED_BILL_PAY_AT_OFFICE`, correction bills without `TIERED_AREA`, 2026-10-23; `feat/tiered-fees-shared-bills` (on `feat/tiered-fees-matrix-engine@60b00e2`, uncommitted): shared unit bills issued and recurring (`writeBills`), the payer on a shared bill's receipt, the readers of a bill's citizen, the merge's debtor rows, backup version 5, 2026-10-23; `feat/tiered-fees-matrix-engine` (on `chore/migration-0098-0099@a5539a5`, uncommitted): `TIERED_AREA` pricing, the shared unit bill, `planNotice` and the notice preview, 2026-10-23; `feat/duplex-merge` (stacked on `feat/unit-levels`): «دمج كدوبلكس» and `UNIT_LEVELS_TO_CONFIRM`, D28, 2026-10-17; `feat/unit-levels` (stacked on `chore/migration-0095`, on `develop@a7e62087`): duplexes and the per-roof factor, a house that grows, D28, 2026-10-17; `fix/pr115-review` (PRs #123, #124 and #115 stacked on `develop@5e8f5c3`, each with its review fixes): the cadastre import deviation, the cadastre asset's private cache, `GET auth/staff/me`, the own-account throttle, the save-path unlink rows, `assertFileOpen`; the audit reads' `?actorId=` and its «النظام» value, the review queue's total, a registration card's missing building, 2026-10-15; and `bugs-fix` (on `develop@5e8f5c3`; the finance audit remediation: `settleInPerson` in one transaction with the rate read FOR SHARE, `lockExternalRef` and a ledger retry key bound to its act, the Whish callback closed with its money, `cancelBill`, the notice retry key, the one-off charge and the settings save in Tier 1, the salary month and ceiling), 2026-10-12; the review of PR #120 (a Whish reference cleaned when stored and folded in SQL, a cancelled bill named in every owed filter, the recurring-run route has no screen) against `fix/finance-audit-remediation` rebased on `chore/migration-0090-0091@8d386b5`, 2026-10-13; `FEE_ISSUE_ROLES` without the collector and `FEE_SETTLE_ROLES` for the settle, the bill-raising routes pinned on `fix/fees-page-ux` from `develop@5e8f5c3` (uncommitted), 2026-10-12; `GET treasury/movements` («الإيرادات والنفقات»: `TreasuryMovementsService`, `IncomeService.viewsByIds` / `ExpensesService.viewsByIds`, `TreasuryController.movements` pinned; after review, one REPEATABLE READ snapshot and `page` capped) on `fix/fees-page-ux` (uncommitted), 2026-10-12; its screen renamed «الحركات المالية» the same day; municipal requests (`CitizenRequestsService`, `CitizenRequestsController`, the `REQUEST_FILE_STORAGE` port, `raiseOneOffBill`, `sniffAttachment`, `REQUEST_*_ROLES` pinned, a merge moving requests) on `fix/fees-page-ux` (uncommitted), 2026-10-13; online payment paused by the product owner the same day (`ONLINE_PAYMENT_UNAVAILABLE` on the Whish checkout and a citizen's own request bill while the gateway is not live; what an undeclared `WHISH_*` in `.env` really does) (uncommitted); and, on `fix/fees-page-ux` rebased onto `chore/migration-0092@16473f0` (2026-10-13), the review of PR #122: a request cancelled with its bill (`cancelRequestOfCancelledBill`), a card or a flat a request names never deleted (`PROPERTY_NAMED_BY_REQUEST`, `HAS_REQUESTS`), request bills stamp `issuedById`, the API's log lines without query strings, and the isolation tests; and, on `fix/pr122-review` (2026-10-15), the review's blocker and majors: `cancelBill`'s answer carries `cancelledRequest`, the profile's bills carry `request` (kept in `mySummary`, the citizen's own), and `FeesService.declare` refuses anything but a Whish Money report with its reference (`PAYMENT_DECLARATION_WHISH_ONLY`).
Last verified against the code: `feat/platform-tenants-api` (on `feat/platform-operator-auth` with `feat/tenant-cache-eviction` merged in): the console's municipalities — `PlatformTenantsController` and `PlatformAuditController`, `PlatformTenantsService`, `platform-tenant.plan.ts`, `TenantProvisioningService` and `ProvisioningJob`, the ports `PLATFORM_TENANT_REPOSITORY` and `TENANT_PROVISIONER`, `@CurrentPlatformActor()`, `APP_CONFIG.platform`, `TenantSlug.parseNew`, `tenant:provision` a thin CLI over the same service, the seed writing READY and every feature, 2026-12-04; `feat/platform-operator-auth` (on `feat/platform-shared-schemas`): the platform operator's realm — `@PlatformRoute()`, `PlatformAuthGuard` between `JwtAuthGuard` and `RolesGuard`, `PlatformAuthService`, `PlatformRefreshTokenService`, `PLATFORM_JWT`, the four registry ports, `PlatformAuthController`, `request.platformOperator`, the `PLATFORM_*` settings, `APP_CONFIG.throttle.platformLogin` and `platform:create-operator`, 2026-12-04; `feat/platform-shared-schemas` (on `chore/migration-registry-0002`): `RESERVED_TENANT_SLUGS` and `isReservedTenantSlug` in `domain/value-objects/tenant-schema-name.ts`, held to their two copies by `tenant-schema-name.spec.ts`; nothing refuses a reserved slug yet, 2026-12-04; `feat/tenant-cache-eviction` (on `develop@0659e90f`): `RedisCacheService.delete` and the `localMaxSeconds` option (`CacheEntryOptions`) on `get` and `set`; a municipality kept at most `APP_CONFIG.cache.tenantLocalMaxSeconds` in a process's memory, `TenantService.evict`, `lastKnownGood` refreshed on a cache hit, 2026-12-04; `feat/day3ati-staff-roles` (on `chore/migration-0124`, `develop@c453c379`): a staff account's Day3ati role chosen and stored (0124/0125): `Day3atiRolesService`, `GET staff/day3ati-roles`, `listRoles`, `planStaffSync` on the stored role, `NewsEditorGuard`, the complaints and News checks on the role's permissions, `staff:create --day3ati-role`, four `STAFF_DAY3ATI_*` codes and `NEWS_NOT_AN_EDITOR`, 2026-12-02; `feat/complaints-integration` (on `develop@a0bfcec9`): «الشكاوى» (the complaints client, services, officer guard and routes), the staff switch (0123), the Day3ati role sync for complaints officers, 2026-12-01; `fix/day3ati-staff-create-sync` (on `develop@a0bfcec9`): `staff:create` sends the new account to Day3ati, 2026-12-01; `chore/merge-train-2026-12-01` (on `develop@a0bfcec9`: the cleanup sprint's page passes #270–#285, #286, and the request forms #194 on `0120`–`0122`): `RequestFormsController` takes `@CurrentActor()` like every staff route (#194 predated DRY-01 and built its actor with a local `staff()`), `requests/mine/forms` is `@SelfService`, and the counter's `POST requests` and staff paper upload take the actor; the request types' service methods and routes gone with F1, 2026-12-01; `feat/request-forms-no-builtins` (on `feat/request-forms-fill`): the built-in request types removed (F1, decided 2026-11-22) — `GET requests/types`, `PUT requests/types/:type`, `GET requests/mine/types` and the typed bodies gone, `POST requests` and `POST requests/mine` take a form body only, the queue filters by `?formId=`, the staff view carries `requiresNoDues`; `feat/request-forms-no-builtins` (on `feat/request-forms-fill`): the dues check as a setting of a form (`request_forms.requiresNoDues`, `0115`, F13): `approve` refuses while the property owes, for the built-in clearance and for any form that sets it, 2026-11-22; `feat/request-forms-fill` (on `feat/request-forms-builder`): the request views carry a paper's question (`fieldLabelAr`/`En`), a choice answer's words (`display`) and, for staff, the form's `statementTemplate`, 2026-11-22; `feat/request-forms-submit` (on `feat/request-forms-admin-api`): a request filed on a form — `RequestAnswersService`, `request-answers.plan.ts`, `CitizenRequestsService` delegating its answers, fee, papers and views, `GET requests/mine/forms`, `GET requests/forms`, `GET requests/forms/:formId/prefill`, `fieldKey` on uploads, the merge's open key and the bill's request reference, 2026-11-22; `feat/request-forms-admin-api` (on `feat/request-forms-contract`): the request form routes (`t/:tenantSlug/request-forms`, `RequestFormsController`, `RequestFormsService`, `request-form.plan.ts`), 2026-11-22; `refactor/cleanup-pag-03-cases-server-paging` (on `refactor/cleanup-page-10-case-editor`, cleanup sprint PAG-03): `GET cases` narrows for the cases page — `caseTypes` (comma-separated, through the new `optionalListOf`), `zoneId` (`UuidPipe`; the sector's `Zone.parcelNumbers`, an unknown sector matching nothing), `buildingCode` (part of it, any case) and `search` (notes, neighbourhood, رقم العقار), composed under `AND` with the old filters (`caseWhere`, `PrismaCaseRepository.zoneParcels`) — and `GET cases/summary` (`CasesService.summary`, `CaseRepository.counts`: the register's cases by type, resolved, and resolved naming a citizen; `EVERY_STAFF_ROLE`, pinned for «مشاهد فقط» in `route-inventory.spec.ts`), suites `cases-server-paging.integration.spec.ts`, `paged-lists.spec.ts`, `query-params.spec.ts`, 2026-12-01; `feat/map-loading-news-gate-quality-tables` (on `develop@671db9e4`): what the frontend does with `GET news/availability` (rows only on a yes), and the News client's stale «still to do», 2026-11-30; `fix/cleanup-submit-08-perf-01-03` (on `chore/cleanup-dead-08-12`, #261, with #262 and #263 merged in): the census retry keys on `CasesService.create`, `UnitVisitsService.logVisit` and `DamageService.record` (0117, SUBMIT-08: `replayed`, three `*_REQUEST_KEY_REUSED` codes, `CaseRepository.findByClientRequestId`); `TransfersService.listBetweenWallets` and `TRANSFER_LIST_ORDER` (PERF-01); `GET treasury/movements` without `totals` and `days` (PERF-02), 2026-11-29; `chore/cleanup-dead-08-12` (on `chore/cleanup-dead-01-05-15-17`, #260): the Supabase adapters, `SUPABASE_AUTH_SERVICE`, `SUPABASE_*` and `@supabase/supabase-js` deleted (DEAD-08); the Vercel runtime (`serverless.ts`, `api/index.js`, `vercel.json`, `public/index.html`), `InternalCronController` and `CRON_SECRET` deleted, `SCHEDULER_ENABLED` unset meaning on (DEAD-09); `BackupController`, `BackupService`, the `backup.restored` event, `APP_CONFIG.transactions.backupRestore` and the eleven `BACKUP_*` codes deleted (DEAD-10); `backups/dump-tenant.js` and `src/scripts/reset-2fa.ts` deleted (DEAD-11); `numberingSequences` and `backupSchedule` out of `FeesService`'s settings (DEAD-12), 2026-11-29; `chore/cleanup-dead-01-05-15-17` (on `refactor/cleanup-arch-15-16-21-22-24`, #259): `qrcode`, `test:e2e` and the `@shared/*` alias gone, `deleteOutDir: true` (DEAD-01, DEAD-03, DEAD-05); `APP_CONFIG.tenantRoutePattern`, `OtpService.pruneExpired` and `OtpRepository.deleteExpired` deleted (DEAD-02); the shared body types on the auth, fees and arrears controllers and `ApiErrorBody` on the filter (DEAD-15); `export` only where something imports it (DEAD-16); `GET fees/titles`, `GET buildings/units/:unitId/visits` and `PATCH buildings/:id`, which no client called, deleted (DEAD-17), 2026-11-29; `refactor/cleanup-arch-15-16-21-22-24` (on `refactor/cleanup-arch-10-14-err-03`, #258): event names and payloads in `application/common/events.ts` (`EVENTS`, `EventPayloads`, `publish`, `publishAll`, `markedAudited`, `@OnAppEvent`), the domain's own two in `domain/entities/domain-events.ts`, held by `events.spec.ts` (ARCH-15); the comments that contradicted the code rewritten, `User.requiresTotp` saying nothing reads it (ARCH-16); the tenant `schema.prisma` held to the migrations by `tenant-schema-drift.integration.spec.ts` (ARCH-24); the Dockerfile's Node from `.nvmrc` (ARCH-21), 2026-11-28; `refactor/cleanup-arch-10-14-err-03` (on `refactor/cleanup-arch-04-05-06-08-09`, #257): every service actor typed `StaffActor` and its role casts gone (ARCH-10); the building services typed against the shared enums, no `as never` left in them (ARCH-11); every refusal coded, `no-prose-throws.spec.ts` in place of the ratchet (ARCH-12 to ARCH-14); `payoutRefusal` a coded refusal (ERR-03), 2026-11-28; `refactor/cleanup-arch-04-05-06-08-09` (on `fix/cleanup-sec-04-06-07-09-12`, #256): `readInTenantSnapshot` for the reads whose figures must agree, the treasury's three, `listAllPayments` and the citizen lists on it (ARCH-06, ARCH-04); `CitizensService.update`, `PrismaDocumentRepository.saveMany` and `PrismaParcelRepository.replaceAll` on `runInTenantTransaction`, the four bare `$transaction` left each named with its reason (ARCH-04, ARCH-05); the search fold in `domain/value-objects/search-terms.ts` (ARCH-08); `CadastreAssetsService`, `kmz-parser` and `parcel-geometry` in `application/features/cadastre`, `house-card-guard` and `earnings-registrations` allowed with their reasons, the rule held by `src/layer-imports.spec.ts` (ARCH-09), 2026-11-28; `fix/cleanup-sec-04-06-07-09-12` (on `refactor/cleanup-god-11-13-pag-06-07`, #255): `trust proxy` `loopback` (`APP_CONFIG.http.trustProxy`), `RedisThrottlerStorage`, `THROTTLERS` with the per-account `staffAccount` and `@CountPerStaffAccount()` on staff sign-in (SEC-04); the audit filters by shape and `propertyNumberParamSchema` on the two property-number params, `isUuid` (SEC-06); `DEFAULT_THROTTLE` or `@SkipThrottle()` on every public route, held by `route-inventory.spec.ts` (SEC-07); `PUBLIC_API_URL` / `PUBLIC_PORTAL_URL` and `NODE_APP_INSTANCE` through `envSchema`, `APP_CONFIG.publicApiUrl` / `publicPortalUrl` gone (SEC-12), 2026-11-28; `refactor/cleanup-god-11-13-pag-06-07` (on `refactor/cleanup-god-06-10`, #254): `CitizenImportService` out of `CitizensService` (GOD-11), `CitizenProfileService` out of `ReportingService` with `dashboardCacheKey` (GOD-12), `CitizenLandlordLinksController` out of `CitizenController`, registered before it (GOD-13), every body through a `ZodValidationPipe` and pinned (SEC-03), `GET arrears/batches` and `GET arrears/lines/unmatched` paged with their totals (PAG-06), `APP_CONFIG.pagination` (PAG-07), 2026-11-28; `refactor/cleanup-god-06-10` (on `refactor/cleanup-god-01-05-arch-03`, #253, with #198 merged in): `UnitVisitsService` and `UnitsService` out of `BuildingsService` (GOD-06, GOD-07), `LandlordUnlinkService` and `LandlordLinkQueueService` out of `LandlordLinkService` (GOD-08, GOD-09), `CitizenDuplicatesService` out of `CitizensService` (GOD-10), 2026-11-27; `fix/pag-01-owner-link-page` (on `develop@5bf5856a`): `GET citizens/landlord-links` reads its page through `queryLimit` / `queryOffset` like every other paged route (audit PAG-01), 2026-11-23; `refactor/cleanup-god-01-05-arch-03` (on `develop@5bf5856a` with #228, #230, #236, #239 and #252 merged in): `FeesService` split into `FeeNoticesService`, `RecurringBillingService`, `BillLifecycleService` and `WhishCheckoutService` (GOD-01 to GOD-04), `OccupancyWritesService` out of `BuildingsService` (GOD-05), `BuildingsService` on `runInTenantTransaction` with `atomic` an alias (ARCH-03), `fee-services.testing.ts`, 2026-11-27; `fix/cleanup-dry-07-11` (on `develop@5bf5856`): `APP_CONFIG` in `application/common` (ARCH-07); schema defaults read with `getOrThrow`, `SMTP_PORT` defaulted in `envSchema` (DRY-07); `APP_CONFIG.throttle.default`, `.http`, `.cache`, `.transactions`, `.locks` and `setLocalLockTimeout`, `TENANT_TRANSACTION_DEFAULTS` (DRY-08); `TenantRunner.runAsTenant` (DRY-09); `isTenantSchemaName` in `domain/value-objects/tenant-schema-name.ts` (DRY-10), 2026-11-27; `fix/cleanup-nav-01-08-err-04-pag-02-04` (on `develop@5bf5856a`): the block-driven refusals coded (ERR-04: `refusedBy`, a block's `refusal`), `GET cases` and `GET fees/notices` paged (PAG-02, PAG-04: `CaseRepository.findPage`, `FeesService.listNotices`'s page), `cases.service.ts`'s throws coded, the ratchet at 184, 2026-11-25; `fix/cleanup-dry-02-06` (on `develop@5bf5856a`): Prisma error codes matched in `infrastructure/prisma/prisma-errors.ts` alone (`treasury/retry-key.ts` deleted), `buildingSuffixLockKey` and tagged `$executeRaw` for the census locks, the Sentry scrubber and `csvCell` from shared-schemas, `municipalDayStart` from `cash-policy` (DRY-02 to DRY-06), 2026-11-24; `fix/cleanup-sec-10-dead-18-dry-01` (on `develop@5bf5856`): `@SelfService` and the fail-closed `RolesGuard` (SEC-10); `StaffActor` and `@CurrentActor()` in place of every inline actor (DRY-01); `pnpm lint:unused` (DEAD-18), 2026-11-24; `fix/cleanup-arch-01-sec-05-sec-02` (on `chore/migration-0116`, `develop@5bf5856a`): `FeesService` off the bare `$transaction` (audit ARCH-01); the 5xx log line and stack redacted, SMTP recipients and the dev SMS line masked (SEC-05); 2FA enrolment and removal re-authenticated, the confirmed factor kept until its replacement is confirmed (`totpPendingSecret`), every session ended after (SEC-02); `LEGACY_PROSE_THROWS` 196, 2026-11-24; `feat/arrears-lump-sum` (on `develop@ff70e839`): «رصيد إجمالي», old debts' decision 15 — a lump sum filed under the year before the cutoff by `planArrearsImport`, one mode per citizen × رقم العقار (`liveModesOf`, `propertyModeKey`, `conflictsWithMode`, the context's `liveModes`), the single line's retry matched without a year, `ARREARS_LINE_MODE_CONFLICT` on a link, `arrearsBillTitle` with no year for a lump, 2026-11-23; `refactor/arch-02-ledger-tx` (on `develop@5bf5856a`): `PaymentLedgerService.record` / `reverse` through `runInTenantTransaction` (audit ARCH-02), 2026-11-23; `feat/arrears-bills-everywhere` (on `develop@90cebdc`): old debts task 10 — `arrears` (`BillArrearsView`, `fees/bill-arrears.ts`: `ARREARS_LINE_SELECT`, `arrearsView`, `citizenArrears`) on the staff bill (`toAdminPaymentItem`), the citizen file's bills (`ReportingService.getCitizenProfile`), the portal's list (`listForCitizen`, which now carries `invoiceNumber` too) and each item of a bulk settlement's receipt; the old books' reference reaches staff only, and `CitizenController.mySummary` clears it with `citizenArrears`, 2026-11-21; `feat/unit-types` (on `chore/migration-0111`): `figureKey` on the unit type view (0111), 2026-11-21; `feat/unit-types` (on `chore/migration-0109`): «أنواع الوحدات» (0109: `UnitTypesService`, `UnitTypesController`, `resolveUnitType` / `loadUnitTypes` in `buildings/unit-types.ts`, the unit writers `create`, `generateUnits`, `addUnit`, `updateUnit` and `saveMatrix`, `unitTypeId` in the audited unit fields), backup version 8, 2026-11-21; `feat/arrears-report` (on `develop@90cebdc`): old debts task 11 — `ArrearsReportService` (`report`, `sheet`), the pure `arrears-report.plan.ts`, `GET arrears/report` and `GET arrears/batches/:batchId/sheet` on `ArrearsController`, `ARREARS_REPORT_ROLES` pinned in `route-inventory.spec.ts`, `ARREARS_BATCH_NOT_APPROVED`, 2026-11-21; `feat/arrears-write-off` (follow-up, 2026-11-21): a municipal request's fee may be written off, and the request goes on to review (`settleRequestOfWrittenOffBill`, `reconcile`, `REQUEST_FEE_WRITTEN_OFF`, the owner's decision of 2026-11-21); `feat/arrears-write-off` (on `develop@67a1ffe`): «شطب» (`POST fees/payments/:id/write-off`, `FeesService.writeOffBill`, `fees/bill-write-off.ts`, `BILL_WRITE_OFF_ROLES` pinned in `route-inventory.spec.ts`) and `WRITTEN_OFF` in every read of what is owed, 2026-11-21; `feat/arrears-fee-guards` (on `develop@c6e7462`): old debts task 6 — a notice whose period is before `arrearsCutoffYear` refused by the wizard's preview and issue and skipped by the recurring run (`FEE_PERIOD_BEFORE_ARREARS_CUTOFF`, `periodBeforeCutoff`), and the totals pinned to count an «ARR-» bill, 2026-11-21; `feat/arrears-approval` (review, 2026-11-21): «دمج ملفين» and its undo take `<schema>:arrears-lines` before the users' rows (`lockArrearsLines`), 2026-11-21; `feat/arrears-approval` (follow-up, 2026-11-21, old debts task 6): the cutoff year is fixed once a batch is approved (`ARREARS_CUTOFF_LOCKED`); `feat/arrears-approval` (on `develop@c6e7462`; follow-up 2026-11-21: the link and a single line refuse an archived file, `FEE_CITIZEN_ARCHIVED`, the owner's decision): old debts task 5 — submit, return, discard, approve (the «ARR-» bills), a single line, the link of a «للمطابقة» line and the cutoff year (`ArrearsBatchService`, `ArrearsController`'s eleven new routes pinned in `route-inventory.spec.ts`, `raiseArrearsBills`, `arrears-approval.plan.ts`), «دمج ملفين» moving old debts, `APP_CONFIG.arrears`, the `arrears.bills.raised` event, 2026-11-21; `feat/arrears-import` (on `feat/arrears-contract`): old debts' export and import (`ArrearsService`, `ArrearsController`, `arrears-import.plan.ts`, `APP_CONFIG.throttle.arrearsBulk`), 2026-11-21; `feat/day3ati-news-media` (on `feat/day3ati-news-articles@bfb9250`): News photos and PDFs (`NewsMediaController`, `NewsMediaService`, `sniffNewsMedia`, the multipart `form` of `Day3atiNewsCall`) and `GET news/availability` (`NewsAvailabilityService`), 2026-11-21; `feat/day3ati-news-articles` (on `feat/day3ati-news-categories@cef40da`): News articles (`NewsArticlesController`, `NewsArticlesService`, the article views in `news-views.ts`, `emitNewsChanged`, `NEWS_ARTICLE_ALREADY_PUBLISHED`), 2026-11-20; `feat/day3ati-news-categories` (on `feat/day3ati-news-client@a84d0ef`): News categories and publishers (`NewsController`, `NewsCatalogService`, `news-views.ts`, the `news.changed` audit row, `NEWS_FIELD_ERROR_CODES`) and the village `modules` read as `[{ key }]`, 2026-11-20; `feat/day3ati-news-client` (on `feat/day3ati-staff-sync@0ff5fc8`): the News client and the village directory (`DAY3ATI_NEWS`, `Day3atiNewsClient`, `DAY3ATI_VILLAGES`, `Day3atiVillageDirectory`, `day3ati-news-errors.ts`, the eight `NEWS_*` codes), 2026-11-20; `feat/day3ati-staff-sync` (on `feat/day3ati-token-service@c10c166`): Day3ati staff provisioning (`DAY3ATI_INTEGRATION`, `Day3atiIntegrationClient`, `Day3atiStaffSyncService`, `planStaffSync`, `NEWS_EDITOR_ROLES`, `day3ati:backfill-staff`), 2026-11-20; `feat/day3ati-token-service` (on `develop@abc8644`): the Day3ati token service (`DAY3ATI_TOKENS`, `Day3atiTokenService`, `Day3atiAuthError`), 2026-11-20; `feat/day3ati-config` (on `develop@578b2e6`): the `DAY3ATI_*` settings in `envSchema` (all four or none), 2026-11-20; `fix/citizen-otp-closed` (on `develop@e9e79ff`): the phone-code sign-in refused while no SMS provider is live (`SmsSender.isLive`, `CITIZEN_OTP_UNAVAILABLE`), `otp/verify` throttled (`APP_CONFIG.throttle.otpVerify`), `NODE_ENV` required with no default, security audit N-2, 2026-11-15; `fix/token-config-hardening` (on `develop@e9e79ff`): session tokens HS256 with issuer and audience and their two-phase rollout (`session-token.ts`), the cron secret compared in constant time (`bearerMatches`), `WHISH_*` declared behind `WHISH_PROVIDER_WIRED`, `CORS_ORIGINS` https in production and `credentials` kept for the refresh cookie (task S18), 2026-11-16; `fix/responsible-owner-billing` (on `develop@e9e79ff`): a «مالك مسؤول» re-checked at billing time — `checkResponsibleOwners`, `FeesService.ownerClaims`, the `RESPONSIBLE_NOT_BILLED` fallback and its quality finding (F13, task B13), 2026-11-16; `fix/citizen-sessions` (on `develop@e9e79ff`): a citizen's sign-out ended on the server (`POST auth/citizen/logout`, `endCitizenSessions`, `signOutCitizen`) and the staff reset token in the link's fragment (`password-reset-link`, `parseResetLink`, the Supabase parsing removed), task S14, both gap rows removed, 2026-11-16; `fix/controller-sweep` (on `chore/cross-tenant-route-test@e23fc96`): the controller sweep (task S11, N-7) — `@CurrentTenant('slug')` for every `@Param('tenantSlug')`, every path id through `UuidPipe` (canonical lower case), `sameId` in the self-guards, the global `SingleQueryValuePipe`, `queryLimit` / `queryOffset` / `optionalOneOf`, `MAX_LIST_PAGE` on the paged registers, and `route-inventory.spec.ts` holding it for every controller, 2026-11-16; `chore/cross-tenant-route-test` (on `develop@e9e79ff`): `cross-tenant-routes.spec.ts`, another municipality's token refused 403 `TENANT_MISMATCH` on every mounted non-public route over HTTP, and `discoverRoutes` shared with `route-inventory.spec.ts`, 2026-11-15; `fix/citizen-settings-allowlist` (on `develop@e9e79ff`): `GET fees/settings` gives a citizen only `CITIZEN_SETTINGS_FIELDS` (task S13, N-6), 2026-11-16; `fix/counter-payment-checks` (on `develop@e9e79ff`): a single counter payment (findings F18 and F19, task B11) — the retry key required and bound to the payer and the day, `expected` and `PAYMENT_FIGURES_CHANGED`, large change needing a reason (`PAYMENT_LARGE_CHANGE_REASON_REQUIRED`, `largeExchangeThreshold` in `ledger.config`), `counterCredit`, 2026-11-15; `fix/duplicate-notice-guard` (on `develop@e9e79ff`): the duplicate notice guard (finding F11, task B8) — `feeNoticeDuplicateSchema`, the preview's `duplicates`, `acknowledgedDuplicates` and `FEE_NOTICE_DUPLICATE`, `duplicateNotices` and the issue lock, the wizard's confirmation in «قبل الإصدار», 2026-11-15; `fix/charge-retry-key` (on `chore/migration-0102@72f0974`): «تكليف مالي»'s retry key (0102, task B11) — `chargeCitizenSchema.clientRequestId`, `replayCharge`, `FEE_CHARGE_REQUEST_REUSED`, the `charge:new` key scope, and the security gap row removed, 2026-11-15; `fix/2fa-replay-guard` (on `chore/migration-0101@7466f6d`): the TOTP replay guard burns the code's own step (`matchStep`, security audit N-1), one step either side, wrong codes counted per account with a lockout (`APP_CONFIG.totp`, `TOTP_CODE_INVALID` / `TOTP_CODE_REUSED` / `TOTP_LOCKED`, `TOTP_LOCKED_OUT`), 2026-11-15; `feat/building-types` (on `feat/unit-fee-whitelist`): «أنواع المباني» (0105/0106: `BuildingTypesService`, `BuildingTypesController`, `resolveBuildingType`, the dashboard's `buildingsByType`, the map pins' type), backup version 7, 2026-11-16; `feat/unit-fee-whitelist` (on `chore/migration-0106`): «قائمة الإعفاء من الرسوم» (0104: `unit_fee_exemptions`, `isFeeExemptOn`/`feeExemptSql`, `holdingsOf`'s `exemptOn` and the billing day, `FeeExemptionsController`, `assertNoFeeExemptionHistory` on every unit delete, `FEE_EXEMPTION_ENDED`), backup version 6, 2026-11-16; `fix/dependency-audit` (on `develop@b2c18dd`): zod 4, 2026-10-28; `fix/fee-wizard-review` (on `feat/tiered-fees-cancel-and-wizard@aa35d4a`, uncommitted): «من يشمل الإشعار» (0100) — `scopeOf`, `inScope`, the scope through targets, assessment, preview, issue, recurring run, retry key and correction bills, the scope on the `FEE_ISSUED` audit row, 2026-10-26; `fix/fee-wizard-review` (on `feat/tiered-fees-cancel-and-wizard@aa35d4a`): the review of PRs #133–#138 — the recurring run's notice lock and `unitsBilledInPeriod` (D8), withheld holders and units outside the table (D10, D11), the cancel by period and `noticePeriods`, `setNoticeActive` audited (D12), a stray category dropped (D13), a merged-away payer refused (D14), `AuditService.recordManyInTransaction`, the register's `owes`, 2026-10-26; `feat/tiered-fees-cancel-and-wizard` (on `feat/tiered-fees-debtor-views@61b0e04`, uncommitted): «إلغاء الإشعار», `cancelNoticeBatch` and `billCancelRefusal`, 2026-10-23; `feat/tiered-fees-debtor-views` (on `feat/tiered-fees-shared-bills@a90a70a`, uncommitted): a debtor's shared bills in every read of what a person owes (`billsOwedBy`), bulk settlement naming the payer, `SHARED_BILL_PAY_AT_OFFICE`, correction bills without `TIERED_AREA`, 2026-10-23; `feat/tiered-fees-shared-bills` (on `feat/tiered-fees-matrix-engine@60b00e2`, uncommitted): shared unit bills issued and recurring (`writeBills`), the payer on a shared bill's receipt, the readers of a bill's citizen, the merge's debtor rows, backup version 5, 2026-10-23; `feat/tiered-fees-matrix-engine` (on `chore/migration-0098-0099@a5539a5`, uncommitted): `TIERED_AREA` pricing, the shared unit bill, `planNotice` and the notice preview, 2026-10-23; `feat/duplex-merge` (stacked on `feat/unit-levels`): «دمج كدوبلكس» and `UNIT_LEVELS_TO_CONFIRM`, D28, 2026-10-17; `feat/unit-levels` (stacked on `chore/migration-0095`, on `develop@a7e62087`): duplexes and the per-roof factor, a house that grows, D28, 2026-10-17; `fix/pr115-review` (PRs #123, #124 and #115 stacked on `develop@5e8f5c3`, each with its review fixes): the cadastre import deviation, the cadastre asset's private cache, `GET auth/staff/me`, the own-account throttle, the save-path unlink rows, `assertFileOpen`; the audit reads' `?actorId=` and its «النظام» value, the review queue's total, a registration card's missing building, 2026-10-15; and `bugs-fix` (on `develop@5e8f5c3`; the finance audit remediation: `settleInPerson` in one transaction with the rate read FOR SHARE, `lockExternalRef` and a ledger retry key bound to its act, the Whish callback closed with its money, `cancelBill`, the notice retry key, the one-off charge and the settings save in Tier 1, the salary month and ceiling), 2026-10-12; the review of PR #120 (a Whish reference cleaned when stored and folded in SQL, a cancelled bill named in every owed filter, the recurring-run route has no screen) against `fix/finance-audit-remediation` rebased on `chore/migration-0090-0091@8d386b5`, 2026-10-13; `FEE_ISSUE_ROLES` without the collector and `FEE_SETTLE_ROLES` for the settle, the bill-raising routes pinned on `fix/fees-page-ux` from `develop@5e8f5c3` (uncommitted), 2026-10-12; `GET treasury/movements` («الإيرادات والنفقات»: `TreasuryMovementsService`, `IncomeService.viewsByIds` / `ExpensesService.viewsByIds`, `TreasuryController.movements` pinned; after review, one REPEATABLE READ snapshot and `page` capped) on `fix/fees-page-ux` (uncommitted), 2026-10-12; its screen renamed «الحركات المالية» the same day; municipal requests (`CitizenRequestsService`, `CitizenRequestsController`, the `REQUEST_FILE_STORAGE` port, `raiseOneOffBill`, `sniffAttachment`, `REQUEST_*_ROLES` pinned, a merge moving requests) on `fix/fees-page-ux` (uncommitted), 2026-10-13; online payment paused by the product owner the same day (`ONLINE_PAYMENT_UNAVAILABLE` on the Whish checkout and a citizen's own request bill while the gateway is not live; what an undeclared `WHISH_*` in `.env` really does) (uncommitted); and, on `fix/fees-page-ux` rebased onto `chore/migration-0092@16473f0` (2026-10-13), the review of PR #122: a request cancelled with its bill (`cancelRequestOfCancelledBill`), a card or a flat a request names never deleted (`PROPERTY_NAMED_BY_REQUEST`, `HAS_REQUESTS`), request bills stamp `issuedById`, the API's log lines without query strings, and the isolation tests; and, on `fix/pr122-review` (2026-10-15), the review's blocker and majors: `cancelBill`'s answer carries `cancelledRequest`, the profile's bills carry `request` (kept in `mySummary`, the citizen's own), and `FeesService.declare` refuses anything but a Whish Money report with its reference (`PAYMENT_DECLARATION_WHISH_ONLY`).
Last verified against the code: `feat/platform-operator-auth` (on `feat/platform-shared-schemas`): the platform operator's realm — `@PlatformRoute()`, `PlatformAuthGuard` between `JwtAuthGuard` and `RolesGuard`, `PlatformAuthService`, `PlatformRefreshTokenService`, `PLATFORM_JWT`, the four registry ports, `PlatformAuthController`, `request.platformOperator`, the `PLATFORM_*` settings, `APP_CONFIG.throttle.platformLogin` and `platform:create-operator`, 2026-12-04; `feat/platform-shared-schemas` (on `chore/migration-registry-0002`): `RESERVED_TENANT_SLUGS` and `isReservedTenantSlug` in `domain/value-objects/tenant-schema-name.ts`, held to their two copies by `tenant-schema-name.spec.ts`; nothing refuses a reserved slug yet, 2026-12-04; `feat/day3ati-staff-roles` (on `chore/migration-0124`, `develop@c453c379`): a staff account's Day3ati role chosen and stored (0124/0125): `Day3atiRolesService`, `GET staff/day3ati-roles`, `listRoles`, `planStaffSync` on the stored role, `NewsEditorGuard`, the complaints and News checks on the role's permissions, `staff:create --day3ati-role`, four `STAFF_DAY3ATI_*` codes and `NEWS_NOT_AN_EDITOR`, 2026-12-02; `feat/complaints-integration` (on `develop@a0bfcec9`): «الشكاوى» (the complaints client, services, officer guard and routes), the staff switch (0123), the Day3ati role sync for complaints officers, 2026-12-01; `fix/day3ati-staff-create-sync` (on `develop@a0bfcec9`): `staff:create` sends the new account to Day3ati, 2026-12-01; `chore/merge-train-2026-12-01` (on `develop@a0bfcec9`: the cleanup sprint's page passes #270–#285, #286, and the request forms #194 on `0120`–`0122`): `RequestFormsController` takes `@CurrentActor()` like every staff route (#194 predated DRY-01 and built its actor with a local `staff()`), `requests/mine/forms` is `@SelfService`, and the counter's `POST requests` and staff paper upload take the actor; the request types' service methods and routes gone with F1, 2026-12-01; `feat/request-forms-no-builtins` (on `feat/request-forms-fill`): the built-in request types removed (F1, decided 2026-11-22) — `GET requests/types`, `PUT requests/types/:type`, `GET requests/mine/types` and the typed bodies gone, `POST requests` and `POST requests/mine` take a form body only, the queue filters by `?formId=`, the staff view carries `requiresNoDues`; `feat/request-forms-no-builtins` (on `feat/request-forms-fill`): the dues check as a setting of a form (`request_forms.requiresNoDues`, `0115`, F13): `approve` refuses while the property owes, for the built-in clearance and for any form that sets it, 2026-11-22; `feat/request-forms-fill` (on `feat/request-forms-builder`): the request views carry a paper's question (`fieldLabelAr`/`En`), a choice answer's words (`display`) and, for staff, the form's `statementTemplate`, 2026-11-22; `feat/request-forms-submit` (on `feat/request-forms-admin-api`): a request filed on a form — `RequestAnswersService`, `request-answers.plan.ts`, `CitizenRequestsService` delegating its answers, fee, papers and views, `GET requests/mine/forms`, `GET requests/forms`, `GET requests/forms/:formId/prefill`, `fieldKey` on uploads, the merge's open key and the bill's request reference, 2026-11-22; `feat/request-forms-admin-api` (on `feat/request-forms-contract`): the request form routes (`t/:tenantSlug/request-forms`, `RequestFormsController`, `RequestFormsService`, `request-form.plan.ts`), 2026-11-22; `refactor/cleanup-pag-03-cases-server-paging` (on `refactor/cleanup-page-10-case-editor`, cleanup sprint PAG-03): `GET cases` narrows for the cases page — `caseTypes` (comma-separated, through the new `optionalListOf`), `zoneId` (`UuidPipe`; the sector's `Zone.parcelNumbers`, an unknown sector matching nothing), `buildingCode` (part of it, any case) and `search` (notes, neighbourhood, رقم العقار), composed under `AND` with the old filters (`caseWhere`, `PrismaCaseRepository.zoneParcels`) — and `GET cases/summary` (`CasesService.summary`, `CaseRepository.counts`: the register's cases by type, resolved, and resolved naming a citizen; `EVERY_STAFF_ROLE`, pinned for «مشاهد فقط» in `route-inventory.spec.ts`), suites `cases-server-paging.integration.spec.ts`, `paged-lists.spec.ts`, `query-params.spec.ts`, 2026-12-01; `feat/map-loading-news-gate-quality-tables` (on `develop@671db9e4`): what the frontend does with `GET news/availability` (rows only on a yes), and the News client's stale «still to do», 2026-11-30; `fix/cleanup-submit-08-perf-01-03` (on `chore/cleanup-dead-08-12`, #261, with #262 and #263 merged in): the census retry keys on `CasesService.create`, `UnitVisitsService.logVisit` and `DamageService.record` (0117, SUBMIT-08: `replayed`, three `*_REQUEST_KEY_REUSED` codes, `CaseRepository.findByClientRequestId`); `TransfersService.listBetweenWallets` and `TRANSFER_LIST_ORDER` (PERF-01); `GET treasury/movements` without `totals` and `days` (PERF-02), 2026-11-29; `chore/cleanup-dead-08-12` (on `chore/cleanup-dead-01-05-15-17`, #260): the Supabase adapters, `SUPABASE_AUTH_SERVICE`, `SUPABASE_*` and `@supabase/supabase-js` deleted (DEAD-08); the Vercel runtime (`serverless.ts`, `api/index.js`, `vercel.json`, `public/index.html`), `InternalCronController` and `CRON_SECRET` deleted, `SCHEDULER_ENABLED` unset meaning on (DEAD-09); `BackupController`, `BackupService`, the `backup.restored` event, `APP_CONFIG.transactions.backupRestore` and the eleven `BACKUP_*` codes deleted (DEAD-10); `backups/dump-tenant.js` and `src/scripts/reset-2fa.ts` deleted (DEAD-11); `numberingSequences` and `backupSchedule` out of `FeesService`'s settings (DEAD-12), 2026-11-29; `chore/cleanup-dead-01-05-15-17` (on `refactor/cleanup-arch-15-16-21-22-24`, #259): `qrcode`, `test:e2e` and the `@shared/*` alias gone, `deleteOutDir: true` (DEAD-01, DEAD-03, DEAD-05); `APP_CONFIG.tenantRoutePattern`, `OtpService.pruneExpired` and `OtpRepository.deleteExpired` deleted (DEAD-02); the shared body types on the auth, fees and arrears controllers and `ApiErrorBody` on the filter (DEAD-15); `export` only where something imports it (DEAD-16); `GET fees/titles`, `GET buildings/units/:unitId/visits` and `PATCH buildings/:id`, which no client called, deleted (DEAD-17), 2026-11-29; `refactor/cleanup-arch-15-16-21-22-24` (on `refactor/cleanup-arch-10-14-err-03`, #258): event names and payloads in `application/common/events.ts` (`EVENTS`, `EventPayloads`, `publish`, `publishAll`, `markedAudited`, `@OnAppEvent`), the domain's own two in `domain/entities/domain-events.ts`, held by `events.spec.ts` (ARCH-15); the comments that contradicted the code rewritten, `User.requiresTotp` saying nothing reads it (ARCH-16); the tenant `schema.prisma` held to the migrations by `tenant-schema-drift.integration.spec.ts` (ARCH-24); the Dockerfile's Node from `.nvmrc` (ARCH-21), 2026-11-28; `refactor/cleanup-arch-10-14-err-03` (on `refactor/cleanup-arch-04-05-06-08-09`, #257): every service actor typed `StaffActor` and its role casts gone (ARCH-10); the building services typed against the shared enums, no `as never` left in them (ARCH-11); every refusal coded, `no-prose-throws.spec.ts` in place of the ratchet (ARCH-12 to ARCH-14); `payoutRefusal` a coded refusal (ERR-03), 2026-11-28; `refactor/cleanup-arch-04-05-06-08-09` (on `fix/cleanup-sec-04-06-07-09-12`, #256): `readInTenantSnapshot` for the reads whose figures must agree, the treasury's three, `listAllPayments` and the citizen lists on it (ARCH-06, ARCH-04); `CitizensService.update`, `PrismaDocumentRepository.saveMany` and `PrismaParcelRepository.replaceAll` on `runInTenantTransaction`, the four bare `$transaction` left each named with its reason (ARCH-04, ARCH-05); the search fold in `domain/value-objects/search-terms.ts` (ARCH-08); `CadastreAssetsService`, `kmz-parser` and `parcel-geometry` in `application/features/cadastre`, `house-card-guard` and `earnings-registrations` allowed with their reasons, the rule held by `src/layer-imports.spec.ts` (ARCH-09), 2026-11-28; `fix/cleanup-sec-04-06-07-09-12` (on `refactor/cleanup-god-11-13-pag-06-07`, #255): `trust proxy` `loopback` (`APP_CONFIG.http.trustProxy`), `RedisThrottlerStorage`, `THROTTLERS` with the per-account `staffAccount` and `@CountPerStaffAccount()` on staff sign-in (SEC-04); the audit filters by shape and `propertyNumberParamSchema` on the two property-number params, `isUuid` (SEC-06); `DEFAULT_THROTTLE` or `@SkipThrottle()` on every public route, held by `route-inventory.spec.ts` (SEC-07); `PUBLIC_API_URL` / `PUBLIC_PORTAL_URL` and `NODE_APP_INSTANCE` through `envSchema`, `APP_CONFIG.publicApiUrl` / `publicPortalUrl` gone (SEC-12), 2026-11-28; `refactor/cleanup-god-11-13-pag-06-07` (on `refactor/cleanup-god-06-10`, #254): `CitizenImportService` out of `CitizensService` (GOD-11), `CitizenProfileService` out of `ReportingService` with `dashboardCacheKey` (GOD-12), `CitizenLandlordLinksController` out of `CitizenController`, registered before it (GOD-13), every body through a `ZodValidationPipe` and pinned (SEC-03), `GET arrears/batches` and `GET arrears/lines/unmatched` paged with their totals (PAG-06), `APP_CONFIG.pagination` (PAG-07), 2026-11-28; `refactor/cleanup-god-06-10` (on `refactor/cleanup-god-01-05-arch-03`, #253, with #198 merged in): `UnitVisitsService` and `UnitsService` out of `BuildingsService` (GOD-06, GOD-07), `LandlordUnlinkService` and `LandlordLinkQueueService` out of `LandlordLinkService` (GOD-08, GOD-09), `CitizenDuplicatesService` out of `CitizensService` (GOD-10), 2026-11-27; `fix/pag-01-owner-link-page` (on `develop@5bf5856a`): `GET citizens/landlord-links` reads its page through `queryLimit` / `queryOffset` like every other paged route (audit PAG-01), 2026-11-23; `refactor/cleanup-god-01-05-arch-03` (on `develop@5bf5856a` with #228, #230, #236, #239 and #252 merged in): `FeesService` split into `FeeNoticesService`, `RecurringBillingService`, `BillLifecycleService` and `WhishCheckoutService` (GOD-01 to GOD-04), `OccupancyWritesService` out of `BuildingsService` (GOD-05), `BuildingsService` on `runInTenantTransaction` with `atomic` an alias (ARCH-03), `fee-services.testing.ts`, 2026-11-27; `fix/cleanup-dry-07-11` (on `develop@5bf5856`): `APP_CONFIG` in `application/common` (ARCH-07); schema defaults read with `getOrThrow`, `SMTP_PORT` defaulted in `envSchema` (DRY-07); `APP_CONFIG.throttle.default`, `.http`, `.cache`, `.transactions`, `.locks` and `setLocalLockTimeout`, `TENANT_TRANSACTION_DEFAULTS` (DRY-08); `TenantRunner.runAsTenant` (DRY-09); `isTenantSchemaName` in `domain/value-objects/tenant-schema-name.ts` (DRY-10), 2026-11-27; `fix/cleanup-nav-01-08-err-04-pag-02-04` (on `develop@5bf5856a`): the block-driven refusals coded (ERR-04: `refusedBy`, a block's `refusal`), `GET cases` and `GET fees/notices` paged (PAG-02, PAG-04: `CaseRepository.findPage`, `FeesService.listNotices`'s page), `cases.service.ts`'s throws coded, the ratchet at 184, 2026-11-25; `fix/cleanup-dry-02-06` (on `develop@5bf5856a`): Prisma error codes matched in `infrastructure/prisma/prisma-errors.ts` alone (`treasury/retry-key.ts` deleted), `buildingSuffixLockKey` and tagged `$executeRaw` for the census locks, the Sentry scrubber and `csvCell` from shared-schemas, `municipalDayStart` from `cash-policy` (DRY-02 to DRY-06), 2026-11-24; `fix/cleanup-sec-10-dead-18-dry-01` (on `develop@5bf5856`): `@SelfService` and the fail-closed `RolesGuard` (SEC-10); `StaffActor` and `@CurrentActor()` in place of every inline actor (DRY-01); `pnpm lint:unused` (DEAD-18), 2026-11-24; `fix/cleanup-arch-01-sec-05-sec-02` (on `chore/migration-0116`, `develop@5bf5856a`): `FeesService` off the bare `$transaction` (audit ARCH-01); the 5xx log line and stack redacted, SMTP recipients and the dev SMS line masked (SEC-05); 2FA enrolment and removal re-authenticated, the confirmed factor kept until its replacement is confirmed (`totpPendingSecret`), every session ended after (SEC-02); `LEGACY_PROSE_THROWS` 196, 2026-11-24; `feat/arrears-lump-sum` (on `develop@ff70e839`): «رصيد إجمالي», old debts' decision 15 — a lump sum filed under the year before the cutoff by `planArrearsImport`, one mode per citizen × رقم العقار (`liveModesOf`, `propertyModeKey`, `conflictsWithMode`, the context's `liveModes`), the single line's retry matched without a year, `ARREARS_LINE_MODE_CONFLICT` on a link, `arrearsBillTitle` with no year for a lump, 2026-11-23; `refactor/arch-02-ledger-tx` (on `develop@5bf5856a`): `PaymentLedgerService.record` / `reverse` through `runInTenantTransaction` (audit ARCH-02), 2026-11-23; `feat/arrears-bills-everywhere` (on `develop@90cebdc`): old debts task 10 — `arrears` (`BillArrearsView`, `fees/bill-arrears.ts`: `ARREARS_LINE_SELECT`, `arrearsView`, `citizenArrears`) on the staff bill (`toAdminPaymentItem`), the citizen file's bills (`ReportingService.getCitizenProfile`), the portal's list (`listForCitizen`, which now carries `invoiceNumber` too) and each item of a bulk settlement's receipt; the old books' reference reaches staff only, and `CitizenController.mySummary` clears it with `citizenArrears`, 2026-11-21; `feat/unit-types` (on `chore/migration-0111`): `figureKey` on the unit type view (0111), 2026-11-21; `feat/unit-types` (on `chore/migration-0109`): «أنواع الوحدات» (0109: `UnitTypesService`, `UnitTypesController`, `resolveUnitType` / `loadUnitTypes` in `buildings/unit-types.ts`, the unit writers `create`, `generateUnits`, `addUnit`, `updateUnit` and `saveMatrix`, `unitTypeId` in the audited unit fields), backup version 8, 2026-11-21; `feat/arrears-report` (on `develop@90cebdc`): old debts task 11 — `ArrearsReportService` (`report`, `sheet`), the pure `arrears-report.plan.ts`, `GET arrears/report` and `GET arrears/batches/:batchId/sheet` on `ArrearsController`, `ARREARS_REPORT_ROLES` pinned in `route-inventory.spec.ts`, `ARREARS_BATCH_NOT_APPROVED`, 2026-11-21; `feat/arrears-write-off` (follow-up, 2026-11-21): a municipal request's fee may be written off, and the request goes on to review (`settleRequestOfWrittenOffBill`, `reconcile`, `REQUEST_FEE_WRITTEN_OFF`, the owner's decision of 2026-11-21); `feat/arrears-write-off` (on `develop@67a1ffe`): «شطب» (`POST fees/payments/:id/write-off`, `FeesService.writeOffBill`, `fees/bill-write-off.ts`, `BILL_WRITE_OFF_ROLES` pinned in `route-inventory.spec.ts`) and `WRITTEN_OFF` in every read of what is owed, 2026-11-21; `feat/arrears-fee-guards` (on `develop@c6e7462`): old debts task 6 — a notice whose period is before `arrearsCutoffYear` refused by the wizard's preview and issue and skipped by the recurring run (`FEE_PERIOD_BEFORE_ARREARS_CUTOFF`, `periodBeforeCutoff`), and the totals pinned to count an «ARR-» bill, 2026-11-21; `feat/arrears-approval` (review, 2026-11-21): «دمج ملفين» and its undo take `<schema>:arrears-lines` before the users' rows (`lockArrearsLines`), 2026-11-21; `feat/arrears-approval` (follow-up, 2026-11-21, old debts task 6): the cutoff year is fixed once a batch is approved (`ARREARS_CUTOFF_LOCKED`); `feat/arrears-approval` (on `develop@c6e7462`; follow-up 2026-11-21: the link and a single line refuse an archived file, `FEE_CITIZEN_ARCHIVED`, the owner's decision): old debts task 5 — submit, return, discard, approve (the «ARR-» bills), a single line, the link of a «للمطابقة» line and the cutoff year (`ArrearsBatchService`, `ArrearsController`'s eleven new routes pinned in `route-inventory.spec.ts`, `raiseArrearsBills`, `arrears-approval.plan.ts`), «دمج ملفين» moving old debts, `APP_CONFIG.arrears`, the `arrears.bills.raised` event, 2026-11-21; `feat/arrears-import` (on `feat/arrears-contract`): old debts' export and import (`ArrearsService`, `ArrearsController`, `arrears-import.plan.ts`, `APP_CONFIG.throttle.arrearsBulk`), 2026-11-21; `feat/day3ati-news-media` (on `feat/day3ati-news-articles@bfb9250`): News photos and PDFs (`NewsMediaController`, `NewsMediaService`, `sniffNewsMedia`, the multipart `form` of `Day3atiNewsCall`) and `GET news/availability` (`NewsAvailabilityService`), 2026-11-21; `feat/day3ati-news-articles` (on `feat/day3ati-news-categories@cef40da`): News articles (`NewsArticlesController`, `NewsArticlesService`, the article views in `news-views.ts`, `emitNewsChanged`, `NEWS_ARTICLE_ALREADY_PUBLISHED`), 2026-11-20; `feat/day3ati-news-categories` (on `feat/day3ati-news-client@a84d0ef`): News categories and publishers (`NewsController`, `NewsCatalogService`, `news-views.ts`, the `news.changed` audit row, `NEWS_FIELD_ERROR_CODES`) and the village `modules` read as `[{ key }]`, 2026-11-20; `feat/day3ati-news-client` (on `feat/day3ati-staff-sync@0ff5fc8`): the News client and the village directory (`DAY3ATI_NEWS`, `Day3atiNewsClient`, `DAY3ATI_VILLAGES`, `Day3atiVillageDirectory`, `day3ati-news-errors.ts`, the eight `NEWS_*` codes), 2026-11-20; `feat/day3ati-staff-sync` (on `feat/day3ati-token-service@c10c166`): Day3ati staff provisioning (`DAY3ATI_INTEGRATION`, `Day3atiIntegrationClient`, `Day3atiStaffSyncService`, `planStaffSync`, `NEWS_EDITOR_ROLES`, `day3ati:backfill-staff`), 2026-11-20; `feat/day3ati-token-service` (on `develop@abc8644`): the Day3ati token service (`DAY3ATI_TOKENS`, `Day3atiTokenService`, `Day3atiAuthError`), 2026-11-20; `feat/day3ati-config` (on `develop@578b2e6`): the `DAY3ATI_*` settings in `envSchema` (all four or none), 2026-11-20; `fix/citizen-otp-closed` (on `develop@e9e79ff`): the phone-code sign-in refused while no SMS provider is live (`SmsSender.isLive`, `CITIZEN_OTP_UNAVAILABLE`), `otp/verify` throttled (`APP_CONFIG.throttle.otpVerify`), `NODE_ENV` required with no default, security audit N-2, 2026-11-15; `fix/token-config-hardening` (on `develop@e9e79ff`): session tokens HS256 with issuer and audience and their two-phase rollout (`session-token.ts`), the cron secret compared in constant time (`bearerMatches`), `WHISH_*` declared behind `WHISH_PROVIDER_WIRED`, `CORS_ORIGINS` https in production and `credentials` kept for the refresh cookie (task S18), 2026-11-16; `fix/responsible-owner-billing` (on `develop@e9e79ff`): a «مالك مسؤول» re-checked at billing time — `checkResponsibleOwners`, `FeesService.ownerClaims`, the `RESPONSIBLE_NOT_BILLED` fallback and its quality finding (F13, task B13), 2026-11-16; `fix/citizen-sessions` (on `develop@e9e79ff`): a citizen's sign-out ended on the server (`POST auth/citizen/logout`, `endCitizenSessions`, `signOutCitizen`) and the staff reset token in the link's fragment (`password-reset-link`, `parseResetLink`, the Supabase parsing removed), task S14, both gap rows removed, 2026-11-16; `fix/controller-sweep` (on `chore/cross-tenant-route-test@e23fc96`): the controller sweep (task S11, N-7) — `@CurrentTenant('slug')` for every `@Param('tenantSlug')`, every path id through `UuidPipe` (canonical lower case), `sameId` in the self-guards, the global `SingleQueryValuePipe`, `queryLimit` / `queryOffset` / `optionalOneOf`, `MAX_LIST_PAGE` on the paged registers, and `route-inventory.spec.ts` holding it for every controller, 2026-11-16; `chore/cross-tenant-route-test` (on `develop@e9e79ff`): `cross-tenant-routes.spec.ts`, another municipality's token refused 403 `TENANT_MISMATCH` on every mounted non-public route over HTTP, and `discoverRoutes` shared with `route-inventory.spec.ts`, 2026-11-15; `fix/citizen-settings-allowlist` (on `develop@e9e79ff`): `GET fees/settings` gives a citizen only `CITIZEN_SETTINGS_FIELDS` (task S13, N-6), 2026-11-16; `fix/counter-payment-checks` (on `develop@e9e79ff`): a single counter payment (findings F18 and F19, task B11) — the retry key required and bound to the payer and the day, `expected` and `PAYMENT_FIGURES_CHANGED`, large change needing a reason (`PAYMENT_LARGE_CHANGE_REASON_REQUIRED`, `largeExchangeThreshold` in `ledger.config`), `counterCredit`, 2026-11-15; `fix/duplicate-notice-guard` (on `develop@e9e79ff`): the duplicate notice guard (finding F11, task B8) — `feeNoticeDuplicateSchema`, the preview's `duplicates`, `acknowledgedDuplicates` and `FEE_NOTICE_DUPLICATE`, `duplicateNotices` and the issue lock, the wizard's confirmation in «قبل الإصدار», 2026-11-15; `fix/charge-retry-key` (on `chore/migration-0102@72f0974`): «تكليف مالي»'s retry key (0102, task B11) — `chargeCitizenSchema.clientRequestId`, `replayCharge`, `FEE_CHARGE_REQUEST_REUSED`, the `charge:new` key scope, and the security gap row removed, 2026-11-15; `fix/2fa-replay-guard` (on `chore/migration-0101@7466f6d`): the TOTP replay guard burns the code's own step (`matchStep`, security audit N-1), one step either side, wrong codes counted per account with a lockout (`APP_CONFIG.totp`, `TOTP_CODE_INVALID` / `TOTP_CODE_REUSED` / `TOTP_LOCKED`, `TOTP_LOCKED_OUT`), 2026-11-15; `feat/building-types` (on `feat/unit-fee-whitelist`): «أنواع المباني» (0105/0106: `BuildingTypesService`, `BuildingTypesController`, `resolveBuildingType`, the dashboard's `buildingsByType`, the map pins' type), backup version 7, 2026-11-16; `feat/unit-fee-whitelist` (on `chore/migration-0106`): «قائمة الإعفاء من الرسوم» (0104: `unit_fee_exemptions`, `isFeeExemptOn`/`feeExemptSql`, `holdingsOf`'s `exemptOn` and the billing day, `FeeExemptionsController`, `assertNoFeeExemptionHistory` on every unit delete, `FEE_EXEMPTION_ENDED`), backup version 6, 2026-11-16; `fix/dependency-audit` (on `develop@b2c18dd`): zod 4, 2026-10-28; `fix/fee-wizard-review` (on `feat/tiered-fees-cancel-and-wizard@aa35d4a`, uncommitted): «من يشمل الإشعار» (0100) — `scopeOf`, `inScope`, the scope through targets, assessment, preview, issue, recurring run, retry key and correction bills, the scope on the `FEE_ISSUED` audit row, 2026-10-26; `fix/fee-wizard-review` (on `feat/tiered-fees-cancel-and-wizard@aa35d4a`): the review of PRs #133–#138 — the recurring run's notice lock and `unitsBilledInPeriod` (D8), withheld holders and units outside the table (D10, D11), the cancel by period and `noticePeriods`, `setNoticeActive` audited (D12), a stray category dropped (D13), a merged-away payer refused (D14), `AuditService.recordManyInTransaction`, the register's `owes`, 2026-10-26; `feat/tiered-fees-cancel-and-wizard` (on `feat/tiered-fees-debtor-views@61b0e04`, uncommitted): «إلغاء الإشعار», `cancelNoticeBatch` and `billCancelRefusal`, 2026-10-23; `feat/tiered-fees-debtor-views` (on `feat/tiered-fees-shared-bills@a90a70a`, uncommitted): a debtor's shared bills in every read of what a person owes (`billsOwedBy`), bulk settlement naming the payer, `SHARED_BILL_PAY_AT_OFFICE`, correction bills without `TIERED_AREA`, 2026-10-23; `feat/tiered-fees-shared-bills` (on `feat/tiered-fees-matrix-engine@60b00e2`, uncommitted): shared unit bills issued and recurring (`writeBills`), the payer on a shared bill's receipt, the readers of a bill's citizen, the merge's debtor rows, backup version 5, 2026-10-23; `feat/tiered-fees-matrix-engine` (on `chore/migration-0098-0099@a5539a5`, uncommitted): `TIERED_AREA` pricing, the shared unit bill, `planNotice` and the notice preview, 2026-10-23; `feat/duplex-merge` (stacked on `feat/unit-levels`): «دمج كدوبلكس» and `UNIT_LEVELS_TO_CONFIRM`, D28, 2026-10-17; `feat/unit-levels` (stacked on `chore/migration-0095`, on `develop@a7e62087`): duplexes and the per-roof factor, a house that grows, D28, 2026-10-17; `fix/pr115-review` (PRs #123, #124 and #115 stacked on `develop@5e8f5c3`, each with its review fixes): the cadastre import deviation, the cadastre asset's private cache, `GET auth/staff/me`, the own-account throttle, the save-path unlink rows, `assertFileOpen`; the audit reads' `?actorId=` and its «النظام» value, the review queue's total, a registration card's missing building, 2026-10-15; and `bugs-fix` (on `develop@5e8f5c3`; the finance audit remediation: `settleInPerson` in one transaction with the rate read FOR SHARE, `lockExternalRef` and a ledger retry key bound to its act, the Whish callback closed with its money, `cancelBill`, the notice retry key, the one-off charge and the settings save in Tier 1, the salary month and ceiling), 2026-10-12; the review of PR #120 (a Whish reference cleaned when stored and folded in SQL, a cancelled bill named in every owed filter, the recurring-run route has no screen) against `fix/finance-audit-remediation` rebased on `chore/migration-0090-0091@8d386b5`, 2026-10-13; `FEE_ISSUE_ROLES` without the collector and `FEE_SETTLE_ROLES` for the settle, the bill-raising routes pinned on `fix/fees-page-ux` from `develop@5e8f5c3` (uncommitted), 2026-10-12; `GET treasury/movements` («الإيرادات والنفقات»: `TreasuryMovementsService`, `IncomeService.viewsByIds` / `ExpensesService.viewsByIds`, `TreasuryController.movements` pinned; after review, one REPEATABLE READ snapshot and `page` capped) on `fix/fees-page-ux` (uncommitted), 2026-10-12; its screen renamed «الحركات المالية» the same day; municipal requests (`CitizenRequestsService`, `CitizenRequestsController`, the `REQUEST_FILE_STORAGE` port, `raiseOneOffBill`, `sniffAttachment`, `REQUEST_*_ROLES` pinned, a merge moving requests) on `fix/fees-page-ux` (uncommitted), 2026-10-13; online payment paused by the product owner the same day (`ONLINE_PAYMENT_UNAVAILABLE` on the Whish checkout and a citizen's own request bill while the gateway is not live; what an undeclared `WHISH_*` in `.env` really does) (uncommitted); and, on `fix/fees-page-ux` rebased onto `chore/migration-0092@16473f0` (2026-10-13), the review of PR #122: a request cancelled with its bill (`cancelRequestOfCancelledBill`), a card or a flat a request names never deleted (`PROPERTY_NAMED_BY_REQUEST`, `HAS_REQUESTS`), request bills stamp `issuedById`, the API's log lines without query strings, and the isolation tests; and, on `fix/pr122-review` (2026-10-15), the review's blocker and majors: `cancelBill`'s answer carries `cancelledRequest`, the profile's bills carry `request` (kept in `mySummary`, the citizen's own), and `FeesService.declare` refuses anything but a Whish Money report with its reference (`PAYMENT_DECLARATION_WHISH_ONLY`).
Last verified against the code: `feat/platform-shared-schemas` (on `chore/migration-registry-0002`): `RESERVED_TENANT_SLUGS` and `isReservedTenantSlug` in `domain/value-objects/tenant-schema-name.ts`, held to their two copies by `tenant-schema-name.spec.ts`; nothing refuses a reserved slug yet, 2026-12-04; `feat/day3ati-staff-roles` (on `chore/migration-0124`, `develop@c453c379`): a staff account's Day3ati role chosen and stored (0124/0125): `Day3atiRolesService`, `GET staff/day3ati-roles`, `listRoles`, `planStaffSync` on the stored role, `NewsEditorGuard`, the complaints and News checks on the role's permissions, `staff:create --day3ati-role`, four `STAFF_DAY3ATI_*` codes and `NEWS_NOT_AN_EDITOR`, 2026-12-02; `feat/complaints-integration` (on `develop@a0bfcec9`): «الشكاوى» (the complaints client, services, officer guard and routes), the staff switch (0123), the Day3ati role sync for complaints officers, 2026-12-01; `fix/day3ati-staff-create-sync` (on `develop@a0bfcec9`): `staff:create` sends the new account to Day3ati, 2026-12-01; `chore/merge-train-2026-12-01` (on `develop@a0bfcec9`: the cleanup sprint's page passes #270–#285, #286, and the request forms #194 on `0120`–`0122`): `RequestFormsController` takes `@CurrentActor()` like every staff route (#194 predated DRY-01 and built its actor with a local `staff()`), `requests/mine/forms` is `@SelfService`, and the counter's `POST requests` and staff paper upload take the actor; the request types' service methods and routes gone with F1, 2026-12-01; `feat/request-forms-no-builtins` (on `feat/request-forms-fill`): the built-in request types removed (F1, decided 2026-11-22) — `GET requests/types`, `PUT requests/types/:type`, `GET requests/mine/types` and the typed bodies gone, `POST requests` and `POST requests/mine` take a form body only, the queue filters by `?formId=`, the staff view carries `requiresNoDues`; `feat/request-forms-no-builtins` (on `feat/request-forms-fill`): the dues check as a setting of a form (`request_forms.requiresNoDues`, `0115`, F13): `approve` refuses while the property owes, for the built-in clearance and for any form that sets it, 2026-11-22; `feat/request-forms-fill` (on `feat/request-forms-builder`): the request views carry a paper's question (`fieldLabelAr`/`En`), a choice answer's words (`display`) and, for staff, the form's `statementTemplate`, 2026-11-22; `feat/request-forms-submit` (on `feat/request-forms-admin-api`): a request filed on a form — `RequestAnswersService`, `request-answers.plan.ts`, `CitizenRequestsService` delegating its answers, fee, papers and views, `GET requests/mine/forms`, `GET requests/forms`, `GET requests/forms/:formId/prefill`, `fieldKey` on uploads, the merge's open key and the bill's request reference, 2026-11-22; `feat/request-forms-admin-api` (on `feat/request-forms-contract`): the request form routes (`t/:tenantSlug/request-forms`, `RequestFormsController`, `RequestFormsService`, `request-form.plan.ts`), 2026-11-22; `refactor/cleanup-pag-03-cases-server-paging` (on `refactor/cleanup-page-10-case-editor`, cleanup sprint PAG-03): `GET cases` narrows for the cases page — `caseTypes` (comma-separated, through the new `optionalListOf`), `zoneId` (`UuidPipe`; the sector's `Zone.parcelNumbers`, an unknown sector matching nothing), `buildingCode` (part of it, any case) and `search` (notes, neighbourhood, رقم العقار), composed under `AND` with the old filters (`caseWhere`, `PrismaCaseRepository.zoneParcels`) — and `GET cases/summary` (`CasesService.summary`, `CaseRepository.counts`: the register's cases by type, resolved, and resolved naming a citizen; `EVERY_STAFF_ROLE`, pinned for «مشاهد فقط» in `route-inventory.spec.ts`), suites `cases-server-paging.integration.spec.ts`, `paged-lists.spec.ts`, `query-params.spec.ts`, 2026-12-01; `feat/map-loading-news-gate-quality-tables` (on `develop@671db9e4`): what the frontend does with `GET news/availability` (rows only on a yes), and the News client's stale «still to do», 2026-11-30; `fix/cleanup-submit-08-perf-01-03` (on `chore/cleanup-dead-08-12`, #261, with #262 and #263 merged in): the census retry keys on `CasesService.create`, `UnitVisitsService.logVisit` and `DamageService.record` (0117, SUBMIT-08: `replayed`, three `*_REQUEST_KEY_REUSED` codes, `CaseRepository.findByClientRequestId`); `TransfersService.listBetweenWallets` and `TRANSFER_LIST_ORDER` (PERF-01); `GET treasury/movements` without `totals` and `days` (PERF-02), 2026-11-29; `chore/cleanup-dead-08-12` (on `chore/cleanup-dead-01-05-15-17`, #260): the Supabase adapters, `SUPABASE_AUTH_SERVICE`, `SUPABASE_*` and `@supabase/supabase-js` deleted (DEAD-08); the Vercel runtime (`serverless.ts`, `api/index.js`, `vercel.json`, `public/index.html`), `InternalCronController` and `CRON_SECRET` deleted, `SCHEDULER_ENABLED` unset meaning on (DEAD-09); `BackupController`, `BackupService`, the `backup.restored` event, `APP_CONFIG.transactions.backupRestore` and the eleven `BACKUP_*` codes deleted (DEAD-10); `backups/dump-tenant.js` and `src/scripts/reset-2fa.ts` deleted (DEAD-11); `numberingSequences` and `backupSchedule` out of `FeesService`'s settings (DEAD-12), 2026-11-29; `chore/cleanup-dead-01-05-15-17` (on `refactor/cleanup-arch-15-16-21-22-24`, #259): `qrcode`, `test:e2e` and the `@shared/*` alias gone, `deleteOutDir: true` (DEAD-01, DEAD-03, DEAD-05); `APP_CONFIG.tenantRoutePattern`, `OtpService.pruneExpired` and `OtpRepository.deleteExpired` deleted (DEAD-02); the shared body types on the auth, fees and arrears controllers and `ApiErrorBody` on the filter (DEAD-15); `export` only where something imports it (DEAD-16); `GET fees/titles`, `GET buildings/units/:unitId/visits` and `PATCH buildings/:id`, which no client called, deleted (DEAD-17), 2026-11-29; `refactor/cleanup-arch-15-16-21-22-24` (on `refactor/cleanup-arch-10-14-err-03`, #258): event names and payloads in `application/common/events.ts` (`EVENTS`, `EventPayloads`, `publish`, `publishAll`, `markedAudited`, `@OnAppEvent`), the domain's own two in `domain/entities/domain-events.ts`, held by `events.spec.ts` (ARCH-15); the comments that contradicted the code rewritten, `User.requiresTotp` saying nothing reads it (ARCH-16); the tenant `schema.prisma` held to the migrations by `tenant-schema-drift.integration.spec.ts` (ARCH-24); the Dockerfile's Node from `.nvmrc` (ARCH-21), 2026-11-28; `refactor/cleanup-arch-10-14-err-03` (on `refactor/cleanup-arch-04-05-06-08-09`, #257): every service actor typed `StaffActor` and its role casts gone (ARCH-10); the building services typed against the shared enums, no `as never` left in them (ARCH-11); every refusal coded, `no-prose-throws.spec.ts` in place of the ratchet (ARCH-12 to ARCH-14); `payoutRefusal` a coded refusal (ERR-03), 2026-11-28; `refactor/cleanup-arch-04-05-06-08-09` (on `fix/cleanup-sec-04-06-07-09-12`, #256): `readInTenantSnapshot` for the reads whose figures must agree, the treasury's three, `listAllPayments` and the citizen lists on it (ARCH-06, ARCH-04); `CitizensService.update`, `PrismaDocumentRepository.saveMany` and `PrismaParcelRepository.replaceAll` on `runInTenantTransaction`, the four bare `$transaction` left each named with its reason (ARCH-04, ARCH-05); the search fold in `domain/value-objects/search-terms.ts` (ARCH-08); `CadastreAssetsService`, `kmz-parser` and `parcel-geometry` in `application/features/cadastre`, `house-card-guard` and `earnings-registrations` allowed with their reasons, the rule held by `src/layer-imports.spec.ts` (ARCH-09), 2026-11-28; `fix/cleanup-sec-04-06-07-09-12` (on `refactor/cleanup-god-11-13-pag-06-07`, #255): `trust proxy` `loopback` (`APP_CONFIG.http.trustProxy`), `RedisThrottlerStorage`, `THROTTLERS` with the per-account `staffAccount` and `@CountPerStaffAccount()` on staff sign-in (SEC-04); the audit filters by shape and `propertyNumberParamSchema` on the two property-number params, `isUuid` (SEC-06); `DEFAULT_THROTTLE` or `@SkipThrottle()` on every public route, held by `route-inventory.spec.ts` (SEC-07); `PUBLIC_API_URL` / `PUBLIC_PORTAL_URL` and `NODE_APP_INSTANCE` through `envSchema`, `APP_CONFIG.publicApiUrl` / `publicPortalUrl` gone (SEC-12), 2026-11-28; `refactor/cleanup-god-11-13-pag-06-07` (on `refactor/cleanup-god-06-10`, #254): `CitizenImportService` out of `CitizensService` (GOD-11), `CitizenProfileService` out of `ReportingService` with `dashboardCacheKey` (GOD-12), `CitizenLandlordLinksController` out of `CitizenController`, registered before it (GOD-13), every body through a `ZodValidationPipe` and pinned (SEC-03), `GET arrears/batches` and `GET arrears/lines/unmatched` paged with their totals (PAG-06), `APP_CONFIG.pagination` (PAG-07), 2026-11-28; `refactor/cleanup-god-06-10` (on `refactor/cleanup-god-01-05-arch-03`, #253, with #198 merged in): `UnitVisitsService` and `UnitsService` out of `BuildingsService` (GOD-06, GOD-07), `LandlordUnlinkService` and `LandlordLinkQueueService` out of `LandlordLinkService` (GOD-08, GOD-09), `CitizenDuplicatesService` out of `CitizensService` (GOD-10), 2026-11-27; `fix/pag-01-owner-link-page` (on `develop@5bf5856a`): `GET citizens/landlord-links` reads its page through `queryLimit` / `queryOffset` like every other paged route (audit PAG-01), 2026-11-23; `refactor/cleanup-god-01-05-arch-03` (on `develop@5bf5856a` with #228, #230, #236, #239 and #252 merged in): `FeesService` split into `FeeNoticesService`, `RecurringBillingService`, `BillLifecycleService` and `WhishCheckoutService` (GOD-01 to GOD-04), `OccupancyWritesService` out of `BuildingsService` (GOD-05), `BuildingsService` on `runInTenantTransaction` with `atomic` an alias (ARCH-03), `fee-services.testing.ts`, 2026-11-27; `fix/cleanup-dry-07-11` (on `develop@5bf5856`): `APP_CONFIG` in `application/common` (ARCH-07); schema defaults read with `getOrThrow`, `SMTP_PORT` defaulted in `envSchema` (DRY-07); `APP_CONFIG.throttle.default`, `.http`, `.cache`, `.transactions`, `.locks` and `setLocalLockTimeout`, `TENANT_TRANSACTION_DEFAULTS` (DRY-08); `TenantRunner.runAsTenant` (DRY-09); `isTenantSchemaName` in `domain/value-objects/tenant-schema-name.ts` (DRY-10), 2026-11-27; `fix/cleanup-nav-01-08-err-04-pag-02-04` (on `develop@5bf5856a`): the block-driven refusals coded (ERR-04: `refusedBy`, a block's `refusal`), `GET cases` and `GET fees/notices` paged (PAG-02, PAG-04: `CaseRepository.findPage`, `FeesService.listNotices`'s page), `cases.service.ts`'s throws coded, the ratchet at 184, 2026-11-25; `fix/cleanup-dry-02-06` (on `develop@5bf5856a`): Prisma error codes matched in `infrastructure/prisma/prisma-errors.ts` alone (`treasury/retry-key.ts` deleted), `buildingSuffixLockKey` and tagged `$executeRaw` for the census locks, the Sentry scrubber and `csvCell` from shared-schemas, `municipalDayStart` from `cash-policy` (DRY-02 to DRY-06), 2026-11-24; `fix/cleanup-sec-10-dead-18-dry-01` (on `develop@5bf5856`): `@SelfService` and the fail-closed `RolesGuard` (SEC-10); `StaffActor` and `@CurrentActor()` in place of every inline actor (DRY-01); `pnpm lint:unused` (DEAD-18), 2026-11-24; `fix/cleanup-arch-01-sec-05-sec-02` (on `chore/migration-0116`, `develop@5bf5856a`): `FeesService` off the bare `$transaction` (audit ARCH-01); the 5xx log line and stack redacted, SMTP recipients and the dev SMS line masked (SEC-05); 2FA enrolment and removal re-authenticated, the confirmed factor kept until its replacement is confirmed (`totpPendingSecret`), every session ended after (SEC-02); `LEGACY_PROSE_THROWS` 196, 2026-11-24; `feat/arrears-lump-sum` (on `develop@ff70e839`): «رصيد إجمالي», old debts' decision 15 — a lump sum filed under the year before the cutoff by `planArrearsImport`, one mode per citizen × رقم العقار (`liveModesOf`, `propertyModeKey`, `conflictsWithMode`, the context's `liveModes`), the single line's retry matched without a year, `ARREARS_LINE_MODE_CONFLICT` on a link, `arrearsBillTitle` with no year for a lump, 2026-11-23; `refactor/arch-02-ledger-tx` (on `develop@5bf5856a`): `PaymentLedgerService.record` / `reverse` through `runInTenantTransaction` (audit ARCH-02), 2026-11-23; `feat/arrears-bills-everywhere` (on `develop@90cebdc`): old debts task 10 — `arrears` (`BillArrearsView`, `fees/bill-arrears.ts`: `ARREARS_LINE_SELECT`, `arrearsView`, `citizenArrears`) on the staff bill (`toAdminPaymentItem`), the citizen file's bills (`ReportingService.getCitizenProfile`), the portal's list (`listForCitizen`, which now carries `invoiceNumber` too) and each item of a bulk settlement's receipt; the old books' reference reaches staff only, and `CitizenController.mySummary` clears it with `citizenArrears`, 2026-11-21; `feat/unit-types` (on `chore/migration-0111`): `figureKey` on the unit type view (0111), 2026-11-21; `feat/unit-types` (on `chore/migration-0109`): «أنواع الوحدات» (0109: `UnitTypesService`, `UnitTypesController`, `resolveUnitType` / `loadUnitTypes` in `buildings/unit-types.ts`, the unit writers `create`, `generateUnits`, `addUnit`, `updateUnit` and `saveMatrix`, `unitTypeId` in the audited unit fields), backup version 8, 2026-11-21; `feat/arrears-report` (on `develop@90cebdc`): old debts task 11 — `ArrearsReportService` (`report`, `sheet`), the pure `arrears-report.plan.ts`, `GET arrears/report` and `GET arrears/batches/:batchId/sheet` on `ArrearsController`, `ARREARS_REPORT_ROLES` pinned in `route-inventory.spec.ts`, `ARREARS_BATCH_NOT_APPROVED`, 2026-11-21; `feat/arrears-write-off` (follow-up, 2026-11-21): a municipal request's fee may be written off, and the request goes on to review (`settleRequestOfWrittenOffBill`, `reconcile`, `REQUEST_FEE_WRITTEN_OFF`, the owner's decision of 2026-11-21); `feat/arrears-write-off` (on `develop@67a1ffe`): «شطب» (`POST fees/payments/:id/write-off`, `FeesService.writeOffBill`, `fees/bill-write-off.ts`, `BILL_WRITE_OFF_ROLES` pinned in `route-inventory.spec.ts`) and `WRITTEN_OFF` in every read of what is owed, 2026-11-21; `feat/arrears-fee-guards` (on `develop@c6e7462`): old debts task 6 — a notice whose period is before `arrearsCutoffYear` refused by the wizard's preview and issue and skipped by the recurring run (`FEE_PERIOD_BEFORE_ARREARS_CUTOFF`, `periodBeforeCutoff`), and the totals pinned to count an «ARR-» bill, 2026-11-21; `feat/arrears-approval` (review, 2026-11-21): «دمج ملفين» and its undo take `<schema>:arrears-lines` before the users' rows (`lockArrearsLines`), 2026-11-21; `feat/arrears-approval` (follow-up, 2026-11-21, old debts task 6): the cutoff year is fixed once a batch is approved (`ARREARS_CUTOFF_LOCKED`); `feat/arrears-approval` (on `develop@c6e7462`; follow-up 2026-11-21: the link and a single line refuse an archived file, `FEE_CITIZEN_ARCHIVED`, the owner's decision): old debts task 5 — submit, return, discard, approve (the «ARR-» bills), a single line, the link of a «للمطابقة» line and the cutoff year (`ArrearsBatchService`, `ArrearsController`'s eleven new routes pinned in `route-inventory.spec.ts`, `raiseArrearsBills`, `arrears-approval.plan.ts`), «دمج ملفين» moving old debts, `APP_CONFIG.arrears`, the `arrears.bills.raised` event, 2026-11-21; `feat/arrears-import` (on `feat/arrears-contract`): old debts' export and import (`ArrearsService`, `ArrearsController`, `arrears-import.plan.ts`, `APP_CONFIG.throttle.arrearsBulk`), 2026-11-21; `feat/day3ati-news-media` (on `feat/day3ati-news-articles@bfb9250`): News photos and PDFs (`NewsMediaController`, `NewsMediaService`, `sniffNewsMedia`, the multipart `form` of `Day3atiNewsCall`) and `GET news/availability` (`NewsAvailabilityService`), 2026-11-21; `feat/day3ati-news-articles` (on `feat/day3ati-news-categories@cef40da`): News articles (`NewsArticlesController`, `NewsArticlesService`, the article views in `news-views.ts`, `emitNewsChanged`, `NEWS_ARTICLE_ALREADY_PUBLISHED`), 2026-11-20; `feat/day3ati-news-categories` (on `feat/day3ati-news-client@a84d0ef`): News categories and publishers (`NewsController`, `NewsCatalogService`, `news-views.ts`, the `news.changed` audit row, `NEWS_FIELD_ERROR_CODES`) and the village `modules` read as `[{ key }]`, 2026-11-20; `feat/day3ati-news-client` (on `feat/day3ati-staff-sync@0ff5fc8`): the News client and the village directory (`DAY3ATI_NEWS`, `Day3atiNewsClient`, `DAY3ATI_VILLAGES`, `Day3atiVillageDirectory`, `day3ati-news-errors.ts`, the eight `NEWS_*` codes), 2026-11-20; `feat/day3ati-staff-sync` (on `feat/day3ati-token-service@c10c166`): Day3ati staff provisioning (`DAY3ATI_INTEGRATION`, `Day3atiIntegrationClient`, `Day3atiStaffSyncService`, `planStaffSync`, `NEWS_EDITOR_ROLES`, `day3ati:backfill-staff`), 2026-11-20; `feat/day3ati-token-service` (on `develop@abc8644`): the Day3ati token service (`DAY3ATI_TOKENS`, `Day3atiTokenService`, `Day3atiAuthError`), 2026-11-20; `feat/day3ati-config` (on `develop@578b2e6`): the `DAY3ATI_*` settings in `envSchema` (all four or none), 2026-11-20; `fix/citizen-otp-closed` (on `develop@e9e79ff`): the phone-code sign-in refused while no SMS provider is live (`SmsSender.isLive`, `CITIZEN_OTP_UNAVAILABLE`), `otp/verify` throttled (`APP_CONFIG.throttle.otpVerify`), `NODE_ENV` required with no default, security audit N-2, 2026-11-15; `fix/token-config-hardening` (on `develop@e9e79ff`): session tokens HS256 with issuer and audience and their two-phase rollout (`session-token.ts`), the cron secret compared in constant time (`bearerMatches`), `WHISH_*` declared behind `WHISH_PROVIDER_WIRED`, `CORS_ORIGINS` https in production and `credentials` kept for the refresh cookie (task S18), 2026-11-16; `fix/responsible-owner-billing` (on `develop@e9e79ff`): a «مالك مسؤول» re-checked at billing time — `checkResponsibleOwners`, `FeesService.ownerClaims`, the `RESPONSIBLE_NOT_BILLED` fallback and its quality finding (F13, task B13), 2026-11-16; `fix/citizen-sessions` (on `develop@e9e79ff`): a citizen's sign-out ended on the server (`POST auth/citizen/logout`, `endCitizenSessions`, `signOutCitizen`) and the staff reset token in the link's fragment (`password-reset-link`, `parseResetLink`, the Supabase parsing removed), task S14, both gap rows removed, 2026-11-16; `fix/controller-sweep` (on `chore/cross-tenant-route-test@e23fc96`): the controller sweep (task S11, N-7) — `@CurrentTenant('slug')` for every `@Param('tenantSlug')`, every path id through `UuidPipe` (canonical lower case), `sameId` in the self-guards, the global `SingleQueryValuePipe`, `queryLimit` / `queryOffset` / `optionalOneOf`, `MAX_LIST_PAGE` on the paged registers, and `route-inventory.spec.ts` holding it for every controller, 2026-11-16; `chore/cross-tenant-route-test` (on `develop@e9e79ff`): `cross-tenant-routes.spec.ts`, another municipality's token refused 403 `TENANT_MISMATCH` on every mounted non-public route over HTTP, and `discoverRoutes` shared with `route-inventory.spec.ts`, 2026-11-15; `fix/citizen-settings-allowlist` (on `develop@e9e79ff`): `GET fees/settings` gives a citizen only `CITIZEN_SETTINGS_FIELDS` (task S13, N-6), 2026-11-16; `fix/counter-payment-checks` (on `develop@e9e79ff`): a single counter payment (findings F18 and F19, task B11) — the retry key required and bound to the payer and the day, `expected` and `PAYMENT_FIGURES_CHANGED`, large change needing a reason (`PAYMENT_LARGE_CHANGE_REASON_REQUIRED`, `largeExchangeThreshold` in `ledger.config`), `counterCredit`, 2026-11-15; `fix/duplicate-notice-guard` (on `develop@e9e79ff`): the duplicate notice guard (finding F11, task B8) — `feeNoticeDuplicateSchema`, the preview's `duplicates`, `acknowledgedDuplicates` and `FEE_NOTICE_DUPLICATE`, `duplicateNotices` and the issue lock, the wizard's confirmation in «قبل الإصدار», 2026-11-15; `fix/charge-retry-key` (on `chore/migration-0102@72f0974`): «تكليف مالي»'s retry key (0102, task B11) — `chargeCitizenSchema.clientRequestId`, `replayCharge`, `FEE_CHARGE_REQUEST_REUSED`, the `charge:new` key scope, and the security gap row removed, 2026-11-15; `fix/2fa-replay-guard` (on `chore/migration-0101@7466f6d`): the TOTP replay guard burns the code's own step (`matchStep`, security audit N-1), one step either side, wrong codes counted per account with a lockout (`APP_CONFIG.totp`, `TOTP_CODE_INVALID` / `TOTP_CODE_REUSED` / `TOTP_LOCKED`, `TOTP_LOCKED_OUT`), 2026-11-15; `feat/building-types` (on `feat/unit-fee-whitelist`): «أنواع المباني» (0105/0106: `BuildingTypesService`, `BuildingTypesController`, `resolveBuildingType`, the dashboard's `buildingsByType`, the map pins' type), backup version 7, 2026-11-16; `feat/unit-fee-whitelist` (on `chore/migration-0106`): «قائمة الإعفاء من الرسوم» (0104: `unit_fee_exemptions`, `isFeeExemptOn`/`feeExemptSql`, `holdingsOf`'s `exemptOn` and the billing day, `FeeExemptionsController`, `assertNoFeeExemptionHistory` on every unit delete, `FEE_EXEMPTION_ENDED`), backup version 6, 2026-11-16; `fix/dependency-audit` (on `develop@b2c18dd`): zod 4, 2026-10-28; `fix/fee-wizard-review` (on `feat/tiered-fees-cancel-and-wizard@aa35d4a`, uncommitted): «من يشمل الإشعار» (0100) — `scopeOf`, `inScope`, the scope through targets, assessment, preview, issue, recurring run, retry key and correction bills, the scope on the `FEE_ISSUED` audit row, 2026-10-26; `fix/fee-wizard-review` (on `feat/tiered-fees-cancel-and-wizard@aa35d4a`): the review of PRs #133–#138 — the recurring run's notice lock and `unitsBilledInPeriod` (D8), withheld holders and units outside the table (D10, D11), the cancel by period and `noticePeriods`, `setNoticeActive` audited (D12), a stray category dropped (D13), a merged-away payer refused (D14), `AuditService.recordManyInTransaction`, the register's `owes`, 2026-10-26; `feat/tiered-fees-cancel-and-wizard` (on `feat/tiered-fees-debtor-views@61b0e04`, uncommitted): «إلغاء الإشعار», `cancelNoticeBatch` and `billCancelRefusal`, 2026-10-23; `feat/tiered-fees-debtor-views` (on `feat/tiered-fees-shared-bills@a90a70a`, uncommitted): a debtor's shared bills in every read of what a person owes (`billsOwedBy`), bulk settlement naming the payer, `SHARED_BILL_PAY_AT_OFFICE`, correction bills without `TIERED_AREA`, 2026-10-23; `feat/tiered-fees-shared-bills` (on `feat/tiered-fees-matrix-engine@60b00e2`, uncommitted): shared unit bills issued and recurring (`writeBills`), the payer on a shared bill's receipt, the readers of a bill's citizen, the merge's debtor rows, backup version 5, 2026-10-23; `feat/tiered-fees-matrix-engine` (on `chore/migration-0098-0099@a5539a5`, uncommitted): `TIERED_AREA` pricing, the shared unit bill, `planNotice` and the notice preview, 2026-10-23; `feat/duplex-merge` (stacked on `feat/unit-levels`): «دمج كدوبلكس» and `UNIT_LEVELS_TO_CONFIRM`, D28, 2026-10-17; `feat/unit-levels` (stacked on `chore/migration-0095`, on `develop@a7e62087`): duplexes and the per-roof factor, a house that grows, D28, 2026-10-17; `fix/pr115-review` (PRs #123, #124 and #115 stacked on `develop@5e8f5c3`, each with its review fixes): the cadastre import deviation, the cadastre asset's private cache, `GET auth/staff/me`, the own-account throttle, the save-path unlink rows, `assertFileOpen`; the audit reads' `?actorId=` and its «النظام» value, the review queue's total, a registration card's missing building, 2026-10-15; and `bugs-fix` (on `develop@5e8f5c3`; the finance audit remediation: `settleInPerson` in one transaction with the rate read FOR SHARE, `lockExternalRef` and a ledger retry key bound to its act, the Whish callback closed with its money, `cancelBill`, the notice retry key, the one-off charge and the settings save in Tier 1, the salary month and ceiling), 2026-10-12; the review of PR #120 (a Whish reference cleaned when stored and folded in SQL, a cancelled bill named in every owed filter, the recurring-run route has no screen) against `fix/finance-audit-remediation` rebased on `chore/migration-0090-0091@8d386b5`, 2026-10-13; `FEE_ISSUE_ROLES` without the collector and `FEE_SETTLE_ROLES` for the settle, the bill-raising routes pinned on `fix/fees-page-ux` from `develop@5e8f5c3` (uncommitted), 2026-10-12; `GET treasury/movements` («الإيرادات والنفقات»: `TreasuryMovementsService`, `IncomeService.viewsByIds` / `ExpensesService.viewsByIds`, `TreasuryController.movements` pinned; after review, one REPEATABLE READ snapshot and `page` capped) on `fix/fees-page-ux` (uncommitted), 2026-10-12; its screen renamed «الحركات المالية» the same day; municipal requests (`CitizenRequestsService`, `CitizenRequestsController`, the `REQUEST_FILE_STORAGE` port, `raiseOneOffBill`, `sniffAttachment`, `REQUEST_*_ROLES` pinned, a merge moving requests) on `fix/fees-page-ux` (uncommitted), 2026-10-13; online payment paused by the product owner the same day (`ONLINE_PAYMENT_UNAVAILABLE` on the Whish checkout and a citizen's own request bill while the gateway is not live; what an undeclared `WHISH_*` in `.env` really does) (uncommitted); and, on `fix/fees-page-ux` rebased onto `chore/migration-0092@16473f0` (2026-10-13), the review of PR #122: a request cancelled with its bill (`cancelRequestOfCancelledBill`), a card or a flat a request names never deleted (`PROPERTY_NAMED_BY_REQUEST`, `HAS_REQUESTS`), request bills stamp `issuedById`, the API's log lines without query strings, and the isolation tests; and, on `fix/pr122-review` (2026-10-15), the review's blocker and majors: `cancelBill`'s answer carries `cancelledRequest`, the profile's bills carry `request` (kept in `mySummary`, the citizen's own), and `FeesService.declare` refuses anything but a Whish Money report with its reference (`PAYMENT_DECLARATION_WHISH_ONLY`).
Last verified against the code: `feat/tenant-cache-eviction` (on `develop@0659e90f`): `RedisCacheService.delete` and the `localMaxSeconds` option (`CacheEntryOptions`) on `get` and `set`; a municipality kept at most `APP_CONFIG.cache.tenantLocalMaxSeconds` in a process's memory, `TenantService.evict`, `lastKnownGood` refreshed on a cache hit, 2026-12-04; `feat/day3ati-staff-roles` (on `chore/migration-0124`, `develop@c453c379`): a staff account's Day3ati role chosen and stored (0124/0125): `Day3atiRolesService`, `GET staff/day3ati-roles`, `listRoles`, `planStaffSync` on the stored role, `NewsEditorGuard`, the complaints and News checks on the role's permissions, `staff:create --day3ati-role`, four `STAFF_DAY3ATI_*` codes and `NEWS_NOT_AN_EDITOR`, 2026-12-02; `feat/complaints-integration` (on `develop@a0bfcec9`): «الشكاوى» (the complaints client, services, officer guard and routes), the staff switch (0123), the Day3ati role sync for complaints officers, 2026-12-01; `fix/day3ati-staff-create-sync` (on `develop@a0bfcec9`): `staff:create` sends the new account to Day3ati, 2026-12-01; `chore/merge-train-2026-12-01` (on `develop@a0bfcec9`: the cleanup sprint's page passes #270–#285, #286, and the request forms #194 on `0120`–`0122`): `RequestFormsController` takes `@CurrentActor()` like every staff route (#194 predated DRY-01 and built its actor with a local `staff()`), `requests/mine/forms` is `@SelfService`, and the counter's `POST requests` and staff paper upload take the actor; the request types' service methods and routes gone with F1, 2026-12-01; `feat/request-forms-no-builtins` (on `feat/request-forms-fill`): the built-in request types removed (F1, decided 2026-11-22) — `GET requests/types`, `PUT requests/types/:type`, `GET requests/mine/types` and the typed bodies gone, `POST requests` and `POST requests/mine` take a form body only, the queue filters by `?formId=`, the staff view carries `requiresNoDues`; `feat/request-forms-no-builtins` (on `feat/request-forms-fill`): the dues check as a setting of a form (`request_forms.requiresNoDues`, `0115`, F13): `approve` refuses while the property owes, for the built-in clearance and for any form that sets it, 2026-11-22; `feat/request-forms-fill` (on `feat/request-forms-builder`): the request views carry a paper's question (`fieldLabelAr`/`En`), a choice answer's words (`display`) and, for staff, the form's `statementTemplate`, 2026-11-22; `feat/request-forms-submit` (on `feat/request-forms-admin-api`): a request filed on a form — `RequestAnswersService`, `request-answers.plan.ts`, `CitizenRequestsService` delegating its answers, fee, papers and views, `GET requests/mine/forms`, `GET requests/forms`, `GET requests/forms/:formId/prefill`, `fieldKey` on uploads, the merge's open key and the bill's request reference, 2026-11-22; `feat/request-forms-admin-api` (on `feat/request-forms-contract`): the request form routes (`t/:tenantSlug/request-forms`, `RequestFormsController`, `RequestFormsService`, `request-form.plan.ts`), 2026-11-22; `refactor/cleanup-pag-03-cases-server-paging` (on `refactor/cleanup-page-10-case-editor`, cleanup sprint PAG-03): `GET cases` narrows for the cases page — `caseTypes` (comma-separated, through the new `optionalListOf`), `zoneId` (`UuidPipe`; the sector's `Zone.parcelNumbers`, an unknown sector matching nothing), `buildingCode` (part of it, any case) and `search` (notes, neighbourhood, رقم العقار), composed under `AND` with the old filters (`caseWhere`, `PrismaCaseRepository.zoneParcels`) — and `GET cases/summary` (`CasesService.summary`, `CaseRepository.counts`: the register's cases by type, resolved, and resolved naming a citizen; `EVERY_STAFF_ROLE`, pinned for «مشاهد فقط» in `route-inventory.spec.ts`), suites `cases-server-paging.integration.spec.ts`, `paged-lists.spec.ts`, `query-params.spec.ts`, 2026-12-01; `feat/map-loading-news-gate-quality-tables` (on `develop@671db9e4`): what the frontend does with `GET news/availability` (rows only on a yes), and the News client's stale «still to do», 2026-11-30; `fix/cleanup-submit-08-perf-01-03` (on `chore/cleanup-dead-08-12`, #261, with #262 and #263 merged in): the census retry keys on `CasesService.create`, `UnitVisitsService.logVisit` and `DamageService.record` (0117, SUBMIT-08: `replayed`, three `*_REQUEST_KEY_REUSED` codes, `CaseRepository.findByClientRequestId`); `TransfersService.listBetweenWallets` and `TRANSFER_LIST_ORDER` (PERF-01); `GET treasury/movements` without `totals` and `days` (PERF-02), 2026-11-29; `chore/cleanup-dead-08-12` (on `chore/cleanup-dead-01-05-15-17`, #260): the Supabase adapters, `SUPABASE_AUTH_SERVICE`, `SUPABASE_*` and `@supabase/supabase-js` deleted (DEAD-08); the Vercel runtime (`serverless.ts`, `api/index.js`, `vercel.json`, `public/index.html`), `InternalCronController` and `CRON_SECRET` deleted, `SCHEDULER_ENABLED` unset meaning on (DEAD-09); `BackupController`, `BackupService`, the `backup.restored` event, `APP_CONFIG.transactions.backupRestore` and the eleven `BACKUP_*` codes deleted (DEAD-10); `backups/dump-tenant.js` and `src/scripts/reset-2fa.ts` deleted (DEAD-11); `numberingSequences` and `backupSchedule` out of `FeesService`'s settings (DEAD-12), 2026-11-29; `chore/cleanup-dead-01-05-15-17` (on `refactor/cleanup-arch-15-16-21-22-24`, #259): `qrcode`, `test:e2e` and the `@shared/*` alias gone, `deleteOutDir: true` (DEAD-01, DEAD-03, DEAD-05); `APP_CONFIG.tenantRoutePattern`, `OtpService.pruneExpired` and `OtpRepository.deleteExpired` deleted (DEAD-02); the shared body types on the auth, fees and arrears controllers and `ApiErrorBody` on the filter (DEAD-15); `export` only where something imports it (DEAD-16); `GET fees/titles`, `GET buildings/units/:unitId/visits` and `PATCH buildings/:id`, which no client called, deleted (DEAD-17), 2026-11-29; `refactor/cleanup-arch-15-16-21-22-24` (on `refactor/cleanup-arch-10-14-err-03`, #258): event names and payloads in `application/common/events.ts` (`EVENTS`, `EventPayloads`, `publish`, `publishAll`, `markedAudited`, `@OnAppEvent`), the domain's own two in `domain/entities/domain-events.ts`, held by `events.spec.ts` (ARCH-15); the comments that contradicted the code rewritten, `User.requiresTotp` saying nothing reads it (ARCH-16); the tenant `schema.prisma` held to the migrations by `tenant-schema-drift.integration.spec.ts` (ARCH-24); the Dockerfile's Node from `.nvmrc` (ARCH-21), 2026-11-28; `refactor/cleanup-arch-10-14-err-03` (on `refactor/cleanup-arch-04-05-06-08-09`, #257): every service actor typed `StaffActor` and its role casts gone (ARCH-10); the building services typed against the shared enums, no `as never` left in them (ARCH-11); every refusal coded, `no-prose-throws.spec.ts` in place of the ratchet (ARCH-12 to ARCH-14); `payoutRefusal` a coded refusal (ERR-03), 2026-11-28; `refactor/cleanup-arch-04-05-06-08-09` (on `fix/cleanup-sec-04-06-07-09-12`, #256): `readInTenantSnapshot` for the reads whose figures must agree, the treasury's three, `listAllPayments` and the citizen lists on it (ARCH-06, ARCH-04); `CitizensService.update`, `PrismaDocumentRepository.saveMany` and `PrismaParcelRepository.replaceAll` on `runInTenantTransaction`, the four bare `$transaction` left each named with its reason (ARCH-04, ARCH-05); the search fold in `domain/value-objects/search-terms.ts` (ARCH-08); `CadastreAssetsService`, `kmz-parser` and `parcel-geometry` in `application/features/cadastre`, `house-card-guard` and `earnings-registrations` allowed with their reasons, the rule held by `src/layer-imports.spec.ts` (ARCH-09), 2026-11-28; `fix/cleanup-sec-04-06-07-09-12` (on `refactor/cleanup-god-11-13-pag-06-07`, #255): `trust proxy` `loopback` (`APP_CONFIG.http.trustProxy`), `RedisThrottlerStorage`, `THROTTLERS` with the per-account `staffAccount` and `@CountPerStaffAccount()` on staff sign-in (SEC-04); the audit filters by shape and `propertyNumberParamSchema` on the two property-number params, `isUuid` (SEC-06); `DEFAULT_THROTTLE` or `@SkipThrottle()` on every public route, held by `route-inventory.spec.ts` (SEC-07); `PUBLIC_API_URL` / `PUBLIC_PORTAL_URL` and `NODE_APP_INSTANCE` through `envSchema`, `APP_CONFIG.publicApiUrl` / `publicPortalUrl` gone (SEC-12), 2026-11-28; `refactor/cleanup-god-11-13-pag-06-07` (on `refactor/cleanup-god-06-10`, #254): `CitizenImportService` out of `CitizensService` (GOD-11), `CitizenProfileService` out of `ReportingService` with `dashboardCacheKey` (GOD-12), `CitizenLandlordLinksController` out of `CitizenController`, registered before it (GOD-13), every body through a `ZodValidationPipe` and pinned (SEC-03), `GET arrears/batches` and `GET arrears/lines/unmatched` paged with their totals (PAG-06), `APP_CONFIG.pagination` (PAG-07), 2026-11-28; `refactor/cleanup-god-06-10` (on `refactor/cleanup-god-01-05-arch-03`, #253, with #198 merged in): `UnitVisitsService` and `UnitsService` out of `BuildingsService` (GOD-06, GOD-07), `LandlordUnlinkService` and `LandlordLinkQueueService` out of `LandlordLinkService` (GOD-08, GOD-09), `CitizenDuplicatesService` out of `CitizensService` (GOD-10), 2026-11-27; `fix/pag-01-owner-link-page` (on `develop@5bf5856a`): `GET citizens/landlord-links` reads its page through `queryLimit` / `queryOffset` like every other paged route (audit PAG-01), 2026-11-23; `refactor/cleanup-god-01-05-arch-03` (on `develop@5bf5856a` with #228, #230, #236, #239 and #252 merged in): `FeesService` split into `FeeNoticesService`, `RecurringBillingService`, `BillLifecycleService` and `WhishCheckoutService` (GOD-01 to GOD-04), `OccupancyWritesService` out of `BuildingsService` (GOD-05), `BuildingsService` on `runInTenantTransaction` with `atomic` an alias (ARCH-03), `fee-services.testing.ts`, 2026-11-27; `fix/cleanup-dry-07-11` (on `develop@5bf5856`): `APP_CONFIG` in `application/common` (ARCH-07); schema defaults read with `getOrThrow`, `SMTP_PORT` defaulted in `envSchema` (DRY-07); `APP_CONFIG.throttle.default`, `.http`, `.cache`, `.transactions`, `.locks` and `setLocalLockTimeout`, `TENANT_TRANSACTION_DEFAULTS` (DRY-08); `TenantRunner.runAsTenant` (DRY-09); `isTenantSchemaName` in `domain/value-objects/tenant-schema-name.ts` (DRY-10), 2026-11-27; `fix/cleanup-nav-01-08-err-04-pag-02-04` (on `develop@5bf5856a`): the block-driven refusals coded (ERR-04: `refusedBy`, a block's `refusal`), `GET cases` and `GET fees/notices` paged (PAG-02, PAG-04: `CaseRepository.findPage`, `FeesService.listNotices`'s page), `cases.service.ts`'s throws coded, the ratchet at 184, 2026-11-25; `fix/cleanup-dry-02-06` (on `develop@5bf5856a`): Prisma error codes matched in `infrastructure/prisma/prisma-errors.ts` alone (`treasury/retry-key.ts` deleted), `buildingSuffixLockKey` and tagged `$executeRaw` for the census locks, the Sentry scrubber and `csvCell` from shared-schemas, `municipalDayStart` from `cash-policy` (DRY-02 to DRY-06), 2026-11-24; `fix/cleanup-sec-10-dead-18-dry-01` (on `develop@5bf5856`): `@SelfService` and the fail-closed `RolesGuard` (SEC-10); `StaffActor` and `@CurrentActor()` in place of every inline actor (DRY-01); `pnpm lint:unused` (DEAD-18), 2026-11-24; `fix/cleanup-arch-01-sec-05-sec-02` (on `chore/migration-0116`, `develop@5bf5856a`): `FeesService` off the bare `$transaction` (audit ARCH-01); the 5xx log line and stack redacted, SMTP recipients and the dev SMS line masked (SEC-05); 2FA enrolment and removal re-authenticated, the confirmed factor kept until its replacement is confirmed (`totpPendingSecret`), every session ended after (SEC-02); `LEGACY_PROSE_THROWS` 196, 2026-11-24; `feat/arrears-lump-sum` (on `develop@ff70e839`): «رصيد إجمالي», old debts' decision 15 — a lump sum filed under the year before the cutoff by `planArrearsImport`, one mode per citizen × رقم العقار (`liveModesOf`, `propertyModeKey`, `conflictsWithMode`, the context's `liveModes`), the single line's retry matched without a year, `ARREARS_LINE_MODE_CONFLICT` on a link, `arrearsBillTitle` with no year for a lump, 2026-11-23; `refactor/arch-02-ledger-tx` (on `develop@5bf5856a`): `PaymentLedgerService.record` / `reverse` through `runInTenantTransaction` (audit ARCH-02), 2026-11-23; `feat/arrears-bills-everywhere` (on `develop@90cebdc`): old debts task 10 — `arrears` (`BillArrearsView`, `fees/bill-arrears.ts`: `ARREARS_LINE_SELECT`, `arrearsView`, `citizenArrears`) on the staff bill (`toAdminPaymentItem`), the citizen file's bills (`ReportingService.getCitizenProfile`), the portal's list (`listForCitizen`, which now carries `invoiceNumber` too) and each item of a bulk settlement's receipt; the old books' reference reaches staff only, and `CitizenController.mySummary` clears it with `citizenArrears`, 2026-11-21; `feat/unit-types` (on `chore/migration-0111`): `figureKey` on the unit type view (0111), 2026-11-21; `feat/unit-types` (on `chore/migration-0109`): «أنواع الوحدات» (0109: `UnitTypesService`, `UnitTypesController`, `resolveUnitType` / `loadUnitTypes` in `buildings/unit-types.ts`, the unit writers `create`, `generateUnits`, `addUnit`, `updateUnit` and `saveMatrix`, `unitTypeId` in the audited unit fields), backup version 8, 2026-11-21; `feat/arrears-report` (on `develop@90cebdc`): old debts task 11 — `ArrearsReportService` (`report`, `sheet`), the pure `arrears-report.plan.ts`, `GET arrears/report` and `GET arrears/batches/:batchId/sheet` on `ArrearsController`, `ARREARS_REPORT_ROLES` pinned in `route-inventory.spec.ts`, `ARREARS_BATCH_NOT_APPROVED`, 2026-11-21; `feat/arrears-write-off` (follow-up, 2026-11-21): a municipal request's fee may be written off, and the request goes on to review (`settleRequestOfWrittenOffBill`, `reconcile`, `REQUEST_FEE_WRITTEN_OFF`, the owner's decision of 2026-11-21); `feat/arrears-write-off` (on `develop@67a1ffe`): «شطب» (`POST fees/payments/:id/write-off`, `FeesService.writeOffBill`, `fees/bill-write-off.ts`, `BILL_WRITE_OFF_ROLES` pinned in `route-inventory.spec.ts`) and `WRITTEN_OFF` in every read of what is owed, 2026-11-21; `feat/arrears-fee-guards` (on `develop@c6e7462`): old debts task 6 — a notice whose period is before `arrearsCutoffYear` refused by the wizard's preview and issue and skipped by the recurring run (`FEE_PERIOD_BEFORE_ARREARS_CUTOFF`, `periodBeforeCutoff`), and the totals pinned to count an «ARR-» bill, 2026-11-21; `feat/arrears-approval` (review, 2026-11-21): «دمج ملفين» and its undo take `<schema>:arrears-lines` before the users' rows (`lockArrearsLines`), 2026-11-21; `feat/arrears-approval` (follow-up, 2026-11-21, old debts task 6): the cutoff year is fixed once a batch is approved (`ARREARS_CUTOFF_LOCKED`); `feat/arrears-approval` (on `develop@c6e7462`; follow-up 2026-11-21: the link and a single line refuse an archived file, `FEE_CITIZEN_ARCHIVED`, the owner's decision): old debts task 5 — submit, return, discard, approve (the «ARR-» bills), a single line, the link of a «للمطابقة» line and the cutoff year (`ArrearsBatchService`, `ArrearsController`'s eleven new routes pinned in `route-inventory.spec.ts`, `raiseArrearsBills`, `arrears-approval.plan.ts`), «دمج ملفين» moving old debts, `APP_CONFIG.arrears`, the `arrears.bills.raised` event, 2026-11-21; `feat/arrears-import` (on `feat/arrears-contract`): old debts' export and import (`ArrearsService`, `ArrearsController`, `arrears-import.plan.ts`, `APP_CONFIG.throttle.arrearsBulk`), 2026-11-21; `feat/day3ati-news-media` (on `feat/day3ati-news-articles@bfb9250`): News photos and PDFs (`NewsMediaController`, `NewsMediaService`, `sniffNewsMedia`, the multipart `form` of `Day3atiNewsCall`) and `GET news/availability` (`NewsAvailabilityService`), 2026-11-21; `feat/day3ati-news-articles` (on `feat/day3ati-news-categories@cef40da`): News articles (`NewsArticlesController`, `NewsArticlesService`, the article views in `news-views.ts`, `emitNewsChanged`, `NEWS_ARTICLE_ALREADY_PUBLISHED`), 2026-11-20; `feat/day3ati-news-categories` (on `feat/day3ati-news-client@a84d0ef`): News categories and publishers (`NewsController`, `NewsCatalogService`, `news-views.ts`, the `news.changed` audit row, `NEWS_FIELD_ERROR_CODES`) and the village `modules` read as `[{ key }]`, 2026-11-20; `feat/day3ati-news-client` (on `feat/day3ati-staff-sync@0ff5fc8`): the News client and the village directory (`DAY3ATI_NEWS`, `Day3atiNewsClient`, `DAY3ATI_VILLAGES`, `Day3atiVillageDirectory`, `day3ati-news-errors.ts`, the eight `NEWS_*` codes), 2026-11-20; `feat/day3ati-staff-sync` (on `feat/day3ati-token-service@c10c166`): Day3ati staff provisioning (`DAY3ATI_INTEGRATION`, `Day3atiIntegrationClient`, `Day3atiStaffSyncService`, `planStaffSync`, `NEWS_EDITOR_ROLES`, `day3ati:backfill-staff`), 2026-11-20; `feat/day3ati-token-service` (on `develop@abc8644`): the Day3ati token service (`DAY3ATI_TOKENS`, `Day3atiTokenService`, `Day3atiAuthError`), 2026-11-20; `feat/day3ati-config` (on `develop@578b2e6`): the `DAY3ATI_*` settings in `envSchema` (all four or none), 2026-11-20; `fix/citizen-otp-closed` (on `develop@e9e79ff`): the phone-code sign-in refused while no SMS provider is live (`SmsSender.isLive`, `CITIZEN_OTP_UNAVAILABLE`), `otp/verify` throttled (`APP_CONFIG.throttle.otpVerify`), `NODE_ENV` required with no default, security audit N-2, 2026-11-15; `fix/token-config-hardening` (on `develop@e9e79ff`): session tokens HS256 with issuer and audience and their two-phase rollout (`session-token.ts`), the cron secret compared in constant time (`bearerMatches`), `WHISH_*` declared behind `WHISH_PROVIDER_WIRED`, `CORS_ORIGINS` https in production and `credentials` kept for the refresh cookie (task S18), 2026-11-16; `fix/responsible-owner-billing` (on `develop@e9e79ff`): a «مالك مسؤول» re-checked at billing time — `checkResponsibleOwners`, `FeesService.ownerClaims`, the `RESPONSIBLE_NOT_BILLED` fallback and its quality finding (F13, task B13), 2026-11-16; `fix/citizen-sessions` (on `develop@e9e79ff`): a citizen's sign-out ended on the server (`POST auth/citizen/logout`, `endCitizenSessions`, `signOutCitizen`) and the staff reset token in the link's fragment (`password-reset-link`, `parseResetLink`, the Supabase parsing removed), task S14, both gap rows removed, 2026-11-16; `fix/controller-sweep` (on `chore/cross-tenant-route-test@e23fc96`): the controller sweep (task S11, N-7) — `@CurrentTenant('slug')` for every `@Param('tenantSlug')`, every path id through `UuidPipe` (canonical lower case), `sameId` in the self-guards, the global `SingleQueryValuePipe`, `queryLimit` / `queryOffset` / `optionalOneOf`, `MAX_LIST_PAGE` on the paged registers, and `route-inventory.spec.ts` holding it for every controller, 2026-11-16; `chore/cross-tenant-route-test` (on `develop@e9e79ff`): `cross-tenant-routes.spec.ts`, another municipality's token refused 403 `TENANT_MISMATCH` on every mounted non-public route over HTTP, and `discoverRoutes` shared with `route-inventory.spec.ts`, 2026-11-15; `fix/citizen-settings-allowlist` (on `develop@e9e79ff`): `GET fees/settings` gives a citizen only `CITIZEN_SETTINGS_FIELDS` (task S13, N-6), 2026-11-16; `fix/counter-payment-checks` (on `develop@e9e79ff`): a single counter payment (findings F18 and F19, task B11) — the retry key required and bound to the payer and the day, `expected` and `PAYMENT_FIGURES_CHANGED`, large change needing a reason (`PAYMENT_LARGE_CHANGE_REASON_REQUIRED`, `largeExchangeThreshold` in `ledger.config`), `counterCredit`, 2026-11-15; `fix/duplicate-notice-guard` (on `develop@e9e79ff`): the duplicate notice guard (finding F11, task B8) — `feeNoticeDuplicateSchema`, the preview's `duplicates`, `acknowledgedDuplicates` and `FEE_NOTICE_DUPLICATE`, `duplicateNotices` and the issue lock, the wizard's confirmation in «قبل الإصدار», 2026-11-15; `fix/charge-retry-key` (on `chore/migration-0102@72f0974`): «تكليف مالي»'s retry key (0102, task B11) — `chargeCitizenSchema.clientRequestId`, `replayCharge`, `FEE_CHARGE_REQUEST_REUSED`, the `charge:new` key scope, and the security gap row removed, 2026-11-15; `fix/2fa-replay-guard` (on `chore/migration-0101@7466f6d`): the TOTP replay guard burns the code's own step (`matchStep`, security audit N-1), one step either side, wrong codes counted per account with a lockout (`APP_CONFIG.totp`, `TOTP_CODE_INVALID` / `TOTP_CODE_REUSED` / `TOTP_LOCKED`, `TOTP_LOCKED_OUT`), 2026-11-15; `feat/building-types` (on `feat/unit-fee-whitelist`): «أنواع المباني» (0105/0106: `BuildingTypesService`, `BuildingTypesController`, `resolveBuildingType`, the dashboard's `buildingsByType`, the map pins' type), backup version 7, 2026-11-16; `feat/unit-fee-whitelist` (on `chore/migration-0106`): «قائمة الإعفاء من الرسوم» (0104: `unit_fee_exemptions`, `isFeeExemptOn`/`feeExemptSql`, `holdingsOf`'s `exemptOn` and the billing day, `FeeExemptionsController`, `assertNoFeeExemptionHistory` on every unit delete, `FEE_EXEMPTION_ENDED`), backup version 6, 2026-11-16; `fix/dependency-audit` (on `develop@b2c18dd`): zod 4, 2026-10-28; `fix/fee-wizard-review` (on `feat/tiered-fees-cancel-and-wizard@aa35d4a`, uncommitted): «من يشمل الإشعار» (0100) — `scopeOf`, `inScope`, the scope through targets, assessment, preview, issue, recurring run, retry key and correction bills, the scope on the `FEE_ISSUED` audit row, 2026-10-26; `fix/fee-wizard-review` (on `feat/tiered-fees-cancel-and-wizard@aa35d4a`): the review of PRs #133–#138 — the recurring run's notice lock and `unitsBilledInPeriod` (D8), withheld holders and units outside the table (D10, D11), the cancel by period and `noticePeriods`, `setNoticeActive` audited (D12), a stray category dropped (D13), a merged-away payer refused (D14), `AuditService.recordManyInTransaction`, the register's `owes`, 2026-10-26; `feat/tiered-fees-cancel-and-wizard` (on `feat/tiered-fees-debtor-views@61b0e04`, uncommitted): «إلغاء الإشعار», `cancelNoticeBatch` and `billCancelRefusal`, 2026-10-23; `feat/tiered-fees-debtor-views` (on `feat/tiered-fees-shared-bills@a90a70a`, uncommitted): a debtor's shared bills in every read of what a person owes (`billsOwedBy`), bulk settlement naming the payer, `SHARED_BILL_PAY_AT_OFFICE`, correction bills without `TIERED_AREA`, 2026-10-23; `feat/tiered-fees-shared-bills` (on `feat/tiered-fees-matrix-engine@60b00e2`, uncommitted): shared unit bills issued and recurring (`writeBills`), the payer on a shared bill's receipt, the readers of a bill's citizen, the merge's debtor rows, backup version 5, 2026-10-23; `feat/tiered-fees-matrix-engine` (on `chore/migration-0098-0099@a5539a5`, uncommitted): `TIERED_AREA` pricing, the shared unit bill, `planNotice` and the notice preview, 2026-10-23; `feat/duplex-merge` (stacked on `feat/unit-levels`): «دمج كدوبلكس» and `UNIT_LEVELS_TO_CONFIRM`, D28, 2026-10-17; `feat/unit-levels` (stacked on `chore/migration-0095`, on `develop@a7e62087`): duplexes and the per-roof factor, a house that grows, D28, 2026-10-17; `fix/pr115-review` (PRs #123, #124 and #115 stacked on `develop@5e8f5c3`, each with its review fixes): the cadastre import deviation, the cadastre asset's private cache, `GET auth/staff/me`, the own-account throttle, the save-path unlink rows, `assertFileOpen`; the audit reads' `?actorId=` and its «النظام» value, the review queue's total, a registration card's missing building, 2026-10-15; and `bugs-fix` (on `develop@5e8f5c3`; the finance audit remediation: `settleInPerson` in one transaction with the rate read FOR SHARE, `lockExternalRef` and a ledger retry key bound to its act, the Whish callback closed with its money, `cancelBill`, the notice retry key, the one-off charge and the settings save in Tier 1, the salary month and ceiling), 2026-10-12; the review of PR #120 (a Whish reference cleaned when stored and folded in SQL, a cancelled bill named in every owed filter, the recurring-run route has no screen) against `fix/finance-audit-remediation` rebased on `chore/migration-0090-0091@8d386b5`, 2026-10-13; `FEE_ISSUE_ROLES` without the collector and `FEE_SETTLE_ROLES` for the settle, the bill-raising routes pinned on `fix/fees-page-ux` from `develop@5e8f5c3` (uncommitted), 2026-10-12; `GET treasury/movements` («الإيرادات والنفقات»: `TreasuryMovementsService`, `IncomeService.viewsByIds` / `ExpensesService.viewsByIds`, `TreasuryController.movements` pinned; after review, one REPEATABLE READ snapshot and `page` capped) on `fix/fees-page-ux` (uncommitted), 2026-10-12; its screen renamed «الحركات المالية» the same day; municipal requests (`CitizenRequestsService`, `CitizenRequestsController`, the `REQUEST_FILE_STORAGE` port, `raiseOneOffBill`, `sniffAttachment`, `REQUEST_*_ROLES` pinned, a merge moving requests) on `fix/fees-page-ux` (uncommitted), 2026-10-13; online payment paused by the product owner the same day (`ONLINE_PAYMENT_UNAVAILABLE` on the Whish checkout and a citizen's own request bill while the gateway is not live; what an undeclared `WHISH_*` in `.env` really does) (uncommitted); and, on `fix/fees-page-ux` rebased onto `chore/migration-0092@16473f0` (2026-10-13), the review of PR #122: a request cancelled with its bill (`cancelRequestOfCancelledBill`), a card or a flat a request names never deleted (`PROPERTY_NAMED_BY_REQUEST`, `HAS_REQUESTS`), request bills stamp `issuedById`, the API's log lines without query strings, and the isolation tests; and, on `fix/pr122-review` (2026-10-15), the review's blocker and majors: `cancelBill`'s answer carries `cancelledRequest`, the profile's bills carry `request` (kept in `mySummary`, the citizen's own), and `FeesService.declare` refuses anything but a Whish Money report with its reference (`PAYMENT_DECLARATION_WHISH_ONLY`).

NestJS 10, Prisma 5, zod 4. Read the root [CLAUDE.md](../../CLAUDE.md) first. Database rules: [docs/database.md](../../docs/database.md).
Security rules and the endpoint checklist: [docs/security.md](../../docs/security.md). This file covers how the backend is built.

## Layers and the dependency rule

Dependencies point inward: presentation → application → domain. Infrastructure implements domain ports
and is bound in `InfrastructureModule`.

| Layer | Path | Holds | May import |
|---|---|---|---|
| Domain | `src/domain` | entities, value objects and pure rules (the search fold `value-objects/search-terms.ts`, `isTenantSchemaName`, `isReservedTenantSlug`), ports and their DI symbols (`domain/interfaces/base-repository.interface.ts`), `DomainError` | nothing outside domain |
| Application | `src/application` | services in `application/features/<area>/`, jobs in `application/background-jobs`, `application/common` (exceptions, `ZodValidationPipe`, `APP_CONFIG`) | domain, plus the infrastructure entry points below |
| Infrastructure | `src/infrastructure` | Prisma clients, tenant context, repositories, S3, SMTP, SMS, Whish, bcrypt, otplib, Redis | domain |
| Presentation | `src/presentation` | controllers, guards, decorators, middleware, the filter, `envSchema` and logging config, `main.ts` | application, domain |

Data access for new code (decided):
- Application services use Prisma through the `prisma` getter of `TenantContextService` and run
  multi-step writes through `runInTenantTransaction`. Query-level rules (house getters, raw SQL,
  `select`): [docs/database.md](../../docs/database.md#query-style).
- Existing repository ports (`USER_REPOSITORY`, `REGISTRATION_REPOSITORY`, `CASE_REPOSITORY` and the
  rest in `base-repository.interface.ts`) stay, and the services that use them keep using them
  (`CasesService` uses `CASE_REPOSITORY`). A new feature does not add a port. **Undecided:** whether a
  new query on an aggregate that already has a port (users, registrations) goes on the port or in the
  service.
- Application code MAY import from infrastructure only: `TenantContextService` and `TenantScope`,
  `runInTenantTransaction` / `readInTenantSnapshot`, `tenantSchemaRef` / `tenantSchemaPrefix`, `withConnectionRetry` /
  `isTransientConnectionError`, `isUniqueViolation` / `isUniqueViolationOn` / `foreignKeyViolated` / `isSerializationFailure`
  (`infrastructure/prisma/prisma-errors.ts`, the one place a Prisma error code is matched; DRY-02),
  `RedisCacheService`, `citizenPhoneRuleError` /
  `violatedCheckConstraint` / `closedTreasuryDay` (`infrastructure/prisma/check-violation.ts`, which turn
  the `0072` CHECKs' refusal into a coded `ValidationError` and read the day a `0082` trigger refused), `houseCardOnMultiUnitBuilding`
  (`infrastructure/prisma/house-card-guard.ts`: the D28 refusal a filing runs in `PrismaRegistrationRepository.submit` and an
  edit in `CitizensService.update`, so it lives where both reach it), `EARNINGS_CARD_SELECT` / `creditedRegistrationsWhere`
  (`infrastructure/repositories/earnings-registrations.ts`: the work every pay reader loads, shared with
  `PrismaUserRepository.listStaff` so the roster, the inspector's page and a merge's pay preview read the same rows; both are
  Prisma query shapes, which domain cannot hold), and types or the `Prisma` namespace from
  `src/generated/tenant-client`. A background job opens a municipality's scope through `TenantRunner.runAsTenant`
  (`infrastructure/context/tenant-runner.ts`), never `TenantPrismaFactory` itself (DRY-09).
- Application code MUST NOT import a `Prisma*Repository`, an adapter (`S3StorageService`,
  `SmtpEmailSender`, `SmsProviderService`, `WhishGatewayService`, `Day3atiTokenService`, `Day3atiIntegrationClient`, `Day3atiVillageDirectory`, `Day3atiNewsClient`,
  `BcryptPasswordHasher`, `OtplibTotpService`) or `RegistryPrismaService`. Inject the port symbol
  (`IMAGE_STORAGE_SERVICE`, `EMAIL_SENDER`, `PASSWORD_HASHER`, `DAY3ATI_TOKENS`, `DAY3ATI_INTEGRATION`, `DAY3ATI_VILLAGES`, `DAY3ATI_NEWS`, …) instead.
- Presentation MUST NOT touch Prisma, except at the two composition points: `TenantMiddleware`
  (`TenantRunner`) and `HealthController` (`RegistryPrismaService`).
- `src/layer-imports.spec.ts` holds the rule: domain → another layer, application → presentation, application →
  an infrastructure module not in its `APPLICATION_MAY_IMPORT` (the list above), and infrastructure → application or
  presentation each fail it, with the importing file named. Specs, `*.testing.ts` helpers and `src/scripts` are left
  out. A module added to the list is added here with its reason. No deviation is left (audit ARCH-07 to ARCH-09,
  2026-11-28: `CadastreAssetsService`, which only wraps the `CADASTRE_STORAGE_SERVICE` port, and the pure
  `kmz-parser` / `parcel-geometry` moved to `application/features/cadastre`; the search fold to domain).

## Module wiring

- `AppModule` (`src/app.module.ts`): `ConfigModule` (global, `validateEnv`), `EventEmitterModule`
  (global, synchronous), `ScheduleModule` only when `isSchedulerEnabled()`, `ThrottlerModule`
  (`forRootAsync` over `RedisThrottlerStorage`, the throttlers in `THROTTLERS`), then `DomainModule`, `InfrastructureModule`, `ApplicationModule`,
  `PresentationModule`. A fifth import means something escaped its layer.
- **The throttle** (audit SEC-04, decision U-6 of 2026-11-28). `THROTTLERS` (`presentation/http/throttlers.ts`): `default`, per
  address, `APP_CONFIG.throttle.default` (120 a minute) on every route a `@Throttle({ default: … })` does not replace; and
  `staffAccount`, per municipality and email (`staffAccountTracker`, hashed), `APP_CONFIG.throttle.staffLoginAccount`,
  which skips every route not marked `@CountPerStaffAccount()` (staff sign-in only). The guard counts every named throttler
  on every route that does not skip it, so a new one for a few routes needs the same `skipIf` (docs/gotchas.md).
  `RedisThrottlerStorage` (`infrastructure/cache`, in `InfrastructureModule`) counts in Redis with one Lua script per hit
  through `RedisCacheService.connectedClient` while Redis is connected, and in the library's in-memory store while
  `REDIS_URL` is unset, Redis is offline or a command fails: a count never fails a request. `DEFAULT_THROTTLE` is the
  default bar stated on a public route as its decision (SEC-07).
- `InfrastructureModule` is `@Global()` and binds each port symbol to its adapter (the unbound
  Supabase ones went in DEAD-08). `REQUEST_FILE_STORAGE` →
  `S3RequestFileStorageService`: the papers on a municipal request, in the private documents bucket
  under `{tenantSlug}/requests/{requestId}/{uuid}{ext}` — a port of its own because
  `IMAGE_STORAGE_SERVICE`'s key shape is frozen. `CadastreAssetsService` (the parcel shapes and the outline the zone
  editor checks against, read through `CADASTRE_STORAGE_SERVICE`) is in `ApplicationModule` since audit ARCH-09. `ApplicationModule`
  registers `JwtModule` (`JWT_SECRET`, HS256 pinned for signing and verifying; a session token's issuer,
  audience and rollout in `identity/session-token.ts`, docs/security.md) and every service and job (`ParcelDuesService` among the fee
  services). In both, a new entry goes in `providers` AND `exports`.
- **The fee services** (audit GOD-01 to GOD-04, 2026-11-27). `FeesService` keeps the settings, the payments
  (declare, review, `settleInPerson`, `chargeIndividual`, the lists) and who a notice reaches and what each owes
  (`resolveTargets`, `assessTargets`, `holdingsOf`, `ownerClaims`, `categoryHolders`). `FeeNoticesService` holds a
  notice's life (`listNotices`, `previewNotice`, `issue` and its write path `planNotice` / `writeBills` /
  `numberInvoices` / `unitsBilledInPeriod`, `setNoticeActive`, `noticePeriods`, `cancelNoticeBatch`);
  `RecurringBillingService` the recurring run (`runRecurringBilling`, `recordBillingRun`), which `RecurringBillingJob`
  and `POST fees/recurring/run` call; `BillLifecycleService` a bill after it is raised (`listTransactions`,
  `reverseTransaction`, `cancelBill`, `writeOffBill`); `WhishCheckoutService` the Whish checkout and callback.
  Dependencies go one way: notices → `FeesService`; the recurring run → notices and `FeesService`; a bill's
  lifecycle → `FeesService` (`getPaymentById`); the Whish checkout → none. `FeesService` calls none of them.
- **The occupancy writes** (audit GOD-05, 2026-11-27). `OccupancyWritesService` (`buildings/occupancy-writes.service.ts`)
  holds `recordOccupancy`, `ensureOnFile`, `claimOnFile` and `endOccupancy`, and takes `BuildingsService` for its
  audit row, the unit's status (`settle`) and `assertNoOccupantBesidesOwner`, and `UnitVisitsService` for
  `confirmVacancy`; `TenancyService`, `OwnershipService` and `LandlordLinkService` take it (the last in place of
  `BuildingsService`, which it no longer used). `endOccupancy` has no production caller (DEAD-20,
  docs/code-quality.md).
- **A building's units and visits** (audit GOD-06, GOD-07, 2026-11-27). `BuildingsService` keeps the building:
  `create`, `update`, `remove`, the ledger and map reads, the code recompute, and the rules the others share
  (`record`, `settle`, `assertUnitFits`, `assertFresh`, `assertMayBeCalledEmpty`, `assertNoOccupantBesidesOwner`).
  `UnitsService` (`buildings/units.service.ts`) writes the units: `generateUnits`, `addUnit` (a house that grows),
  `updateUnit`, `resizeUnitSpan`, `deleteUnit`, and `saveMatrix`, which runs them in one transaction and so moved
  with them. `UnitVisitsService` (`buildings/unit-visits.service.ts`) holds «تأكيد الشغور» and its undo
  (`confirmVacancy`, `endVacancy`) and the visit log (`logVisit`; a unit's visits are read with its building, `GET buildings/units/:unitId/visits` went in DEAD-17). Both take `BuildingsService`, never
  the other way; each keeps a private `atomic` with `APP_CONFIG.transactions.buildingWrite`. `TenancyService`
  and `OwnershipService` take `UnitVisitsService` in place of `BuildingsService`.
- **Owner links** (audit GOD-08, GOD-09, 2026-11-27). `LandlordLinkService` keeps the match (`matchPairs`, which
  `confirm` asks too), the plan (`loadPlanContext`, `planTarget`, `planFor`), linking (`confirm`,
  `linkRecordedOwner`, `applyAgreements`, `reconcileRegistration`) and the exact revert of a link's footprint
  (`revertUnits`, which the reconcile on a save shares). `LandlordUnlinkService` undoes a link (`unlinkPreview`,
  `unlink`, `revertLink`) and what a sale or an ended tenancy takes back (`releaseForSale`, `detachUnits`);
  `LandlordLinkQueueService` reads the queue (`candidatesFor`, `proposals`, `proposal`, `claimsFiledBy`,
  `claimsNaming`, `unbilledOwnedUnits`, and `hydrate`). Both take `LandlordLinkService`, never the other way.
- **Duplicates** (audit GOD-10, 2026-11-27). `CitizenDuplicatesService` holds `screenForDuplicates` (the check a
  new file and an import go through), `reviewDuplicates`, `possibleDuplicates` and `duplicateLookup`;
  `CitizensService` takes it for `create`, and `CitizenImportService` for the import.
- **The import and the profile** (audit GOD-11, GOD-12, 2026-11-28). `CitizenImportService`
  (`citizens/citizen-import.service.ts`) holds `importMany`: every row shaped and checked, then screened
  (a dry run) or filed through `CitizensService.create`, the one write path a new file takes.
  `CitizenProfileService` (`reporting/citizen-profile.service.ts`) holds `getCitizenProfile`, the profile's
  types and `profileOwnerBilling`; `CitizenController` reads it for `GET citizens/:id` and `mySummary`. Its
  cache key stays in the dashboard's namespace (`dashboardCacheKey` in `reporting.service.ts`), so
  `ReportingService.onDashboardDataChanged` clears it with the dashboard on every event it listens to.
- **Two controllers on `citizens`** (audit GOD-13, 2026-11-28). `CitizenLandlordLinksController`
  (`citizen-landlord-links.controller.ts`) holds «روابط المالكين»: the queue, its summary, the candidate
  lookup, one claim, the unlink preview, confirm, dismiss, restore and unlink, on the same paths and
  roles as before. It is listed before `CitizenController` in `PresentationModule`: Nest matches in
  registration order, and `GET :id` would read `landlord-links` as an id. `citizen-routes-order.spec.ts`
  fails when an earlier controller's `:param` route would answer a later controller's literal one.
- `PresentationModule` registers the controllers, `APP_FILTER` = `DomainExceptionFilter`,
  `APP_INTERCEPTOR` = `ViewerCredentialMaskInterceptor` (masks a رقم مرجعي in every response to
  «مشاهد فقط»; [docs/security.md](../../docs/security.md#authentication-and-authorisation)), and
  `APP_PIPE` = `SingleQueryValuePipe` (a named query value is one string; task S11), and
  `APP_GUARD` in this order: `ThrottlerGuard`, `JwtAuthGuard`, `PlatformAuthGuard`, `RolesGuard`. `configure()` applies
  `CorrelationIdMiddleware` to every route and `TenantMiddleware` to `t/:tenantSlug/*` (keep the bare
  `*`; see [docs/gotchas.md](../../docs/gotchas.md)). Every controller on disk is registered (`cross-tenant-routes.spec.ts`; `BackupController`, the one that was not, went in DEAD-10).
- `createApiApp` (`presentation/bootstrap.ts`) sets `trust proxy` to `APP_CONFIG.http.trustProxy` (`loopback`: a forwarded
  address is believed only from nginx on the box; SEC-04), the `api/v1` prefix (not on `/metrics`), helmet,
  compression, a 1 MB JSON limit (`APP_CONFIG.http.bodyLimit`), CORS from `CORS_ORIGINS`, and `rawBody` for the Whish HMAC.
  `presentation/main.ts` listens, the one entry point (the Vercel one went in DEAD-09).
- Request flow: `TenantMiddleware` resolves the tenant (`TenantService.resolve`) and runs the request as it
  (`TenantRunner.runAsTenant`: `TenantPrismaFactory.forSchema` and `TenantContextService.run`, the one place a
  scope is built, which the cross-tenant jobs use too); `JwtAuthGuard` then requires token tenant = URL tenant and a current `tokenVersion`,
  and finally, unless the request is a background one, starts the `users.lastSeenAt` stamp without
  awaiting it (see **Staff presence** below).

## Conventions

- **Routes.** Tenant data lives under `@Controller('t/:tenantSlug/<area>')`. MUST NOT take a tenant, slug
  or schema from a body or query string.
- **Auth.** Every route is authenticated unless it carries `@Public()`, and every non-public handler
  MUST carry `@Roles(...)` or, for the caller acting on their own record, `@SelfService('<reason>')`
  (`presentation/decorators/self-service.decorator.ts`). `RolesGuard` fails closed (SEC-10): public
  admits, `@Roles` admits staff holding a listed role, `@SelfService` admits any authenticated token, and
  a route with none of them is a 403. A `@SelfService` route MUST check `user.kind` and scope every query
  by `user.sub`, and goes on `SELF_SERVICE` in `route-inventory.spec.ts`. A handler's `@Roles` replaces the
  class's.
- **Features** (docs/platform-admin-plan.md §5.2, §10.1). Every route under `t/:tenantSlug` declares exactly one of
  `@Feature('<key>', …)` and `@CoreFeature()` (`presentation/decorators/feature.decorator.ts`), on the class or the
  handler; the handler's replaces the class's (`featureOf`). The keys are `FEATURE_KEYS` in shared-schemas. A controller
  takes its module's key, and the eleven handlers whose feature is not their controller's are listed in
  `route-inventory.spec.ts` («the feature each route belongs to»), which fails on a route that declares nothing, both,
  a key outside the catalogue, or a feature outside `t/:tenantSlug`, and is shown failing on each. **This is
  metadata only until `FeatureGuard` is registered** (the enforcement PR): nothing yet reads it at run time, so a
  wrong key is a wrong declaration and no behaviour. A new tenant controller or handler needs its decorator in the
  same change.
- **Role lists.** `@Roles(...)` takes a named set from `@mechanization/shared-schemas` — `role-sets.ts`
  (`EVERY_STAFF_ROLE`, `WORKING_STAFF_ROLES`, `REGISTER_WRITE_ROLES`, `CENSUS_WORKLIST_ROLES`,
  `FEE_ISSUE_ROLES`, `REGISTER_EXPORT_ROLES` and the rest), except the treasury's `TREASURY_*_ROLES`
  (`treasury.schema.ts`) and `FINANCE_OVERRIDE_ROLES` (`cash-policy.ts`), which `role-sets.ts` points
  to — never a literal list: the frontend's
  `lib/staff-roles.ts` reads the same sets, so a route and its button move together. A new audience is a
  new named set there, and so is a single role a screen gates on (`PAYMENT_REVERSE_ROLES` for
  `POST fees/transactions/:transactionId/reverse`, «عكس الوصل»).
  `route-inventory.spec.ts` checks every controller on disk: `@Roles` on every
  non-public route or a `@SelfService` that is on its reviewed `SELF_SERVICE` list (never both), «مشاهد فقط» on no write and no
  side-effecting GET, and no route that deletes a citizen. It also pins, route by route, every treasury
  handler and every handler elsewhere that moves treasury money (`MONEY_HANDLERS_ELSEWHERE`: the
  commission payout, and the fee routes that post wallet entries — `settle`, `review`,
  `reverseTransaction`, `whishCallback`; the bulk settlement's two in their own block), and the two
  routes that raise a bill, `issue` and `charge`, at the manager and the accountant (a municipal
  request's fee, `CitizenRequestsController.bill`, is pinned with the request routes at
  `REQUEST_BILL_ROLES`: its amount is the manager's list's, never typed): a collector settles
  (`FEE_SETTLE_ROLES`) and bills nothing (2026-10-12). And it checks
  that every id a `FeesController` route takes from its path (`id`, or a name ending in `Id`) goes
  through `ParseUUIDPipe`, as an instance or as the class; since task S11 (2026-11-15) every controller's
  path ids must go through `UuidPipe`, no handler may read `@Param('tenantSlug')`, and a path parameter
  that is not an id must be on its reviewed list (`propertyNumber`, `type`, `assetName`); a `propertyNumber` goes through
  `new ZodValidationPipe(propertyNumberParamSchema)` (SEC-06). Every `@Public()` route carries `@Throttle` or `@SkipThrottle()`
  with its reason, on the handler or its class (SEC-07). The eight that took theirs raw on `develop`
  carry PR #120's own line for each (its B9), word for word, so the two branches agree.
- **Staff sessions.** Rotating refresh tokens in an httpOnly cookie (`StaffRefreshTokenService`,
  `presentation/http/staff-refresh-cookie.ts`), checked by family in `JwtAuthGuard`; expired rows are
  pruned by `StaffRefreshTokenCleanupJob`. Rules: [docs/security.md](../../docs/security.md#tokens-passwords-and-totp).
- **The platform operator's realm** (the System Admin console; docs/platform-admin-plan.md §4). Its routes are
  under `platform/`, never `t/:tenantSlug`, so `TenantMiddleware` never runs on them; every such controller
  carries `@PlatformRoute()` (`presentation/decorators/platform-route.decorator.ts`) on its class, and no
  `@Roles` or `@SelfService`: `PlatformAuthGuard` decides, and `route-inventory.spec.ts` holds both rules. A
  handler reads the operator from `request.platformOperator` (`PlatformOperatorSelf`). The registry is reached
  through four ports, `PLATFORM_OPERATOR_REPOSITORY`, `PLATFORM_REFRESH_TOKEN_REPOSITORY`,
  `PLATFORM_AUDIT_REPOSITORY` and `TOTP_SECRET_CIPHER` (`domain/interfaces/platform-auth.interface.ts`), bound in
  `InfrastructureModule` to `PrismaPlatform*Repository` over `RegistryPrismaService` and `AesTotpSecretCipher`.
  `PLATFORM_JWT` is the realm's own `JwtService` (`createPlatformJwt` in `ApplicationModule`, `null` while
  `PLATFORM_JWT_SECRET` is unset), never the staff `JwtModule`. `PlatformAuthService` signs in, refreshes, signs
  out and `authenticate`s; `PlatformRefreshTokenService` is the staff rotation over its own table. Routes today
  (`PlatformAuthController`): `POST platform/auth/login`, `refresh` and `logout` (public, `TrustedOriginGuard`,
  `APP_CONFIG.throttle.platformLogin`, the cookie in `presentation/http/platform-refresh-cookie.ts`) and
  `GET platform/auth/me`. Off, every route a 404 like a missing one, while `PLATFORM_JWT_SECRET` and
  `PLATFORM_TOTP_KEY` are unset (they come together, and production requires them). An operator is made only by
  `platform:create-operator` (`src/scripts/create-platform-operator.ts`). Rules: docs/security.md.
- **The console's municipalities** (Story 6; docs/platform-admin-plan.md §7, §8.3, §8.6). `PlatformTenantsController`
  (`platform/tenants`: `GET`, `POST` (202), `GET :tenantId`, `PATCH :tenantId`, `POST :tenantId/deactivate`,
  `POST :tenantId/reactivate`, `POST :tenantId/provisioning/retry` (202)) and `PlatformAuditController` (`GET
  platform/audit`), a municipality addressed by its registry id. A handler takes the operator through
  `@CurrentPlatformActor()` (id, address, user agent: what the audit row records). `PlatformTenantsService` reads and
  writes the registry through `PLATFORM_TENANT_REPOSITORY` (`PrismaPlatformTenantRepository`): every write is
  `change(id, expectedUpdatedAt, decide)` — the row locked `FOR UPDATE`, `updatedAt` compared
  (`PLATFORM_TENANT_CHANGED_SINCE_LOADED`), the pure rule of `platform-tenant.plan.ts` decided under the lock, the
  write and its `platform_audit_log` row in one registry `$transaction` — and is followed, after the commit, by
  `TenantService.evict(slug)`, so a deactivation is refused on the next request of every process within
  `APP_CONFIG.cache.tenantLocalMaxSeconds`. Creating writes the row PENDING with one `tenant_features` row per catalogue
  key; a slug taken by the same creation answers that row, by another `TENANT_SLUG_TAKEN`, a reserved one
  `TENANT_SLUG_RESERVED` (`TenantSlug.parseNew`: only creation refuses one, `parse` serves existing municipalities);
  a tier is refused with `PLATFORM_TIER_NOT_DEFINED` while `TIER_PRESETS` is empty. The prefix freezes once the
  municipality has a رقم مرجعي, read in its schema through `TenantRunner.runAsTenant` as one id, the only read the
  console makes outside the registry. **Provisioning** is `TenantProvisioningService`, the one path: `ProvisioningJob`
  (every minute, where the schedule runs) and `tenant:provision` call it. A run takes the slug's advisory lock on its
  own `DIRECT_URL` connection (`TENANT_PROVISIONER`, `PgTenantProvisioner`, bounded by
  `APP_CONFIG.platform.provisioningBounds`), claims the row (§7's conditional update; a claim older than
  `APP_CONFIG.platform.provisioningClaimTimeoutMinutes` is taken again), refuses a row whose schema name is not its
  slug's, runs `migrateTenantSchema`, then marks it READY with `provisionedAt` (kept if already set) or FAILED with a
  code from `provisioningErrorOf`'s fixed list, never the raw error. READY evicts the cached municipality.
- **A staff member's own account.** `GET auth/staff/me` (`IdentityService.staffSelf`,
  `@Roles(...EVERY_STAFF_ROLE)`) answers `StaffSelf` — id, email, role, `hasConfirmedTotp` and
  nothing else — read by `user.sub`. «أمان الحساب» reads it; `GET staff` is the administrator's
  roster and refuses every other role. The own-account writes beside it (`staff/change-password`,
  `staff/change-email`, `staff/totp/enrol`, `staff/totp/disable`) refuse a wrong current password with
  `STAFF_CURRENT_PASSWORD_INCORRECT`. The two 2FA routes take `totpReauthSchema` and ask for the
  current code too while a factor is confirmed (`IdentityService.reauthenticate`, `TOTP_CODE_REQUIRED`;
  audit SEC-02). An enrolment writes `totpPendingSecret` (0116), never over the confirmed factor;
  `confirmTotpEnrolment` checks the code against it and moves it in one conditional write
  (`promotePendingTotp`), and it and `disableTotp` bump `tokenVersion`, ending every session of the
  account, this one included.
- **A citizen's sign-out** (task S14). `POST auth/citizen/logout` (`AuthController.logoutCitizen`,
  a reviewed `@SelfService` route that refuses staff with `CITIZENS_ONLY`) ends every session the citizen
  holds: `UserRepository.endCitizenSessions` bumps `tokenVersion`, scoped to `kind = 'CITIZEN'` in the
  write, and `SessionRevocationService.forget` clears the guard's cache. The staff password-reset link
  carries its token in the fragment (`resetTokenFragment`), never `?token=`.
- **Staff presence.** `StaffPresenceService.touch` stamps `users.lastSeenAt` from `JwtAuthGuard`, after
  every check has passed, without the guard awaiting it. It is the only write on the authenticated hot
  path, and it stays affordable through a Redis gate: one UPDATE a minute per account, not one per
  request. Four rules hold it in place. Win the gate *before* the write, atomically
  (`RedisCacheService.setIfAbsent`, `SET NX EX`), because a read-then-set lets a burst stampede. Stamp
  `STAFF` only and say so in the UPDATE's WHERE (`users` holds citizens too and the portal is the busier
  half). Write the database's `now()`, not the process clock. Never throw: presence is a label on one
  admin screen, and a pooler blip must not 500 an officer's save. A request carrying
  `x-background-request` (`BACKGROUND_REQUEST_HEADER`, the portal's polls) is not stamped. The interval,
  the threshold and the rule (`STAFF_PRESENCE_STAMP_EVERY_SECONDS`, `STAFF_ONLINE_WITHIN_SECONDS`,
  `isStaffOnline`) live once, in `staff-presence.ts` in `@mechanization/shared-schemas`.
  `GET staff/presence` (`StaffPresenceService.presence`) returns `{ now, items }` with the database's
  clock, so the portal judges «متصل الآن» on the server's time, not the browser's. Pinned by
  `staff-presence.spec.ts` and `jwt-auth.guard.spec.ts`. Do not read `lastLoginAt` as presence: it is
  stamped once at sign-in and a staff token lives behind a week-long refresh chain.
- **Worklists.** «يتطلب مراجعة», «وحدات غير ممسوحة» and «بانتظار إعادة الكشف» share one query contract
  (`worklistQuerySchema`: search, `owner`, limit, offset) and one scoping rule.
  `worklistOwnerFilter` (`application/common/worklist-viewer.ts`) narrows an officer to their own work
  whatever they send, and lets a role in `SEES_ALL_STAFF_WORK` filter by an officer or by `UNASSIGNED`
  (the filer was never recorded, or their account is archived or deleted). The census two are raw SQL in
  `buildings/census-worklists.ts`; they are plain reads, not transactions.
- **A census record pressed twice** (0117, SUBMIT-08, 2026-11-29). `POST cases`, `POST buildings/visits` and
  `POST buildings/damage` take an optional `clientRequestId`, kept on the row (`cases`, `unit_visits`,
  `damage_assessments`). `CasesService.create` (through `CaseRepository.findByClientRequestId`),
  `UnitVisitsService.logVisit` (`replayVisit`) and `DamageService.record` (`replayReading`) look for it **before
  anything is judged** — a retried visit is never asked the 12-hour repeat question (`VISIT_REPEATED`), a retried
  one-per-door case is never `CASE_ALREADY_OPEN_ON_UNIT` — and answer the first row with `replayed: true`, writing,
  auditing and emitting nothing. A key sent with another act (another actor, target, type, outcome, level, notes) is
  refused: `CASE_REQUEST_KEY_REUSED`, `VISIT_REQUEST_KEY_REUSED`, `DAMAGE_REQUEST_KEY_REUSED`, the first row's id in
  `details`. Two presses racing meet on the unique index and the loser is answered from the winner's row
  (`isUniqueViolationOn`). Every answer carries `replayed`. An occupancy takes no key: it is an upsert on the open
  spell (the user's decision). The forms send no key yet (docs/code-quality.md).
- **Habitability.** A damage reading carries the UN-Habitat level and, beside it, `habitable`
  (decision of 2026-10-05). «غير صالحة للسكن» is `isUninhabitableReading` in
  `@mechanization/shared-schemas` (`damage-rule.ts`) and `uninhabitableSql` in
  `buildings/habitability.ts`: the same predicate, once in TypeScript and once in SQL, so change them
  together. A unit's reading is the latest of its own and its building's (`currentReadingForUnit`). The
  fee assessment charges no fee at all on such a unit, owner-borne included (decision of 2026-10-07:
  not habitable → exempt) (`uninhabitableUnitIds`), counted apart from
  the review hold. Only a reading that answers decides: «غير مصنّف» with no answer judged nothing, so
  the hold, both census worklists and the panels skip it (`answersHabitability` and its SQL twin
  `answersHabitabilitySql`, `currentReadingForUnit(…, { answering: true })`) and it never ends a hold.
- **Co-owner billing.** A flat with several current OWNER spells is divided between them, never billed
  to each in full (`0075`; decision of 2026-10-07). The rule is `ownerShareOf` in
  `@mechanization/shared-schemas` (`owner-share.ts`): equal by default (`units.ownerBillingMode` NULL),
  by أسهم over their sum, or one responsible owner. `holdingsOf` loads every owner of each flat in the
  batch (`buildings/owner-billing.ts`) and attaches this owner's part; `assessCitizen` multiplies area or
  units by it, only for what an owner bears, and refuses («unassessable») «حسب الأسهم» with أسهم
  missing. The choice is saved by `OwnerBillingService` (`PUT buildings/units/:unitId/owner-billing`,
  `REGISTER_WRITE_ROLES`), Tier 1, refusing a responsible owner whose own file billing would not charge
  (asked through `FeesService.ownerClaims`, billing's own reading of a file through `holdingsOf`). Owners are the flat's current OWNER spells held by an **open** file
  (`activeOwnerSpells`): an archived file is never billed, so its part falls to the others, and a
  responsible owner who is archived or stops owning falls back to the equal split at read time. So does one
  whose own file stops claiming the flat while his OWNER spell stays (finding F13 of the 2026-11-14 billing
  audit, task B13): `holdingsOf` asks his file again on every read (`checkResponsibleOwners` in
  `owner-billing.ts`, one `ownerClaims` read per responsible owner per call; `ownerClaims` itself reads with
  `checkResponsible: false`), and the rule reads `responsibleBilled: false` as `RESPONSIBLE_NOT_BILLED`.
  The citizen file's `ownerBilling` does not ask yet (docs/code-quality.md). A
  merge re-points `units.responsibleOwnerId` (only rows still naming the absorbed person) and its
  undo puts it back. Each owner's amount is rounded on its own, so a flat's parts can differ from
  the whole by under a pound per owner. «ملاحظات الجودة» warns of a saved method billing cannot carry
  out (`OWNER_BILLING_BLOCKED`, `DataQualityService.ownerBillingBlocked`, verdict `ownerBillingBlock` in
  `owner-billing.ts`): «حسب الأسهم» with an owner's أسهم missing (HIGH, every co-owner's bill refused) or a
  responsible owner no longer among the open owners (MEDIUM, split equally), or still among them but no longer
  claiming the flat on his own file (MEDIUM, `RESPONSIBLE_NOT_BILLED`, asked through `FeesService.ownerClaims`,
  which `DataQualityService` takes). A notice that bills nobody
  because «مالك مسؤول» pays refuses with `FEE_NOTHING_TO_CHARGE` (`coOwnerPaid`), not
  `FEE_NO_MATCHING_CITIZENS`. A fee raised on one person — «تكليف مباشر» (`chargeIndividual`) or a
  notice for `INDIVIDUAL_CITIZEN` — goes through `FeesService.chargeableCitizen`: `CITIZEN_NOT_FOUND`,
  `CITIZEN_MERGED_AWAY`, or `FEE_CITIZEN_ARCHIVED` for an archived file, which takes no new fees.
  «تكليف مباشر» carries a required retry key since 0102 (`chargeCitizenSchema.clientRequestId`, kept on
  `citizen_payments.clientRequestId`): `replayCharge` answers a retry with the first bill (`replayed`),
  refuses the key for another citizen, title, amount or due date (`FEE_CHARGE_REQUEST_REUSED`, naming
  the bill), and two presses racing meet under `<schema>:fee-charge:<key>`. The portal gets this owner's part and never the responsible owner's id;
  under «مالك مسؤول» the part (1/1 or 0/1) says who pays, read the same way on both sides.
- **Units on several levels, and a house that grows (D28, `0095`).** `units.levels` is how many levels one
  unit spans from its floor. `assessCitizen` weighs it under `PER_UNIT` only, through `roofWeight` in
  `@mechanization/shared-schemas` (`unit-levels.ts`): a flat by `system_settings.levelFactors`
  (`FeesService.levelFactors()`, read once per run and passed in; a count with no factor is
  «unassessable»), a house one roof per storey; the line carries `levels`/`levelFactor`. `holdingsOf`
  reads `levels` wherever it reads `feeExemption`. `updateUnit` takes `levels` (dwellings only,
  `UNIT_LEVELS_NOT_DWELLING`; never onto drawn columns above, `UNIT_LEVELS_BLOCKED`), and every overlap
  check reads `layoutBuildingFloors`. `addUnit`/`generateUnits`/`saveMatrix` ask
  `HOUSE_GROWTH_UNANSWERED` before a structure whose one unit is on a «منزل» card (or a bare «منزل مستقل»)
  grows: `EXTRA_LEVEL` raises the unit (`growHouseByLevel` → `updateUnit`), `SEPARATE_UNIT` creates it and
  converts the cards in the same transaction (`buildings/house-growth.ts`, `promoteHouseCards`; audit
  `HOUSE_CARDS_PROMOTED` on the building and `CITIZEN_UPDATED` via `HOUSE_GREW` per holder). The
  registration repository and `CitizensService.update` refuse a «منزل» card on a structure of several
  units (`infrastructure/prisma/house-card-guard.ts`); `CensusSyncService` holds such a card's spells as
  unresolved; `DataQualityService.houseCardsOnMultiUnitBuildings` lists them. «دمج كدوبلكس» lives in
  `UnitCorrectionService` (`previewMerge`/`applyMerge`, rules in `corrections/duplex-merge.plan.ts`): the
  upper flat's «حذف تصحيحي» plan, unchanged, run after its visits and cases move to the lower flat, which
  takes `levels` and the area; `CorrectionsController` `GET/POST corrections/units/:unitId/merge-upper`,
  SUPER_ADMIN (pinned by `route-inventory.spec.ts`). `DataQualityService.unitLevelsToConfirm` names the
  candidates (`UNIT_LEVELS_TO_CONFIRM`).
- **Units exempt from fees.** `units.feeExemption` (`0077`) takes a unit off every rate-based bill, whoever
  bears the fee: `holdingsOf` reads it, `assessCitizen` removes the unit before the review hold and the
  bearer rule and counts it (`exemptUnitCount`). Granted and lifted by `FeeExemptionService`
  (`PUT buildings/units/:unitId/fee-exemption`, `@Roles('SUPER_ADMIN')`), Tier 1, naming everyone on the
  unit. A building's lifecycle exempts nothing: `UNINHABITABLE_LIFECYCLE` buildings still billed are a
  «مراجعة الجودة» finding (`UNINHABITED_WITHOUT_READING`, archived files ignored, cleared on
  `damage.recorded`) until a «غير صالحة للسكن» reading is recorded. A FLAT notice to a category reads the
  register too: `flatCategoryCharge` lets off a holder every one of whose units of that category is exempt,
  uninhabitable, or paid by another co-owner under «مالك مسؤول» (their part 0, counted as
  `coOwnerPaidUnitCount`; decision 2026-10-08) — never the review hold or the bearer rule — and
  `CorrectionBillsService` uses the same function for today's figure. Under EQUAL and BY_SHARES every
  co-owner still pays a FLAT amount once; FLAT to ALL_CITIZENS stays a per-person charge. In «فواتير
  تأثّرت بتصحيحات» (`bill-corrections.ts`) granting an exemption (`UNIT_FEE_EXEMPTION_SET`) is a
  CORRECTION, so it reaches bills raised before it; lifting (`UNIT_FEE_EXEMPTION_LIFTED`) is a
  DATED_CHANGE, forward only. **Since 0104, «قائمة الإعفاء من الرسوم»** (docs/fees-system-rearchitecture-specification.md §9):
  each exemption is a period in `unit_fee_exemptions`, written with the unit's columns in one transaction by
  `FeeExemptionService.set` (which also takes `decisionRef`, `validUntil` and, to lift, `liftReason`,
  `FEE_EXEMPTION_LIFT_REASON_REQUIRED`; refuses a last day before today, `FEE_EXEMPTION_VALID_UNTIL_PAST`;
  reconciles a unit the build before 0104 left out of step; answers `FeeExemptionUnitView`). Its audit row
  carries the period id, decision number, last day and lift reason, never the note. Exempt means
  `isFeeExemptOn(unit, day)` (SQL twin `feeExemptSql`, `buildings/fee-exemption.ts`): `holdingsOf(ids, { exemptOn })`
  takes the day — `issueBillingDay` for the preview and the issue, `billingDayOfPeriod(periodKey, …)` for the
  recurring run and for each bill in «فواتير تأثّرت بتصحيحات», today for the owner-billing check — and the
  profile and portal show the exemption as of today with its last day. `FeeExemptionsController`
  (`t/:tenantSlug/fee-exemptions`, `FEE_EXEMPTION_READ_ROLES`): the list (`citizenSearchText` for the
  holders' names), a unit by its full code, a unit, a citizen's units. The PUT is `FEE_EXEMPTION_GRANT_ROLES`.
  `unit_fee_exemptions` keys onto `units` with RESTRICT, so every path that deletes a unit or a building
  asks `assertNoFeeExemptionHistory` first (`UNIT_HAS_FEE_EXEMPTION_HISTORY`). «ملاحظات الجودة» lists an
  exemption past its last day and never lifted (`FEE_EXEMPTION_ENDED`, `feeExemptionsEnded`). Neither changes a bill. The profile carries `heldUnits` for cards with no
  current unit lines (a منزل's flat, a مبنى card's census flats), the cards chosen by `billedBareCards`
  (latest registration, current cards and lines, `attachOccupancies`), so the exemption and the owners'
  split show on exactly the cards a bill is raised from.
- **Building types, «أنواع المباني»** (`0105`, `0106`; docs/building-census-plan.md §16). `BuildingTypesService`
  and `BuildingTypesController` (`t/:tenantSlug/building-types`: `GET` for `BUILDING_TYPE_READ_ROLES`, every
  staff role, `?includeInactive=true`; `POST`, `PATCH :id` for `BUILDING_TYPE_ADMIN_ROLES`; Tier 1
  `BUILDING_TYPE_CREATED`/`BUILDING_TYPE_UPDATED`; no delete). A type takes one `StructureType`'s behaviour;
  `BuildingsService.create`/`update` take the structure from the type (`resolveBuildingType`,
  `buildings/building-types.ts`) and never from the body beside it, file a building sent with a structure
  alone under its system type, and refuse a switched-off type on a new building
  (`BUILDING_TYPE_INACTIVE`). A system type's structure is fixed (`BUILDING_TYPE_SYSTEM_STRUCTURE`); a custom
  one's while a building has it (`BUILDING_TYPE_STRUCTURE_IN_USE`); a taken name is `BUILDING_TYPE_NAME_TAKEN`.
  `BuildingRow`, `BuildingMapPin` and the ledger filter carry `buildingTypeId`; `filterOptions` the
  `buildingTypeIds` in use; the dashboard `census.buildingsByType`. No fee reads a building's type.
- **Unit types, «أنواع الوحدات»** (`0109`; docs/building-census-plan.md §17). The same pattern for units:
  `UnitTypesService` and `UnitTypesController` (`t/:tenantSlug/unit-types`: `GET` for `UNIT_TYPE_READ_ROLES`, every
  staff role, `?includeInactive=true`; `POST`, `PATCH :id` for `UNIT_TYPE_ADMIN_ROLES`; Tier 1
  `UNIT_TYPE_CREATED`/`UNIT_TYPE_UPDATED` filed as `UnitType`; no delete). The Prisma model is `UnitTypeEntry`
  (`UnitType` is the enum). A type takes one premises `UnitType` as its `baseType`, and **fees, brackets, the dwelling
  rules and the census still read `units.unitType`**: the server writes it from the type, never from the body beside
  it. `resolveUnitType`'s home is `buildings/unit-types.ts` (`indexUnitTypes` pure, `loadUnitTypes` reads the handful
  of rows once): a type sent decides `unitType` (`UNIT_TYPE_NOT_FOUND`; `UNIT_TYPE_INACTIVE` on a new unit, kept on
  the unit that has it); only a `unitType` sent files the unit under that base's system type, **keeping a custom type
  when its own base is sent again**; a unit with no type is filled from its `unitType` the next time it is saved;
  `PILOTIS` and `EMPTY_FLOOR` have no type and clear it. `BuildingsService.create` (inline units) and `UnitsService`'s
  `generateUnits`, `addUnit` and `updateUnit` resolve at their top and rewrite `input.unitType` to the base, so every guard below reads
  the base the unit is billed as; `saveMatrix` forwards `unitTypeId` to `updateUnit`/`addUnit`. A system type's base
  is fixed (`UNIT_TYPE_SYSTEM_BASE`, and the trigger behind it); `POST` without a `baseType` bills the new type as
  `DEFAULT_UNIT_TYPE_BASE` (`OFFICE`; the screen asks for names only, decision of 2026-11-21); a custom one's while a unit has it
  (`UNIT_TYPE_BASE_IN_USE`); a taken name is `UNIT_TYPE_NAME_TAKEN`. `unitTypeId` is in `AUDITED_UNIT_FIELDS`: a school
  retyped as an office keeps its base, so `unitType` alone would record nothing. `UnitRow` carries `unitTypeId`;
  `building_units` and `property_entries` keep their own base `unitType` and no key. The in-app backup, which carried
  `unitTypeEntry` from snapshot version 8, was deleted in DEAD-10. **A fee of its own for a custom type is not built**: it is a later phase,
  set on the fee notice (the user's decision of 2026-11-21). **`figureKey`** (0111, `UNIT_FIGURE` in shared-schemas) is the
  elevation's drawing for a type, set by the migration on the 27 default types and by no route: `UnitTypeView` carries it,
  `createUnitTypeSchema` and `updateUnitTypeSchema` do not take it, so a rename never loses it; nothing server-side reads it.
- **Old debts, «متأخرات سنوات سابقة»** (`0107`, `0108`; [docs/old-debts-plan.md](../../docs/old-debts-plan.md)).
  `ArrearsService` and `ArrearsController` (`t/:tenantSlug/arrears`, `ARREARS_PREPARE_ROLES`, both routes
  throttled per session at `APP_CONFIG.throttle.arrearsBulk`). `POST batches/export` (`exportTemplate`):
  under `<schema>:arrears-export:<key>` the retry key is answered from its batch (`ARREARS_EXPORT_REQUEST_REUSED`
  for another scope or count), then under `<schema>:arrears-export` the next `count` citizens of a zone (its
  parcels' buildings) or a building — holding a unit there on an open spell, or a current card on one on their
  latest registration (by `submittedAt`) — who are in no batch not DISCARDED and not merged away, archived
  files included, by رقم العقار then name (`ARREARS_EXPORT_NOTHING_LEFT`, `ZONE_NOT_FOUND`,
  `BUILDING_NOT_FOUND`); writes the DRAFT batch, its `arrears_batch_citizens` with `rowKey`s and a Tier 1
  `ARREARS_TEMPLATE_EXPORTED`, and returns the rows (`templateRows`: one per unit held, full code
  «<building>-<unit>», a bare row per other card's رقم العقار; names only). `POST batches/:batchId/import`
  (`importLines`): the checks are `planArrearsImport` in `arrears/arrears-import.plan.ts` — the row parsed by
  the shared `parseArrearsRow`, the row key in the set (else «للمطابقة» with the name, never matched by name),
  merged away since, the cutoff (`system_settings.arrearsCutoffYear`; NULL refuses every line), the unit on
  the رقم العقار, prescription (`isPrescribed`: past 31 December of year + 5, DROP «مرور الزمن»), the
  accountant's `drops`, duplicates in the file and against other batches' live lines (`arrearsLineKey`, the
  index's own key), flags for war damage (the answering current reading, `isUninhabitableReading`), an archived
  file and a unit no longer held. A dry run reads and writes nothing; a write locks the DRAFT row, takes
  `<schema>:arrears-lines` (every writer of live lines takes it), runs the same plan, refuses the whole file
  while a line is refused (`ARREARS_IMPORT_HAS_REFUSED_ROWS`, the result in `details`) or the cutoff is unset
  (`ARREARS_CUTOFF_NOT_SET`), replaces the draft's lines and writes a Tier 1 `ARREARS_LINES_IMPORTED` with
  counts only.
  **After the import (task 5), `ArrearsBatchService`**, each act one `runInTenantTransaction` behind the batch's row lock with a
  Tier 1 audit row (ids, counts and sums, never a name). `POST batches/:id/submit`: a DRAFT with lines whose sum — kept,
  dropped and unmatched — equals `controlTotal` to the cent (`ARREARS_CONTROL_TOTAL_MISMATCH`, `ARREARS_BATCH_EMPTY`);
  whoever prepared it or a manager. `return` (the manager): SUBMITTED → DRAFT with `returnNote`, the submit stamps cleared
  (CHECK `arrears_batches_submitted_status`). `discard`: a draft by its preparer or a manager, a submitted batch by a manager
  alone (`ARREARS_BATCH_NOT_YOURS`); its lines leave the live index by the 0108 trigger; the reason is on the audit row, the
  table has no column for it. `approve` (the manager): under the batch lock and `<schema>:arrears-lines`, `approvalProblems`
  asks again what changes with time — the cutoff, prescription, a file merged away — and refuses with
  `ARREARS_APPROVAL_CHECKS_FAILED` and every problem in `details.problems` (the manager returns the batch); then marks it
  APPROVED and raises one bill per kept line that has a citizen through `raiseArrearsBills` (`fees/arrears-bill.ts`, beside
  `raiseOneOffBill`): an «ARR-YYMM-NNNN» number from `DOCUMENT_PREFIX.ARREARS` (one block, never «INV-»),
  `periodKey` the year, due on the line's own date or 31 December of its year, `issuedById` the approver, `arrearsLineId`
  (unique, so a line is billed once whatever the code does), no notice, **an archived file billed** (decision 12) and a merged-away
  one refused, and a one-line FLAT `assessment` carrying the رقم العقار and unit code — what lets `parcelShareOf`, and so
  «براءة ذمة», see it, and with **no `unitId` on the line** and no `feeNoticeId` on the bill, so the D8 per-unit guard
  (`unitsBilledInPeriod`, which reads a notice's bills), the correction bills and the shared-bill view never read it as a
  period's billing of a unit. A second approval finds the batch APPROVED and is refused (`ARREARS_BATCH_NOT_SUBMITTED`).
  One audit row per bill (`ARREARS_BILL_RAISED`) and one for the batch, and `arrears.bills.raised` is emitted after the commit
  for the caches that count what is owed. Whoever prepared the batch may approve it unless
  `APP_CONFIG.arrears.approverMustDifferFromPreparer` (the one place the maker ≠ checker rule is switched on; off until
  open-decisions §23.3 is decided). `POST lines` (a single line): `ArrearsService.planSingleLine` runs the import's own
  `planArrearsImport` on a file of one row — the citizen standing in as row key 1 without joining any export's set — and the
  line becomes a batch of one, SUBMITTED at once with its amount as the total, still waiting for approval; its retry key is the
  batch's `clientRequestId` (`ARREARS_LINE_REQUEST_REUSED` for another line), a refused line is `ARREARS_LINE_REFUSED`
  (`details.issues`) and a prescribed one `ARREARS_LINE_PRESCRIBED`. **«رصيد إجمالي»** (decision 15): a `LUMP_SUM` line
  comes with no year and the plan files it under `arrearsLumpSumYear(cutoff)`; the plan refuses a lump beside itemised lines for
  one person on one رقم العقار, in the file or against the live lines (`MIXED_WITH_LUMP_SUM`, the context's `liveModes` from
  `liveModesOf`), and `link` refuses the same with `ARREARS_LINE_MODE_CONFLICT`; a lump's retry is matched without a year. `POST lines/:id/link`: a «للمطابقة» line of an APPROVED
  batch, once (`ARREARS_LINE_NOT_WAITING`), the cutoff and prescription asked again, a merged-away file, an archived file (`FEE_CITIZEN_ARCHIVED`: the owner's decision of
  2026-11-21, restore it first; a single line refuses one too) and a duplicate of the file's live line refused, then the line stamped (`linkedAt`, `linkedById`) and its bill raised. `GET batches`, `GET
  batches/:id/review` (the manager: totals, by year × fee × component, the lines someone decided, what approval raises),
  `GET lines/unmatched` (it and `GET batches` paged with `limit`/`offset` and answering `{ items, total }`, their defaults
  the cuts they made before, `ARREARS_UNMATCHED_PAGE_DEFAULT` 1,000 and `ARREARS_BATCHES_PAGE_DEFAULT` 200, so a screen can say
  when it shows fewer; PAG-06), `GET settings` and `PUT settings/cutoff` (the manager; audited `ARREARS_CUTOFF_CHANGED`; free to move until a batch is approved, then another year is refused with `ARREARS_CUTOFF_LOCKED` and the same year accepted, checked under the `arrears-lines` lock an approval takes; the old
  books' totals per year are read only, open-decisions §23.4). «دمج ملفين» moves the absorbed person's lines and their places
  in export sets with the bills (`moveArrears`, under the same lock, which the merge and its undo take before the two users'
  rows: an import, approval or link holds it and then touches those rows through its foreign keys, so the other order
  deadlocked; a live line the kept file already holds for the same debt
  stays, as a colliding bill does) and its undo puts them back; `assertAbsorbedEmpty` knows both. (The in-app backup, which did not
  take these tables, was deleted in DEAD-10; backups are the pipeline's.)
- **An old debt's bill in every read of a bill (task 10).** A bill read joins its line through `ARREARS_LINE_SELECT` and maps it with
  `arrearsView(row, audience)` (`fees/bill-arrears.ts`); `audience` is a required word, `'STAFF'` (the staff bill, the citizen file) or
  `'CITIZEN'` (the portal's list, the consolidated receipt), and only staff get `oldReference`. The profile is cached and shared, so it is
  built with the staff view and `CitizenController.mySummary` clears the reference with `citizenArrears`, not by mutating it. A new reader
  of bills adds the select and the field, and a leak test beside `bill-arrears.integration.spec.ts`.
- **«تقرير المتأخرات» and a batch's sheet (task 11).** `ArrearsReportService` (`arrears/arrears-report.service.ts`) reads, writes nothing and
  audits nothing: `GET arrears/report` (`ARREARS_REPORT_ROLES` = `TREASURY_READ_ROLES`, so the auditor and «مشاهد فقط» read it; it names no
  citizen) answers by year × fee type what the approved batches billed, collected, cancelled, written off and still owe, each year against
  `arrears_control_totals`, the citizens checked over all files, what was collected on old debts apart from every other bill by
  Beirut calendar year, and the approved batches (so a role that cannot list batches can open a sheet). The SQL sums read the lines and
  their bills (`citizen_payments.arrearsLineId`), and `assembleArrearsReport` (`arrears-report.plan.ts`, pure) orders them, joins the books'
  totals and sums in cents; `billed = collected + cancelled + writtenOff + owed` in every row. `GET arrears/batches/:batchId/sheet`
  (`sheet`) is for an APPROVED batch (`ARREARS_BATCH_NOT_APPROVED`, 409): it reuses `ArrearsBatchService.review` for the batch and its sums and
  adds the dropped lines by رقم العقار with their reasons; it must never carry the review's `flagged` lines, which name people. A batch has no
  number, so the sheet is named by `batchSheetCode`, the first eight characters of its id. Suite: `arrears-report.integration.spec.ts`
  (bills paid, cancelled, written off and reversed through the counter's own services).
- **Old debts and the fee system (task 6).** A notice bills the period its due date falls in, then the recurring run the
  current one; a year before `system_settings.arrearsCutoffYear` is an old-debt year (docs/old-debts-plan.md §8), so
  `FeeNoticesService.previewNotice` and `issue` refuse such a notice with `FEE_PERIOD_BEFORE_ARREARS_CUTOFF` (`assertPeriodNotBeforeCutoff`,
  before the assessment, `params.year` and `params.cutoffYear`) and `runRecurringBilling` skips the period (a SKIPPED billing run and a
  warning), reading the cutoff once per run. While no cutoff is set nothing is refused. `periodYearOf` / `periodBeforeCutoff` are the pure
  rule. **«تكليف مباشر» (`chargeIndividual`) is not guarded**: a one-off charge can still carry an old due date. Every sum of what
  a person owes already counts an «ARR-» bill, because none reads a bill's notice (the register's `outstandingTotal` / `overdueTotal` and
  its headline figures, the citizen file's `fees`, the dashboard's billed / outstanding / overdue, `FeesService.summary`, the portal's list
  and the overdue tab) and each leaves a CANCELLED bill out; `arrears-fee-guards.integration.spec.ts` pins all of them with before and after
  figures. `arrears-settlement-order.spec.ts` pins that a settlement pays an old debt, due years earlier, before a current bill.
- **«شطب», writing off what is left on a bill** (0107/0108, task 9; [docs/finance.md](../../docs/finance.md) §3.8).
  `POST fees/payments/:id/write-off` (`FeesController.writeOffBill`, `BILL_WRITE_OFF_ROLES`, `writeOffBillSchema`)
  → `BillLifecycleService.writeOffBill`: behind `lockInvoices`, `billWriteOffRefusal` (`fees/bill-write-off.ts`), the
  request-fee refusal, then one raw `UPDATE` whose `writeOffAmount` is `"amount" - "paidAmount"`, and a Tier 1
  `FEE_BILL_WRITTEN_OFF` row; no ledger row. Every read that treats "not PAID" as owed leaves `WRITTEN_OFF` out as
  it leaves `CANCELLED` out — in TypeScript through the shared `billOwesNothing` / `billRemaining`, in SQL by
  naming it beside `CANCELLED`; a billed total subtracts `COALESCE("writeOffAmount", 0)`. `billCancelRefusal`
  answers `BILL_ALREADY_WRITTEN_OFF`; the ledger's `record` and the bulk settlement refuse
  `PAYMENT_BILL_WRITTEN_OFF`, `reverse` refuses `PAYMENT_REVERSAL_BILL_WRITTEN_OFF`. The bill's and the profile's
  views carry `writeOff` (`writeOffView`). Suite: `bill-write-off.integration.spec.ts`.
- **Owners that are not a person** (`0076`). `CitizenResidence` adds `ESTATE` «تركة (ورثة المرحوم)» and
  `INSTITUTION` «جهة أو وقف». "Not a household" is `isOwnerRecord(residence)` (non-resident, estate,
  institution) and "not a living person" is `isNonPersonRecord`; never compare to `'NON_RESIDENT_OWNER'`
  for either. A name goes through `citizenDisplayName` wherever it is shown (an estate is «ورثة المرحوم …»),
  and an institution's one-line name is split on write (`splitInstitutionName`, in
  `RegistrationService` and `citizenColumnsForEdit`) and joined back in `getEditable`. A name copied into
  another row goes through `citizenStoredName` (never the display form), and a typed owner name is matched
  through `withoutEstatePrefix` / `ESTATE_PREFIX_PATTERN`. An estate owns and nothing else:
  `nonResidentCardIssues` (`ESTATE_OWNS_ONLY`) and `assertNonResidentOccupancy` (coded `ESTATE_OWNS_ONLY`)
  refuse a tenancy on it, and refuse «مسكن موسمي» on its homes as well as «مشغولة من المالك». A filing whose
  document number an estate or a body holds is a CONFLICT, never attached to it. `planMerge` blocks a person with a body, or an estate with
  an institution (`RESIDENCE_CONFLICT`); duplicate detection and the quality scan skip both kinds; a FLAT
  notice to ALL_CITIZENS skips both (`resolveTargets` with `basis`).
- **«الرسم حسب فئة المساحة» (`TIERED_AREA`, 0098/0099).** `assessCitizen` prices each unit by the notice's
  bracket table (`priceTieredUnits`, `fees/tiered-area.ts`) after exemptions, habitability, the review hold
  and the bearer rule have run; `splitSharedUnitBills` takes the units two or more citizens are charged
  for off their own bills and bills each once, in full, to all of them (decision D5). `FeeNoticesService.planNotice`
  is the read-and-assess half `issue` and `previewNotice` share, so a preview and the issue after it cannot
  disagree; `POST fees/notices/preview` (`FEE_ISSUE_ROLES`, `feeNoticePreviewSchema`) writes nothing.
  `issue` and `runRecurringBilling` write a period through `writeBills`: own bills, then shared unit bills
  (`citizenId` NULL, `unitId` set) with ids given up front so their `citizen_payment_debtors` rows are
  written only for the bills inserted, then one numbering pass. A bill's citizen is nullable since then:
  staff lists read `billHolder` (`sharedUnit` from `fees/shared-bill-view.ts` in place of the citizen),
  the collector's views name the debtor who paid (`payment_transactions.paidByCitizenId`), and
  «المستحق على عقار» left-joins the citizen so a shared bill blocks a براءة ذمة on its parcel. The ledger
  (`PaymentLedgerService.recordIn`) requires a payer who is one of a shared bill's debtors and refuses one
  on a citizen's own bill (`SHARED_BILL_PAYER_*`). What a person owes is read by `billsOwedBy`
  (`fees/shared-bill-view.ts`): their own bills and the shared ones they are a debtor on — the portal
  (`listForCitizen`), the citizen file and the portal summary (`CitizenProfileService.getCitizenProfile`), the
  register's per-person figures (the SQL twin `owes` in `CitizensService.list`, whose money totals sum
  distinct bills so a shared bill counts once), the payments list filtered by citizen, the edit review's
  open bills, and bulk settlement (the citizen settling is named the payer of a shared bill). A debtor's
  claim or Whish payment on a shared bill is refused (`SHARED_BILL_PAY_AT_OFFICE`): a claim is confirmed
  later and the bill keeps no claimant. Correction bills leave `TIERED_AREA` out until they recompute a
  run as `splitSharedUnitBills` does. «إلغاء الإشعار» (`POST fees/notices/:id/cancel`, `BILL_CANCEL_ROLES`,
  `cancelNoticeSchema`, `cancelNoticeBatch`) cancels the bills of the periods named (`periodKeys`) that
  `cancelBill` would cancel — both apply `billCancelRefusal` — in one transaction behind the notice's row
  lock and the bills', one `FEE_BILL_CANCELLED` row per bill (written in one statement,
  `AuditService.recordManyInTransaction`) and a `FEE_NOTICE_CANCELLED` row naming the periods, reports
  the bills it left with the refusal's code, and sets `isActive` false; `noticePeriods`
  (`GET fees/notices/:id/periods`) is what the dialog reads first, by the same rule. `setNoticeActive`
  («إيقاف الإشعار») stops or resumes without touching a bill, under the same row lock, with a
  `FEE_NOTICE_STOPPED`/`FEE_NOTICE_RESUMED` row (D12).
- **The review's rules (2026-10-26, decisions D8–D14 of the spec).** A period's bill stands: the recurring
  run's write transaction locks the notice's row, re-reads `isActive`, and for `TIERED_AREA` keeps the
  units already on a bill of the period (`unitsBilledInPeriod`: shared bills' `unitId`, own bills' line
  `unitId`, every status) off every bill it adds (`splitSharedUnitBills`' `alreadyBilled`) (D8).
  `priceTieredUnits` prices every unit it can and says what withholds the own bill (no area, a level count
  or an area no bracket covers, and in `assessCitizen` an unsurveyed building); `assessTargets` hands the
  withheld to the split with their priced units, so they stay debtors on a unit they share (D10). A unit
  whose type no bracket names, or a card with no unit type, is outside the notice: `matchBracket`'s
  `NOT_IN_TABLE`, counted (`outsideTableUnitCount`, the preview's `outsideTable`), never refused (D11).
  `issue` drops a `targetCategory` on a notice that does not target a category (D13). `recordIn` refuses a
  merged-away payer and `getPaymentById` offers live debtors only (D14). The register's figures read
  «what a person owes» through the two indexes (`p.id IN (own UNION ALL debtor rows)`). Plan and decisions:
  [docs/fees-system-rearchitecture-specification.md](../../docs/fees-system-rearchitecture-specification.md).
- **«من يشمل الإشعار» (`fee_notices.scope`, 0100; the user's decision, 2026-10-26).** A notice may name
  several categories (`targetCategories`), the حالة الوحدة values it charges (`unitStates`) and the kinds of
  file it reaches (`residences`); each absent is the behaviour before it. `storedScope` writes only what
  departs from those defaults, so a notice that names none stores NULL, and `scopeOf` reads a stored notice
  back (its one `targetCategory` or the list) through `feeNoticeScopeSchema`. `assessCitizen` takes a unit
  out of scope by its `feeUnitState` (a tenancy is `RENTED`, no recorded status `OWNER_OCCUPIED`) after the
  exemption, review and habitability holds and before the bearer rule (`inScope`; absent, `defaultUnitStates`
  of the bearer), counting it as `outOfScopeUnitCount` and each unit's state for the preview's
  `outOfScopeByState`. `bearsFee` no longer reads vacancy: a شاغرة or قيد الإنجاز unit ticked under
  `OCCUPANT` is its owner's to pay. `resolveTargets` ORs one branch per category (`categoryHolderWhere`) and
  filters `residence` (never for one named citizen). The preview, the issue, the recurring run, the retry
  key (`replayNotice`, compared as sets) and «فواتير تأثّرت بتصحيحات» (`categoryHolders` with the list and
  the kinds) read the same scope. `createFeeNoticeSchema` refuses a scope whose `feeScopeWarnings` the clerk
  did not confirm in `acknowledgedWarnings`; the confirmation is stored with it, and the `FEE_ISSUED` audit
  row carries the scope. The issue's `exemptedUnits` still counts the out-of-scope units with the bearer's.
- **A notice issued twice (finding F11 of the 2026-11-14 billing audit, task B8).** The retry key
  protects one press; two issuers, or one in two tabs, carry two keys. `FeeNoticesService.duplicateNotices`
  finds the active notices with the same basis, frequency and target (`sameTarget` in
  `fees/duplicate-notice.ts`: one category in common, the same citizen) that hold a bill not cancelled in
  the new notice's first period — for a one-off notice, due the same month (`sameMonth`), since every
  one-off bill is period `ONCE`. Bearer and title are not compared: two fees may share a basis and a
  target, so it is confirmed, not refused outright. The preview lists them (`duplicates`,
  `feeNoticeDuplicateSchema`); `issue` refuses with `FEE_NOTICE_DUPLICATE` (`details.duplicates`) while
  one is not named in `acknowledgedDuplicates`, by id, so a notice issued after the clerk's preview is
  asked again. Checked before the assessment and again inside the write under a per-municipality lock
  (`<schema>:fee-notice-issue`, after the retry key's), so two issuers racing meet there and the second
  is refused (`notice-duplicate.integration.spec.ts`). The `FEE_ISSUED` row carries the confirmed ids
  (`duplicatesConfirmed`).
- **«المستحق على عقار».** `ParcelDuesService` (`GET fees/parcel-dues?propertyNumber=`, `FEE_READ_ROLES`,
  `parcelDuesQuerySchema`) finds open bills by a JSONB containment on `assessment.lines` and gives each the
  parcel's part by its own lines (`parcelShareOf`), then lists apart the open bills with no lines of the
  people on the parcel today. Read-only; no certificate.
- **Searching citizens as «مشاهد فقط».** The register, the review queue and the payments list match a
  citizen through `citizenSearchText(S, role)` (`application/common/citizen-search.ts`) rather than
  `u."searchText"` directly: for VIEWER it removes the رقم مرجعي (folded and compact) from the searched
  text, so a role that is never shown the reference cannot confirm one by searching. A new citizen search
  uses it too.
- **The citizen portal names what it sends.** `CitizenController.mySummary` builds «ملفّي» from the staff
  profile: a flat's owners go as an allowlist (name and أسهم), the landlord link's id and reference are
  dropped, and everything else on a property or unit passes through, so decide for each field you add to
  `CitizenProfile` ([docs/gotchas.md](../../docs/gotchas.md)).
- **Treasury.** `TreasuryService` (overview, statements, `activate`) and `TreasuryLedgerService`
  (`post`, `creditPayment`, `reversePayment`, `reverseEntriesOf`), under
  `application/features/treasury/`; routes in `TreasuryController` (`t/:tenantSlug/treasury`). The
  pure routing rules are `treasury.plan.ts`. `PaymentLedgerService.append` calls the ledger **inside
  its own transaction** after it writes the payment row, so the payment and its wallet entries commit
  together; `TreasuryLedgerService` never opens a transaction and takes the client explicitly. Nothing
  credits a wallet until `system_settings.treasuryGoLiveAt` is set and the payment's `occurredAt` is
  at or after it.
  - The go-live stamp is read `FOR SHARE`, so a payment waits for an activation that is still
    committing. `activate` commits the settings row before its transaction opens, so there is
    always a row to wait on.
  - After go-live only a finance role may date a payment before it (`FeesService.settleInPerson`,
    `PAYMENT_DATE_BEFORE_GO_LIVE`).
  - A dated receipt or voucher takes its moment from `documentOccurredAt` (`treasury.plan.ts`):
    today keeps the clock, an earlier day sits at midday UTC, and nothing dated the go-live day
    sits before the opening entry. So the go-live day is live whatever the hour of activation
    (decision D5).
  - An outflow locks the wallet rows (id order) and is refused below zero — now, and, when it is
    dated on an earlier day, at the close of that day and of every day since
    (`TreasuryLedgerService.assertCanPay`: `TREASURY_INSUFFICIENT_FUNDS` with the balance now,
    `TREASURY_INSUFFICIENT_FUNDS_ON_DAY` with the first short day and its close). `post` asks it of
    every outflow; a caller that judges one before posting (a transfer's amount + fee) asks it too.
    A day's close, not an instant: a back-dated document sits at a nominal midday, so money that
    reached the wallet later that day still covers it. Today's balance alone let a back-dated
    expense from a bank opened today, or a back-dated transfer, close a past day below zero on the
    signed register (review of 2026-10-11).
  - **Lock before you reference.** A caller that inserts a row with a foreign key to
    `treasury_accounts` (a voucher, a transfer) first calls `lockAccounts` with every wallet it will
    touch. Otherwise the foreign-key check's `FOR KEY SHARE` and `post`'s `FOR UPDATE` deadlock
    against another caller. The order, for every writer: a retry key's advisory lock, then
    `ledger.config(tx)` (the settings row, `FOR SHARE`), then `lockAccounts`, then the document
    number and the insert. A payment is the exception that keeps the same pairs in order: it takes
    the RECEIPT counter before its wallets, so nothing may take a wallet and then that counter. An
    act that records several payments in one transaction locks all their wallets at once, after the
    counter (`lockPaymentWallets`), never bill by bill.
  - `ledger.config(tx)` returns the go-live stamp, the rate and the urgent-payment ceilings
    (`urgentExpenseCeiling.LBP` / `.USD`, 0083), and the exchange rule's tolerance and
    `largeExchangeThreshold` (0084), which a counter payment's change is judged by since 2026-11-15.
  - A single counter payment (`FeesService.settleInPerson`, findings F18 and F19 of the 2026-11-14
    billing audit, task B11): its retry key is required and bound to the payer of a shared bill and
    the municipal day too (`sameAct`); it carries `expected`, the credit and change the screen showed,
    which `recordIn` compares after the replay (`PAYMENT_FIGURES_CHANGED`); and change worth more than
    `largeExchangeThreshold` in the foreign currency needs a reason, flagged `largeChange` in the
    audit row (`PAYMENT_LARGE_CHANGE_REASON_REQUIRED`). Credit and change are one function,
    `counterCredit` in `payment-ledger.service.ts`. Rules: [docs/finance.md](../../docs/finance.md).
  - A refund after a collector's handover leaves the safe (`refundDrafts`, decision D1).
  - Opposing entries carry their original's rate.
  - The manager opens a bank account or a petty-cash fund with `TreasuryService.createAccount`
    (`POST accounts`, `TREASURY_ADMIN_ROLES`): empty, never primary, in the base or secondary
    currency, and one per name, kind and currency — serialised under
    `<schema>:treasury-account-create` and refused as `TREASURY_ACCOUNT_NAME_TAKEN`, since its
    answer can be lost like any other and a wallet is never deleted.
  - The exchange rule (`system_settings.exchangeRateTolerancePercent`, `largeExchangeThreshold`,
    0084) is saved through `FeesService.updateSettings`: only the manager moves it
    (`exchangeRuleChangeAllowed`, `EXCHANGE_RULE_MANAGER_ONLY`), and, like the ceilings, it is
    written only when the manager saves, so an accountant's save of the section never writes it
    back or is recorded as changing it. A citizen never reads it: `FeesController.getSettings` gives a citizen
    only `CITIZEN_SETTINGS_FIELDS` (task S13).
  - «الحركات المالية» (the screen `finance/transactions`) is `GET movements` on `TreasuryController` (`TREASURY_READ_ROLES`, the readers
    of both registers; query through `listTreasuryMovementsQuerySchema`, contract
    `treasury-movements.schema.ts`), read by `TreasuryMovementsService.list`: the income and the
    expense vouchers in one register, vouchers only (no citizen payment, no expense request). The
    page is chosen in raw SQL over a `UNION ALL` of `income_vouchers` and `expense_vouchers` under the
    same filters, ordered `occurredAt`, `createdAt`, `id`, all descending — the id is the tie-break
    across the two tables, since back-dated vouchers share a nominal midday — each table limited to
    its newest `offset + pageSize`. Each line is then read through `IncomeService.viewsByIds` /
    `ExpensesService.viewsByIds`, so the voucher is exactly what its own register returns (the select
    and the view stay in those services). `from`/`to` are `incomePeriod`'s Beirut midnights; a line's
    `day` is `to_char("occurredAt" AT TIME ZONE 'Asia/Beirut', …)`, the 0082 trigger's day. The
    search escapes `%`, `_` and `\` with `likePattern` and matches each table's own columns (payer and
    external reference, or payee and invoice number). `total` counts every match, cancelled ones when
    `includeVoid`. It sums no money: the per-currency `totals` and per-day `days` no screen showed went in
    PERF-02 (2026-11-29). All of it is one `readInTenantSnapshot` (`viewsByIds(tx, ids)` reads through the
    caller's transaction), as `TreasuryService.statement` reads its page: read apart, a voucher
    cancelled between the page and its line was listed as cancelled without `includeVoid`, which
    neither register can do (each filters and builds its lines in one `findMany`), and the count
    could disagree with the lines. `page` is capped at 1,000,000 in the schema, so the bound
    offset stays a number Postgres reads (unbounded, `page=1e20` was a 500).

  Design and rules: [docs/finance.md](../../docs/finance.md).
- **Expenses.** `ExpensesService` and `ExpensesController` (`t/:tenantSlug/treasury/expenses`), with
  the date rules in `expenses.plan.ts`.
  - **Money leaves on the manager's payment order** (decree 5595/1982 art. 28 and 33; decided
    2026-10-09).
    - `record` by the manager is the order.
    - `record` by an accountant needs `urgentReason` (art. 35) and leaves the voucher
      `AWAITING_ORDER` until `regularize`. Otherwise it is refused (`EXPENSE_ORDER_REQUIRED`).
    - The urgent path has the manager's ceiling per currency (decision D6,
      `urgentCeilingBreached` in `expenses.plan.ts`): above it, an accountant's urgent voucher
      is refused in `recordInTransaction` before anything is written
      (`EXPENSE_URGENT_OVER_CEILING`, `params: { ceiling, currency }`). Not for the manager's
      voucher, nor for a salary (`payeeStaffId` set). The ceiling is written through
      `FeesService.updateSettings`, which refuses a change from outside `TREASURY_ADMIN_ROLES`
      (`URGENT_EXPENSE_CEILING_FORBIDDEN`); a citizen reads only `CITIZEN_SETTINGS_FIELDS` of the settings.
    - The ordinary path is `requestPayment` → `orderRequest` (which writes and pays the voucher)
      / `rejectRequest` / `withdrawRequest`, on `expense_requests`.
  - Wherever a voucher is written, one transaction locks the wallet (`lockAccounts`), writes the
    voucher, posts the negative ledger entry through `TreasuryLedgerService.post` (which refuses to
    take a wallet below zero), and writes the Tier 1 audit row.
  - A voucher is never edited (the database refuses it, `0083`). It takes a void stamp and the
    ledger gets an opposing entry through `reverseEntriesOf`.
  - The voucher's currency is taken from its wallet, never from the request, and a custody wallet
    never pays (`payingAccount`).
  - A retry key is bound to its act (`replayVoucher`, `replayRequest`): wallet, amount, clerk,
    band, payee and description, and for a salary the staff account (`payeeStaffId`). A unique violation on it is answered as a replay
    (`isUniqueViolationOn`), and a key whose voucher was cancelled since gets `EXPENSE_ALREADY_VOID`.
    When a key is sent, `record` first takes a schema-scoped `pg_advisory_xact_lock` on it
    (`<schema>:expense-request:<key>`), so two identical requests arriving together meet there
    and the second finds the first's voucher.
  - Three role lists: read; `TREASURY_WORK_ROLES` to record or request; `TREASURY_ADMIN_ROLES` to
    order, reject, regularise or void. `route-inventory.spec.ts` pins each handler's list.
  - An order is its request's own retry: the manager who gave it is answered with the voucher it
    paid (`answerOrder`, read under the request's row lock), another manager with
    `EXPENSE_REQUEST_ALREADY_DECIDED`.
  - The municipality names its own bands of spending: `POST`/`PATCH` on `expenses/categories`,
    manager only. A PATCH changes only the fields it sends; the two budget codes travel together,
    and both empty clears them. A category is deactivated, never
    deleted: every voucher ever filed under it still points there, and the foreign key is RESTRICT.
  - «صرف راتب / أجر» is `POST expenses/salaries/:staffId` (`recordSalary`,
    `TREASURY_WORK_ROLES`): the same write through the private `recordInTransaction`, so the payment
    order applies to it as to `record`. Art. 35 names salaries (decision D7): the manager's payout
    is ordered, and an accountant's goes on the urgent path with `SALARY_URGENT_REASON`, written by
    the server, and waits for `regularize`. The urgent ceiling does not apply to it; an accountant's own salary is refused (`SALARY_SELF_PAYOUT`, D8). The payee is read from the staff account
    (`kind = 'STAFF'`, not deleted; a disabled account may still be paid) and the category is
    looked up by key (`SALARIES`). It stamps `payeeStaffId` (`0081`) on the voucher and in the
    audit row's `after`, so a person's salaries are found by id, not by name.
  - «صرف عمولة» is `recordCommission`, the third caller of `recordInTransaction`: category
    `FIELD_COMMISSIONS`, `payeeStaffId` the inspector, and the description the category's own name
    when none is given. Its only caller is `StaffService.recordInspectorPayout`
    (`POST staff/inspectors/:id/payouts`, `TREASURY_WORK_ROLES`, pinned by name in
    `route-inventory.spec.ts`), which is why `StaffService` takes `ExpensesService`,
    `TreasuryLedgerService` and `AuditService`.
    - Paid like a salary (decision D9): the manager's payout is ordered, and an accountant's goes
      on the urgent path with `COMMISSION_URGENT_REASON`, written by `recordCommission`, and waits
      for `regularize`. Each caller of `recordInTransaction` says what it is (`VoucherPath`):
      `exemptFromUrgentCeiling` is true for `recordSalary` and `recordCommission` alone, never
      inferred from `payeeStaffId`; `mayUseReservedCategory` is `recordCommission`'s alone, so
      `record`, `requestPayment` and `orderRequest` refuse `FIELD_COMMISSIONS`
      (`EXPENSE_CATEGORY_RESERVED`; `RESERVED_EXPENSE_CATEGORY_KEYS` in shared-schemas).
    - The inspector's id (and the actor's) is read in one spelling, lower case, before anything
      compares or locks with it: `ParseUUIDPipe` passes an upper-cased UUID on as typed, Postgres
      reads it as the same row, but the self-check and the lock key are strings, and «3F2A…» was
      another inspector to both (two payouts spent one balance; an accountant paid himself; review
      of 2026-10-11).
    - Before the transaction, an accountant's own commission is refused (`COMMISSION_SELF_PAYOUT`,
      the D8 rule). Then one transaction under `pg_advisory_xact_lock` on
      `<schema>:inspector-payout:<inspectorId>` (the balance owed is read and then paid, so two
      payouts must queue). A retried key, on either path, is found by `payoutByKey` — on the payout
      row (`inspector_payouts.clientRequestId`, `0089`), or on its voucher for a live payout written
      before it — and replayed by `replayPayout`, which binds it to the act (inspector, amount,
      recorder, statement, and the wallet when a voucher paid it: `TREASURY_REQUEST_KEY_REUSED`
      otherwise), refuses one whose voucher was voided (`EXPENSE_ALREADY_VOID`), and answers
      `INSPECTOR_PAYOUT_REQUEST_REUSED` for a key that paid another inspector or wrote another
      voucher. One key sent for two inspectors at once takes two locks and meets on the unique
      index; the loser is answered from the winner's row (`isUniqueViolationOn`), never with a 500.
      Before `0089` a figure-only payout kept no key, and a lost answer pressed again was recorded
      twice (review of 2026-10-11).
    - It then reads `ledger.config` (FOR SHARE, before any wallet is named) and forks on
      `goLiveAt`. Before go-live: the manager's alone (`INSPECTOR_PAYOUT_BEFORE_LIVE_MANAGER_ONLY`),
      a wallet-less row with the press's key, dated no later than today (`INSPECTOR_PAYOUT_DATE_IN_FUTURE`), and a Tier 1
      `INSPECTOR_PAYOUT_RECORDED` row with the amount. Once live: a voucher from a dollar wallet,
      the payout linked to it (`inspector_payouts.expenseVoucherId`, `0086`) and the same Tier 1
      row, saying whether the order came with it.
    - The allowance (`payoutAllowance`) is judged last once live, after the voucher is written and
      inside the transaction that rolls it back: an accountant may not read what an inspector is
      owed, so no other refusal may answer differently for an amount within it, and
      `payoutRefusal` names the figure only to a caller `getInspectorProfile` would admit
      (`showOwed`).
    - A payout whose voucher is voided stops counting as paid, in `getInspectorProfile` and in
      `UserRepository.listStaff` alike. A payout with a voucher is written once at the database
      (`0089`): no update, no delete, and the link is made in the insert or never.
- **Income.** `IncomeService` and `IncomeController` (`t/:tenantSlug/treasury/income`), with the
  date rules and the register's period bounds in `income.plan.ts`.
  - The expense module run the other way: one transaction writes the «سند قبض», posts the
    positive `INCOME_VOUCHER` entry and the Tier 1 audit row (number and amount, never the payer).
    There is no payment order: money arriving is not a disbursement.
  - The wallet must be one that `canReceiveIncome` allows (cash safe, Whish, bank), never a
    collector's custody.
  - Three role lists: read; `TREASURY_WORK_ROLES` to record; `TREASURY_ADMIN_ROLES` to void.
    `route-inventory.spec.ts` pins each handler's list.
  - The retry key is required (optional on an expense) and is serialised with a schema-scoped
    `pg_advisory_xact_lock` before it is read (`<schema>:income-request:<key>`), so identical
    requests produce one voucher and replays rather than a unique violation. It is bound to its act
    (`IncomeService.replayVoucher`: wallet, amount, clerk, category, description, payer); a key whose
    voucher was cancelled since gets `INCOME_ALREADY_VOID` (`params.voucherNumber`), and a unique
    violation on it outside the transaction is answered as a replay (`isUniqueViolationOn`).
  - `record` takes `config`, then `lockAccounts([wallet])`, then the RV number and the insert, and
    dates the voucher with `documentOccurredAt` and the go-live stamp (D5).
  - A void *removes* money, so it locks the voucher, then the wallet (`lockAccounts`), and refuses
    with `TREASURY_INSUFFICIENT_FUNDS_FOR_VOID` when the wallet has spent it since. The voucher is
    written once (`0083`'s trigger).
  - The register's `from`/`to` are municipal days, turned into Beirut midnights
    (`municipalDayStart`) rather than read as UTC dates.
  - Categories: `POST`/`PATCH` on `income/categories`, manager only, never a delete. An edit keeps
    `active` unless it is sent, and a taken budget article is the partial unique index's `P2002`,
    mapped to `INCOME_CATEGORY_CODE_TAKEN` in `writeCategory`.
- **Transfers.** `TransfersService` and `TransfersController`
  (`t/:tenantSlug/treasury/transfers`), with the pure rules in `transfers.plan.ts` and the exchange
  arithmetic in shared `exchange-policy.ts`. Three kinds, derived from the two ends and never stored
  (`transferKindOf`). «تحويل داخلي» and «مصارفة» are `create` (`POST`, `TREASURY_WORK_ROLES`):
  the retry key under a schema-scoped advisory lock (`<schema>:transfer-request:<key>`) and
  answered before anything is judged (`replayTransfer`), then `ledger.config`, the date by
  `planTransferDate` (the expense rules, renamed) and `documentOccurredAt` (D5), both wallets locked
  through `TreasuryLedgerService.lockAccounts` in ascending id order *before* anything references
  them — the fee and the move are two inserts and two posts, and amount + fee is judged under that
  lock, by `assertCanPay` (every close since a back-dated day included) — then the fee voucher
  (`ExpensesService.recordTransferFee`, `TRANSFER_FEES`), the
  document, its two legs and a Tier 1 `TRANSFER_RECORDED` or `EXCHANGE_RECORDED`.
  - The register (`GET transfers`, `list`) filters a handover through Prisma; «تحويل داخلي» and «مصارفة» compare
    the two currencies of one row, which Prisma cannot say, so their page and count are chosen in raw SQL
    (`listBetweenWallets`, PERF-01) under the same filters, and the page's rows read through `TRANSFER_SELECT`.
    Both paths order `occurredAt`, `createdAt`, `id`, all descending (`TRANSFER_LIST_ORDER`).
  - The retry key is bound to its act (`replayTransfer`: both wallets, amount, received amount,
    fee, statement, clerk). Anything else under it is `TREASURY_REQUEST_KEY_REUSED` — a handover's
    key included, which lives in the same column — a key whose transfer was cancelled since gets
    `TRANSFER_ALREADY_VOID` (`params.transferNumber`), and a unique violation on it is answered as
    a replay (`isUniqueViolationOn`).
  - The fee voucher goes through `recordInTransaction` like every voucher, so the payment order
    holds (D3): the manager's transfer is its order; an accountant's fee is paid on the urgent path
    with `TRANSFER_FEE_URGENT_REASON`, held to the urgent ceiling, and waits for `regularize`.
  - An exchange's rate is derived from its two amounts (`exchangeRateOf`) and judged by
    `judgeExchange` against `system_settings.exchangeRate`, which is the rate of the *secondary*
    currency: an exchange whose other side is any other currency is `EXCHANGE_PAIR_UNSUPPORTED`.
    Beyond the tolerance without a reason it is refused (`EXCHANGE_RATE_TOLERANCE_EXCEEDED`), and
    beyond it, above the threshold, or with no official rate it is booked with `requiresReview`.
  - `review` (`POST :id/review`, `TREASURY_REVIEW_ROLES`) stamps it once; the stamp is in the
    write-once trigger's list since 0088, which also refuses changing a review afterwards. A
    cancelled transfer is refused with `TRANSFER_ALREADY_VOID`, never reaching the trigger.
  - `void` takes the transfer row, then `config`, then both wallets, reverses the legs and cancels
    the fee voucher with them (`voidTransferFee`); it is refused while the destination no longer
    holds what arrived. `ExpensesService.void` refuses a fee voucher alone
    (`EXPENSE_IS_TRANSFER_FEE`).
  - Every transfer draws its «TR-» number from `document_counters`, whose
  row lock queues concurrent transfers before any wallet is touched — so a test of the wallet lock
  order cannot rely on a deadlock appearing (docs/gotchas.md). The first kind is «تسليم صندوق الجابي», the collector
  handing in what he took at the doors. A citizen's payment settles his invoice at the door and
  credits the *collector's* custody wallet, never the safe — the money is in his pocket — and this is
  the step where it reaches the municipality: both ledger legs, the transfer document and the Tier 1
  audit row in one transaction. Partial handovers are normal and the remainder stays on his name;
  more than he holds is refused twice over, by `CUSTODY_EXCEEDS_HELD` naming the figure and by the
  ledger's own never-negative post, both read behind `lockAccounts`. Cancelling puts both legs back,
  so the cash is his responsibility again. A collector holds none of the treasury roles. The person
  who receives from him is someone else, which is the control, and the service enforces it: an
  accountant named as collector cannot receive his own custody (`CUSTODY_SELF_RECEIPT`). A retry
  key is bound to its handover (`replayHandover`), and one whose handover was cancelled since gets
  `TRANSFER_ALREADY_VOID`. A replay answers only the retry of the moment: once the custody wallet
  has an entry after the earlier transfer, the key is refused as spent (`TREASURY_REQUEST_KEY_REUSED`).
  A counter retry whose receipt was reversed since gets `TRANSACTION_ALREADY_REVERSED`
  (`PaymentLedgerService.replay`). `GET custody/:collectorId/collections` answers the other half of the
  question — not «كم بعهدته» but «من حصّل منهم»: the receipts behind the figure, each with the citizen
  who paid — his full three-part name, his phone and the sector he lives in. It is a list of receipts
  and not of handovers, and the two totals part company the moment he hands anything in, because a
  handover moves an amount and not a set of receipts. It starts at go-live (`since`), as «جولتي» does:
  a receipt from before it never reached his custody, and counting it made «collected − held» more
  than he ever handed in. Its «collected» totals are his custody's `CITIZEN_PAYMENT` ledger entries,
  not the receipts, so a refund paid from the safe after a handover does not move them. The
  statement reads its page and sums in one `readInTenantSnapshot`. The sector is resolved the way it is everywhere
  else: occupancy → unit → `building.parcelNumber` → the `Zone` listing it (D13), with the sector
  table read once per page rather than once per row. It carries no رقم مرجعي: that is a sign-in
  credential, and an integration test pins the row's exact key set so a field added later fails there
  rather than in a browser.
- **Daily count and closing** (docs/finance.md §7, migrations 0082 and 0087). The rules are `day-closing.plan.ts`
  (`planCountDate`, `planCountLine`, `planClosure`, `countsChangedSinceShown`, `planReopen`, `nextDayToClose`,
  `summariseDay`);
  `DayClosureService` (book state, a day's facts, `close`, `reopen`, `history`), `DailyCountService`
  (`sheet`, `record`) and `DailyCashReportService` (`daily`) do the I/O; routes in
  `TreasuryClosingController` (`t/:tenantSlug/treasury`: `counts`, `closures`, `closures/reopen`,
  `reports/daily`). Read `TREASURY_READ_ROLES`, count and close `TREASURY_WORK_ROLES`, reopen
  `TREASURY_ADMIN_ROLES`. Only a day that has ended closes; days with movement on a counted wallet close
  in order, and the quiet days between are swept closed with the next close. A count locks the wallets
  it records (`lockAccounts`, id order) after the settings row and before it reads their books or
  writes a line: its insert's foreign key takes `FOR KEY SHARE` on each wallet, and taken line by line
  in the sheet's order (type, currency, name) it deadlocked against a transfer, an exchange or a cash
  payment with a dollar note over two of them (review of 2026-10-11;
  `daily-count-lock-order.integration.spec.ts`). Counting, closing and
  reopening serialise on `TreasuryLedgerService.lockDayBook` (`<schema>:treasury-day-book`), and a close
  also takes `SHARE` on `treasury_entries` so nothing lands in the day while it is judged. It reads
  `ledger.config` (the settings row, `FOR SHARE`) before that `LOCK TABLE` and refuses a book not live
  first: settings row, then entries, as every writer; the reverse deadlocked with activation. The close
  carries the counts its dialog showed (`counts`, each with `countedAt`) and refuses a recount made
  since with `COUNT_CHANGED_SINCE_LOADED`. `DailyCashReportService.daily` reads in one
  `readInTenantSnapshot` and adds the go-live day's `OPENING_BALANCE` entries to the opening, not the receipts. The lock on
  money is in `TreasuryLedgerService.post` (`assertDayOpen`), which every entry passes through, and in
  `PaymentLedgerService.recordIn` (`assertPaymentDayOpen`, only for a payment that reaches a wallet;
  `record` and every bill of a settlement run it), and in `PaymentSettlementService` before the «BRC-»
  number, with the 0082 triggers underneath. A count stores the server's books figure and is refused, or goes stale
  for the close, when the books move (`COUNT_EXPECTED_CHANGED`). Counts, closes, sweeps and reopens are
  Tier 1 audit rows filed as `entityType 'TreasuryDay'`, `entityId` the date: the report's timeline
  reads them.
- **Document numbers.** `allocateDocumentNumbers` / `allocateDocumentNumber`
  (`application/common/document-number.ts`) is the only way a number is drawn, for all six books:
  «INV-2610-0001», «RCP-…», «PV-…», «TR-…», «RV-…», «BRC-…» (the consolidated receipt, 0085). Pass the caller's `tx` and `this.S` — the draw and the
  document must share a transaction, and an unqualified name would resolve through the pooled
  connection's `search_path` into another municipality's counter. Bulk callers take a block sized to
  what was actually inserted: `FeeNoticesService.numberInvoices` numbers after `createMany` because
  `skipDuplicates` means a block reserved beforehand would burn numbers on rows that were never
  written. A settlement of several bills reserves its receipts' block first
  (`PaymentLedgerService.reserveReceiptNumbers`): every bill is written or the whole act rolls back
  with the counter, so nothing burns. Details and trade-offs: migration 0079 and docs/database.md.
- **Settling several bills at once.** `PaymentSettlementService` (`fees/payment-settlement.service.ts`,
  its own service because `FeesService` is a god file to split), routes on `FeesController`:
  `POST fees/payments/bulk-settle` (`BULK_SETTLE_ROLES`, `bulkSettlePaymentsSchema`) and
  `GET fees/settlements/:id` (`FEE_READ_ROLES`, the reprint). Design: [docs/finance.md](../../docs/finance.md) §3.7.
  - One `runInTenantTransaction`, in this lock order: the retry key's advisory lock
    (`<schema>:bulk-settle:<key>`), every bill `FOR UPDATE` in id order
    (`PaymentLedgerService.lockInvoices`), the settings row `FOR SHARE`, the closed-day check
    (`TreasuryLedgerService.assertPaymentDayOpen`, refused before anything is written), the «BRC-»
    number, the `payment_settlements` row, every bill's «RCP-» number as one block
    (`PaymentLedgerService.reserveReceiptNumbers`), every wallet the set will post to in id order
    (`TreasuryLedgerService.lockPaymentWallets`), then each bill oldest first through
    `PaymentLedgerService.recordIn` with its reserved number — `record`'s body in the caller's
    transaction (`record` and `reverse` open theirs through `runInTenantTransaction`, so a caller already in one is joined; audit ARCH-02, 2026-11-23). A single payment takes the bill,
    the settings row, the RECEIPT counter and then its wallets; a transfer or a voucher takes the
    settings row and then its wallets in id order. Locking the wallets bill by bill deadlocked
    against an exchange between the same two safes, and locking them before the RECEIPT counter
    deadlocked against a counter payment; both races are pinned in
    `payment-settlement.integration.spec.ts`.
  - How the notes are spread is `planBulkSettlement` in `@mechanization/shared-schemas`, run by the
    dialog for its preview and by the service under the locks; its refusals become `ValidationError`s.
  - Refused under the locks, before anything is written: a bill paid since (`BULK_SETTLE_SOME_ALREADY_PAID`)
    or waiting for review (`BULK_SETTLE_BILL_PENDING_REVIEW`), and sums per currency that are not the
    request's `expectedDue` (`BULK_SETTLE_DUE_CHANGED`) — without it a Whish or collector settlement
    recorded whatever the bills owed by then. A COLLECTOR settlement checks the collector with
    `assertLiveCollector` (`fees/live-collector.ts`, shared with `FeesService.settleInPerson`), after
    the replay and before the bill locks.
  - The retry key is required and lives on the settlement (`payment_transactions.clientRequestId` is
    unique per row). A replay is bound to citizen, method and the set of bills
    (`BULK_SETTLE_REQUEST_REUSED`, with the settlement's «BRC-» number in `params.number`: from the
    dialog it means the same bills pressed again another way after a lost answer, so the clerk is told
    which receipt exists); one of whose bills was reversed since is `TRANSACTION_ALREADY_REVERSED`;
    a unique violation on the key is answered as a replay (`isUniqueViolationOn`).
  - Reversing a bill of a settlement (`PaymentLedgerService.reverse`) opposes its entries, as for any
    receipt, except the one row of a cash settlement that carried the set's notes and change (the
    pivot, the only row with a tender): its notes paid every bill and its change, recycled, paid the
    older ones, so it is refunded its own credit, in its currency, from the safe
    (`TreasuryLedgerService.reversePayment`, `planCreditRefund`). Opposed, it took the $20 back and put
    1,690,000 ل.ل of change the citizen never had into the safe for a 100,000 ل.ل bill (review of
    2026-10-11).
  - Audit: each bill's own `PAYMENT_CONFIRMED` row (with `settlementNumber`), plus one
    `PAYMENT_BULK_SETTLED` row for the set, filed under `PaymentSettlement`. Ids and figures, no names.
  - The receipt names the citizen with father's name and phone and never carries a رقم مرجعي;
    `payment-settlement.integration.spec.ts` pins the citizen block's key set.
- **The collector's own round.** `GET custody/mine` (`TransfersService.myRound`) is the one treasury
  route outside `TREASURY_*`: `WORKING_STAFF_ROLES`, scoped by `user.sub` with no id in the path, the
  same shape as `inspector/me/profile`.
  - It answers what he holds, and the receipts that still stand since whichever came later: his last
    handover or go-live. A receipt from before go-live never reached his custody.
  - `listed` is summed from the custody ledger per wallet, not from the receipts' invoice currency,
    so a tender in dollars against a ليرة bill lands in the right pocket.
  - After a *partial* handover those receipts cannot add up to what he holds, so the difference is
    returned as `carriedOver` and named on the screen rather than hidden.
  - Staff holding no custody get an empty round, not a 403.

  `custody()` additionally reports each collector's receipts and takings for today via a raw query.
  The day boundary is Beirut's (`municipalToday`), and `payment_transactions.occurredAt` is
  `TIMESTAMPTZ` (0017), so one `AT TIME ZONE` gives the wall clock. The two-step form the audit
  day-buckets use is for their bare timestamp; on this column it moved the boundary six hours.
- **Who is calling.** `@CurrentUser()` yields `SessionClaims` (`application/features/identity/identity.service.ts`);
  `@CurrentTenant()` yields `req.tenant`, and `@CurrentTenant('slug')` its slug: no handler reads
  `@Param('tenantSlug')` (the URL's spelling) since task S11. The actor a service takes is `StaffActor`
  (`application/common/actor.ts`: `id`, and `role` typed as `StaffRole`), built by `@CurrentActor()`
  (`presentation/decorators/current-actor.decorator.ts`) and never spelled inline (DRY-01). It is for a
  `@Roles` route only: on anything else it throws, rather than hand a service a citizen as staff. A new
  service parameter is typed `StaffActor`, never `{ id: string; role: string }`: none is left since ARCH-10
  (2026-11-28), so `actorRole: actor.role` reaches an audit row with no cast. Compare ids with `sameId`
  (`application/common/ids.ts`).
- **Validation.** `@Body(new ZodValidationPipe(schema))`, schema from `@mechanization/shared-schemas`. Put
  the pipe on the parameter, never in `@UsePipes` (it would validate `tenantSlug` too). Never `@Body()` raw
  or `@Body('field')`: `route-inventory.spec.ts` («the bodies of every route», SEC-03) fails on either. Ids:
  `new UuidPipe()` (`presentation/pipes/uuid.pipe.ts`: `ParseUUIDPipe` returning lower case, task S11), and
  `new UuidPipe({ optional: true })` for an id in a query string. A named query value reaches a handler as one
  string or not at all (`SingleQueryValuePipe`, global as `APP_PIPE`); a limit or an offset goes through
  `queryLimit` / `queryOffset`, a filter the database holds as an enum through `optionalOneOf`, and several of
  them, comma-separated in one value, through `optionalListOf` (each held to the list, the whole refused for one
  stray value). A page's
  default and maximum are named once per register (PAG-07): `APP_CONFIG.pagination.<register>` for a page only
  the backend decides, which the controller's `queryLimit` and the service's clamp both read, or the pair beside
  the shared schema that bounds the query (`BUILDINGS_PAGE_*`, `WORKLIST_PAGE_*`, `TRANSFERS_PAGE_*`,
  `CASES_PAGE_*`, `FEE_NOTICES_PAGE_*`, `ARREARS_*_PAGE_*`). No number literal in either.
  Helpers in `presentation/controllers/query-params.ts`:
  - dates: `parseDate` / `requireDate`;
  - a range that adds up: `requireRangeStart` / `requireRangeEnd`, which read a bare `YYYY-MM-DD`
    as that whole day in Beirut;
  - whole numbers: `optionalInt`, digits only, refused with `INVALID_QUERY_VALUE`.

  Declare static paths before `:id`.
- **Errors.** Throw `DomainError` subclasses from `application/common/exceptions`. No try/catch and no
  `HttpException` in controllers; `DomainExceptionFilter` is the one place errors become HTTP.
- **Raw SQL.** Tagged `$queryRaw` with `${this.S}table`, where `S` is `tenantSchemaRef(this.tenantContext.schemaName)`,
  and values as bound parameters. `raw-sql-is-schema-qualified.spec.ts` fails the build otherwise.
- **Config.** Read env through `ConfigService`; every variable MUST be declared in `envSchema`. A variable
  with a schema default is read with `getOrThrow`, never `get(...) ?? N` or a second-argument default: the
  default lives only in `envSchema` (DRY-07). Policy constants go in `APP_CONFIG`
  (`application/common/app.config.ts`; ARCH-07). No literals for limits or TTLs. Nothing reads `process.env` but
  `isSchedulerEnabled`, `initSentry` (both before `ConfigService` exists) and the scripts (SEC-12):
  `grep -rn "process\.env\." apps/backend/src --include=*.ts | grep -v "spec\|scripts/\|sentry.ts\|env.schema"` → 0. A default
  that depends on another variable is filled in by the `transform` at the end of `envSchema` (`PUBLIC_API_URL` from `PORT`).
- **Logging.** `new Logger(ClassName.name)`. Never log PII, tokens, a رقم مرجعي or a URL with its query string.
- **Cache.** `RedisCacheService` (`get`, `set`, `setIfAbsent`, `delete`, `invalidatePrefix`), keys `<area>:<tenantSlug>:…`.
  While Redis is offline, `get` and `set` use the in-process layer alone rather than waiting on a retry. The
  in-process layer is per process and nothing clears it from another one: `delete` (one key exactly) and
  `invalidatePrefix` reach this process and Redis only, and a `set` entry stays in memory for its whole TTL. A key
  that must be seen to change on every process is written and read with `{ localMaxSeconds }` (`CacheEntryOptions`)
  and deleted after the commit, as `TenantService` does (`APP_CONFIG.cache.tenantLocalMaxSeconds`, `evict`).
- **Day3ati tokens** (the News partner API; `DAY3ATI_*` settings, below). `DAY3ATI_TOKENS` is the port
  (`domain/interfaces/day3ati-tokens.interface.ts`), bound in `InfrastructureModule` to
  `Day3atiTokenService` (`infrastructure/day3ati/`). `clientToken()` is the system's own
  (`client_credentials`, which may only call `/api/v1/integration`); `staffToken(tenantSlug, userId)` is one
  of our users acting in a village (`token-exchange`, subject `{tenant}:{userId}`, validated so a `:` cannot
  move the boundary; `subject_token_type` is not sent, Day3ati rejects it). Tokens last about 15 minutes
  with no refresh token: they are cached **in memory only** (never Redis, the database or a log), reused
  until a minute before `expires_in`, fetched once per key however many callers arrive at once, and asked
  for again after expiry or after the caller reports a 401 (`forgetClientToken`, `forgetStaffToken`).
  A failure is never cached. Refusals are `Day3atiAuthError` (not a `DomainError`: the partner's own
  `code`, e.g. `oauth.invalid_client` for a wrong or disabled secret, `oauth.invalid_grant` for a user not
  provisioned or removed, or `day3ati.not_configured` / `unavailable` / `bad_response` /
  `invalid_subject`); the HTTP client that calls Day3ati for a user maps the ones a screen explains to
  coded domain errors. `isConfigured` is false until all four settings are set, and then every call
  refuses with `day3ati.not_configured` without calling out.
- **Day3ati staff accounts** (task «Staff provisioning sync»; the role chosen since 2026-12-02, docs/open-decisions.md
  §31). Day3ati gives a user one role, and it is the one an administrator chose in the staff form: `users.day3atiRole`
  (0124), a key from Day3ati's own list, with `users.day3atiPermissions`, what Day3ati listed it as allowing. NULL: no
  Day3ati account. `planStaffSync` sends that role for an active account in `DAY3ATI_STAFF_ROLES` (never «مشاهد فقط»)
  and none otherwise; `handlesComplaints` (0123) and `NEWS_EDITOR_ROLES` no longer decide it (0125 wrote down the
  role each account held under those rules). The list is `GET staff/day3ati-roles` (`Day3atiRolesService` over
  `Day3atiIntegration.listRoles`, `GET /api/v1/integration/tenants/{tenant}/roles`: kept in memory
  `APP_CONFIG.cache.day3atiRolesTtlSeconds` per municipality, one read shared, a failure never kept, answered as
  `{ status: READY | NOT_CONFIGURED | NOT_LINKED | UNAVAILABLE, roles }`). `StaffService.create` / `update` take
  `day3atiRole` (a key, or null to remove) and store it only as `Day3atiRolesService.resolve` finds it listed now:
  `STAFF_DAY3ATI_ROLE_NOT_OFFERED`, `STAFF_DAY3ATI_NOT_CONNECTED`, `STAFF_DAY3ATI_ROLES_UNAVAILABLE`, and
  `STAFF_DAY3ATI_ROLE_NOT_ELIGIBLE` for «مشاهد فقط», all before anything is written; the `STAFF_*` audit row carries
  the key, never a name. Day3ati's id is saved for every account it answers with one (`users.day3atiUserId`; teams
  and assignments name officers by it) and cleared once the account has none there; for a role with
  `complaints.manage` an answer without it counts as failed (`day3ati.bad_response`); after an accepted PUT the
  stored permissions are refreshed from the list (`refreshDay3atiPermissions`, only while the role is still held).
  `POST staff/:id/day3ati-sync` (`bringInStep`) sends one account now, answers what Day3ati said and audits
  `STAFF_DAY3ATI_SYNCED`, and asks Day3ati for its role list afresh. On 2026-11-30 Day3ati staging refused the
  `complaints_officer` role (`integration.role_not_allowed`; docs/open-decisions.md §30). `DAY3ATI_INTEGRATION` is the port
  (`domain/interfaces/day3ati-integration.interface.ts`), bound to `Day3atiIntegrationClient`
  (`infrastructure/day3ati/`): `PUT` / `DELETE` `/api/v1/integration/tenants/{tenant}/staff/{userId}` with the
  client token (the user id is our staff uuid; tenant and id are validated before they join the path; a 401
  drops the cached token and tries once more; a 404 on a removal is success; a refusal is a
  `Day3atiApiError` carrying only the partner's `code`, never the body, which may repeat the name sent).
  `Day3atiStaffSyncService` listens to `staff.changed` (`StaffService`'s one event) and asks
  `planStaffSync` (`application/features/day3ati/staff-sync.ts`, pure) what to send **from the account's row
  as it is then**, not from the event: create or update on creation, a rename, a change of the Day3ati role or of
  the staff role, or a re-activation; remove on deactivation, deletion, a Day3ati role taken off, or a staff role
  moved to «مشاهد فقط». It never throws into the
  save (a failure is logged by its code and the next change or the backfill puts it right), retries a
  Day3ati that does not answer (`STAFF_SYNC_RETRY_DELAYS_MS`), sends one user's changes in order, and leaves
  a municipality alone after `integration.tenant_not_mapped` until the process restarts. Staff have no
  language yet, so `language` is always `ar`. `staff:create` writes its row directly, so no `staff.changed`
  reaches the listener: it gives the new account a Day3ati role (`--day3ati-role <key>|none`, by default
  `suggestedDay3atiRole`, stored only when Day3ati lists it: the backfill's `giveRole`) and sends it itself through
  the backfill's walk (`staffIds`), and
  reports a Day3ati that is not set up, down or refusing without undoing the account (before 2026-12-01 a
  municipality's first administrator was never sent, and News refused them). `pnpm --filter @mechanization/backend day3ati:backfill-staff
  --slug <slug> [--apply]` brings a municipality's existing staff in step (a dry run without `--apply`;
  ids and counts only, never a name), and refreshes the stored permissions from the list.
- **The News client and the villages** (task «Day3ati HTTP client and error handling», and the first half of
  «Tenant ↔ village mapping»). Every News screen will call Day3ati through one port, `DAY3ATI_NEWS`
  (`domain/interfaces/day3ati-news.interface.ts`), bound to `Day3atiNewsClient`
  (`infrastructure/day3ati/`). `request({ tenantSlug, userId, method, path, query?, body?, language? })` adds
  what every village call needs: the user's staff token, `X-Village-Id` (`DAY3ATI_VILLAGES`, below), and the
  language both as `?lang=` and `Accept-Language` (`ar` unless told, never one Day3ati does not speak; a
  caller's own `lang` is ignored). A 401 drops that user's cached token and retries once; a second is News
  being unavailable. The path is checked (segments of letters, digits and `. _ ~ -`; no `..`, no query, no
  host) and so are the tenant and the user id: a bad one is a `TypeError` before anything is sent, a bug in
  the caller. Join an id into a path with `encodeURIComponent`. Lists are cursor pages: `allPages(call,
  itemsOf)` follows `nextCursor` as `?cursor=` until an answer has none, refuses (`NEWS_UNAVAILABLE`) on a
  repeated cursor or past `maxPages` (50) rather than loop or return half a list; a screen that shows one
  page uses `request` and `nextCursorOf`. The page's `items` key is the caller's to name, since
  `itemsOf` takes the body: it is not written down here because the partner's guide is not in the repo.
  What Day3ati refuses with becomes one of eight coded domain errors (`day3ati-news-errors.ts`, the
  table in its header): `auth.forbidden` or any 403 → `NEWS_FORBIDDEN`; `village.not_member` and
  `oauth.invalid_grant` → `NEWS_NOT_A_MEMBER`; `village.module_disabled` → `NEWS_MODULE_DISABLED`;
  `integration.village_not_allowed` or no village → `NEWS_VILLAGE_NOT_LINKED`; 400/422 →
  `NEWS_INVALID_INPUT` with `details: [{ path, message }]` from the ProblemDetails `errors` (a field's first
  letter lower-cased, at most 20 messages of 300 characters: they are written for the person typing, in the
  language asked for, and are the only text of an answer passed on); 404 → `NEWS_NOT_FOUND`; 5xx, 408,
  429, no answer, an unreadable answer and any token failure → `NEWS_UNAVAILABLE`; anything else →
  `NEWS_REQUEST_REFUSED` (`details.status`, `details.partnerCode`). The kinds are 403 for the first two,
  409 for the "not set up or not available" ones (as `CITIZEN_OTP_UNAVAILABLE`), never 401, which the
  portal reads as a session that ended. `DAY3ATI_VILLAGES` (`Day3atiVillageDirectory`) finds a
  municipality's village in `GET /api/v1/integration/villages` by `externalTenant` = our tenant slug:
  read once and kept a day, shared between concurrent callers, read again on `refresh()` or, for a
  municipality not in the list, at most once a minute; a failed read is not kept and no old list is served
  in its place. No village id is written in code or config. A village's `modules` are read as the guide shows
  them, `[{ key, displayName, sortOrder }]`, and kept as the keys. The News rows are hidden for a village whose `modules` lack News
  (`GET news/availability`, below).
- **News categories and publishers** (task «Categories and publishers screens»). `NewsController`
  (`t/:tenantSlug/news/{categories,publishers}`: `GET`, `POST`, `PUT :id`, every handler
  `@Roles(...NEWS_EDITOR_ROLES)`) over `NewsCatalogService`, which calls Day3ati through `DAY3ATI_NEWS` as the
  signed-in user (`{ tenantSlug, id: user.sub }`, never a village or user from the client) and stores
  nothing. Day3ati's `PUT` replaces the whole record, so an edit sends every field (a category's `key` as
  `null`: it is ignored, and fixed once created); the answers are read into our own views by `news-views.ts`
  (`toCategoryView`, `toPublisherView`: only the fields a screen uses, an unreadable item makes the whole
  answer `NEWS_UNAVAILABLE` rather than a half list). `?lang=` is the language of Day3ati's own messages
  (`NEWS_LANGUAGE`, Arabic by default). Three codes Day3ati names (`news.invalid_category_key`,
  `news.category_key_taken`, `news.name_required`) become `NEWS_INVALID_INPUT` with `details: [{ path, message,
  code }]` under the form field in `NEWS_FIELD_ERROR_CODES`, whatever their status, so the screen words them
  under the field; add a code there when the articles' screens meet another. Tier 2 audit: an accepted change
  emits `news.changed` (`NEWS_CATEGORY_CREATED` / `_UPDATED`, `NEWS_PUBLISHER_CREATED` / `_UPDATED`, filed
  under `NewsCategory` / `NewsPublisher` by Day3ati's id; `after` is the key, kind and switch, never a name),
  labelled in `auditActions` and `auditEntities` in both message files. A refused change leaves no row.
- **News articles** (task «Articles: write, edit, publish»). `NewsArticlesController`
  (`t/:tenantSlug/news/articles`, every handler `@Roles(...NEWS_EDITOR_ROLES)`): `GET` (a page: `?status=`,
  `?cursor=`, `?limit=`, 20 by default and 50 at most), `POST`, `GET :id`, `PUT :id`, `POST :id/publish`,
  `POST :id/archive`, `POST :id/draft` (cancels a schedule), `PUT :id/placement`, `DELETE :id`, over
  `NewsArticlesService`, which calls Day3ati through `DAY3ATI_NEWS` as the signed-in user and stores nothing.
  The cursor is Day3ati's and opaque: only bounded (not empty, 512 characters, no control characters) and sent on
  as a query value. Day3ati decides what a status allows; this service does not second-guess it, and a refusal
  arrives as a `NEWS_*` code (scheduling a published article is `NEWS_ARTICLE_ALREADY_PUBLISHED`, from
  `news.already_published`). `PUT` replaces the content (a language left out is removed), so a save sends the
  whole article, and `areaId` is carried unchanged so a save made here never erases a quarter set in the Day3ati
  dashboard. `publishAt` empty publishes now, an instant schedules; the answer's status names which
  (`NEWS_ARTICLE_PUBLISHED` or `NEWS_ARTICLE_SCHEDULED`). The answers are read into our views
  (`toArticleView`, `toArticlePage`): the author (a Day3ati user id) and the media are left out, the latter
  until the photo screens; an unreadable answer is `NEWS_UNAVAILABLE`, never a half article. Audit, Tier 2 as for
  the categories (`emitNewsChanged`, `news.changed`): `NEWS_ARTICLE_CREATED`, `_UPDATED`, `_PUBLISHED`,
  `_SCHEDULED`, `_SCHEDULE_CANCELLED`, `_ARCHIVED`, `_DELETED` and `_PLACEMENT_CHANGED`, filed under
  `NewsArticle` by Day3ati's id; `after` is the status (and the pin and feature switches), never a title or any
  text.
- **News photos and PDFs** (task «Photos and documents»). `NewsMediaController`
  (`t/:tenantSlug/news/articles/:id/media`, `@Roles(...NEWS_EDITOR_ROLES)`): `POST` (multipart: `file` and the
  text fields of `uploadNewsMediaSchema` — `isCover`, `captionAr/En/Fr`, `replacesMediaId`), `PUT :mediaId/cover`,
  `DELETE :mediaId`, over `NewsMediaService`. The upload follows the uploads rule (docs/security.md): the
  interceptor caps one file in memory at `NEWS_PDF_MAX_BYTES` (15 MB) before the handler runs; the **type is read
  from the bytes** (`sniffNewsMedia`: `sniffAttachment`'s JPEG, PNG, WebP and PDF plus HEIC, whose `ftyp` brand
  is checked, so an MP4 is not taken), a photo is then held to 10 MB; the part Day3ati receives is named
  `photo.jpg` / `file.pdf` by that sniffed kind, never the device's file name; nothing is written to our own
  storage. A file we turn away is the same refusal Day3ati would give: `NEWS_INVALID_INPUT` with
  `details: [{ path: 'file', code: 'news.unsupported_file' | 'news.file_too_large' }]`. `Day3atiNewsCall` takes a
  `form` (a `FormData`, sent whole and sent again after a 401: no content type of ours, so the boundary is set)
  and a `timeoutMs` (90 s for an upload). A photo is accepted as `processing` and prepared by Day3ati in the
  background (`ready` or `failed`); the screen reads the article again, so `toArticleView` now carries
  `media` (`toMediaView`: the address and thumbnail as sent, the blurhash left out). Audit, Tier 2
  (`NEWS_MEDIA_UPLOADED`, `_COVER_CHANGED`, `_DELETED`, under the article): the kind, the status, whether it
  replaced or became the cover; never the file, its name or a caption.
- **«الشكاوى», complaints on Day3ati** (MECH Sprint 4). `DAY3ATI_COMPLAINTS` (`Day3atiComplaintsClient`) and
  `DAY3ATI_NEWS` share `Day3atiVillageClient`: the user's staff token, `X-Village-Id`, the language, one retry on
  a 401, and `fileUrl`, which makes Day3ati's own relative file links absolute and drops anything else. Refusals are
  mapped by `day3ati-complaints-errors.ts` to `COMPLAINTS_*` codes, a code that belongs to one form field under
  that field (`COMPLAINT_FIELD_ERROR_CODES`). `application/features/complaints/`: `complaints-views.ts` reads
  Day3ati's answers into our views (an unreadable one is `COMPLAINTS_UNAVAILABLE`, never half), the availability,
  officers, setup (categories, statuses, teams, settings) and reports services, and `complaints-stats.plan.ts` (the
  period in municipal days). Nothing is stored here; an accepted change emits `complaints.changed` (Tier 2, ids and
  switches only). Routes under `t/:tenantSlug/complaints`: `availability`, `officers`, `categories`, `statuses`,
  `teams` and their members, `settings`, `stats`, `reports` (`counts`, one report, `nearby`, edit, `status`,
  `assignment`, `replies`, `merge`, `photos`). All `COMPLAINTS_OFFICER_ROLES` plus `ComplaintsOfficerGuard`
  (its Day3ati role manages complaints, `isComplaintsOfficer`; active; accepted by Day3ati), but `availability`.
  `GET availability` answers whether the village lists `complaints` and whether the account is an officer and
  accepted. `listComplaintOfficers` reads the accounts with `complaints.manage` among their permissions.
- **Is News on for this account?** Every News route is `NEWS_EDITOR_ROLES` (every working role since 2026-12-02)
  plus `NewsEditorGuard` (`NewsAvailabilityService.assertEditor`: the account's Day3ati role writes News,
  `isNewsEditor`, read from the row on each call; `NEWS_NOT_AN_EDITOR`, 403), but `availability`, which
  `route-inventory.spec.ts` pins. `GET t/:tenantSlug/news/availability` (`NewsAvailabilityService.forStaff`) answers
  `NOT_AN_EDITOR` first for an account that does not write News (`HANDLES_COMPLAINTS` is no longer answered), then
  the municipality's `{ enabled, reason }` from Day3ati's own village list — `NOT_CONFIGURED` (the four
  settings are not set), `NOT_LINKED` (no village), `MODULE_OFF` (`news` is not among the village's modules,
  `NEWS_MODULE_KEY`). A village without the module is read again at most once a minute per municipality, so
  switching News on in Day3ati reaches the portal within a minute; a village list that cannot be read is
  `NEWS_UNAVAILABLE`, never a guess. The frontend shows the News rows only on `enabled: true` (`newsRowsShown`, the product owner's decision of 2026-11-30): a municipality not connected, or one whose answer is unknown or `NEWS_UNAVAILABLE`, sees none.

## Error codes

Rule: a refusal is thrown with a specific code from `ERROR_CODES` in
`packages/shared-schemas/src/error-codes.ts`, and the frontend owns the words.

- Throw the coded form: `new ConflictError({ code: 'PAYMENT_EXCEEDS_BALANCE', message, params, details })`.
  `code` is from `ERROR_CODES`; `message` is English, for logs only, and MUST NOT carry a name, a phone
  number or a رقم مرجعي (those go in `params` if the screen needs them); `params` are the values the
  message fills in, raw (numbers stay numbers, the frontend formats them); `details` is data the client
  acts on.
- A new code needs `errors.<CODE>` in `apps/frontend/messages/ar.json` and `en.json`, with the same
  placeholders: `apps/frontend/lib/api-errors.test.ts` fails otherwise. A code is API: never rename or reuse
  one ([packages/shared-schemas/CLAUDE.md](../../packages/shared-schemas/CLAUDE.md)).
- The filter sends `{ code, kind, message, params?, details?, correlationId }`, typed `ApiErrorBody` (shared `error-codes.ts`). `kind` is the class
  (`NOT_FOUND`, `CONFLICT`, `VALIDATION_FAILED`, `UNAUTHORIZED`, `FORBIDDEN`, `TENANT_MISMATCH`,
  `TENANT_NOT_PROVISIONED`) and decides the status; a Nest `HttpException` is `HTTP_ERROR`, anything else a
  generic 500 `INTERNAL_ERROR` reported to Sentry.
- MUST NOT throw prose: a DomainError constructed with a string (Arabic words, or an entity name for
  `NotFoundError`). The constructors still take one, but it sends the kind as `code` and its message is
  shown as is, Arabic on `/en/`. `domain/errors/no-prose-throws.spec.ts` fails on any such site. A refusal
  worded by a helper returns a `BlockRefusal` (`{ code, params }`) and the caller throws it
  (`nonResidentUnitConflict`, `ownerLivesThereRefusal`, `payoutRefusal`; ERR-03), never a sentence.
- Existing `details.code` / `details.reason` values (`STALE`, `TENANTS_LINKED`, `PREVIEW_STALE`, …) are
  kept beside the top-level code because screens still read them; do not add new ones.

- **A preview's blocks** (ERR-04, 2026-11-25). A preview that lists why an act cannot go ahead gives each block a
  `refusal: { code, params }` (`BlockRefusal` in shared `error-codes.ts`): a landlord link's `LinkBlock`
  (`LANDLORD_LINK_*`), «دمج ملفين»'s `CitizenMergeBlock` (`MERGE_*`, one code per variant of a block's `code`), its
  undo's `CitizenUnmergeBlock` (`UNMERGE_*`), and the «حذف تصحيحي» / «دمج كدوبلكس» blockers through the shared
  `unitCorrectionBlockerRefusal` / `duplexMergeBlockerRefusal`. The act, pressed anyway, throws the same refusal with
  `refusedBy(refusal, details)` (`domain-error.ts`, a 409 whose log message names the code alone). A new block gets
  its own code; never a sentence in `params`. Each block still carries `message`, the Arabic sentence: ERR-05's frontend
  renders `refusal` (`blockText`) since 2026-11-25, so `message` goes in a later release, once no page from before
  it is live. `DUPLEX_MERGE_BLOCKED` is retired.

Today: every refusal is coded (ARCH-12 to ARCH-14, 2026-11-28: the last 178 sites, 134 new codes, the
reused ones `UNIT_NOT_FOUND`, `BUILDING_NOT_FOUND`, `OCCUPANCY_*`, `FILE_UPLOAD_FAILED`, `FILE_OPEN_FAILED`,
`ZONE_NOT_FOUND`, `INVALID_QUERY_*`, `STAFF_CURRENT_PASSWORD_INCORRECT` and `PROPERTY_TYPE_NOT_ACCEPTED`; the
ratchet became `no-prose-throws.spec.ts`). A zod issue message is still Arabic (the shared guide's **Undecided**).
Before that, the count fell from 199 to 178 (`LEGACY_PROSE_THROWS`: 178 on
2026-11-28, after GOD-13 coded the citizen controller's two `CITIZEN_NOT_FOUND` and the owner-link claim's
`LANDLORD_LINK_NOT_OPEN`; 181 on 2026-11-27, once SEC-02 and ERR-04 met: 196 on 2026-11-24, after the 2FA enrolment and removal took
`SESSION_INVALID` and `TOTP_ENROLMENT_NOT_STARTED` in place of three `NotFoundError`s; 184 on 2026-11-25, after
ERR-04 and `cases.service.ts`; 199 on 2026-11-15, after the TOTP refusals took `TOTP_CODE_INVALID` and
`TOTP_CODE_REUSED`).

## Transactions

- Multi-step writes MUST use `runInTenantTransaction(this.tenantContext, () => …)`. It re-enters the
  tenant scope with the transaction client, so every service called inside writes through the same
  transaction, and it joins an enclosing one. Defaults: `maxWait` 15 s, `timeout` 60 s
  (`TENANT_TRANSACTION_DEFAULTS`); a write that needs other bounds names them in `APP_CONFIG.transactions`.
- Reads whose figures must agree with each other (a page and its count, a statement and the sums its opening
  balance is worked back from, a day's sheet) run in `readInTenantSnapshot(this.tenantContext, () => …)`: one
  Repeatable Read, READ ONLY transaction with the same scope swap, so every read inside sees one snapshot and a
  write that reaches it is refused by Postgres. Inside an enclosing transaction it joins it unchanged. Used by
  `TreasuryService.statement`, `TreasuryMovementsService.list`, `DailyCashReportService.daily`,
  `FeesService.listAllPayments`, `CitizensService.list` and `reviewQueue` (audit ARCH-06). An array-form
  `$transaction([...])` is not a snapshot: it runs at Read Committed, where each statement takes its own.
- MUST NOT call `this.db.$transaction(...)`. Inside a `runInTenantTransaction` scope `this.db` is a
  transaction client with no `$transaction`, and a bare call never swaps the scope, so services and audit
  listeners called inside it write outside the transaction. Left as debt: `PaymentLedgerService` (audit ARCH-02,
  PR #201; `BackupService`, the other, was deleted in DEAD-10). Kept on purpose, each with its reason at the call:
  `PrismaRegistrationRepository.submit` (its race recovery reads the winning row after its own rollback, which inside
  a caller's transaction would fail) and `PrismaStaffRefreshTokenRepository.rotate` / `retry` (a refusal throws to
  undo the retry it spent; see its class comment). The bare calls in `src/scripts` (two backfills and the parcel
  import) run outside any request
  ([docs/code-quality.md](../../docs/code-quality.md#backend)).
- Side effects (cache invalidation, Tier 2 audit rows) MUST run after commit: emit after the transaction
  returns, or push onto `scope.transaction.afterCommit`. A write through the closed client fails with
  "Transaction already closed" and the row is lost. A Tier 1 audit row is the exception: it is written,
  awaited, inside the transaction ([Events and audit](#events-and-audit)).
- Row locks use `FOR UPDATE` after `setLocalLockTimeout(this.db)` (`application/common/lock-timeout.ts`,
  `APP_CONFIG.locks.rowLockTimeout`); parallel creators serialise on
  `pg_advisory_xact_lock(hashtext(key))`. Database-level rules (lock keys, constraints, `P2002`):
  [docs/database.md](../../docs/database.md#transactions-and-constraints).

## Events and audit

Every state change MUST leave an `audit_log_entries` row, in one of two tiers
([docs/security.md](../../docs/security.md#data-integrity-and-transactions)):

1. **Tier 1, inside the transaction.** A one-off charge (`FEE_INDIVIDUAL_LEVIED`), cancelling a bill
   (`FEE_BILL_CANCELLED`), a Whish success set aside (`WHISH_CHECKOUT_MISMATCHED`), a settings save
   (`SETTINGS_UPDATED`, the treasury fields with their values before and after). Payments (declarations, confirmations, refusals, counter and Whish
   settlements, and a settlement of several bills: one row per bill and one for the set), payment reversals, activating the treasury, opening a wallet, recording and cancelling an expense
   and every step of its payment order, paying an inspector's commission, recording and cancelling an
   income voucher, adding or editing an expense or income category, receiving a collector's custody,
   recording a transfer or an exchange, clearing an exchange's review and cancelling a transfer,
   counting the treasury, closing (and sweeping) and reopening a day, every step of a municipal
   request (filing it, raising its fee, its paid and reversed sync, approving, rejecting, handing over,
   cancelling, adding a paper, each staff view of a paper, a change to the request types), corrections, ownership changes (ending an ownership, making, updating
   or ending an owner link, a merge or its undo), ending a tenancy, review decisions (approving or returning
   a record, completing a quality check) and citizen status changes (archive and restore; a citizen file
   is never deleted). The row is written in the same transaction as the change; if it fails, the change
   rolls back.
   - In `runInTenantTransaction`: `AuditService.recordInTransaction(entry)`, or
     `recordChangeInTransaction({ channel, payload })` for a change that is also a `citizen.changed` /
     `building.changed` event. Emit that event after the commit with `alreadyAudited: true`.
   - A write that owns its transaction passes its client: `recordInTransaction(entry, tx)`, or
     `recordChangeInTransaction(change, tx)`. `CitizensService.update` does the second for an owner
     link its save undoes (a linked card removed, or its landlord number changed): `LANDLORD_UNLINKED`
     on the owner's file and on the tenant's, as `LandlordUnlinkService.unlink` writes them. The payment
     ledger does this, and `PaymentLedgerService.record` / `reverse` take a **required** `audit` callback,
     so no code path can move money without a row.
   - `recordInTransaction` throws when called outside a transaction.
   - Models: `PaymentLedgerService.record`, `OwnershipService.end`, `LandlordLinkService.recordAnnouncement`.
2. **Tier 2, after the commit.** Everything else (a phone number, a preference, a building edit): emit
   `<entity>.changed` with `{ tenantSlug, action, <entity>Id, actorId, actorRole, before?, after? }` and give
   `AuditService` an `@OnAppEvent` for it. `record` queues on `afterCommit` inside a transaction; a failed
   write is logged (`AUDIT WRITE FAILED`) and the change stands. A damage reading is one:
   `damage.recorded` goes to `AuditService.onDamageRecorded` (`DAMAGE_RECORDED`, filed under the
   building with the unit's id and code in `after`), because a reading can hold or resume a flat's
   fees; «فواتير تأثّرت بتصحيحات» finds the holders by that code (`bill-corrections.ts`).

A row no person caused (the recurring biller's scheduled run, a Whish settlement) MUST carry
`actorId: null` and `actorType: 'SYSTEM'`, never a placeholder: `actorId` is a uuid, and a string
there is refused, in Tier 2 silently. `POST fees/recurring/run` passes the staff member who called
it to `RecurringBillingService.runRecurringBilling(now, actor)`; the cron passes none. No screen calls that route
(the fees page's «إصدار الفواتير» was removed in `d346729`).

**Every event is declared in `application/common/events.ts`** (audit ARCH-15): its name in `EVENTS` and its
payload in `EventPayloads`. Emit with `publish(this.events, EVENTS.X, payload)`, or `publishAll` for a list of
`AppEvent`s gathered inside a transaction and emitted after it (`UnitStatusEvent`, a merge's or a parcel
correction's changes, with `markedAudited` for the ones already in the trail); listen with
`@OnAppEvent(EVENTS.X)`, which refuses to compile on a method whose parameter does not take that payload.
The two events an aggregate records (`registration.submitted`, `user.logged-in`) are named in
`domain/entities/domain-events.ts` (`DOMAIN_EVENTS`, typed on `AggregateRoot<K>`), which `EVENTS` takes in.
Emission is synchronous with no wildcards, because listeners rely on the request's tenant scope, and nothing
warns of a name nobody hears: `events.spec.ts` fails on any `.emit(` or `@OnEvent(` outside `events.ts`, on a
name with no listener and on a name nothing emits. A payload goes into audit rows: ids, never a credential.
Add each new action's label to
`auditActions` in both message files (`apps/frontend/messages/{ar,en}.json`), which
`apps/frontend/lib/audit-labels.ts` reads. An audit row names a citizen by id and MUST NOT carry a login
credential: a رقم مرجعي goes in only as `ReferenceNumber.mask(...)`
([docs/security.md](../../docs/security.md#data-integrity-and-transactions)).

Reading the log (`AuditController`, `AUDIT_READ_ROLES`): `GET audit` and `GET audit/daily` take
`?actorId=` through `auditActorFilterSchema` (shared-schemas): a person's id, or `AUDIT_SYSTEM_ACTOR`
(`SYSTEM`) for the entries no person made, whose `actorId` is NULL (a Whish callback, the scheduler's
billing). The controller maps `SYSTEM` to `AuditQuery.systemActor`, which
`PrismaAuditRepository.where()` reads as `"actorId" IS NULL`; it is how the daily report's «النظام» row
drills down to its own entries (`audit-daily.integration.spec.ts`). The actor facets list staff only.

## Recipe: add an endpoint

Model: commit `f9fd805` — `CorrectionsController`, `UnitCorrectionService`, `unit-correction.plan.ts`.
1. Schema change? Ship the migration first, in its own PR ([docs/database.md](../../docs/database.md#migrations)).
2. Contract: `packages/shared-schemas/src/<feature>.schema.ts` with the zod schema, its `z.infer` type
   and the response interfaces (copy `unitCorrectionDeleteSchema`). Export it from `src/index.ts`, then
   `pnpm --filter @mechanization/shared-schemas build`; the backend reads `dist/`
   ([packages/shared-schemas/CLAUDE.md](../../packages/shared-schemas/CLAUDE.md#add-a-schema)).
3. Pure rules with no I/O in `application/features/<area>/<feature>.plan.ts` (copy `planUnitCorrection`),
   unit-tested in `<feature>.plan.spec.ts`.
4. Service in `application/features/<area>/<feature>.service.ts`: inject `TenantContextService` and
   `EventEmitter2` (plus a port where one exists); add `private get db()` and `private get S()`; writes in
   `runInTenantTransaction`; domain errors with a case code; emit after the transaction with `publish`.
5. Audit: a new event's name in `EVENTS` and its payload in `EventPayloads` (`application/common/events.ts`),
   an `@OnAppEvent` handler in `AuditService`, and the label under `auditActions` in both message files.
6. Controller in `presentation/controllers/<feature>.controller.ts`: `@Roles` on every handler,
   `UuidPipe` ids, `ZodValidationPipe` body, `@CurrentActor()` for the actor (`@CurrentUser()` only
   for other claims), `@CurrentTenant()`, no try/catch.
7. Register the service in `ApplicationModule` `providers` and `exports`, the controller in `PresentationModule`.
8. Tests: the plan spec, plus `<feature>.integration.spec.ts` copied from `unit-correction.integration.spec.ts`.
9. Client function in `apps/frontend/lib/api-client.ts` ([apps/frontend/CLAUDE.md](../frontend/CLAUDE.md)).
10. Walk the new-endpoint checklist in [docs/security.md](../../docs/security.md), then update docs per
    [Keeping the docs true](../../CLAUDE.md#keeping-the-docs-true).

## Environment variables

Declared in `envSchema` (`presentation/config/env.schema.ts`). Names only; never open a `.env` file.

| Variable | Rule |
|---|---|
| `NODE_ENV` | Required, with no default since 2026-11-15: unset, boot fails (`development` used to be filled in and relaxed every check). MUST be `production` on every deployed process: every production check keys on it |
| `DATABASE_URL`, `DIRECT_URL`, `JWT_SECRET` | Required everywhere. `JWT_SECRET` is at least 32 characters and differs per environment |
| `AWS_REGION`, `S3_DOCUMENTS_BUCKET`, `S3_CADASTRE_BUCKET`; `OTP_ENABLED` | Required in production, the two buckets different; `OTP_ENABLED=false` is refused in production |
| `AWS_ACCESS_KEY_ID` + `AWS_SECRET_ACCESS_KEY`; `SMTP_HOST` + `MAIL_FROM` | Optional, each pair set together. Also `AWS_SESSION_TOKEN`, `SMTP_USER`, `SMTP_PASSWORD`, and `SMTP_PORT` (587 by default) |
| `PORT`, `PASSWORD_RESET_TTL`, `JWT_STAFF_TTL`, `JWT_STAFF_IDLE_TTL`, `JWT_STAFF_REMEMBER_TTL`, `JWT_CITIZEN_TTL`, `REDIS_URL`, `DASHBOARD_CACHE_TTL_SECONDS`, `TENANT_CACHE_TTL_SECONDS`, `AUDIT_CACHE_TTL_SECONDS`, `QUALITY_CACHE_TTL_SECONDS` | Optional or defaulted in the schema; a quality TTL of 0 disables that cache |
| `METRICS_TOKEN` | Optional; unset closes `/metrics`. `CRON_SECRET` went with `api/v1/internal/cron` (DEAD-09): a value left in a `.env` is stripped by `envSchema` and read by nothing |
| `DAY3ATI_API_BASE_URL`, `DAY3ATI_TOKEN_URL`, `DAY3ATI_CLIENT_ID`, `DAY3ATI_CLIENT_SECRET` | The Day3ati partner API (News). All four or none: none means the integration is off and boot is unaffected, in production too; some means boot fails naming every missing one. Server-side only; the secret is never sent to the frontend or logged. Production values are swapped in by setting them |
| `SCHEDULER_ENABLED` | Unset means the process schedules (it no longer reads `VERCEL`, DEAD-09); set false on all processes but one |
| `CORS_ORIGINS` | The portal's origins, comma-separated; defaults to `http://localhost:3000`. In production each must be an https origin (scheme, host, port), the default refused (S18) |
| `WHISH_API_URL`, `WHISH_API_KEY`, `WHISH_WEBHOOK_SECRET` | Optional; declared (S18) so a deployed `.env` value reaches the gateway. No pair rule until `postCheckout` is written, and setting them does not open online payment (`WHISH_PROVIDER_WIRED`) |
| `PUBLIC_API_URL`, `PUBLIC_PORTAL_URL` | The URLs the Whish checkout hands out (`FeesController.whishCheckout`, never from the request). Defaulted in `envSchema`: the portal to `http://localhost:3000`, the API to this process's `PORT` under `APP_CONFIG.apiPrefix`; read with `getOrThrow` |
| `TZ`, `NODE_APP_INSTANCE`, `SENTRY_DSN`, `SENTRY_ENVIRONMENT` | Optional. `NODE_APP_INSTANCE` is pm2's, never set by hand (`main.ts` warns on any instance but 0) |
| `SMS_PROVIDER_API_KEY`, `SMS_PROVIDER_FALLBACK_API_KEY` | Inert: no SMS provider is implemented (the `SUPABASE_*` three went with their adapters in DEAD-08; a value left in a `.env` is stripped and read by nothing). Until `SmsProviderService.deliver()` is written and `providerWired` set, `citizen/otp/*` answers `CITIZEN_OTP_UNAVAILABLE` whatever the keys say (`SmsSender.isLive`) |

Read but not declared: `VERCEL_GIT_COMMIT_SHA` (Sentry's release; never set on the box, docs/code-quality.md), `MIGRATION_LOCK_TIMEOUT`,
`MIGRATION_STATEMENT_TIMEOUT`, `SEED_CITIZENS`, `TEST_DATABASE_URL`.

## Commands

| Purpose | Command |
|---|---|
| Run against the local DB (target guard first) | `pnpm --filter @mechanization/backend dev`, or root `pnpm dev` for both apps |
| Build; lint | `pnpm --filter @mechanization/backend build`; `pnpm --filter @mechanization/backend lint` |
| Unused files, exports and dependencies, every workspace (knip; root `knip.jsonc`, new findings fail) | root `pnpm lint:unused` |
| Unit tests; one pattern | `pnpm --filter @mechanization/backend test`, `… test -- <pattern>` |
| Typecheck (no backend script); Prisma clients; local seed | root `pnpm typecheck`; `pnpm db:generate`; `pnpm db:seed`, `pnpm db:seed:census` |
| Provision a municipality's existing staff on Day3ati (dry run unless `--apply`) | `pnpm --filter @mechanization/backend day3ati:backfill-staff --slug <slug>` |

MUST NOT run `prisma:deploy:registry` or `tenant:migrate-all` directly; use `pnpm db:deploy:<target>`
([docs/database.md](../../docs/database.md#name-the-target)). There is no HTTP suite (`test:e2e` pointed at a missing directory and
went in DEAD-03). `reset-2fa.ts` and `backups/dump-tenant.js` were deleted (DEAD-11, decision U-13 of
2026-11-29): one account's lost authenticator is reissued with `pnpm staff:create --slug <slug> --email <email>
--reset-totp` (one account, one municipality), and a copy of the data is the pipeline's encrypted backup, never a
JSON file on a laptop.

## Tests

- Jest with ts-jest (`jest.config.js`: `rootDir` `src`, `*.spec.ts` beside the source): 160 spec files, 49 of them `*.integration.spec.ts` (counted on disk 2026-10-15, PR #122 rebased onto `develop@3211140`).
- Integration specs run only when `TEST_DATABASE_URL` is set (`describeIfDb`) and skip silently otherwise.
  They `DROP SCHEMA … CASCADE` and rebuild fixed `tenant_*_spec` schemas on whatever database it names,
  and nothing checks the target. Point it ONLY at a throwaway Postgres 17 container (migration `0044`
  needs 17), NEVER at `municipality_db_local`, staging or production. CI uses `postgres:17-alpine` (`ci.yml` job `verify`).
- A spec over a service that opens `runInTenantTransaction` needs a real `TenantContextService`: the
  helper re-enters the scope with the transaction client, which an object literal standing in for the
  context cannot do (`context.require is not a function`). Call it through `inTenantScope(service,
  context, scope)` (`infrastructure/context/in-tenant-scope.testing.ts`), which runs every method inside
  the scope, as `TenantMiddleware` runs a request; the fee suites do since audit ARCH-01, and the
  `BuildingsService` ones since ARCH-03. A spec builds the five fee services with `feeServices(...)`
  (`fees/fee-services.testing.ts`), from the six arguments `FeesService` took before GOD-01 to GOD-04, and
  `feeServicesInTenantScope` wraps all five.
- Locally: the throwaway-container commands and which suites to run are in
  [docs/database.md](../../docs/database.md#test-a-migration-on-a-throwaway-postgres-17).
- Convention specs: `raw-sql-is-schema-qualified.spec.ts`, `migration-guards-are-schema-scoped.spec.ts`,
  `domain-enum-drift.spec.ts` (the domain's enums, `StaffRole` among them, against the shared ones),
  `tenant-isolation.spec.ts`, `env.schema.spec.ts`, `events.spec.ts` (every emit and listener through `application/common/events.ts`,
  every event heard and emitted), `tenant-schema-drift.integration.spec.ts` (the tenant `schema.prisma` against
  what the migrations build, through `prisma migrate diff`: nothing new, and `KNOWN_DRIFT` only shrinking;
  ARCH-24, ARCH-28), `route-inventory.spec.ts` (`@Public` / `@Roles` / `@SelfService` over
  every controller, the «مشاهد فقط» boundary, every body through a `ZodValidationPipe`, every `propertyNumber` path param
  through one, and a throttle decision on every `@Public()` route), `metrics.spec.ts` (also `trust proxy` over HTTP: two
  forwarded addresses counted apart, only loopback believed), `citizen-routes-order.spec.ts`
  (controllers sharing a path registered so no `:param` route answers a later literal one), and `cross-tenant-routes.spec.ts` (another
  municipality's token, staff and citizen, refused 403 `TENANT_MISMATCH` on every mounted non-public
  route). The last two share `presentation/controllers/route-discovery.ts` (`discoverRoutes`), which
  reads the routes off the controllers on disk. Two specs boot an app: `metrics.spec.ts` (a stand-in
  `AppModule`) and `cross-tenant-routes.spec.ts` (the real `AppModule`, with no database: the tenant
  registry, both Prisma clients, revocation and presence stubbed). Missing: HTTP-level tests of what a
  handler does. A rule of `@mechanization/shared-schemas` is tested there (`pnpm --filter
  @mechanization/shared-schemas test`, ARCH-22); 19 older specs of shared code still sit here (ARCH-29).

## Municipal requests (0092)

`application/features/citizen-requests/citizen-requests.service.ts`; design: [docs/municipal-requests-plan.md](../../docs/municipal-requests-plan.md), decisions: [docs/open-decisions.md §20](../../docs/open-decisions.md#20-municipal-requests-and-certificates-decided-2026-10-12-and-2026-10-13).

- **One `submit` for both ways in.** The portal (`POST requests/mine`, the citizen from the token) and the
  counter (`POST requests`, `REQUEST_HANDLE_ROLES`, the clerk recorded as `createdById`) take the same
  checks, the advisory lock and `clientRequestId` replay of the treasury forms — bound to every field the
  paper reads (citizen, type, capacity, card, unit, purpose, channel), so an edit after a lost answer is
  `REQUEST_KEY_REUSED`, never answered as the first — and a «REQ-» number
  (`DOCUMENT_PREFIX.REQUEST`). A type is filed only once the manager has switched it on in
  `request_type_settings`; a card must be the citizen's and current.
- **The fee's bill is raised when the citizen goes to pay** (`raiseBill`), through
  `fees/one-off-bill.ts` (`raiseOneOffBill(tx, schema, …)`, the body of `FeesService.chargeIndividual`,
  callable inside a transaction), which stamps who raised it (`issuedById`: the clerk at the counter,
  nobody for a citizen's own press). A request abandoned before payment leaves no open debt; a request
  is cancelled by the citizen or a clerk only while it has no bill, and by the manager's «إلغاء الفاتورة»
  once it has one: `BillLifecycleService.cancelBill` cancels the request waiting on the bill in its own
  transaction (`cancelRequestOfCancelledBill`, decision of 2026-10-13), which `0094`'s guard allows only
  once the bill is CANCELLED.
- **A card or a flat a request names is never deleted.** `0092`'s keys onto `property_entries` and
  `building_units` are RESTRICT. The citizen-file save refuses before writing to delete one
  (`PROPERTY_NAMED_BY_REQUEST`, pointing to «إنهاء الملكية» / «إنهاء الإيجار»), and a landlord-link undo
  keeps it and reports it (`HAS_REQUESTS`). Any new path that deletes either table must do the same
  (docs/gotchas.md, "A new RESTRICT key turns an existing delete into a 500").
- **Online payment is paused** (the product owner, 2026-10-13, [open-decisions §21](../../docs/open-decisions.md#21-online-payment-citizen-sign-in-and-notifications-decided-2026-10-13)).
  While the Whish gateway is not live (`WhishGateway.isLive`: `WHISH_PROVIDER_WIRED`, false until
  `postCheckout` is written, and both credentials — so a value set early no longer lifts the refusal into
  500s, S18), `WhishCheckoutService.startWhishCheckout` and a citizen's own `raiseBill` refuse with
  `ONLINE_PAYMENT_UNAVAILABLE` before anything is read or written; the counter raises the fee. The
  sandbox the gateway runs without credentials is unreachable from the checkout: it moved a bill to
  PENDING_REVIEW under a `WSH-` reference of our own, with no money taken.
- **Paid is the bill's word.** `@OnAppEvent(EVENTS.PAYMENT_REVIEWED)` and `@OnAppEvent(EVENTS.PAYMENT_REVERSED)`
  (resolving the bill through `payment_transactions`, whose event carries no `paymentId`) call
  `reconcile`, which moves AWAITING_PAYMENT ↔ IN_REVIEW only on a PAID bill and writes a SYSTEM audit
  row. The event emitter swallows a listener's failure, so the queue, a request and «طلباتي» reconcile
  again on every read (one indexed query when nothing moved). The same pass moves an unbilled request
  still waiting for its fee to IN_REVIEW once the manager has made its type free (`REQUEST_FEE_WAIVED`,
  no `paidAt`): the fee is the one in force when the bill is raised (D1), and otherwise it could be
  neither billed nor approved.
- **A براءة ذمة is judged on approval** with `ParcelDuesService.dues`: refused while the parcel owes
  (`REQUEST_CLEARANCE_DUES_OUTSTANDING`), and the check kept on the request (`clearanceSnapshot`).
- **Papers**: `FileInterceptor` caps the size (`REQUEST_ATTACHMENT_MAX_BYTES`, one file), the bytes are
  typed by `application/common/file-sniff.ts` (JPEG, PNG, WebP, PDF; never the declared type), the object
  is written before the row and removed if the row cannot be recorded. Staff open one through a
  five-minute signed URL with an audit row; the portal never gets one.
- **A citizen merge** moves the absorbed person's requests to the kept file (`requests` in the footprint,
  put back by the undo), except an open one that would break the one-open index.

## Request forms (0120, 0121)

`application/features/request-forms/`; design: [docs/request-forms-plan.md](../../docs/request-forms-plan.md), decisions: [docs/open-decisions.md §29](../../docs/open-decisions.md).

- **`RequestFormsController`** (`t/:tenantSlug/request-forms`): `GET`, `GET :id` on `REQUEST_READ_ROLES`; `POST`, `PUT :id`, `POST :id/draft`, `PUT :id/draft`, `POST :id/publish`, `/enable`, `/disable`, `/archive` and `DELETE :id` on `REQUEST_SETTINGS_ROLES` (the manager alone, F5), every one pinned by method, path and roles in `route-inventory.spec.ts`. A citizen never reaches it.
- **`RequestFormsService`**: one transaction a write, the form's row locked `FOR UPDATE` first, a Tier 1 audit row inside it (`REQUEST_FORM_CREATED`, `_UPDATED`, `_DRAFT_STARTED`, `_DRAFT_SAVED`, `_PUBLISHED`, `_ENABLED`, `_DISABLED`, `_ARCHIVED`, `_DELETED`, filed under `RequestForm`; ids, counts and settings, never a question's words). A form is created switched off with an empty draft; `startDraft` copies the published questions into a new draft numbered after the last version; `saveDraft` replaces the questions whole and compares `expectedRevision` (`REQUEST_FORM_EDIT_CONFLICT`, also when the draft was published meanwhile); `publish` freezes the draft and makes it `currentVersionId`, refusing what `formPublishIssues` finds (`REQUEST_FORM_NOT_PUBLISHABLE`, `details.issues`); an archived form is never edited, switched on or given a draft (`REQUEST_FORM_NOT_OFFERED`); `DELETE` only a form nobody filed on and no built-in one (`REQUEST_FORM_HAS_REQUESTS`, `REQUEST_FORM_SYSTEM`, F7). The database's guards (0121) hold the same rules underneath.
- **A request on a form** (`RequestAnswersService`, `request-answers.plan.ts`; `CitizenRequestsService` only delegates). `POST requests/mine` and `POST requests` take `onlineRequestBodySchema` / `counterRequestBodySchema`: a body with a `formId` is a request on a form (`formVersionId` from the screen, `answers`, and `applicantCapacity`, card, unit and purpose only where the form asks, F6: what it does not ask is dropped, so a retry compares equal), any other the request of 0092, untouched. `submitInTransaction` keeps the retry key's lock, the replay, the one-open check and the «REQ-» number; for a form it calls `resolveSubmission` (the form is on, not archived and published, the screen's version is the current one — `REQUEST_FORM_VERSION_STALE` —, the citizen's file fills every linked question or the request is refused with `REQUEST_FORM_LINKED_FIELD_EMPTY` and `details.fieldKeys`, F4, and the shared `parseAnswers` passes every typed answer — `REQUEST_ANSWERS_INVALID`, `details.issues` of field keys and codes, never a value) and, after the request row, `writeAnswers`. A request on a form stores `requestType` = the form's built-in type or `OTHER`, with `formId` and `formVersionId`; the one-open key is `(citizen, formId, card)` beside 0092's `(citizen, type, card)` with `formId` null. The retry compares the form, version, own fields and every *typed* answer (`sameTypedAnswers`; the file's snapshot is not compared). The fee is the form's current `feeAmount` (D1, F2), read by `currentFee(row)` / `feeTable()`, `reconcile` joining `request_forms` as it joins `request_type_settings`. `addAttachment` takes `fieldKey`: the question gives the paper its kind, its file kinds (`accept`) and its count (`maxFiles`), and a key that is no file question of the request's version is `REQUEST_ANSWERS_INVALID`; the interceptor takes three text fields and four parts. `assertPapers` (every file question holds a paper, `REQUEST_FORM_FILE_REQUIRED`) runs in `raiseBill`, after the identity-copy rule (F12, unchanged), and in `approve`, because a free form has no bill. The views carry `form`, `answers` and `missingPapers`; the citizen's `answers` have document numbers masked to their last three characters (`answerValueForCitizen`, F8) and never a paper. «دمج ملفين» keys an open form request by form (`movableRequests`); a bill's `request` carries the form's name. Suites: `request-answers.plan.spec.ts`, `citizen-request-forms.integration.spec.ts`.
- **The dues check is a setting of a form** (F13, `0122_request_form_dues_check`: `request_forms.requiresNoDues`, CHECK `request_forms_dues_needs_property`: it needs `propertyMode` REQUIRED; `createRequestFormSchema` and `updateRequestFormSchema` refuse the other combinations first). `CitizenRequestsService.approve` runs the براءة ذمة check (`ParcelDuesService.dues` on the request's رقم العقار, `REQUEST_CLEARANCE_DUES_OUTSTANDING`, the result kept as `clearanceSnapshot`) for the built-in `CLEARANCE` type and for a request whose form sets it, read at approval time (a form's settings are not versioned, F2).
- **`request-form.plan.ts`** is the pure part: `fieldRow` / `fieldView` (a stored question read back through the same schema that wrote it, null when it no longer passes), `deleteRefusal`, `enableRefusal`, `firstDuplicateKey`. Specs: `request-form.plan.spec.ts`, `request-forms.integration.spec.ts` (needs `TEST_DATABASE_URL`). Submitting a request on a form (Story 6) is still to come: `CitizenRequestsService` will only delegate.

## Current state and known issues

- Security gaps, with severity and fix: [docs/security.md](../../docs/security.md#known-gaps).
- Backend debt (god files, bare `$transaction`, repeated role lists, the two retired settings columns): [docs/code-quality.md](../../docs/code-quality.md#debt).
- Traps (middleware wildcard, nested transactions, two Prisma clients, scheduler ownership): [docs/gotchas.md](../../docs/gotchas.md).
