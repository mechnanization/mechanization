# apps/frontend: agent guide

Last verified against the code: `feat/platform-console-shell` (on `feat/platform-operator-auth`): the System Admin console's frame (D3-198) — `app/platform/[locale]/` (the sign-in and a gated route group), `components/platform/` (`LoginForm`, `ConsoleShell`), `lib/platform-paths.ts`, `lib/platform-session.ts` (the access token in memory only), `lib/platform-api-client.ts` (its own client; it never calls a municipality's), `lib/use-platform-session.ts`, the console branch of `middleware.ts`, the `platform.*` messages, 7,001 leaf keys each, 2026-12-05; rendered in headless Edge at 360 and 1440, Arabic and English, light and dark (no horizontal overflow, nothing in either storage or `document.cookie`) against a stubbed `/platform/auth/refresh` — **not done: a real operator signing in against the API** (no operator or backend on that machine), and a keyboard and screen-reader pass. `feat/day3ati-staff-roles` (on `chore/migration-0124`, `develop@c453c379`): «حساب على دعيتي» in the staff form (`Day3atiRoleField`, `useDay3atiRoles`, `lib/day3ati-roles.ts`), `Day3atiStaffStatus` in place of the complaints switch's, the News row for every working role whose Day3ati role writes News, `staff.day3ati` in place of `staff.complaints`, 2026-12-02; `refactor/cleanup-page-16-requests` (on `refactor/cleanup-page-16-my-file`, cleanup sprint PAGE-16, part 3, the last): the «طلب جديد» wizard (`my-file/requests/new/page.tsx`, 837 → 541 lines, after the request forms' rework) split by step into `components/citizen/request-wizard/` (`type-step.tsx`, `property-step.tsx`, `papers-step.tsx`, `review-step.tsx`, moved unchanged; the answers step stays inline), the three direction icons (the wizard's «السابق»/«التالي», the filed request's own page's «ملفّي» link, «طلباتي»'s row chevron) off a `locale === 'en' ? ArrowLeft : ArrowRight` (or `ChevronLeft`/`ChevronRight`) ternary onto the rest of the app's one icon with `rtl:rotate-180`, the filed request's own page on `readView`/`RefreshFailedAlert` (a failed re-read after a stalled «ادفع الآن» or an added paper no longer hid the request behind `ErrorState` alone, PAGE-16), the front door's «عرض ملفّي» behind an in-flight ref (a double press opened the file once) with its one inline refusal moved to `citizen.openFailed`, and the citizen layout (`(citizen)/layout.tsx`, a server component) read through `getTranslations` in place of two `locale === 'en' ? '…' : '…'` ternaries — its subtitle the already-written, unread `citizen.serviceTitle`, its support line the new `citizen.supportContact` (the municipality-name ternary kept: it picks between two already-localized data fields, not two hardcoded strings), under a net written first (`lib/page-16-requests.test.ts`, `lib/__fixtures__/page-16-requests.json`; the layout's own words are read by `lib/messages-parity.test.ts` and `pnpm typecheck`/`build:check`, since `next-intl/server`'s `getTranslations` cannot run under this suite's plain `vitest`), 6,454 leaf keys each, 2026-12-01; `refactor/cleanup-page-16-my-file` (on `refactor/cleanup-page-16-payments`, cleanup sprint PAGE-16, part 2): «ملفّي» — `my-file/page.tsx` (1,202 → 347) with its profile card, bill list and property rows in `components/citizen/my-file/` (moved unchanged, then worded), its words in `myFile.page`, `.profile`, `.property` and `.bills` (54 inline pairs; «1 claim» in English, a flat's shared rights joined with `common.listSeparator`), the session through `useCitizenSession`, a failed first read said as one with a retry and «خروج» (it drew a file with «0 owed» and «ملفّك مسدَّد بالكامل»), and «خروج» behind an in-flight ref, under a net written first (`lib/page-16-my-file.test.ts`, `lib/__fixtures__/page-16-my-file.json`), 5,049 leaf keys each, 2026-12-01; `refactor/cleanup-page-16-payments` (on `develop@a0bfcec9`, cleanup sprint PAGE-16, part 1): «مدفوعاتي», its sign-in and the pay dialog — their words in `citizenPayments.page`, `citizenPayments.login` and `payDialog` (about 45 inline pairs; the dialog's Whish steps numbered «1. 2. 3.» in both languages, TYP-4), the session through `useCitizenSession` with «مدفوعاتي»'s own sign-in as `signIn` (it now also gives the `name`), a failed first read said as one with a retry (it read «no fees» and «0 owed» under the error), a failed re-read keeping the bills (`readView`, `RefreshFailedAlert`), the kit's `LoadingState` / `EmptyState` / `ErrorState`, and «خروج» and «دخول» behind in-flight refs, under a net written first (`lib/page-16-payments.test.ts`, every word in both languages, `lib/__fixtures__/page-16-payments.json`), 4,998 leaf keys each, 2026-12-01; `refactor/cleanup-page-08-links-requests` (on `refactor/cleanup-page-08-properties-payment`, cleanup sprint PAGE-08, part 4, the last): «روابط المالكين» and «فحص الرابط» with the decision card they draw — `landlord-proposal-card.tsx` (1,089 → 482) with `landlord-candidates.tsx`, `landlord-consequences.tsx` (`Consequences`, `BlockNotice`) and `landlord-resolutions.tsx` (`useLandlordResolutions`, `LandlordProposalResolved`, `PRESSABLE`) beside it, imported from there by both pages and `landlord-link-prompt.tsx`, their `locale` props gone where the translator replaced them; the words of both pages, the card and `lib/landlord-status.ts` (its own translator over `landlordLink`, and `LandlordLinkT` for the plain helpers) in `landlordLink.queue`, `.claim`, `.card` and `.status` (142 keys), a blocked person's reason drawn through `blockText` (it was `blocked.message`, the server's Arabic), «unit(s)» and «owner(s)» as plurals, the queue's «تحديث» gone; a failed re-read keeping what is on screen (`readView`, `RefreshFailedAlert`) on both owner-link pages, the requests queue, the forms list, a form's page, «طلب جديد» (which kept no form) and «ملفات ناقصة»; «طلب جديد» first in the requests queue's header; under nets written first (`lib/page-08-owner-links.test.ts`, `lib/page-08-requests.test.ts`, `lib/page-08-review-queue.test.ts`, fixtures in `lib/__fixtures__/`), and ERR-05's check reading the moved files and `blocked.message`, 6,837 leaf keys each, 2026-12-02; `refactor/cleanup-page-08-properties-payment` (on `refactor/cleanup-page-08-citizen-file`, cleanup sprint PAGE-08, part 3): «عقارات المواطن» — `citizens/[citizenId]/properties/page.tsx` (1,066 → 250) with `PropertyBlock`, the unit rows and their shared words (`property-text.ts`, whose helpers take the page's translator) in `components/admin/citizen-properties/`, its words in `citizenProperties.*` (88 keys), a failed re-read keeping the cards (`readView`, `RefreshFailedAlert`; it replaced them with an error state), shared rights joined with `common.listSeparator` and «basements» a plural in English; the cash page — `citizens/[citizenId]/payments/[paymentId]/page.tsx` (1,209 → 506) over three hooks in `components/admin/cash-payment/` (`useSharedBillPayer`, `useCashTender` with the figures and the one problem that holds the press, `useCashSubmit` with the held key `settle:<paymentId>`, the in-flight ref and the refusals, moved unchanged) and its form card, summary card, cancel dialog and `cashBillNotice`, its words in `counterPayment.cash.*` (64 keys; «Both» reads «LBP + $» and «In USD» «In $», aligned with the Arabic, since a message has one set of placeholders), and the municipality's name read under `['tenant-config', tenant]` (it was an effect); under nets written first (`lib/page-08-properties.test.ts`, `lib/page-08-cash.test.ts`, which drives the press; fixtures in `lib/__fixtures__/`), `lib/ui-polish.test.ts` and `lib/ux-12-13-16.test.ts` reading the cards where the code moved, 6,696 leaf keys each, 2026-12-02; `refactor/cleanup-page-08-citizen-file` (on `refactor/cleanup-page-08-citizens`, cleanup sprint PAGE-08, part 2): the citizen file — `citizens/[citizenId]/page.tsx` (1,797 → 544) with its facts, cards and phone links in `components/admin/citizen-file/facts.tsx`, the identity, contact and registration facts in `citizen-facts.tsx`, and `FeesPanel`, `LandlordOfSection`, `RegistrationCards` and `FileHeaderActions` in files of their own beside `bills-panel.tsx` (moved unchanged, then worded), its words in `citizenFile.*` (97 keys; «1 payment awaiting» and «unverified fields» in English), the file read through `useStaffQuery` under `['citizen-profile', tenant, citizenId]` (the key the cash page, «العقارات» and the bulk settlement invalidate; it was an effect, so their writes were not on the file on return) with the tenant config and the settings under their shared keys, a failed re-read keeping the file (`readView`, `RefreshFailedAlert`), a failed first read an `ErrorState` with a retry and the header's way back to the register (it was an alert and a link to the dashboard), a missing file said in the server's `CITIZEN_NOT_FOUND` words; `complete-record-dialog.tsx` left for GOD-36; under a net written first (`lib/page-08-citizen-file.test.ts`, its fixture in `lib/__fixtures__/`), 6,544 leaf keys each, 2026-12-02; `refactor/cleanup-page-08-citizens` (on `develop@59ecf1cb`, cleanup sprint PAGE-08, part 1): «المواطنون» — `citizens/page.tsx` (907 → 457) with its columns in `components/admin/citizens/register-columns.tsx` (moved unchanged, then worded), its words in `citizens.register.*` (52 inline pairs; «1 property» and «1 overdue bill» in English), the municipality's name for the WhatsApp message read under `['tenant-config', tenant]` instead of an effect, «إعادة من الأرشيف» behind an in-flight ref, «تسجيل مواطن جديد» first in the header, and a failed first read drawn as «—» in the strip (it drew «0 ل.ل» owed and «0» families under the table's error); «فحص الملف» (`citizens/review/[citizenId]/page.tsx`, 773 → 382) with its property card and `SolvedBadge` in `components/admin/citizens/review-property-card.tsx`, its words in `reviewFile.*` (about 35 pairs), the «تُركت فارغة» list joined with `common.listSeparator`; under nets written first (`lib/page-08-register.test.ts`, `lib/page-08-review.test.ts`, text fixtures in `lib/__fixtures__/`), 6,447 leaf keys each, 2026-12-02; `feat/complaints-integration` (on `develop@a0bfcec9`): «الشكاوى» (the queue, a report, setup and statistics pages, `lib/complaints.ts`, `lib/api/upload.ts`, the nav row, the staff switch), the key and test counts, 2026-12-01; `chore/merge-train-2026-12-01` (on `develop@a0bfcec9`: the cleanup sprint's page passes #270–#285, #286, and the request forms #194 on `0120`–`0122`): `useGoBack` deleted from `components/ui/back-link.tsx` (its last caller went in PAGE-07) and `TrendChip`, `inputId`, `IDENTITY_PAPER` and six of `lib/request-forms-api.ts`'s re-exported types no longer exported, for `pnpm lint:unused`; `lib/page-10.test.ts` mounts the case editor under a `ToastProvider` (#273 made it toast a replay); the key count (5,895, the files merged as JSON, `errors.STAFF_NOT_FOUND` once) and the test count (152 files, 2,563 cases), 2026-12-01; `feat/request-forms-no-builtins` (on `feat/request-forms-fill`): the built-in request types removed (F1, decided 2026-11-22) — `requests/types` and the type lists in the portal wizard and at the counter removed, every request is titled by its form (`lib/request-title.ts`), the queue filters by form (`?form=`), the dues note reads `requiresNoDues`, the `requests.types` messages removed; `feat/request-forms-no-builtins` (on `feat/request-forms-fill`): «يفحص مستحقات العقار» in a form's settings (`requiresNoDues`, off and disabled unless the property is required), 2026-11-22; `feat/request-forms-fill` (on `feat/request-forms-builder`): the screens that fill a request form — the one renderer (`components/request-forms/form-renderer.tsx`: `AnswerFields`, `PaperFields`, `formName`, `wording`), the portal's wizard choosing a built-in type or a form with the steps the form needs, the counter's form with the chosen citizen's prefill, the staff panel's answers, form name and missing papers, the citizen's own request page (answers masked, a paper for a question), the approval statement started from the form's draft, `lib/request-form-fill.ts` (tested), `lib/request-form-display.ts`, the `requestForms.fill` messages, 4,429 leaf keys each, 2026-11-22; `feat/request-forms-builder` (on `feat/request-forms-submit`): «نماذج الإفادات» — the manager's builder (`requests/forms`, `requests/forms/[formId]`, `components/admin/request-forms/`: `FormSettings`, `FormBuilder`, `FieldEditor`, `NewFormDialog`), `lib/request-forms-api.ts` (the staff calls and the three reads the portal and the counter use), `lib/request-form-draft.ts` (the builder's state as plain data, tested in `request-form-draft.test.ts`), the link on the requests page, the `requests.forms` messages and `requests.queue.forms`, 4,374 leaf keys each, 2026-11-22; `refactor/cleanup-page-09-rest` (cleanup sprint PAGE-09, part 4): the building editor's words — `building-editor.tsx` (793 → 767), its sections and hooks in `components/admin/building-editor/`, «مراجعة التعديلات» (`building-review-dialog.tsx`) and «تصحيح رقم العقار» (`parcel-correction-dialog.tsx`, its `locale` prop gone) — in `buildingEditor.*` (about 170 inline pairs, 193 keys; the `en` prop gone from every section but `EditorNotices`, which hands it to `floorLabel`), `STEPS` keyed (`buildingEditor.steps`), `gridFromUnits` and `undeletableReason` taking a translator (`GridWords`) for `buildingEditor.grid`, lists joined with `common.listSeparator` (the review's partition numbers and the correction's names were «،» on `/en/`), and the distance badge's metres on `FORMAT_LOCALE`, under a net written first (`lib/page-09-editor-dialogs.test.ts`, the two dialogs' every word in both languages, `lib/__fixtures__/page-09-editor-dialogs.json`) and GOD-21's, 5,312 leaf keys each, 2026-12-01; `refactor/cleanup-page-09-rest` (on `refactor/cleanup-page-09-buildings`, cleanup sprint PAGE-09, part 3): «أنواع المباني» and its «أنواع الوحدات» tab keep their rows on a failed re-read and say so (`readView`, `RefreshFailedAlert`; the table swapped them for an error state), and `BuildingCensusSummary`'s words in `buildingSummary` (20 inline pairs, lists joined with `common.listSeparator`), under nets written first (`lib/page-09-census-summary.test.ts`, `lib/page-09-types.test.ts`), 5,119 leaf keys each, 2026-12-01; `refactor/cleanup-page-09-buildings` (cleanup sprint PAGE-09, part 2): «القطاعات» — the page's, `zone-modal.tsx`'s and `zone-editor-map.tsx`'s words in `zones.page`, `zones.modal` and `zones.map` (the drawing hint, the notices and the read failures were Arabic on `/en/`), the list and the per-sector colour reads on `useStaffQuery` under `['zones', tenant]` (they were effects), a failed first read said as one rather than as «no sectors yet», a failed re-read keeping the list, and «إنشاء القطاع» behind an in-flight ref, under a net written first (`lib/page-09-zones.test.ts`), 5,099 leaf keys each, 2026-12-01; `refactor/cleanup-page-09-buildings` (on `develop@a0bfcec9`, cleanup sprint PAGE-09, part 1): «سجل المباني» — `buildings/page.tsx` (1,103 → 594) with its columns, filter bar and CSV export in `components/admin/buildings/` (`use-building-columns.tsx`, `building-filter-bar.tsx`, `use-census-export.ts`, one export per press), its words in `buildingsLedger` (57 inline pairs), and a failed re-read keeping the rows and figures (`readView`, `RefreshFailedAlert`), under a net written first (`lib/page-09-buildings.test.ts`), 5,041 leaf keys each, 2026-12-01; `refactor/cleanup-page-11-rest` (on `refactor/cleanup-page-11-settle`, cleanup sprint PAGE-11, part 4, the last): «فواتير تأثّرت بتصحيحات» and its cards (`components/admin/correction-bills.tsx`) in `fees.corrections` (about 45 inline pairs), the page with no «تحديث» over its read and its cards kept on a failed re-read (`readView`); «إشعارات الرسوم» and «قائمة الإعفاء من الرسوم» keeping their rows on a failed re-read; `tiered-matrix-editor.tsx` (713 → 452) with its cells, field ids and unit-type menu in `tiered-matrix-cells.tsx` and its coverage bars in `tiered-matrix-coverage.tsx`, moved verbatim under a markup fingerprint taken first (`lib/tiered-matrix-editor-render.test.ts`, `UPDATE_TIERED_MATRIX_RENDER`), with nets for the rest (`lib/page-11-corrections.test.ts`, `lib/page-11-lists.test.ts`), 5,032 leaf keys each, 2026-12-01; `refactor/cleanup-page-11-settle` (on `refactor/cleanup-page-11-payments`, cleanup sprint PAGE-11, part 3): «تسجيل دفعة» — `fees/payments/[paymentId]/settle/page.tsx` (850 → 534) reads through `useSettleReads` (`components/admin/fees/settle/use-settle-reads.ts`: the bill under `['fees-payments', tenant, 'bill', <id>]`, a 404 answered as `null`, the staff list, the tenant config and the settings under the keys other screens share; it was one `load()` in an effect), the form seeded from the bill once, `rereadBill` and `billStale` unchanged and writing into the cache, a failed background re-read said over the form, the form and summary in `settle-fields.tsx` and `settle-summary.tsx`, and a payment, or a refusal that spends the key, marking the register, its figures and «سجل العمليات» stale (`refetchType: 'inactive'`); the key `settle:<paymentId>`, the in-flight ref and the success state unchanged, and driven by a net written first (`lib/page-11-settle.test.ts`), 2026-12-01; `refactor/cleanup-page-11-payments` (on `refactor/cleanup-page-11-fees`, cleanup sprint PAGE-11, part 2): «سجل العمليات» — `payments/page.tsx` (734 → 450) with its columns in `components/admin/payments/use-transaction-columns.tsx`, a failed re-read keeping its rows and figures (`readView`, `RefreshFailedAlert`), its reprinted وصل in the page's language and with the council's decision (`PaymentReceipt` was given neither `locale` nor `councilDecisionRef`, so it printed Arabic on `/en/`), and a bill missing from the citizen's file said (`billReceipts.recordNotFound`) instead of nothing, under a net written first (`lib/page-11-payments.test.ts`), 2026-12-01; `refactor/cleanup-page-11-fees` (on `develop@a0bfcec9`, cleanup sprint PAGE-11, part 1): «الرسوم والجباية» — `fees/page.tsx` (941 → 573) with its columns and select-all box in `components/admin/fees/use-fee-register-columns.tsx` and «تكليف مباشر» in `use-direct-charge.ts` (its in-flight ref and `charge:new` key unchanged), its words in `fees.register` (the three read failures were Arabic on `/en/`), and a failed re-read of the register keeping its rows (`readView`, `RefreshFailedAlert`), under a net written first (`lib/page-11-fees.test.ts`), 4,983 leaf keys each, 2026-12-01; `refactor/cleanup-page-15-settings` (on `refactor/cleanup-page-15-account`, cleanup sprint PAGE-15, part 3, the last): «إعدادات البلدية» — the profile and finance sections read the settings through `useMunicipalitySettings` (`components/admin/settings/use-municipality-settings.tsx`; they were effects), finance under the key every screen shares, `['municipality-settings', tenant]`, the profile with the crest under `[…, 'logo']`, each seeded once so a re-read never overwrites what is being typed, a failed first read an `ErrorState` with a retry instead of an empty form, a failed re-read a `RefreshFailedAlert` over the form, and a save written into the cache with every other copy marked stale; `finance-section.tsx` (659 → 380) with its draft in `finance-draft.ts` and its currencies in `finance-currency-fields.tsx`; `lib/settings-i18n.ts` deleted, its words still read moved to `settings.*` (`SectionSaveRow` reads its own), under a net written first (`lib/page-15-settings.test.ts`), 5,131 leaf keys each, 2026-12-01; `refactor/cleanup-page-15-account` (on `refactor/cleanup-page-15-system`, cleanup sprint PAGE-15, part 2): «أمان الحساب» — `settings/security-section.tsx` (1,185 → 89) is the own-account read, through `useStaffQuery` under `['staff', tenant, 'self']` (it was an effect), with a failed re-read keeping what was read (`readView`, `RefreshFailedAlert`), over three cards in `components/admin/settings/security/` (`email-card.tsx`, `password-card.tsx`, `two-factor-card.tsx`, the two 2FA dialogs in `two-factor-dialogs.tsx`, the sign-out step in `use-sign-out-and-go.ts`), its words in `accountSecurity` (the account page reads no `settingsCopy` now), the reset link behind an in-flight ref and the copy-key button named, under a net written first (`lib/page-15-account.test.ts`), 5,052 leaf keys each, 2026-12-01; `refactor/cleanup-page-15-system` (on `develop@a0bfcec9`, cleanup sprint PAGE-15, part 1): «الموظفون» — `staff/page.tsx` (884 → 555) with its columns in `components/admin/staff/use-staff-columns.tsx` and the one-time 2FA key in `created-totp-dialog.tsx`, its words in `staff.directory` and `staff.totp`, a failed re-read keeping the directory (`readView`, `RefreshFailedAlert`), and the form's save and the switch on or off each behind an in-flight ref (the page's `createStaff` had none: the guarded one SUBMIT-04 lists below was the settings «المستخدمون» tab's, deleted with PAGE-01), under a net written first (`lib/page-15-staff.test.ts`), 4,992 leaf keys each, 2026-12-01; `refactor/cleanup-page-07-dashboard` (on `refactor/cleanup-page-07-landing`, cleanup sprint PAGE-07, part 2 of 2, closing it): «لوحة التحكم» — `dashboard/page.tsx` 1,168 → 469 lines: its read is `useStaffQuery` under `['dashboard', tenant, 'analytics']` with `readView` (a failed refresh keeps the figures with a `RefreshFailedAlert`), the «تحديث» button gone; the inspector's own section is `InspectorActivity` (`components/admin/dashboard/inspector-activity.tsx`), reading under the profile's own key `['staff', tenant, 'inspector-profile', <id>]` and saying a failed read instead of showing zeros; the cards, rows, folding sections, tiles and shortcuts moved unchanged to `components/admin/dashboard/dashboard-parts.tsx` (`KpiCard` waits for the redesign, §17.1, and is not restyled), the figure rules to `lib/dashboard-figures.ts`; about 60 strings in `dashboard.*`, which fixed what the English page said in Arabic (the load error, the household table's rows, the fold buttons' screen-reader labels, and every amount, `formatLbp` and `Money` now given the page's locale), 5,056 leaf keys each (`lib/page-07-dashboard.test.ts`, a net written first that mounts the page with `use` stood in for, React 18.3 having none; `lib/dashboard-figures.test.ts`), 2026-12-01; **not done: tried in a browser.** `refactor/cleanup-page-07-landing` (on `develop@a0bfcec9`, cleanup sprint PAGE-07, part 1 of 2: the inspector screens and «جولتي»; the dashboard follows): «أرباح المسح الميداني» — the manager's roster (`inspector-earnings-roster.tsx`) and one inspector's profile (`inspector-profile-detail.tsx`) read their words from `inspectorEarnings.roster.*` and `.profile.*` (about 50 inline strings out), write counts through `FORMAT_LOCALE` (Latin digits on the Arabic page, a figure with its separators beside a plural's `count`), and drop the «تحديث» button over their TanStack reads, as the payout history does; the profile's own page is titled with its row's name (`navLabel('earnings')`), its way back to the roster is a `HeaderBackLink`, its primary «تسجيل دفعة» is first in the header (the history's too), and its hand-rolled `TabButton` strip is the kit's `Tabs` with `?tab=`; «جولتي» keeps its pockets and receipts on a failed re-read (`readView`, `RefreshFailedAlert`), and the error panels are told `offline`, 4,992 leaf keys each (`lib/page-07-profile.test.ts`, `lib/page-07-roster.test.ts`, nets written first), 2026-12-01; **not done: tried in a browser.** `fix/cleanup-submit-09-retry-keys` (on `develop@a0bfcec9`, cleanup sprint SUBMIT-09, the frontend half of SUBMIT-08): the case, visit and damage forms send a retry key — `sendWithRetryKey` and `CENSUS_KEY_SCOPES` in `lib/census-retry-keys.ts` (`case:new` in the case editor, `case:unit:<id>` from the matrix's «فتح حالة متابعة», `case:follow-up:<id>` for a visit's follow-up, `visit:<unitId>`, `damage:unit:<id>` / `damage:building:<id>`), held by `heldKey`, spent on a 2xx or on `CASE_` / `VISIT_` / `DAMAGE_REQUEST_KEY_REUSED` (now in `ACT_RECORDED`), marked in doubt on a lost answer; a replay (`replayed: true`) is said as a warning toast in `censusReplay.*` words, never the fresh-success one (`run` in the drawer and the matrix view takes a `WriteOutcome`, `outcomeToast`), and the full-page matrix's `run` is guarded by a ref as the drawer's; occupancy takes no key (open-decisions §27), 4,960 leaf keys each (`lib/submit-09.test.ts`), 2026-12-01; `refactor/cleanup-pag-03-cases-server-paging` (on `refactor/cleanup-page-10-case-editor`, cleanup sprint PAG-03, which closes PAGE-10's last open item): «الحالات» reads one page from the server — `getCases` takes `caseTypes` (the queue's group), `zoneId`, `buildingCode`, `search`, `limit` and `offset`, under `['cases', tenant, 'page', …every value]` with `keepPrevious`, a `manualPagination manualFiltering` `DataTable` with `sortable={false}`, and a page past the end moved to the last one; the queue counts and the conversion line read the register's own figures (`getCaseRegisterSummary`, `['cases', tenant, 'summary']`, `queueCounts` in `components/admin/cases/case-queues.ts`) so no page or filter changes them; the sector list is the shared `['zones', tenant]` read (no more loading every sector's parcels to filter in the browser), and `cases.page.truncated` is gone with the cut it warned of, 4,757 leaf keys each (`lib/pag-03.test.ts`, `lib/page-10.test.ts`), 2026-12-01; **not done: tried in a browser.** `refactor/cleanup-page-10-case-editor` (on `refactor/cleanup-page-13-audit-report`, cleanup sprint PAGE-10): `components/admin/case-editor.tsx` (`cases/new`, `cases/[caseId]/edit`), the group's other gap missed by the first pass — its single-record read was a raw `useEffect` fetch chain (CODE-2), with its own offline flag and retry counter, instead of `useStaffQuery` and `readView`. Converted: the record is still read once and seeded into the form behind a ref, so a later background re-read (a refocus while a clerk is mid-form) never overwrites what is being typed; a failed first read is `ErrorState` told `offline` by the status, with `query.refetch` as the retry, and a failed background re-read is a `RefreshFailedAlert` that leaves the form alone. `lib/page-10.test.ts` (mounted: the seed-once guard, the offline-first-read, the no-read-for-a-new-case cases) and `lib/localised-labels.test.ts` (the ERR-06 shape). Still open, waiting on PAG-03 (D3-287): the cases list's own server paging. **Not done: tried in a browser.** `refactor/cleanup-page-13-audit-report` (on `develop@a0bfcec9`, cleanup sprint PAGE-13, the fourth and last pull request, closing it): the audit page and «حسب الموظف» — `audit/page.tsx` and `audit-daily.tsx` (whose `DataTable`, UX-10, was already done): a failed re-read of the timeline, the daily summary or an open day keeps it on screen and says so (`readView`, `RefreshFailedAlert`), and the filter bar, the two views and the empty states read `audit.trail.*` instead of inline `en ? … : …` (the entry count written as `{count}`, never formatted per locale, so UX-23's fix moved from `FORMAT_LOCALE.ar` to the message itself); `loadSession` and `Pager` (UX-11) were already fixed by the earlier pull requests on this ticket, pinned by `lib/page-13.test.ts`, 4,982 leaf keys each, 2026-12-01; **not done: tried in a browser.** `feat/map-loading-news-gate-quality-tables` (on `develop@671db9e4`): the map's one loading screen in both languages (`MapLoadingCover`, `mapScreen`), its parcels through `useStaffQuery`, the cadastre layers started early (`prefetchCadastreAssets`) and a portal miss remembered for the tab; the News rows shown only on Day3ati's yes (`newsRowsShown`, the product owner's decision of 2026-11-30); «الجودة»'s review queue, checks and officers, and the earnings page's breakdown, log and payouts, as `DataTable`s (`inspector/earnings-tables.tsx`; `DataTable`'s `expanded` and `data-layout`), the key and test counts, 2026-11-30; `chore/merge-train-2026-11-29` (on `develop@099ef888`: the cleanup sprint's two stacks, #209–#251 and #253–#264, with #196–#207 and #190–#192): the edits the cleanup stack made to the old `lib/api-client.ts` ported into `lib/api/*.ts` (`CASES_PAGE_MAX`, `FEE_NOTICES_PAGE_MAX`, `BlockRefusal`, `PropertyNumberCheckResponse`, `TotpReauth`), the value re-exports of what DEAD-10 and DEAD-17 deleted gone, and the ones nothing imports through `@/lib/api-client` (`API_URL`, `timeoutSignal`, `withRefreshLock`, `exchangeStaffToken`, `ANSWERED_401`, `invalidateCensus`) left to the star re-export, for `pnpm lint:unused`; the audit, staff, settings and citizen-editor gates on `useStaffSession` with the named sets of `lib/staff-roles.ts`, 2026-11-30; `refactor/cleanup-page-13-finding-compare` (on `refactor/cleanup-page-13-findings-list`, cleanup sprint PAGE-13): the comparison «الإجراء» — `finding-compare.tsx` (1,086 → 116) split into `quality/compare/`, the citizen correction in `useCitizenCorrection`: the editable copy read on every «Edit», the last «Edit» winning, a file changed since it was opened closing the question and re-reading both (never saved again), a second confirm waiting for the first save, refusals worded in `qualityCompare.errors`, a failed re-read kept on screen, and a correction or merge invalidating the file, the register and the compared pairs, under nets written first (`lib/quality-compare-dom.test.ts`, `lib/quality-compare-render.test.ts`), 4,733 leaf keys each, 2026-11-26; `refactor/cleanup-page-13-findings-list` (on `refactor/cleanup-page-13-review-queue`, cleanup sprint PAGE-13): «ملاحظات الجودة» — `findings-list.tsx` (747 → 411) and `finding-parts.tsx` (608 → 181) split into `quality/findings/`, `finding-actions.tsx` and `resolve-dialog.tsx`, their words in `qualityFindings.*`, writes guarded by finding (a write on one no longer swallows a write on another), a failed re-read kept on screen, the invalidations, the edit roles from `CITIZEN_RECORD_EDIT_ROLES` and names joined with the page's comma, under nets written first (`lib/quality-findings-dom.test.ts`, `lib/quality-findings-render.test.ts`), 4,673 leaf keys each, 2026-11-26; `refactor/cleanup-page-13-review-queue` (on `refactor/cleanup-page-12-transfer-form`, cleanup sprint PAGE-13): «اعتماد السجلات» and «عيّنة التحقق» — `review-queue.tsx` split (679 → 310 lines) into `components/admin/quality/review/`, both screens' words in `recordReview.*` and `qualityChecks.*`, one write at a time per record or check, a failed re-read kept on screen (`readView`), a decision or check invalidating the officers' figures too, the sample's days on the municipality's clock and lists joined with the page's comma, under nets written first (`lib/quality-review-dom.test.ts`, `lib/quality-review-render.test.ts` in both languages), 4,608 leaf keys each, 2026-11-25; `refactor/cleanup-page-12-transfer-form` (on `refactor/cleanup-page-12-expense-form`, cleanup sprint PAGE-12): `record-transfer-form.tsx` split (688 → 73 lines) into `components/admin/finance/transfer-form/`: `useRecordTransfer` (the state, the figures, the checks, the in-flight ref and the key `transfer:new`, moved by line range and unchanged), the kind-and-wallets, amounts and statement fields, and the summary with its two actions, under safety nets written against the unsplit form (`lib/record-transfer-form-dom.test.ts`, `lib/record-transfer-form-render.test.ts`, their stand-ins in `lib/transfer-form-harness.ts`), 2026-11-25; `refactor/cleanup-page-12-expense-form` (on `feat/time-picker-u8`, cleanup sprint PAGE-12): `record-expense-form.tsx` split (740 → 140 lines) into `components/admin/finance/expense-form/`: `useRecordExpense` (the state, the checks, the in-flight ref and the keys `expense:pay` and `expense:request`, moved by line range and unchanged) and three groups of fields, under safety nets written against the unsplit form (`lib/record-expense-form-dom.test.ts`, `lib/record-expense-form-render.test.ts`, `lib/treasury-form-files.test.ts`), 2026-11-25; `feat/time-picker-u8` (on `fix/cleanup-page-12-10`, cleanup sprint U-8, PAGE-14): `components/ui/time-picker.tsx` (`TimePicker`, rules in `lib/time-input.ts`), a typed 24-hour `HH:MM` field (Latin digits, the colon put in as you type, ArrowUp/Down stepping by `step`, Shift an hour, wrapping, an Arabic keyboard's digits read, a half time said to its owner as `''` and kept on screen, tidied when the field is left, `invalid` shown for a time that is not one), used by the News day-and-time fields and the unrendered backup schedule in place of the native `type="time"` (`lib/time-input.test.ts`, `lib/time-picker-dom.test.ts`), 2026-11-25; `fix/cleanup-page-12-10` (on `fix/cleanup-page-04-14`, cleanup sprint PAGE-12, PAGE-10, partly): the treasury's printed documents and the arrears sheet are `data-print-root`s like the statement, the request paper and the bulk receipt, `documentPrintCss` deleted, the daily report's landscape sheet named `register-landscape` in `globals.css` (`data-print-page="landscape"`) and `html:has([data-print-root])` printing in `color-scheme: light`; the cases table, its row actions, queue tabs, link flow and unlink confirmation read `cases.columns`, `.actions`, `.queues`, `.linking` and `.unlink` (about 60 strings out of the code, `common.listSeparator`), «الحالات» keeps its rows on a failed re-read (`readView`) and lets one status change or delete run at a time; not done: the two treasury forms over 600 lines (PAGE-12) and the cases list's server paging (PAG-03), 4,514 leaf keys each (`lib/print-roots.test.ts`, `lib/page-10.test.ts`), 2026-11-25; `fix/cleanup-page-04-14` (on `fix/cleanup-nav-05-page-01-nav-10`, cleanup sprint PAGE-04, PAGE-14, with the treasury's name): the fees page's header is `FeesHeaderActions` (`components/admin/fees/fees-header-actions.tsx`) — «إصدار رسم جديد» primary and first, «تكليف مباشر», and the five links in a «المزيد» `DropdownMenu`, each behind its own role check, no «تحديث» — the News articles page puts its primary action first and the three News lists say a failed re-read (`readView`, `RefreshFailedAlert`), and the treasury row and page are «أرصدة الخزينة» / "Treasury balances" (`nav.items.treasury`), 4,461 leaf keys each, 2026-11-25; `fix/cleanup-nav-05-page-01-nav-10` (on `fix/cleanup-nav-03-04-11`, cleanup sprint NAV-05, PAGE-01, NAV-10, with the worklists' role gate): «الأخبار» one row under its own name, no heading (`NavGroup.key` omitted for it and the landing group; `/news/categories` and `/news/publishers` its `also`, opened from the articles page's header, each with a `HeaderBackLink` to it); the settings «المستخدمون» tab, `users-section.tsx` and the role catalogue only it read deleted; a nav row's name is a `key` in `messages.nav.items` (groups: `nav.groups`), read by the sidebar, the crumb and the palette through `localizedLabel` and by each page's own title through `navLabel` (`labelEn` gone, 26 rows, `lib/nav-10.test.ts`), and `/buildings/worklists` turns a role outside `WORKLIST_ROLES` away through `useRoleGate` (`access.fieldWorklists`), 4,458 leaf keys each, 2026-11-25; `fix/cleanup-nav-03-04-11` (on `fix/cleanup-nav-02-06-07`, cleanup sprint NAV-03, NAV-04, NAV-11, decided in open-decisions §25): the four quality rows are one «الجودة» row (`/quality`, `?tab=reviews|findings|checks|officers`, `components/admin/quality/quality-tabs.tsx`, the four old addresses server redirects and the row's `also`; the review queue's own state filter is `?queue=` now), «وحدات غير ممسوحة» and «بانتظار إعادة الكشف» the tabs of one «قوائم العمل الميداني» row (`buildings/worklists`, `?tab=`, the second tab's page, size and officer under `reinspect*` keys, `lib/worklist-tabs.ts`), both on a shared `PageTabs` (`components/admin/page-tabs.tsx`, the `Tabs` primitive); `/citizens/review` named «ملفات ناقصة» / "Incomplete files" and the quality queue «اعتماد السجلات» / "Record approval" (NAV-11); 28 rows (32 → 28), 4,430 leaf keys each (`lib/nav-03-04-11.test.ts`, `lib/page-tabs-dom.test.ts`), 2026-11-25; `fix/cleanup-nav-02-06-07` (on `fix/cleanup-err-05-pag-05`, cleanup sprint NAV-02, NAV-06, NAV-07, decided in open-decisions §25): «تسجيل مواطن جديد», «أمان الحساب» and «فواتير تأثّرت بتصحيحات» left the sidebar (35 rows → 32), their pages kept in `OFF_SIDEBAR_PAGES` for the header's crumb and the palette, and the first and last turn the roles outside `CITIZEN_RECORD_EDIT_ROLES` and `PAYMENT_REVIEW_READ_ROLES` away themselves through `useRoleGate` (`access` messages, 4,420 leaf keys each), 2026-11-25; `fix/cleanup-err-05-pag-05` (on `refactor/cleanup-god-21-building-editor-phase-3`, with PR #239's commit for ERR-04, PAG-02 and PAG-04 brought in; cleanup sprint ERR-05, PAG-05): every preview block drawn from its `refusal` through `blockText` (`lib/api-errors.ts`) — the landlord proposal card, «دمج ملفين»'s dialog and its undo list, the citizen editor's owner-link toast and «حذف تصحيحي»'s dialog (its hand-written blocker copy gone); «إشعارات الرسوم» paged on the server (`getFeeNotices(tenant, token, { limit, offset }, signal)`, `useUrlPagination`, `keepPrevious`) with `fees.notices.truncated` removed, 4,417 leaf keys each (`lib/err-05-pag-05.test.ts`), 2026-11-25; `refactor/cleanup-god-21-building-editor-phase-3` (on `refactor/cleanup-god-21-building-editor-phase-2`, cleanup sprint GOD-21, phase 3, the last): the building editor's state and effects moved into seven hooks in `components/admin/building-editor/` (`use-building-fields`, `use-editor-draft`, `use-building-load`, `use-parcel-lookup`, `use-structure-rules`, `use-step-gates`, `use-building-save`), called in the order the code ran, with the thirteen effects, the in-flight guard and the held creation key unchanged and pinned by `lib/building-editor-hooks.test.ts`; five more cases in `lib/building-editor-dom.test.ts` drive the sector and parcel lookup, the duplicate gate, a correction (rehearsed, then confirmed), its draft across a remount and the stale-draft question (`building-editor.tsx` 2,206 → 793 lines; `BuildingEditor` 742; the largest hook 538), 2026-11-24; `refactor/cleanup-god-21-building-editor-phase-2` (on `refactor/cleanup-god-21-building-editor-phase-1`, cleanup sprint GOD-21, phase 2): the building editor's three steps, its header, step rail, notices, footers and the house confirmation moved out as sixteen components in `components/admin/building-editor/` (the sector, map, parcel, partition and shared-parcels sections; the facility fields, the duplicates prompt and the notes; the matrix card and the summary), JSX unchanged and the six first-paint fingerprints unchanged, none over 240 lines, held to 600 by `lib/building-editor-files.test.ts` (`building-editor.tsx` 3,319 → 2,206 lines; `BuildingEditor` itself is still one function, now of 2,060, holding its 26 pieces of state and 13 effects), 2026-11-24; `refactor/cleanup-god-21-building-editor-phase-1` (on `chore/test-renderer-jsdom`, cleanup sprint GOD-21, phase 1): the building editor's safety nets (`lib/building-editor-render.test.ts` fingerprints each step's first paint; `lib/building-editor-dom.test.ts` drives a creation in jsdom: the in-flight guard, the held key `building:<parcel>` across a refusal, a lost answer, a remount and a landed save, and the offline queue), its constants, grid helpers, `DistanceBadge`, `StepField` and offline check moved to `components/admin/building-editor/`, and its pure rules to `lib/building-editor-rules.ts` (`building-editor.tsx` 3,682 → 3,319 lines; `BuildingEditor` itself is still one function of 3,174), 2026-11-24; `chore/test-renderer-jsdom` (on `refactor/cleanup-god-22-citizen-form-phase-2c`, GOD-22 follow-up): `jsdom` added as a dev dependency, for test files that opt in with `// @vitest-environment jsdom`; `vitest.setup.ts` leaves `window` and `navigator` to jsdom where there is a DOM; `lib/citizen-form-dom.test.ts` mounts `CitizenForm` and drives it (the draft, the effects, a flag, a removed card, «تراجع», a step change, a refused save), 2026-11-24; `refactor/cleanup-god-22-citizen-form-phase-2c` (on `refactor/cleanup-ux-09-10-datatable`, cleanup sprint GOD-22, phase 2c of 3, the last): the citizen form's state transitions as plain functions (`lib/citizen-form-state.ts`, `lib/citizen-form-state.test.ts`), its record and draft effects (`use-citizen-form-record.ts`), residence change (`use-residence-change.ts`) and wizard (`use-citizen-form-wizard.ts`) as hooks, its property cards (`property-cards.tsx`) and five dialogs (`citizen-form-dialogs.tsx`) as components, each guarded by `lib/citizen-form-hooks.test.ts` (`citizen-form.tsx` 1,332 → 637 lines), 2026-11-24; `refactor/cleanup-ux-09-10-datatable` (on `chore/cleanup-decided-dead-13-page-03-cache-02-page-05-06`, cleanup sprint UX-09, UX-10, decision U-2 of 2026-11-24): the four registers on `DataTable` (`collector-custody-panel`, the payouts page, `users-section`, `audit-daily`, with `renderSubRow` drawn under a phone card too, `lib/ux-09-10-data-table.test.ts`), 2026-11-24; `chore/cleanup-decided-dead-13-page-03-cache-02-page-05-06` (on `refactor/cleanup-god-22-citizen-form-phase-2b`, cleanup sprint DEAD-13, PAGE-03, CACHE-02, PAGE-05, PAGE-06, the decisions U-15, U-21, U-3, U-22 and U-23 of 2026-11-24): the accent system deleted (`lib/accents.ts`, `components/accent-provider.tsx`, the pre-paint script; the colour is the municipality's brand colour or the default blue), the portal's `login` and `my-account` made server redirects to `my-file` with `requestOtp` and `verifyOtp` removed from `lib/api-client.ts` (665 → 622 lines), `request-cache.ts` kept with its callers named in its header, the page count corrected to 91 and 84, «سجل العمليات» and «مدفوعاتي» kept as they are (`lib/dead-13-page-03-cache-02.test.ts`), 2026-11-24; `refactor/cleanup-god-22-citizen-form-phase-2b` (on `refactor/cleanup-god-22-citizen-form-phase-2a`, cleanup sprint GOD-22, phase 2b of 3): the citizen form's three pages and its desktop notes card moved to `components/admin/citizen-form/personal-section.tsx`, `contact-section.tsx`, `properties-section.tsx` and `notes-section.tsx` (`citizen-form.tsx` 1,456 → 1,332 lines, `CitizenForm` 1,353 → 1,238), the original seven first-paint fingerprints unchanged and three scenarios added (a residence move applied, an estate after a death, a phone note), their fingerprints taken from the 2a form, 2026-11-24; `refactor/cleanup-god-22-citizen-form-phase-2a` (on `refactor/cleanup-god-22-citizen-form-phase-1`, cleanup sprint GOD-22, phase 2a of 3): the citizen form's step bar and both action bars moved to `components/admin/citizen-form/step-bar.tsx` and `action-bars.tsx` (`citizen-form.tsx` 1,758 → 1,456 lines), checked by a server-render test that fingerprints the form's first paint for seven pages (`lib/citizen-form-render.test.ts`, the fixture `lib/__fixtures__/citizen-form-render.json`, `oxc.jsx.runtime` set in `vitest.config.mts`), 2026-11-24; `refactor/cleanup-god-22-citizen-form-phase-1` (on `refactor/cleanup-low-god-23-ux-04-08-10-24-nav-12`, cleanup sprint GOD-22, phase 1 of 2): the citizen form's pure logic moved out of `components/admin/citizen-form.tsx` into `lib/citizen-form-askable.ts` (which fields it asks, how flags are renumbered), `citizen-form-payload.ts` (what goes on the wire) and `citizen-form-validation.ts`, with `emptyCitizen` in `citizen-form-values.ts` and `flagsToArray` in `field-flags.ts`; `ResidenceChooser`, `StepNotesField` and `FormSection` into `components/admin/citizen-form/`; the file 2,542 → 1,758 lines, `CitizenForm` itself (1,648 lines) not yet split (`lib/citizen-form-logic.test.ts`), 2026-11-24; `refactor/cleanup-low-god-23-ux-04-08-10-24-nav-12` (on `refactor/cleanup-arch-20-23-cache-03-err-07`, cleanup sprint GOD-23, UX-04, UX-08, UX-22, UX-24, NAV-12): the fullscreen map's layer ids and sector strengths in `components/admin/map/map-layers.ts` and every map colour in `map/map-palette.ts` (the legend reads the roles the map paints), a `Tabs` primitive (`components/ui/tabs.tsx`, `@radix-ui/react-tabs`) under the case queues and the review queue, `DialogHeader`'s end padding clearing the close button, `/quality` forwarding on the server, and the account page's invented login history removed (`lib/map-palette.test.ts`, `lib/ux-08-22-24-nav-12.test.ts`), 2026-11-24; `refactor/cleanup-arch-20-23-cache-03-err-07` (on `chore/cleanup-dead-06-07-14`, cleanup sprint ARCH-20, ARCH-23, CACHE-03, ERR-07): no `lib` module imports a component (the citizen form's values, the grid's unit draft, a recorded payment, the building unit types and the Pager and DataTable labels now live in `lib`, and the components re-export them); the service worker's version is the build's commit, read from its own address (`/sw.js?v=<sha>`); the owner-link queue and its summary are invalidated by tenant; a staff page that throws keeps the shell, through `(protected)/error.tsx` (`lib/arch-20-23-cache-03-err-07.test.ts`), 2026-11-24; `chore/cleanup-dead-06-07-14` (on `refactor/cleanup-ux-12-13-16`, cleanup sprint DEAD-06, DEAD-07, DEAD-14): `confirm-cash-payment-dialog.tsx`, `workflow.tsx` and `lib/use-section-nav.ts` deleted (nothing imported them), `zod` removed from `apps/frontend/package.json` and the lockfile (no source imports it; `pnpm build:check` and the typecheck pass without it, `shared-schemas` brings its own), and seven exports nothing read deleted (`ROLLUP_KINDS`, `LocalOnlyNotice`, `hasUnitFigure`, `MIN_GRID_SIZE`, `MAX_GRID_SIZE`, `geometryCenter`, `isRtlLocale`); `backup-section.tsx` (DEAD-10, U-11), `useAccent` and `isAccent` (DEAD-13, U-15) kept for their decisions, `SHARED_SENTRY_OPTIONS` kept (the three Sentry configs spread it) (`lib/dead-06-07-14.test.ts`), 2026-11-24; `refactor/cleanup-ux-12-13-16` (on `fix/cleanup-ux-06-17-23`, cleanup sprint UX-12, UX-13, UX-16): the citizens import, the cadastre import and the crest picked through `FileInput` (the crest's zone shown with and without a logo, its «استبدال» button gone); the hand-rolled warning and info banners (the unit-correction dialog's `Callout`, the unlink, import, building-editor, matrix, `property-card`, cash-page and staff-dialog boxes) drawn as `Alert`, and the warning-sign emoji gone from the one-time key notice; `fees/corrections`' margin pair removed and the citizen form's mobile bar on `inset-x-0`, `unit-figures.tsx` reviewed and left as deliberate (`lib/ux-12-13-16.test.ts`), 2026-11-24; `fix/cleanup-ux-06-17-23` (on `refactor/cleanup-dry-16-17-18`, cleanup sprint UX-06, UX-17, UX-23): the toast's side stripe (`border-s-4`) removed, each tone now the icon and a 1px border of its colour; the survey progress bar grown with `scaleX` from the reading start, which leaves no `transition-all` in the source; the citizen wizard's and the citizens import's step numbers typed as Latin digits and the audit page's count written with `FORMAT_LOCALE.ar` (`lib/ux-06-17-23.test.ts`), 2026-11-24; `refactor/cleanup-dry-16-17-18` (on `fix/cleanup-ux-03-14-err-06`, cleanup sprint DRY-16, DRY-17, DRY-18): `normalizeArabic` imported from shared-schemas by `bill-type-select.tsx` (its local copy deleted) and used by `ConfirmDialog` to compare `requireText` (DES-3); the command palette's citizen search moved onto `useCitizenSearch` (new option `includeMerged`, with `includeArchived`, so a navigation search still offers merged and archived files); the offline `enabledPropertyTypes` fallback (`lib/api-client.ts` and the citizen editor's own copy) read from `PROPERTY_TYPE` (`lib/dry-16-17-18.test.ts`), 2026-11-24; `fix/cleanup-ux-03-14-err-06` (on `refactor/cleanup-dry-13-14-15`, cleanup sprint UX-03, UX-14, ERR-06): the unit grid's ten palette colours (and the inspector tiles' two, a slate label) as the ten `--identity-N` tokens, named by role, measured in both themes (`lib/identity-colours.test.ts` recomputes the contrast from `globals.css`); the Arabic-only toasts and attributes (the shell's menu, the citizens import's steps, the map, the receipt's crest, `ThemeToggle`, the toast's close button, `Field`'s «حقل إلزامي», the WhatsApp link, the zone delete and the receipt toasts) from messages (`lib/localised-labels.test.ts`); and `ErrorState` told `offline` by its caller (`useStaffQuery`'s `offline`, from the status) with its words from `messages.errorState`, the four `Alert`s that stood in for it (parcel roster, case editor, citizen editor, the users section) now an `ErrorState` with a retry, 2026-11-24; `refactor/cleanup-dry-13-14-15` (on `fix/cleanup-ux-18-19-20`, cleanup sprint DRY-13, DRY-14, DRY-15): `NEXT_PUBLIC_API_URL` and `NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN` read once in `lib/public-config.ts` (`API_URL`, `MAPBOX_ACCESS_TOKEN`), the tenant's public config fetched through `fetchTenantConfig` / `tenantDisplayName` in `lib/tenant-config.server.ts` (React `cache()`, one fetch a request) by the two layouts, the citizen layout and the manifest route, and the default language one constant, `defaultLocale = 'ar'` in `i18n/routing.ts`, taken by `middleware.ts` and `i18n/request.ts`, `TenantLayout` reading an unrecognised locale as that default (`lib/single-sources.test.ts`), 2026-11-24; `fix/cleanup-ux-18-19-20` (on `fix/cleanup-ux-05-15-21`, cleanup sprint UX-18, UX-19, UX-20): the six large `CurrencyInput` figures given their `sm:` twin, `DataTable`'s phone-card buttons given a floor (`min-h-9 min-w-9`) instead of `size-9`, and `PageHeader`'s actions wrapping instead of scrolling sideways (`lib/layout-fixes.test.ts`), 2026-11-24; `fix/cleanup-ux-05-15-21` (on `refactor/cleanup-ux-11-arch-19-18`, cleanup sprint UX-05, UX-15, UX-21): the seven `text-[8px]`…`text-[11px]` classes raised to `text-xs` (the notifications bell's badge grown to `size-5` to hold it), `Field`'s «(اختياري)» read from the page's locale (`useLocale`) when no citizen-form flagging context names one, and the three calendar days (`reinspectAt`, `endedAt`, `paidOn`) shown with `formatDay` (`lib/ui-polish.test.ts`), 2026-11-24; `refactor/cleanup-ux-11-arch-19-18` (on `fix/cleanup-submit-06-err-02-ux-07`, cleanup sprint UX-11, ARCH-19, ARCH-18): `Pager` takes its words as `labels` (`usePagerLabels`, `lib/use-pager-labels.ts`, the new `pager` messages) and a `disabled` state, which all five screens pass from their read's `fetching`; the staff session read through `useStaffSession` on the fifteen protected pages and the seven components (`useStaffViewer` and `useStaffRole` in `lib/use-staff-session.ts` for a component that only needs to know who is signed in), a page that turns a role away giving it no token meanwhile; only `AdminShell`, `StaffRouteGuard`, the staff login page and the citizen pages still call `loadSession` (`lib/session-reads.test.ts`, `lib/pager-screens.test.ts`), 2026-11-24; `fix/cleanup-submit-06-err-02-ux-07` (on `fix/cleanup-nav-09-submit-03-04`, cleanup sprint SUBMIT-06, ERR-02, UX-07): the request sheet's paper upload and the corrections review guarded by in-flight refs; a failed damage read (the matrix and its drawer, `components/admin/damage/damage-read-failed.tsx`), property-number check and prefill read (`getCase`, `getBuilding` in the citizen editor) said on screen instead of read as «nothing there», the `damage.readFailed`, `citizenForm.prefillFailed` and `buildingEditor.cadastreUnchecked` messages; `DialogContent`'s close label defaulted to Arabic and passed by every caller, its close button and `Badge` on `focus-visible:` (`lib/dialog-close-label.test.ts`), 2026-11-24; `fix/cleanup-nav-09-submit-03-04` (on `refactor/occupants-datepicker-bills-panel`, cleanup sprint D3-244, SUBMIT-03, SUBMIT-04): the user menu's «أرباح المسح الميداني» drawn only when `canAccessPath` admits the role to its row (NAV-09), and the ownership, tenancy, unlink, duplex-merge, parcel-correction and unit-delete dialogs, the account-security writes (email, authenticator enrol, confirm, disable, reconfigure), «استعادة» of a deleted staff account, «نقل السكن»'s deactivation, the cadastre import, `createStaff`, the finance, numbering and profile saves, the backup, snapshot and restore buttons, the citizens import's check and run, «مراجعة حالة الوحدات», the finding-compare save and the quality list's writes each guarded by an in-flight ref checked and set before the busy state (`lib/dialog-write-guards.test.ts` reads every one), 2026-11-24; `refactor/occupants-datepicker-bills-panel` (on `refactor/api-client-split-citizens-rest-vacancy`, cleanup sprint D3-281, D3-326, D3-285): the occupant and owner-link dialogs moved out of `building-unit-forms.tsx` to `components/admin/units/occupants/`, `DatePicker` clearable and describable (`clearable`, `aria-describedby`) with the native date inputs of the end-ownership dialog and the vacancy panels replaced, and the citizen file's bills as a `DataTable` in `components/admin/citizen-file/bills-panel.tsx` (`citizens/[citizenId]/page.tsx` 2,017 to 1,800 lines; its page held in `?feesPage=`, the bulk-settle boxes in the item cell), 2026-11-24; `refactor/api-client-split-citizens-rest-vacancy` (on `refactor/api-client-split-core-fees-buildings`, cleanup sprint D3-278, D3-279, D3-280): the citizens, cases, staff, treasury and News clients moved to `lib/api/<feature>.ts` (`api-client.ts` is 622 lines); the vacancy panels (`ConfirmVacancyForm`, `EndVacancyDialog`, `VacancyPanel`, `SeasonalHomePanel`) moved out of `building-unit-forms.tsx` (3,418 to 2,817 lines) to `components/admin/units/vacancy/`, imported from there by the drawer and the matrix view, 2026-11-24; `refactor/api-client-split-core-fees-buildings` (on `develop@5bf5856a`, cleanup sprint D3-275, D3-276, D3-277): `apiFetch`, `ApiRequestError`, the staff session and the renewal handed to the other tabs moved to `lib/api/core.ts`, the fees and payments client to `lib/api/fees.ts`, the buildings, corrections, ownership, unit-correction and building-types clients to `lib/api/buildings.ts`, zones to `lib/api/zones.ts`; `lib/api-client.ts` re-exports each by star and by value name (a test that mocks it spreads the namespace, which drops star re-exports), no importer changes (a value nothing imports through it is left to the star alone since the merge train, 2026-11-30, so `pnpm lint:unused` passes), 2026-11-24; `fix/cleanup-submit-08-perf-01-03` (on `chore/cleanup-dead-08-12`, #261): `TreasuryMovementTotal` and `TreasuryMovementDay` out of `lib/api-client.ts`'s re-exports, the contract having dropped them (PERF-02); three `*_REQUEST_KEY_REUSED` messages (SUBMIT-08), 2026-11-29; `chore/cleanup-dead-08-12` (on `chore/cleanup-dead-01-05-15-17`, #260): `settings/backup-section.tsx`, `lib/zip.ts`, `lib/settings-store.ts`, `exportSnapshot` / `restoreSnapshot` and the `BACKUP_*` messages deleted (DEAD-10); `settings/numbering-section.tsx`, the «تسلسل الترقيم» tab and `settingsCopy.numbering` / `.backup` deleted, `numberingSequences` / `backupSchedule` off `MunicipalitySettings` (DEAD-12), 2026-11-29; `chore/cleanup-dead-01-05-15-17` (on `refactor/cleanup-arch-15-16-21-22-24`, #259): `getFeeTitles`, `getUnitVisits` and `updateBuilding` deleted with their routes, `PropertyNumberCheck` the shared `PropertyNumberCheckResponse` (DEAD-15, DEAD-17), 2026-11-29; `refactor/cleanup-arch-15-16-21-22-24` (on `refactor/cleanup-arch-10-14-err-03`, #258): Node from the root `.nvmrc`, the Dockerfile's `ARG NODE_VERSION` (ARCH-21); no frontend code changed, 2026-11-28; `refactor/cleanup-arch-10-14-err-03` (on `refactor/cleanup-arch-04-05-06-08-09`, #257): the 134 codes of the last prose throws in `errors` of both message files (ARCH-12 to ARCH-14), and the commission payout dialog wording `payoutRefusal` through `localizeApiError` (ERR-03), 2026-11-28; `refactor/cleanup-god-11-13-pag-06-07` (on `refactor/cleanup-god-06-10`, #254): «المتأخرات», «أسطر للمطابقة» and «تقرير المتأخرات» say «معروض N من أصل M» when the server's page holds fewer than its `total` (`listArrearsBatches` and `getUnmatchedArrearsLines` read `ArrearsBatchPage` / `ArrearsUnmatchedPage`, the report `approvedBatchCount`; `arrears.batches.truncated`, `arrears.match.truncated`, `arrears.report.batchesTruncated`; PAG-06), and `errors.LANDLORD_LINK_NOT_OPEN` (GOD-13), 2026-11-28; `fix/cleanup-nav-01-08-err-04-pag-02-04` (on `develop@5bf5856a`): `getCases` and `getFeeNotices` read `{ items, total }` and ask for the server's most (`CASES_PAGE_MAX`, `FEE_NOTICES_PAGE_MAX`) until PAG-03 / PAG-05 page them, each page saying when that was not all (`cases.page.truncated`, `fees.notices.truncated`); `LinkBlock.refusal` and the 37 block codes plus five `CASE_*` codes in `errors` (`lib/block-refusals.test.ts`); the NAV-01 map in the `NAV_GROUPS` comment and NAV-08 pinned in `lib/nav.test.ts`, 2026-11-25; `fix/cleanup-dry-02-06` (on `develop@5bf5856a`): `lib/sentry-redaction.ts` and `csvCell` moved to shared-schemas, `sentry-options.ts` scrubs with `{ request: 'url-only' }` (DRY-04, DRY-05), 2026-11-24; `fix/cleanup-sec-10-dead-18-dry-01` (on `develop@5bf5856`): the `pnpm lint:unused` row (DEAD-18), 2026-11-24; `fix/cleanup-arch-01-sec-05-sec-02` (on `chore/migration-0116`, `develop@5bf5856a`): «أمان الحساب»'s 2FA re-authentication and sign-out after a second-factor change, `signInAfterSecondFactorChange`, the `TOTP_CODE_REQUIRED` / `TOTP_ENROLMENT_*` messages (audit SEC-02), 2026-11-24; `fix/cleanup-dry-12-role-lists` (on `develop@5bf5856a`, cleanup sprint D3-243): every copied role-list literal in `app/` and `components/` replaced by a named export of `lib/staff-roles.ts` — new exports `CITIZEN_EDITOR_ROLES` (narrower than `CITIZEN_RECORD_EDIT_ROLES` by the collector, since `property-card.tsx`'s «إلغاء الربط» is not yet role-checked of itself, SEC-13), `LANDLORD_SUMMARY_READ_ROLES`, `CITIZEN_EDIT_IN_QUALITY_ROLES` (computed as `QUALITY_REVIEWER_ROLES ∩ CITIZEN_RECORD_EDIT_ROLES`, not re-typed), `AUDIT_READ_ROLES`, `FEE_READ_ROLES`, `FEE_ADMIN_ROLES`, `SETTINGS_ROLES`, `STAFF_READ_ROLES`; two real drifts fixed (`citizens/page.tsx`'s `CAN_WRITE` and `nav.ts`'s «سجل العمليات» row both left out a role `REGISTER_WRITE_ROLES`/`FEE_READ_ROLES` admit); `citizens/[citizenId]/properties/page.tsx`'s single `EDIT_ROLES` split into `canEdit`/`canUnlink` (ending a card vs. unlinking a landlord are different server role sets); `lib/staff-role-lists.test.ts` added, 2026-11-23; `fix/cleanup-submit-02-unit-matrix-guards` (on `develop@5bf5856a`, cleanup sprint D3-242): `building-unit-matrix-drawer.tsx`'s `run()`, `addOnFloor()` (addUnit) and the three handlers that bypass `run()` to rethrow for their own dialog — `liftVacancy`/`endVacancy`, `closeSpell`/`endOccupancy`, `linkOwner`/`linkOccupancyOwner` — each now guarded by a ref checked before the state it also sets (`runRef`, `addingRef`, `endingVacancyRef`, `closingSpellRef`, `linkingOwnerRef`); `building-unit-forms.tsx`'s `logVisitWithFollowUp` (shared by the drawer and `building-unit-matrix-view.tsx`'s own full-page matrix, so not itself a hook) guarded by a module-level `visitInFlight` flag instead of a ref; `building-unit-picker.tsx`'s `submitNewUnit` (addUnit) guarded by `addingRef`. `lib/unit-matrix-guards.test.ts` reads all of it. **Found during the sweep, not fixed here** (a different file than this task's three): `building-unit-matrix-view.tsx`'s own `run()` has the same state-only guard the drawer's had before this fix — logged in `docs/cleanup-sprint-2026-11-23/audit.md`'s "Found during the sprint" table as a new SUBMIT item, 2026-11-23; `fix/cleanup-err-01-payload-message` (on `develop@5bf5856a`, cleanup sprint D3-241): the 24 `caught.payload.message` reads across 13 files (the server's raw, untranslated text) replaced by `caught.message` (`ApiRequestError`'s own, already localized by `localizeApiError`, D-errors); `lib/payload-message-sweep.test.ts` added to catch a new one, 2026-11-23; `fix/cleanup-submit-05-portal-guards` (on `develop@5bf5856a`, cleanup sprint D3-240): `declarePayment` on the payments page and `startWhishCheckout` on both the payments page and «ملفّي» guarded by a ref checked and set synchronously, so the first press locks the button before React's `busy` state would (`decliningRef`, `payingOnlineRef`, `payingRef`); `lib/citizen-payments.test.ts` reads the guard in both files, 2026-11-23; `fix/cleanup-xs-batch-1` (on `develop@5bf5856a`, cleanup sprint D3-236, D3-237, D3-238, D3-239): `ConfirmDialog`'s `onConfirm` guarded by a ref checked synchronously (a double-click could pass `busy`'s stale read, SUBMIT-01); the UTC-dated sites (`new Date().toISOString().slice(0, 10)`) replaced by `municipalToday()` / the new `municipalDaysAgo()` in `cash-policy.ts`, so a day between 00:00 and Beirut's offset reads as today rather than yesterday (UX-01); `payment-receipt.tsx`'s WhatsApp message built by the new pure `lib/payment-receipt-message.ts`, which never carries a رقم مرجعي (SEC-01, mirrors `bulk-receipt-message.ts`); «حسابي» reading the session through `useCitizenSession` and redirecting a signed-out citizen to the front door instead of `/login`, the phone-code page production offers no sign-in on (PAGE-02); 2026-11-23; `feat/arrears-lump-sum` (on `develop@ff70e839`): «رصيد إجمالي», old debts' decision 15 — «سطر منفرد»'s «مفصّل | رصيد إجمالي» switch and its refusal listing the failed checks (`refusedLineIssues` in `lib/arrears.ts`, `arrears.issue.*`), a lump named without its year on `ArrearsBillMark` and grouped last in the portal under `arrearsBill.groupLump` (`isArrearsLumpBill`, `arrearsGroupKey`, `groupArrearsByYear`'s `year: null` group in `lib/arrears-bill.ts`), `errors.ARREARS_LINE_MODE_CONFLICT`, 4,352 leaf keys each, 2026-11-23; `docs/arch-17-debt-counts` (on `develop@5bf5856a`): the code-debt counts re-counted (audit ARCH-17), 2026-11-23; `feat/arrears-bills-everywhere` (on `develop@90cebdc`): old debts task 10 — an «ARR-» bill marked and grouped wherever a bill appears: `components/arrears-bill-mark.tsx` (`ArrearsBillMark`, `useArrearsPropertyText`) and `lib/arrears-bill.ts` on the citizen file, the cash counter (and the cancel dialog's hint to cite the old receipt), the settle page, the fees list, «تسديد الفواتير المحددة» and its receipt, the printed receipt (the debt's own رقم العقار and a «نوع الدين» line), and the portal's «مدفوعاتي», «ملفّي» and «حسابي», the `arrearsBill` messages, 4,204 leaf keys each, 2026-11-21; `feat/unit-types` (on `chore/migration-0111`): the default unit types' own drawings in the building elevation — `components/admin/unit-figures.tsx` (27 fronts, `Record<UnitFigure, …>`), `BuildingElevation`'s `figures` and `UnitFace`'s `figure` in `property-illustrations.tsx`, `figuresByType` in `lib/unit-types.ts`, passed by the matrix view and the drawer, checked on screenshots from headless Edge, 2026-11-21; `feat/unit-types` (on `chore/migration-0109`): «أنواع الوحدات» — the second tab of `buildings/types` (`?tab=units`, `components/admin/unit-types/`), `lib/unit-types.ts` (`useUnitTypes`, the picker helpers), the unit-type pickers in the building editor's grid, the matrix view and the drawer, `UNIT_TYPE_ADMIN_ROLES`, the `unitTypes` messages, the key and test counts, 2026-11-21; `feat/arrears-report` (on `develop@90cebdc`): old debts task 11 — «تقرير المتأخرات» (`fees/arrears/report`) and a batch's sheet (`fees/arrears/batches/[batchId]/sheet`, `components/admin/arrears/arrears-batch-sheet.tsx`), `getArrearsReport` and `getArrearsBatchSheet` in `lib/arrears-api.ts`, `lib/arrears-report.ts` (`arrearsReportCsv`, `coveragePercent`), `ARREARS_REPORT_ROLES` in `lib/staff-roles.ts`, the `arrears.report` and `arrears.sheet` messages and `errors.ARREARS_BATCH_NOT_APPROVED`, 4,287 leaf keys each, 2026-11-21; `feat/arrears-approval-ui` (review, 2026-11-21): «إعدادات المتأخرات» shows the books' totals read-only (open-decisions §23.4, no route takes them), and `lib/arrears-api.ts` takes `ArrearsBatchReview`, `ArrearsBatchTotalRow`, `ArrearsUnmatchedLine` and `ArrearsSettingsView` from the shared contract instead of its own copies, `arrears.issue.PRESCRIBED_SINCE_IMPORT`, the key count, 2026-11-21; `feat/arrears-approval-ui` (on `feat/arrears-import-ui@af7b2a4`): old debts task 8 — «اعتماد المتأخرات» (`fees/arrears/review`, `components/admin/arrears/batch-review.tsx`), «أسطر للمطابقة» (`fees/arrears/match`) and «إعدادات المتأخرات» (`fees/arrears/settings`), their calls and the two views the contract lacks proposed in `lib/arrears-api.ts`, `ArrearsVerdicts`' `readOnly`, the `arrears.review` / `match` / `settings` messages, the key count, 2026-11-21; `feat/arrears-import-ui` (on `develop@c6e7462`): «المتأخرات» (`fees/arrears`, old debts task 7: `components/admin/arrears/` — the export dialog, the import panel with its verdicts and the reconcile panel, the single-line dialog — `lib/arrears.ts`, `lib/arrears-api.ts` with task 5's three routes still proposed, `buildArrearsTemplate` / `parseArrearsCsv` in `lib/csv.ts`, the `arrears:export` and `arrears:line` key scopes, the `arrears` messages, the link from the fees page), the key and test counts, 2026-11-21; `feat/arrears-write-off` (follow-up, 2026-11-21): a municipal request's fee may be written off, and the request goes on to review (`settleRequestOfWrittenOffBill`, `reconcile`, `REQUEST_FEE_WRITTEN_OFF`, the owner's decision of 2026-11-21); the write-off dialog names the request and the toast says where it went, `BILL_WRITE_OFF_REQUEST_FEE` removed, 3,952 leaf keys each; `feat/arrears-write-off` (on `develop@67a1ffe`): «شطب» on the bill's counter page (`components/admin/fees/write-off-bill-dialog.tsx`, `writeOffBill` and `writeOff` on the bill types in `lib/api-client.ts`, `BILL_WRITE_OFF_ROLES`), a written-off bill owing nothing on every screen that reads a bill's status (`billOwesNothing`), the `counterPayment.writeOff` messages, the key count, 2026-11-21; `feat/arrears-fee-guards` (on `develop@c6e7462`): `errors.FEE_PERIOD_BEFORE_ARREARS_CUTOFF` in both message files (the wizard shows it from the preview and the issue), 3,924 leaf keys each, 2026-11-21; `feat/arrears-approval` (follow-up, 2026-11-21, old debts task 6): the cutoff year is fixed once a batch is approved (`ARREARS_CUTOFF_LOCKED`); `errors.ARREARS_CUTOFF_LOCKED` in both message files; `feat/arrears-approval` (on `develop@c6e7462`): the nine old-debts approval error codes and eight audit labels in the message files (`errors.ARREARS_*`, `auditActions`, `auditEntities.ArrearsLine`), 3,941 leaf keys each, 2026-11-21; `feat/day3ati-news-media` (follow-up, 2026-11-21): `useStaffQuery`'s `refusal` — the API's own translated words for a refusal with a specific code — shown on every News screen instead of the table's one generic line (`ErrorState`, `refusalOf`), the key and test counts; `feat/day3ati-news-media` (on `feat/day3ati-news-articles@bfb9250`), 2026-11-21: the article's photos and PDFs (`components/admin/news/article-media.tsx`, `uploadNewsMedia`, `lib/news-media.ts`, the CSP's `img-src` for `NEXT_PUBLIC_DAY3ATI_MEDIA_ORIGIN` in `middleware.ts`, `lib/https-origin.ts`), the News rows hidden for a municipality whose village lacks the module (`useNewsAvailability`, `visibleGroups`'s `newsEnabled`), the test and key counts; `feat/day3ati-news-articles` (on `feat/day3ati-news-categories@cef40da`), 2026-11-20: «الأخبار» articles (`news/articles`, `news/articles/new`, `news/articles/[articleId]`, `components/admin/news/article-*.tsx` and `day-time-fields.tsx`, `lib/news-article-form.ts`, the article functions in `lib/api-client.ts`, the `news.articles` messages, a third nav row, the test and key counts); `feat/day3ati-news-categories` (on `feat/day3ati-news-client@a84d0ef`), 2026-11-20: «الأخبار» (`news/categories`, `news/publishers`, `components/admin/news/`, `lib/news.ts`, `NEWS_EDITOR_ROLES` in `lib/staff-roles.ts`, a «الأخبار» nav group of two rows, the `news` messages, the test and key counts); `fix/responsible-owner-billing` (on `develop@e9e79ff`): a «مالك مسؤول» re-checked at billing time — `checkResponsibleOwners`, `FeesService.ownerClaims`, the `RESPONSIBLE_NOT_BILLED` fallback and its quality finding (F13, task B13), 2026-11-16; `fix/citizen-sessions` (on `develop@e9e79ff`): a citizen's sign-out ended on the server (`POST auth/citizen/logout`, `endCitizenSessions`, `signOutCitizen`) and the staff reset token in the link's fragment (`password-reset-link`, `parseResetLink`, the Supabase parsing removed), task S14, both gap rows removed, 2026-11-16; `fix/landlord-agreement-roles` (on `develop@e9e79ff`): owner answers carried by a citizen save applied only for `LANDLORD_LINK_ANSWER_ROLES`, and `LandlordMatchHint`'s required `canAnswer` (task S17), the gap row removed, 2026-11-16; `fix/counter-payment-checks` (on `develop@e9e79ff`): a single counter payment (findings F18 and F19, task B11) — the retry key required and bound to the payer and the day, `expected` and `PAYMENT_FIGURES_CHANGED`, large change needing a reason (`PAYMENT_LARGE_CHANGE_REASON_REQUIRED`, `largeExchangeThreshold` in `ledger.config`), `counterCredit`, 2026-11-15; `fix/duplicate-notice-guard` (on `develop@e9e79ff`): the duplicate notice guard (finding F11, task B8) — `feeNoticeDuplicateSchema`, the preview's `duplicates`, `acknowledgedDuplicates` and `FEE_NOTICE_DUPLICATE`, `duplicateNotices` and the issue lock, the wizard's confirmation in «قبل الإصدار», 2026-11-15; `fix/charge-retry-key` (on `chore/migration-0102@72f0974`): «تكليف مالي»'s retry key (0102, task B11) — `chargeCitizenSchema.clientRequestId`, `replayCharge`, `FEE_CHARGE_REQUEST_REUSED`, the `charge:new` key scope, and the security gap row removed, 2026-11-15; `fix/2fa-replay-guard` (on `chore/migration-0101@7466f6d`): the TOTP replay guard burns the code's own step (`matchStep`, security audit N-1), one step either side, wrong codes counted per account with a lockout (`APP_CONFIG.totp`, `TOTP_CODE_INVALID` / `TOTP_CODE_REUSED` / `TOTP_LOCKED`, `TOTP_LOCKED_OUT`), 2026-11-15; `feat/building-types` (on `feat/unit-fee-whitelist`), 2026-11-16: «أنواع المباني» (`buildings/types`, `components/admin/building-types/`, `lib/building-types.ts`, the editor's type picker and the grid's first unit type, the ledger's type filter and column, the map's type filter and legend, the dashboard's buildings by type), the offline store at `DB_VERSION = 3` with `referenceData`, the key and test counts; `feat/unit-fee-whitelist` (on `chore/migration-0106`), 2026-11-16: «قائمة الإعفاء من الرسوم» (`fees/exemptions`, `components/admin/fee-exemptions/`, the drawer panel's last day and lift reason, `FEE_EXEMPTION_READ_ROLES`/`FEE_EXEMPTION_GRANT_ROLES` in `lib/staff-roles.ts`, the file's and the portal's last day); `fix/review-follow-ups` (on `develop@e8bb71f`): the portal's settings read, `getCitizenPortalSettings` (`CitizenPortalSettings`, the three `CITIZEN_SETTINGS_FIELDS`), outside `request-cache.ts`, and `PayDialog` typed by it, 2026-11-20; `fix/responsible-owner-billing` (on `develop@e9e79ff`): a «مالك مسؤول» re-checked at billing time — `checkResponsibleOwners`, `FeesService.ownerClaims`, the `RESPONSIBLE_NOT_BILLED` fallback and its quality finding (F13, task B13), 2026-11-16; `fix/citizen-sessions` (on `develop@e9e79ff`): a citizen's sign-out ended on the server (`POST auth/citizen/logout`, `endCitizenSessions`, `signOutCitizen`) and the staff reset token in the link's fragment (`password-reset-link`, `parseResetLink`, the Supabase parsing removed), task S14, both gap rows removed, 2026-11-16; `fix/landlord-agreement-roles` (on `develop@e9e79ff`): owner answers carried by a citizen save applied only for `LANDLORD_LINK_ANSWER_ROLES`, and `LandlordMatchHint`'s required `canAnswer` (task S17), the gap row removed, 2026-11-16; `fix/counter-payment-checks` (on `develop@e9e79ff`): a single counter payment (findings F18 and F19, task B11) — the retry key required and bound to the payer and the day, `expected` and `PAYMENT_FIGURES_CHANGED`, large change needing a reason (`PAYMENT_LARGE_CHANGE_REASON_REQUIRED`, `largeExchangeThreshold` in `ledger.config`), `counterCredit`, 2026-11-15; `fix/duplicate-notice-guard` (on `develop@e9e79ff`): the duplicate notice guard (finding F11, task B8) — `feeNoticeDuplicateSchema`, the preview's `duplicates`, `acknowledgedDuplicates` and `FEE_NOTICE_DUPLICATE`, `duplicateNotices` and the issue lock, the wizard's confirmation in «قبل الإصدار», 2026-11-15; `fix/charge-retry-key` (on `chore/migration-0102@72f0974`): «تكليف مالي»'s retry key (0102, task B11) — `chargeCitizenSchema.clientRequestId`, `replayCharge`, `FEE_CHARGE_REQUEST_REUSED`, the `charge:new` key scope, and the security gap row removed, 2026-11-15; `fix/2fa-replay-guard` (on `chore/migration-0101@7466f6d`): the TOTP replay guard burns the code's own step (`matchStep`, security audit N-1), one step either side, wrong codes counted per account with a lockout (`APP_CONFIG.totp`, `TOTP_CODE_INVALID` / `TOTP_CODE_REUSED` / `TOTP_LOCKED`, `TOTP_LOCKED_OUT`), 2026-11-15; `fix/fee-wizard-review` (on `feat/tiered-fees-cancel-and-wizard@aa35d4a`, uncommitted), 2026-10-27: `Field`'s `errorElsewhere` (the kit; the fee wizard's refusals said in a toast, FRM-2's exception), `FormSection` (`components/admin/fees/form-section.tsx`) for the wizard's details and scope rows, `IssueFeeFormSkeleton`, the payer of a shared unit bill chosen on the citizen file's cash page too (it sent none, and the server refused every such payment), from `SharedBillPayerField` (`components/admin/fees/shared-bill-payer.tsx`) on both pages, starting on the file's citizen, else the unit's «مالك مسؤول» (`defaultPayer` in `lib/shared-bill-payer.ts`; `sharedDebtors[].responsible`; `counterPayment.payerResponsible`/`payersFailed`/`payerFileFailed`/`payerRetry`), the unassessable citizens worded by their reason's code — the unit, its type, area and levels, why, and what to do (`components/admin/fees/unassessable-words.ts`, `fees.unassessable` in messages), in the preview's list and the issue's result panel, «المراجعة» rebuilt as `NoticeReview` (`components/admin/fees/notice-review.tsx`: the preview's figures pinned over `FormSection` rows read with `SummaryList` — «الرسم», «جدول الفئات» with each bracket's count and subtotal, «النطاق», what goes unbilled, «قبل الإصدار» — each step's row with its «تعديل»; `notice-preview.tsx` now `useNoticePreview`, `PreviewFigures`, `PreviewBrackets`, `PreviewFindings`, its bracket chips gone), «الوحدات المشمولة» (الشاغلة / الشاغرة / الكل) on the details step, the same `unitStates` as the scope step's «حالة الوحدة» (`occupancyOf`, `unitStatesFor` in `lib/fee-notice-draft.ts`; `fees.issueForm.occupancy`), bracket ranges typed and shown with both ends included in whole metres, «0 – 50» then «51 – 60» (`toMatrix` sends the «حتى» as the next metre; `floorAfter`, `wholeMetres`), «أضف فئة» naming each bracket in turn (`nextBracket`: «A»/«الفئة أ», «B»/«الفئة ب» …) and the bracket table narrowed to fit the card at 1440px, «مدّ الفئة» in the bracket editor (`extendBracket`, `withExtensions`, `BracketDraft.extendsKey` in `lib/fee-notice-draft.ts`; `fees.matrix.extend`/`extensionOf`/`removeWithExtensions`), `fees.issueForm.stepHeading`/`sections`/`refused` and `fees.issuePage.loading` in messages; nothing else in this guide changes; before that, «من يشمل الإشعار» (0100) on the wizard's «النطاق» step — `components/admin/fees/notice-scope.tsx` (`NoticeScopeFields`: حالة الوحدة، نوع الإقامة، نوع العقار as `Checkbox` lists, `ScopeWarnings`), the draft's `audience`/`categories`/`unitStates`/`residences`/`scopeConfirmed`, `noticeWarnings` and `issuePayload` in `lib/fee-notice-draft.ts`, the confirmation on the review step, the preview's per-state counts, `fees.scope` in messages, the test and key counts, 2026-10-26; the same branch earlier: the fee wizard's review fixes — `useStaffQuery`'s `fresh`, `useLeaveGuard` (`lib/use-leave-guard.ts`), the wizard's copy in `fees.issueForm`, the titles read under `fee-filter-options` and the four fee keys invalidated after an issue, `IssueResultPanel` (`components/admin/fees/issue-result-panel.tsx`) in place of the toasts; 2026-10-24; the same day, the bracket editor's helpers in `lib/fee-notice-draft.ts` (`standardBrackets`, `nextBracket`, `chainedFollowers`, `UNIT_TYPE_PRESETS`, `coverage`) and the preview's paged `DataTable`s; the wizard card `overflow-clip` so the preview's figures can stick (uncommitted); 2026-10-25, «جدول الفئات» a wizard step of its own under `TIERED_AREA` (`STEP_FIELDS.brackets`, `stepOf`), the editor an editable table at the page's width (uncommitted); `fix/fee-wizard-review` (on `feat/tiered-fees-cancel-and-wizard@aa35d4a`): «إشعارات الرسوم»'s «إيقاف الإشعار» / «استئناف الإشعار» (`setNoticeActive`, `FEE_ADMIN_ROLES`) and «إلغاء الإشعار» by period (`NoticePeriodsPicker`, `getFeeNoticePeriods`, `cancelFeeNotice` with `CancelNotice`); a shared bill's receipts printed payment by payment (`BillReceipts`' `onPrint`, `mayPrintSharedReceipt`, `receiptOfEntry`) and paid from a debtor's file with that debtor named; the preview's units outside the table by type; `describeAssessment`'s outside-table, disputed and billed-elsewhere notes; the `FEE_NOTICE_STOPPED`/`FEE_NOTICE_RESUMED` labels, 2026-10-26; `feat/tiered-fees-cancel-and-wizard` (uncommitted): «إشعارات الرسوم» (`/fees/notices`, under the `/fees` nav row): the notices in a `DataTable` and the manager's «إلغاء الإشعار» (`ConfirmDialog` with a required reason, `cancelFeeNotice`), the bills left listed after; linked from the fees page's header; 2026-10-23; `feat/tiered-fees-cancel-and-wizard` (uncommitted): «تسجيل دفعة» on a shared unit bill — the payer chosen from the bill's `sharedDebtors` (`getPaymentById`), required, sent as `paidByCitizenId`, and the receipt rebuilt from that payer's file; 2026-10-23; `feat/tiered-fees-cancel-and-wizard` (uncommitted): the issue wizard's `TIERED_AREA` basis — `components/admin/fees/tiered-matrix-editor.tsx` (the bracket table, checked by `feeMatrixSchema` through `matrixIssues`) and `components/admin/fees/notice-preview.tsx` (the required «معاينة قبل الإصدار» on the last step, `previewFeeNotice`) — and `lib/fee-notice-draft.ts`, the one notice payload the preview and the issue send (`noticePayload`: a category only with a category target, a citizen only with a citizen target); 2026-10-23; `feat/tiered-fees-cancel-and-wizard` (on `feat/tiered-fees-debtor-views@61b0e04`, uncommitted): `cancelFeeNotice` and `FeeNoticeCancelResult` in `lib/api-client.ts`, and the `FEE_NOTICE_CANCELLED` audit label; nothing else in this guide changes, 2026-10-23; `feat/tiered-fees-debtor-views` (on `feat/tiered-fees-shared-bills@a90a70a`, uncommitted): `sharedUnit` on the portal's and the citizen file's bills and `lastPaidByCitizenId` on the ledger's in `lib/api-client.ts`; the portal's «مدفوعاتي» explaining a shared bill (`citizen.sharedBill`) and offering no payment action for it; `describeAssessment` naming each unit's bracket under `TIERED_AREA` (`feeAssessment.tiered*`, `sharedBillUnits`); a shared bill's receipt reprinted from its payer's file; nothing else in this guide changes, 2026-10-23; `feat/tiered-fees-shared-bills` (on `feat/tiered-fees-matrix-engine@60b00e2`, uncommitted): a bill's citizen nullable in `lib/api-client.ts` (`AdminPaymentItem`, `PendingPayment`, with `sharedUnit`), the fees, payments, parcel-dues, collector and round screens naming a shared unit bill by its unit (`common.sharedUnitBill`, `parcelDues.sharedBill`) and offering no receipt reprint or bulk settlement for one; nothing else in this guide changes, 2026-10-23; `feat/tiered-fees-matrix-engine` (on `chore/migration-0098-0099@a5539a5`, uncommitted): `previewFeeNotice` in `lib/api-client.ts` (`POST fees/notices/preview`, types from the shared schemas), and the issue wizard leaving `TIERED_AREA` out of its bases until the bracket editor exists; nothing else in this guide changes, 2026-10-23; `feat/duplex-merge` (stacked on `feat/unit-levels`): «دمج كدوبلكس» and `UNIT_LEVELS_TO_CONFIRM`, D28, 2026-10-17; `feat/unit-levels` (stacked on `chore/migration-0095`, on `develop@a7e62087`): duplexes and the per-roof factor, a house that grows, D28, 2026-10-17; `fix/pr116-review` (PR #116 merged with `fix/pr115-review`, which stacks #123, #124 and #115 on `develop@5e8f5c3`, with its review fixes): `DatePicker`'s Escape and year list, the treasury pages' and the case editor's way back in the header, the back-navigation guard, «تكليف مباشر», the case editor, the cases page and «التقرير اليومي» in messages; phase 1 of the kit adoption (`Alert`, `StatStrip`, `Pager`, `HeaderBackLink`, the recording forms' frame), `StatItem`'s `hint`; signed cadastre layers, «أمان الحساب»'s own-account read, error state and password change, the sign-in page's copy in messages, a 401 that is an answer; citizen pickers, the building editor's held creation key and drafts, the offline queue's revised, held and refused records, 2026-10-15; and `bugs-fix` (on `develop@5e8f5c3`; the finance audit remediation: `cancelBill` and the notice retry key (`fee-notice:new`) in `lib/api-client.ts` and `lib/request-id.ts`, `BILL_CANCEL_ROLES` in `lib/staff-roles.ts`, the salary month and ceiling, the collector's fixed method on the settle page), 2026-10-12; `fix/finance-audit-remediation` (PR #120's review: `CASH_COUNTER_ROLES` and the collector sent to the settle page, the counter pages' re-read after `PAYMENT_IDEMPOTENCY_KEY_REUSED` (B6), a cancelled bill on the settle page and the portal's «مطالباتي», the notice wizard's replay warning, a `YYYY-MM` error param written as a month, `cancelBill` typed by `CancelBill`), 2026-10-13; the feature folders, the `loadSession` count and the message keys rechecked on `fix/fees-page-ux` from `develop@5e8f5c3` (uncommitted), 2026-10-12; the merged «الإيرادات والنفقات» page (`finance/movements`, the old addresses redirecting, `NavItem.also`, `SearchField`, `ChoiceCard`'s `trailing`, `DataTable` without its empty toolbar row, `pushState` for a pane over a list) on the same branch (uncommitted), 2026-10-12; the same day, the register split onto `finance/transactions` («الحركات المالية», its own nav row) and `finance/movements` left as the recording page, `WalletSelect`, the message count (uncommitted); later that day `finance/transactions` as one frame of dated rows with the voucher in a `Sheet`, `Sheet` on Radix Dialog, `pushState` for it at every width, the test and key counts (uncommitted); the recording page at full width, the page and kit counts (uncommitted); municipal requests — the staff queue, panel, counter form, types and paper (`requests/**`), the portal's «طلباتي», wizard and request page (`my-file/requests/**`), `lib/requests-api.ts`, `FileInput`, `CitizenPicker`, `useCitizenSession`, `compressPaper`, the `request:new` and `request:mine:<citizenId>` scopes, the page, kit, test and key counts — on the same branch (uncommitted), 2026-10-13; with the fixes of its review the same day (the fee editor reading the list, the panel re-read after a refusal, the settle page invalidating `requests`, the per-citizen key); online payment paused by the product owner the same day (`ONLINE_PAYMENT_OPEN` in `lib/online-payment.ts`, the three Whish buttons gated, the request copy as an ICU `select` on `online`, «طريقة الدفع» on «ملفّي»); and, on `fix/fees-page-ux` rebased onto `chore/migration-0092@16473f0` (2026-10-13), the review of PR #122: a request cancelled with its bill (`cancelRequestOfCancelledBill`), a card or a flat a request names never deleted (`PROPERTY_NAMED_BY_REQUEST`, `HAS_REQUESTS`), request bills stamp `issuedById`, the API's log lines without query strings, and the isolation tests; and, on `fix/pr122-review` (2026-10-15), the review's blocker and majors in `lib/api-client.ts`: `cancelBill` answers `CancelBillResult` (the request cancelled with the bill), `CitizenProfilePayment.request`, and `declarePayment` typed `DeclarePayment` (Whish Money only); the bill's cash page names its request, warns before «إلغاء الفاتورة» cancels it, and refreshes the requests queue; and the dev server on Turbopack (`next dev --turbo`), run against `develop@4634bdb`, 2026-10-15; and the dashboard's «الوحدات والعقارات» re-sourced from the building census (`DashboardAnalytics.census` in `lib/api-client.ts`, every tile reading `census.unitsByType`), so its figures match «سجل المباني» — verified against production, 2026-10-16, on `develop@a7e62087` (uncommitted).

Next.js 15 app router, React 18, next-intl 4, TanStack Query 5, Tailwind 3.4 with
tailwind-merge 3, Radix and lucide-react. One app serves the staff dashboard and the
citizen portal, Arabic and RTL first. Hub: [CLAUDE.md](../../CLAUDE.md). Binding UI rules
with IDs ("UI §n" below): [docs/ui-ux-standards.md](../../docs/ui-ux-standards.md). Token values:
[DESIGN.md](../../DESIGN.md). Client security: [docs/security.md](../../docs/security.md#client-hardening).

## Structure

```text
app/layout.tsx                          RootLayout: metadata, viewport (viewportFit cover)
app/not-found.tsx, app/global-error.tsx render outside every provider (global-error bilingual by hand, not-found Arabic only)
app/platform/[locale]/                  the System Admin console (D3-198), outside every municipality: its own
                                        layout (html, messages, theme), `login/page.tsx` (no frame) and the
                                        `(protected)/` group, whose layout is `ToastProvider > ConsoleShell` (the
                                        gate and header) — a page under it is gated by being under it
app/[tenant]/[locale]/layout.tsx        TenantLayout (server, force-dynamic) + error.tsx
  (citizen)/                            portal: / my-file payments payments/login (login and my-account only redirect to my-file, PAGE-03)
                                        my-file/requests/new (the request wizard: four steps, the step
                                        in `?step=`, what was chosen in memory only, the identity copy
                                        required, photos shrunk by `compressPaper`; key `request:mine:<citizenId>`)
                                        my-file/requests/[requestId] (where it stands; while online
                                        payment is paused no «ادفع الآن» — once open: raise the bill,
                                        then Whish —, the note says pay at the municipality quoting the
                                        number; cancel while unbilled, add papers; papers listed by
                                        type and date, never served back)
                                        Online payment is paused (2026-10-13, docs/open-decisions.md#21-online-payment-citizen-sign-in-and-notifications-decided-2026-10-13):
                                        `ONLINE_PAYMENT_OPEN` (lib/online-payment.ts, false) gates
                                        «ادفع عبر Whish» on my-file and payments and «ادفع الآن» above;
                                        my-file's open bills say so and link «طريقة الدفع» to payments
                                        (PayDialog: cash as an instruction only, «حسناً» closes it and
                                        nothing is declared; and the manual Whish report, which stays).
                                        The front door links no phone-code sign-in (no SMS provider). The
                                        request copy that reads differently takes `onlineCopy()` as an
                                        ICU `select`; the server refuses regardless
  [adminPath]/login, reset-password     outside the protected layout
  [adminPath]/(protected)/layout.tsx    ProtectedAdminLayout + manifest.webmanifest/route.ts
  [adminPath]/(protected)/error.tsx     a page that throws keeps the shell: retry, a way home, reported to Sentry (ERR-07)
    page.tsx (AdminIndexPage, role landing) · [...unknown] (AdminNotFound)
    dashboard account audit map zones settings staff payments
    (staff: «صرف راتب / أجر» per active row, `components/admin/staff/staff-salary-dialog.tsx`, TREASURY_WORK_ROLES;
      the manager's payout is the order, anyone else's is said before and after to await it, D7;
      «صرف عمولة» per inspector row, `components/admin/inspector-payout-dialog.tsx`, SUPER_ADMIN — it reads the inspector's profile)
    (settings › المالية: «سقف الدفع العاجل», one per currency, empty for none, `finance-section.tsx`;
      a save sends a ceiling only when its field changed, `ceilingChange` in lib/urgent-ceiling.ts)
    finance (الخزينة; the manager's «إضافة حساب», `components/admin/finance/add-account-dialog.tsx`) · finance/accounts/[accountId] (كشف حساب: prints through `data-print-root`;
      until stage 5 the one-day print was the daily register, now finance/daily/report;
      SUPER_ADMIN cancels a handover from its row, «إلغاء التسليم»,
      components/admin/finance/void-transfer-dialog.tsx, `mayVoidTransfer` in lib/treasury-statement.ts)
    finance/movements (الإيرادات والنفقات — recording, 2026-10-12; TREASURY_WORK_ROLES on its nav
      row, a reader who reaches it through the `/finance` prefix is told so and linked to the
      register: one card, `movements/movement-composer.tsx`, «قبض | صرف» with the side in `?dir=in|out`,
      `RecordIncomeForm`/`RecordExpenseForm` (the expense form's state, press and retry keys are `useRecordExpense` in
      `components/admin/finance/expense-form/`, beside its three groups of fields) across the full width, two columns from `md` and three from
      `xl`, the wallet a `WalletSelect`,
      the shared fields carried across the switch, a fresh form after each recorded act with the
      confirmation above it — «طباعة» to the print page, «عرض» to the voucher in finance/transactions.
      The manager records and orders; an accountant sends a request, or pays urgently under art. 35
      — lib/expense-order.ts decides the mode; the urgent path shows the wallet currency's ceiling and
      refuses above it with «أرسلها طلباً», except for the retry of a press whose answer was lost)
    finance/transactions (الحركات المالية, 2026-10-12: the income and expense vouchers in one
      list, newest first, `GET treasury/movements`, server-paged; one frame as `DataTable`'s, the
      filter bar at its top (`movements/movement-filters.tsx`: search — `useTabSearch` 'movements',
      `SearchField` — then period, direction, wallet, category (needs a direction), cancelled), the
      lines (`movements/movement-list.tsx`, the day in a column of its own) and `Pager`; every
      filter, the page and the open voucher (`voucher`+`kind`) in the URL; ?view=queue —
      «بانتظار أمر الصرف»: requests and urgent payments waiting on the manager's order,
      components/admin/finance/expense-queue.tsx, expense-dialogs.tsx. A line opens
      `movements/voucher-sheet.tsx` (a `Sheet`: every field, who recorded, ordered or cancelled it;
      print, cancel, issue the order), pushed onto history; header links (from md) and a bottom
      bar (phones) lead to the recording page. Pure rules: lib/treasury-movements.ts)
    finance/income · finance/expenses · finance/income/new · finance/expenses/new (old addresses:
      server redirects — the registers to finance/transactions, `?dir=in|out`, `?view=queue` and its
      `?status` kept; the «new» pages to finance/movements `?dir=in|out`)
    finance/expenses/[voucherId]/print (أمر الصرف — A4 portrait; `?print=1` opens the print dialog once)
    finance/income/[voucherId]/print (سند القبض — A4 portrait, QR of the number; `?print=1`)
    finance/income/categories (بنود الإيرادات — every reader sees the list, the manager edits it;
      under the «الحركات المالية» nav row through its `also` paths, as are both print pages)
    finance/transfers (المناقلات والمصارفة — the register, the review queue; review on TREASURY_REVIEW_ROLES;
      drawn through `readView`, a failed re-read is a `RefreshFailedAlert`)
    finance/transfers/new (تحويل داخلي or مصارفة, `record-transfer-form.tsx` with its state, press, fields and
      sticky summary in `components/admin/finance/transfer-form/`; the key
      is held under `transfer:new` and follows `keyIsSpent`, the form stays locked after a 2xx, a
      replay is announced as already recorded, and while the key is in doubt the shortage and the
      rate-reason checks warn instead of refusing; the page keeps the form on a failed re-read)
    finance/transfers/[transferId]/print (سند المناقلة — A4 portrait, `transfer-document.tsx`; `?print=1`;
      `readView`, as every print page)
    finance/collectors (الجباة والتحصيل — عهدة الجباة and «استلام الصندوق»; its nav row is under
     «الرسوم والجباية» since 2026-10-10, when transfers made «الخزينة» six rows)
    finance/collectors/[collectorId] (ما حصّله الجابي)
    finance/daily (جرد وإقفال اليومية — the count, the close, the manager's reopen; `?date=`;
      the close sends the counts its dialog listed, `closeRequest` in lib/daily-count.ts; a save
      clears only the boxes it carried, `draftsAfterSave`; a lost close answer re-reads that day)
    finance/daily/report (تقرير الصندوق اليومي — printed A4 landscape by its own print rules; `?date=`)
    (the four printed documents — the daily report, «أمر الصرف», «سند القبض» and «سند المناقلة»
     (`transfer-document.tsx`) — share `components/admin/finance/official-document.tsx`: the
     letterhead and crest from الإعدادات, the signature lines, `useAutoPrint`; each is a `data-print-root`)
    my-round (جولتي — the collector's own pocket, phone-first, WORKING_STAFF_ROLES)
    requests (طلبات المعاملات, 2026-10-13, REQUEST_READ_ROLES on its nav row; docs/municipal-requests-plan.md:
      the queue, server-paged, status chips and type/channel filters in the URL, a line opens
      `components/admin/requests/request-sheet.tsx` — a `Sheet`, pushed onto history, the open
      request in `?request=` — with the steps its status allows the reader's role: «تحصيل الرسم»
      (REQUEST_BILL_ROLES; raises the bill, then the settle page for PAYMENT_SETTLE_ROLES or the
      invoice named), «جاهزة للاستلام» with the statement, «رفض الطلب», «تسليم المعاملة», «إلغاء الطلب»
      (`request-dialogs.tsx`, REQUEST_HANDLE_ROLES), each paper opened through a five-minute link)
    requests/new (طلب جديد عند الشبّاك — `counter-request-form.tsx`: `CitizenPicker` (search on
      Enter; name, mother, رقم مرجعي, never the identity number), the offered types, the citizen's held
      cards from `getCitizenProfile`, the papers sent one at a time after filing; key `request:new`;
      REQUEST_HANDLE_ROLES, anyone else is told so)
    (requests/types was removed 2026-11-22: the manager's list and fees are the forms, `requests/forms`)
    requests/[requestId]/print (the paper — `request-document.tsx`, A4 portrait through
      `data-print-root`, letterhead, QR of the request number, `readView`; ready or handed-over
      requests only; `?print=1`)

A home on several levels (D28, `0095`) is drawn from `layoutBuilding` in
`components/admin/building-unit-forms.tsx` (the matrix, the drawer) and `layoutBuildingFloors` (the
elevation), the editor seeding its drafts with the columns a home rises through; the paint grid treats a
draft's `levels` as rows it occupies. `components/admin/unit-levels.tsx` holds the «عدد طوابق المسكن» panel,
the continuation tile, the house-growth prompt (shown on `houseGrowthQuestionOf`, `lib/api-client.ts`, in
the matrix, the drawer and the editor's rehearsed save; the answer is re-sent and carried through the
duplicate check) and the «معامل السقوف» editor (Settings › المالية, saved alone). Copy under `unitLevels`.
`components/admin/duplex-merge-dialog.tsx` is «دمج كدوبلكس» (SUPER_ADMIN, beside «حذف تصحيحي» in the
matrix and the drawer, shown when `upperFlatOf` finds a flat above): the preview, its refusals in words,
the whole home's area, the reason and the upper flat's code; a stale preview is re-read
(`getDuplexMergePreview`, `applyDuplexMerge`).

`CitizenProfilePayment.invoiceNumber` carries «INV-2610-0001» and is what
`payment-receipt.tsx` prints as the bill's reference. It is null on every bill
raised before migration 0079, and those keep printing the reference derived from
the id — `billReference` is where that choice lives.

A receipt is printed with `recorded` (a `RecordedMovement`: the RCP number, its moment and the
amounts the server returned) wherever a movement is known: the citizen payment page, the
counter settle page and «جولتي». Without it `PaymentReceipt` falls back to the bill's reference
and today's date, which is a different document from the one the citizen was handed.
    citizens/** buildings/** cases/** fees/** (incl. fees/new — إصدار رسم جديد)
    fees/arrears («المتأخرات», old debts, docs/old-debts-plan.md task 7: ARREARS_PREPARE_ROLES, anyone else told so on
      the page; no nav row — «الرسوم والجباية» has five — so under `/fees` and linked from the fees page. «تصدير قالب»
      (`components/admin/arrears/export-template-dialog.tsx`: a zone, or a building found by its رقم العقار, and N; the
      server's rows written by `buildArrearsTemplate`, names and codes only; key `arrears:export`), then the batch's
      import in `?batch=` (`arrears-import-panel.tsx`: `parseArrearsCsv` keeps a blank row in the middle so every row
      keeps its Excel number, the server's dry run, the verdicts in `arrears-verdicts.tsx` with a keep or drop — and its
      reason — on every flagged line, `needsDecision` in `lib/arrears.ts`, the drops sent with the check and the write,
      the save held by `writeBlocker`, then the file's sum against the pages' total to the cent, `reconciles`, before
      «إرسال للاعتماد»), the batch list, and «سطر منفرد» (`single-line-dialog.tsx`, `CitizenPicker` with archived files
      or the name as the books wrote it; key `arrears:line`; itemised or «رصيد إجمالي» — the amount alone, no year, fee type or
      penalty, decision 15 — and a refusal lists its `details.issues` through `refusedLineIssues`). The calls are `lib/arrears-api.ts`, every one served by `ArrearsController`)
    (an old debt's bill, wherever a bill shows — task 10: `ArrearsBillMark` (`components/arrears-bill-mark.tsx`) under the title, from the bill's
      `arrears` and never from its number or title: the «متأخرات سنوات سابقة» chip, «غرامة» on a penalty line, the year and the fee in the page's
      language, the «ARR-» number, and for staff only (`showOldReference`) the old books' reference. The portal groups the old debts under
      one heading and each year under its own, the oldest first (`splitArrears`, `groupArrearsByYear` in `lib/arrears-bill.ts`), and never
      shows the old reference. The cash counter's «إلغاء الفاتورة» asks staff to cite the old receipt when a citizen proves they paid)
    fees/arrears/review · fees/arrears/match · fees/arrears/settings (old debts task 8, linked from «المتأخرات»'s header.
      «اعتماد المتأخرات», ARREARS_APPROVE_ROLES: the submitted batches, the one under review in `?batch=`
      (`batch-review.tsx`: totals by year × fee × component, the preparer's flagged lines through `ArrearsVerdicts` with
      `readOnly`, the pages' total beside the file's, and «اعتماد» — whose confirmation names the bills, their total and the
      citizens they land on — «إعادة للمحضّر» with what to fix, «إلغاء الدفعة» with its reason). «أسطر للمطابقة»,
      ARREARS_PREPARE_ROLES: an approved batch's lines with no file, each linked through `CitizenPicker` (`includeArchived`;
      the picker still refuses to take an archived file, so one cannot be linked yet). «إعدادات المتأخرات»,
      ARREARS_APPROVE_ROLES: the cutoff year, and the books' total per year read-only (entering them is open-decisions
      §23.4). Every route is task 5's, `ArrearsController`, and every view is the shared contract's (`ArrearsBatchReview`,
      `ArrearsUnmatchedLine`, `ArrearsSettingsView`))
    fees/arrears/report · fees/arrears/batches/[batchId]/sheet (old debts task 11; no nav row, linked from the fees page and from «المتأخرات»'s
      header, `ARREARS_REPORT_ROLES` — the finance reports' readers, «مشاهد فقط» included, since neither names a citizen. «تقرير المتأخرات»: five
      figures (billed, collected, cancelled, written off, owed) and the lines waiting in «للمطابقة» said apart, then by year × fee, each year against the
      books' total («غير مدخل» until one is entered: open-decisions §23.4), the coverage, the collections of old debts apart from every other
      bill by year, and the approved batches, each opening its sheet; «تصدير CSV» is the by-year table through `csvCell`. The sheet is one A4 portrait
      document through `data-print-root` (`official-document.tsx`: letterhead, `SignatureBlock` for the preparer and the head of the municipality):
      who prepared and approved it and when, the totals, the lines by year and fee, and the dropped lines by رقم العقار with their reasons; it names
      no citizen. A draft or discarded batch has no sheet and the page shows the server's `ARREARS_BATCH_NOT_APPROVED`)
    fees/exemptions («قائمة الإعفاء من الرسوم», 0104: FEE_EXEMPTION_READ_ROLES, turned away otherwise on the
      page; under the `/fees` nav row, whose group already has five rows, and linked from the fees page. The
      standing or lifted periods server-paged, a reason filter and the status in the URL, the unit open in a
      `Sheet` pushed onto history (`?unit=`) with `FeeExemptionUnitCard`; «إضافة إعفاء» for the manager,
      `AddFeeExemptionSheet`: a citizen's units through `CitizenPicker`, or a unit by its full code.
      `components/admin/fee-exemptions/` also holds the form and the lift dialog the unit drawer's
      `FeeExemptionPanel` uses; keys `fee-exemptions`, `fee-exemption-unit`, `fee-exemption-citizen`)
    buildings/types («أنواع المباني», 0106: every role reads, the manager adds, edits, switches off and on,
      `components/admin/building-types/building-type-dialog.tsx`; linked from «سجل المباني». The list is
      read through `useBuildingTypes` (`lib/building-types.ts`, key `building-types`), which keeps the
      active list on the device for an inspector with no network (`readWithOfflineCopy`); the editor's
      picker, the ledger, the map and the dashboard read it too. A `SegmentedControl` in the URL, `?tab=`,
      switches to «أنواع الوحدات» (0109, `UnitTypesPanel`, `UnitTypeDialog`): the same list for units as **one flat list**
      (the user's decision of 2026-11-21) — شقة, محل … and what was added, each with how many units have it, and no
      system/municipality badge and no billing base on screen; the form asks for the names and the order only, and the
      server bills a new type as `DEFAULT_UNIT_TYPE_BASE` (مكتب). The manager adds, renames, switches off and
      on (`UNIT_TYPE_ADMIN_ROLES`). It is read through `useUnitTypes` (`lib/unit-types.ts`, key `unit-types`,
      the active list kept on the device like the building types, every type for the screens that name a unit
      by its type). The pickers — the editor's paint grid (`UnitGridPicker`'s `unitTypes`), the matrix view's
      and the drawer's «إضافة وحدة» — hold a select value that is a type's id, or the base `UnitType` itself
      for a floor block and while the list is not loaded (`unitTypeOptions`, `chosenType`, `optionValueOf`),
      and send `unitType` (the base) with `unitTypeId` when there is one; tiles and headings name a unit by its
      type (`unitTypeLabel`). Citizens' property cards and `building-unit-picker` still choose a base only. **The 27 default
      types are drawn each as itself** in the building elevation (`unit-figures.tsx`: a dome and minaret for مسجد, a canopy
      and pump for محطة وقود …; no manager picks a figure): `figuresByType(types)` maps a type's id to its `figureKey`, the
      matrix view and the drawer pass it as `BuildingElevation`'s `figures`, and `UnitFace` draws the figure on a unit of
      premises or storage, else the base's front as before; underground, dense or ghost drawings keep the plain one. A
      figure is laid out on a centred stage no wider than 1.9 times its height (`Box`, a size container) with vertical
      offsets in `cqh` — a percentage margin or padding is a share of the *width* and flattened them. The citizens'
      property pictures (`PropertyScene`) do not pass `figures` and draw the base's front)
    complaints · complaints/[reportId] · complaints/settings · complaints/stats («الشكاوى», 2026-12-01: the reports
      residents send from Day3ati's app, `components/admin/complaints/`, every page behind `ComplaintsGate` (the
      municipality has Complaints, the account handles them, Day3ati accepted it) and the one nav row, shown only on
      `complaintsRowsShown`; settings and stats open from the queue's header. The queue: stage tabs with counts and
      «متأخرة», filters in the URL, the search in tab storage, «عرض المزيد» by cursor, re-read every 15 s a page
      (a background read; paused in a hidden tab). A report: words, photo, map pin, history with public replies and
      internal notes drawn apart, status/assignment/edit dialogs, merge from the nearby list (confirmed, final),
      «after» photos with progress, re-read every minute and every 3 s while a photo processes; a merged one read
      only. Private photo links are held while young (`heldLink`, `PrivateImage`) and drawn only from
      `DAY3ATI_MEDIA_ORIGIN`. Setup: `?tab=categories|statuses|teams|reporting`, an edit sends the whole record.
      Rules and reads in `lib/complaints.ts`; one write at a time through `useComplaintWrite`. The staff page's
      «حساب على دعيتي» section is in `staff-form.tsx` (`components/admin/staff/day3ati-role-field.tsx`: tick to give the
      account one of the roles Day3ati lists, `useDay3atiRoles` under `['staff', tenant, 'day3ati-roles']`; a new
      administrator or administrative officer starts ticked as `news_editor` until the section is touched; the rules in
      `lib/day3ati-roles.ts`), its row status and «مزامنة» for any Day3ati role in
      `components/admin/staff/day3ati-staff-status.tsx`)
    news/categories · news/publishers («الأخبار» on Day3ati, 2026-11-20: NEWS_EDITOR_ROLES — every working role since
      2026-12-02, the row shown only to an account whose Day3ati role writes News (`news/availability`) — reached from the articles page's header and guarded by the one «الأخبار» row, whose `also` holds both addresses (NAV-05, 2026-11-25). The categories an article is
      filed under and who it is published as, kept on Day3ati and read and written through our API as the
      signed-in user (`getNewsCategories`, `createNewsCategory`, `updateNewsCategory` and the publishers' three, which
      send `?lang=`); a `DataTable`, a dialog (`components/admin/news/news-category-dialog.tsx`,
      `news-publisher-dialog.tsx`) and a `ConfirmDialog` to switch one off or on, never a delete. A category's key is
      typed once and shown locked. An edit and a switch send the whole record, because Day3ati replaces it. Read through
      `useNewsCategories` / `useNewsPublishers` (`lib/news.ts`, keys `news-categories` / `news-publishers`, `reference`),
      written names through `newsName` (the page's language, Arabic where none). A refusal Day3ati names by code
      (`NEWS_FIELD_ERROR_CODES`: a key already taken) is worded in `news.fieldErrors` and shown under its field by
      `newsFieldErrors`; any other `NEWS_*` refusal shows as the form's alert through `error.message`)
    news/articles · news/articles/new · news/articles/[articleId] («الأخبار», 2026-11-20: the article list — every
      status, newest edit first, `?status=` in the URL, a page of 20 and «عرض المزيد» for the cursor's next
      page (`getNewsArticles`; the first page is the query's, so a re-read resets the pages after it) — and the
      editor, `components/admin/news/article-editor.tsx`: the text in up to three languages
      (`article-fields.tsx`, a tab each, the default language required, a counter under every box), category and
      publisher pickers (active ones, and the article's own even when switched off), three place labels,
      «أرسل إشعاراً للأهالي», then «حفظ» and the moves its status allows (`actionsFor` in
      `lib/news-article-form.ts`: a draft is published now or scheduled; a scheduled one published now, moved or sent
      back; a published one archived or placed — never scheduled; an archived one published again; any deleted).
      A move is off while the form has unsaved changes, so what goes out is what was written; leaving with changes
      asks first (`useLeaveGuard`). A schedule is a day and a time on Beirut's clock
      (`article-schedule-dialog.tsx`, `day-time-fields.tsx`; `scheduleInstant` makes the UTC instant Day3ati takes,
      `municipalInstant` in shared-schemas) and every scheduled time is shown on that clock
      (`formatMunicipalDateTime`), whatever the browser's zone. «تثبيت وتمييز» is `article-placement-dialog.tsx`.
      The form, its rules and the status table are pure, in `lib/news-article-form.ts`, tested without a browser. A
      new article saves a draft and then moves to its own address; an existing one is read fresh each time it
      opens (`useNewsArticle`). A saved article also holds its **photos and PDFs** (`article-media.tsx`): files
      sent one after another through `uploadNewsMedia`, an `XMLHttpRequest` because `fetch` cannot report how far
      an upload has got (a progress bar; one token renewal like `apiFetch`'s, the form sent again), after the
      browser's own first check (`newsFileProblem`: JPEG, PNG, WebP, HEIC or PDF, 10 MB for a photo and 15 for a
      PDF, 20 files) which the server repeats on the bytes. A photo is `processing` for a moment: while any is,
      the editor reads the article again every 3 s (`refreshMedia`, a `background` read that touches only the
      files, so unsaved text is never lost). A failed photo is «رفع من جديد» (sent with the id it replaces),
      a ready one can be made the cover, any can be deleted. A thumbnail is drawn only from the one media host
      the page's policy lets images in from (`DAY3ATI_MEDIA_ORIGIN`, `thumbnailSrc`); otherwise an icon stands in.
      The News rows (the whole «الأخبار» group) show only once `GET news/availability` says `enabled: true`, read
      once in `AdminShell` (`useNewsAvailability`, only for an editor; the rule is `newsRowsShown` in `lib/news.ts`)
      and passed to the sidebar, the drawer and the palette: a municipality not connected to the residents' app
      sees no row, and neither does one while the answer is unknown or Day3ati could not be read (the product
      owner's decision of 2026-11-30; it was the other way round before). The pages stay reachable by their
      address and say why they cannot load: `canAccessPath` calls `visibleGroups` without the option, so the
      role alone decides there.)
    fees/settlements/[settlementId] (وصل قبض بلدي مجمّع — the consolidated receipt of a bulk settlement,
      `GET fees/settlements/:id`; opened right after «تسديد الفواتير المحددة», and a reload reprints)
    (citizens/[citizenId]/payments/[paymentId]: the counter's cash page, and below it «وصولات الفاتورة»,
      every movement on the bill, with «عكس الوصل» and its required reason for PAYMENT_REVERSE_ROLES,
      components/admin/finance/bill-receipts.tsx, reverse-receipt-dialog.tsx, `mayReverseReceipt` in lib/bill-receipts.ts;
      reached from the bill's row on the citizen file — «تسجيل دفعة نقدية» while it is owed, «وصولات الفاتورة»
      once it is paid, `billPageLink`; no reversal offered while the citizen's reported transfer waits for a
      clerk, `claimUnderReview` (the page passes the bill's status; the server's refusal is PR #120's); the
      dialog carries no retry key, answers TRANSACTION_ALREADY_REVERSED as done, and judges a press the
      server did not confirm only by a re-read that answered, `reversalFailure`, `receiptsReadAgain` — see
      Writes below; lib/bill-receipts-screens.test.ts parses both pages for the link and the mount.
      On a shared unit bill (0099) each payment names its payer and offers «طباعة الوصل» for that payment
      alone, from the payer's file (`mayPrintSharedReceipt`, `receiptOfEntry`, decision D9); the cash form
      names the file's citizen as the payer (`paidByCitizenId`). The citizen file and the fees and
      payments lists reprint no shared bill's total: they link here, through the last payer's file)
    inspector/profile/** quality/**
    (quality: every list on the page is a `DataTable` since 2026-11-30 (the product owner's request). «اعتماد السجلات» is
    `components/admin/quality/review-queue.tsx`, a row per record (`review/record-details.tsx`'s `RecordHeading` its first
    cell, `review/record-actions.tsx` its answers) with the record in full, its history and «إعادة إلى الموظف»'s
    `ReturnForm` in the row's details (`expanded`, held by the queue, «إعادة» opening its row); «التحقق الميداني»
    `checks-panel.tsx`, its open and done lists each with their own columns, the assignment a select in its cell
    (`AssignSelect`, its id from `useId()`) and the answer form in the row's details, whose `AnswerForm` «أرباحي» uses too;
    «حسب الموظف» `officer-quality.tsx`, a row per officer, sortable, and one row on an inspector's own page. A
    decision or a check is one write at a time per record (a ref set ahead of the busy state), holds its row until the
    list is read again, invalidates `quality-reviews` or `quality-checks`,
    `quality-officers` and, for a check, `quality-my-tasks`, and closes only its own form. «ملاحظات الجودة» is
    `findings-list.tsx` (the read, the three views, the writes) over `findings/` (address, columns, filters, unit review),
    `finding-parts.tsx` (what the comparison shares), `finding-actions.tsx` and `resolve-dialog.tsx`; its writes are guarded
    by finding, and a dialog closes on the answer while the finding's controls stay held until the list is read. The
    comparison is `finding-compare.tsx` over `compare/`: two files (`citizen-compare.tsx`, whose one write is
    `use-citizen-correction.ts`) or two structures (`building-compare.tsx`))
    (inspector/profile/[staffId]/payouts: «المتبقي بعدها» per payout is earned-by-then less paid-by-then,
      `payoutHistory` in lib/inspector-payouts.ts: a payout whose voucher was cancelled listed and not counted
      as paid, a figure-only payout judged by its municipal day and its row's `createdAt`, a voucher payout at
      its moment, summed in the order the money moved (`byWhenPaid`: day, then a voucher's moment or a
      figure's `createdAt` — never `paidAt` alone, which a day's figures share); recomputed from today's
      records, which the note under the table says; «مدفوع بالزيادة» when overpaid; the figures through
      `StatStrip` and `Money`, the copy in `staff.commission.history`)
```

A bill can be part-paid, so a screen that tells someone what to pay reads the server's
`remaining` and `paidAmount`, never `amount` alone. The portal's payments page, its pay dialog
and «ملفّي» read them through `lib/citizen-payments.ts`, the per-bill rule's one home
(`billFigure`, `isPartlyPaid`, `isSettled`, and `partlyPaidFigures` for the `citizen.partlyPaid`
message, which writes «LBP» on an English page); the staff bell shows a claim's `remaining`, which
is what confirming it credits. So are the totals: the payments page and «ملفّي» sum
`citizenPaymentTotals`, the payments page's rule on `develop`. A bill whose reported transfer waits
for a clerk is listed with its status and left out of what is owed. The summary's own
`outstandingTotal` counts it, and the two pages that showed it told one citizen two totals while a
transfer waited (docs/finance.md §14, review of PR #113).

«تسديد الفواتير المحددة» (docs/finance.md §3.7) is selection on two existing lists — the `/fees`
table (a checkbox column; the box beside the name on phone cards) and the citizen file's
`FeesPanel` (its state and the bar at the page root, since the section clips a sticky child) —
for `BULK_SETTLE_ROLES` only, beside each row's own «تسجيل دفعة» and «الوصل», which stay.
Pieces in `components/admin/bulk-settle/` (`bill-checkbox`, `bulk-settle-bar` — the sticky bar,
`bulk-settle-dialog`, `bulk-bills-table`, `money-list`, `bulk-payment-receipt`); the rules in
`lib/bulk-settle.ts` (which bills can be ticked, one citizen, at most 50, select-all, due per
currency, the retry-key scope, the parcel/unit wording) and the selection in
`lib/use-bulk-selection.ts` (`useBulkSelection(tenant)`). A re-read of the list drops a ticked bill paid or
sent for review since, **except** while the set is held (`selectionHeld`: a press of it is on the
wire, `beginPress`/`endPress`, or its key is in doubt): the set is the key's scope, and dropping the
bills a lost press paid emptied the set, unmounted the dialog with its bar and orphaned the key whose
retry returns the consolidated receipt (review of PR #112). The dialog sends `expectedDue`, the sums it
shows, and re-reads the list on `BULK_SETTLE_SOME_ALREADY_PAID`, `BULK_SETTLE_BILL_PENDING_REVIEW` and
`BULK_SETTLE_DUE_CHANGED`. The dialog's live «الباقي للمواطن» is `planBulkSettlement` from the
shared package, the function the server runs under lock; it refuses submit when the plan refuses the
notes or the main cash safe in the base currency plus the ليرة handed in cannot cover the change —
each a warning only while the key is in doubt (`previewGate` in `lib/bulk-settle.ts`): an official
rate moved or cleared after a lost press made the same notes «short», and refusing then blocked the
retry the server answers from the key, in words that said nothing was recorded (review of 2026-10-11).
`BULK_SETTLE_REQUEST_REUSED` names the «BRC-» the key recorded (`params.number`). The WhatsApp text is
`lib/bulk-receipt-message.ts`, which never carries a رقم مرجعي (its test feeds one in); the button is
`RECEIPT_SEND_ROLES`.

Of the 99 `page.tsx` files, 86 are `'use client'` and read `params` with `use(params)`; the other thirteen are server components that `await params` (counted 2026-12-05; the console's sign-in page, `app/platform/[locale]/login/page.tsx`, is the thirteenth: it reads `params` and `searchParams.next` and hands them to `LoginForm`): the four redirects from the treasury's old addresses (`finance/income`, `finance/expenses` and their `new`), the four from «الجودة»'s old pages (`quality/reviews`, `findings`, `checks`, `officers`) and the two from the field worklists' (`buildings/unsurveyed`, `buildings/reinspections`) — each keeping its query string, `lib/legacy-address.ts` — and the portal's `login` and `my-account`, which redirect to `my-file` (counted 2026-11-25, NAV-03 and NAV-04: `quality` and `buildings/worklists` are client pages now; 91, 84 and seven counted 2026-11-24, PAGE-03; 82 and 78 before, and the files added since were not).
`components/ui` is the kit (37 files, `time-picker.tsx` 2026-11-25, `search-field.tsx` added 2026-10-12, `file-input.tsx` 2026-10-13, `tabs.tsx` 2026-11-24); `components/admin` holds staff screens (feature
folders `buildings/` (the census ledger's columns, filter bar and export, PAGE-09), `bulk-settle/`, `cases/`, `cash-payment/` (the cash page's hooks, cards, cancel dialog and notices, PAGE-08), `citizen-file/` (the citizen file's sections, its bills and header actions, PAGE-08), `citizen-properties/` («عقارات المواطن»'s cards and unit rows, PAGE-08), `citizens/` (the register's columns and «فحص الملف»'s property card, PAGE-08), `damage/`, `fees/` (the fees page's figures, its review dialog, its register's columns and the direct charge; `settle/`, the settle page's reads, form, summary and receipt model), `finance/`, `map/` (the fullscreen map's layer definitions and the maps' palette), `payments/` («سجل العمليات»'s columns, PAGE-11), `quality/`, `requests/`, `settings/`, `staff/`; `citizen-picker.tsx` finds a person on the register for a counter screen); `components/citizen` is mostly citizen-record
form pieces used by staff screens, and only `pay-dialog`, `my-requests` and `my-file/` («ملفّي»'s profile card, bill list and property rows, PAGE-16) serve the portal. `lib` holds the
API client, session, hooks, formatters and offline queue; `public/sw.js` is the service worker.

## Composition roots and provider order

- `middleware.ts`: per-request CSP nonce sent on as `x-nonce`; locale redirect from the
  `NEXT_LOCALE` cookie, then Accept-Language, then `defaultLocale` (`i18n/routing.ts`, `'ar'`); `/monitoring` exempt.
  The console's segment (`CONSOLE_SEGMENT`, `lib/platform-paths.ts`, equal to a `RESERVED_TENANT_SLUGS` entry, pinned by
  `lib/platform-paths.test.ts`) is handled before the municipality logic reads it as a slug: `/platform` and
  `/platform/login` are sent to the visitor's language (`consoleLocaleRedirect`), a URL with one passes with the policy
  (`lib/platform-middleware.test.ts`). The middleware decides nothing about who may see a console page: the gate does.
- `app/platform/[locale]/layout.tsx`: `NextIntlClientProvider` > `ThemeProvider`, `noindex`. The protected group adds
  `ToastProvider` > `ConsoleShell` (the gate, `usePlatformGate`, and the header with the operator's name and «تسجيل
  الخروج»). It mounts no `QueryProvider` or `TooltipProvider` yet; the first console list screen adds them.
- `TenantLayout`: tenant config fetch (unknown tenant gives `notFound()`), `<html lang dir>`,
  `--brand-primary` through `safeHslTriple`, then `NextIntlClientProvider` > `ThemeProvider`.
- `ProtectedAdminLayout`: `QueryProvider` > `TooltipProvider` > `ToastProvider` >
  `AdminShell` (registers the service worker; holds the page's `HeaderBackLink` for
  `AdminHeader` to draw) > `StaffRouteGuard`. `(citizen)/layout.tsx`
  mounts none of the three: `useToast` throws there, `useStaffQuery` and `ActionTooltip` fail.

## Dependency direction

`app` → `components/admin`, `components/citizen` → `components/ui` → `lib` →
`@mechanization/shared-schemas`. MUST NOT import against the arrow.

| Layer | May import | Must not import |
|---|---|---|
| `app/**` | everything below | another route's `page.tsx` |
| `components/admin`, `components/citizen` | `components/ui`, `lib`, shared-schemas, each other | `app/**` |
| `components/ui` | pure `lib` helpers (`cn`, `lib/currency.ts`, `lib/scroll-to-top.ts`), Radix, lucide, sibling primitives | feature components, `lib/api-client.ts` |
| `lib` | shared-schemas, other `lib` modules | `components/**`: a shared type moves to `lib` or shared-schemas |

No `lib` module imports a component (ARCH-20, 2026-11-24; `lib/nav.test.ts` imports `components/admin/nav` because
it tests it). What `lib` read from components lives in `lib` now, and the component still exports it, so no
importer changed: `citizen-form-values.ts` (`CitizenFormValues`, `PropertyDraft`, `UnitDraft`, `CardRemovalAnswer`,
`NamesBefore`), `building-draft.ts` (`GridUnitDraft`), `recorded-movement.ts` (`RecordedMovement`, `RecordedTender`),
`building-unit-types.ts` (`BUILDING_UNIT_TYPES`) and `ui-labels.ts` (`PagerLabels`, `DataTableLabels`). A new type or
value that a `lib` module and a component both need goes in `lib`; `lib/arch-20-23-cache-03-err-07.test.ts` fails
on a `lib` import of a component.

## Data fetching

- `lib/api/core.ts` `apiFetch(tenant, path, init)` (re-exported by `lib/api-client.ts`, which keeps the public tenant config, sign-in, the dashboard and a few small reads; the fees, buildings, zones, citizens (with merge and owner links), cases, staff (with backup), treasury and News clients live in `lib/api/<feature>.ts`, also re-exported, so imports of `@/lib/api-client` are unchanged) calls `/t/<tenant><path>` with the
  Bearer token, rethrows `AbortError`, maps a network failure to `ApiRequestError` (status
  0, code `NETWORK_ERROR`), and on a 401 exchanges the token once (`exchangeStaffToken`,
  one flight per tenant) and replays — except on the session routes (`SESSION_ROUTES`) and for a
  401 that answers the request (`ANSWERED_401`: a wrong current password in «أمان الحساب», and a
  wrong code confirming an authenticator, `TOTP_CODE_INVALID`). Endpoint functions MUST be shaped
  `fn(tenant, token, args?, signal?)` (model `getReviewQueue`), with shared-schemas types (CODE-3).
  Nothing calls the API with a bare `fetch`: it carries no token, and every route but the
  `@Public()` ones answers 401. The cadastre map layers are read through `fetchCadastreAsset`
  (`lib/cadastre-assets.ts`): the portal's `public/tenants/<slug>/` copy first, then
  `getCadastreAsset` with the token; `null` when neither answers, never a throw. A 404 from the
  portal is remembered for the tab (`sessionStorage`), because a missing file there is a server
  render and a registry lookup before the API is even asked; and `prefetchCadastreAssets` lets the
  map page start the layers' download as soon as it has a session, handing each to the map once
  (2026-11-30). The three maps hold the token in a ref (`tokenRef`), because the map's style
  handler outlives the render that created it. The fullscreen map (`map/page.tsx`,
  `fullscreen-map.tsx`) shows one loading screen, `components/admin/map/map-loading.tsx`
  (`MapLoadingCover`, `mapScreen` messages), through all three waits (the session, Mapbox's code,
  the first view), attaches its parcel layers on `style.load` rather than `load`, lifts the cover
  on `load` rather than the first `idle`, and reads the registered parcels through `useStaffQuery`
  (`['map-parcels', tenant]`), so a return visit draws its dots at once.
- **Reads** MUST use `useStaffQuery` (`lib/use-staff-query.ts`) with key
  `[resource, tenant, ...every param that changes the answer]`. It waits for the token,
  clears the session on a 401, and returns `{data, loading, fetching, error, refusal, refetch}`. `error` is the caller's own wording and never the API's text; `refusal` is the API's own words for a refusal it gave a **specific code** for (already translated into the page's language, `refusalOf`), and null for anything else, so it never carries raw server text. `DataTable` shows one generic line for any `error` and ignores its content: a screen where the reason changes what to do (the News screens: no News access, News switched off, Day3ati down) shows `ErrorState` with `refusal ?? error` instead.
  `keepPrevious` for server-paged tables, `reference` for lookup lists, `refreshMs`
  for the few reads whose answer goes stale with nothing on the page to invalidate it
  (today only the staff presence read, `lib/use-staff-presence.ts`, at 60 s — the same
  minute the server's presence stamp is written on; the heavy `/staff` roster is read once).
  TanStack pauses the interval while the tab is hidden. It is not a way to make an ordinary
  table feel live; invalidating the key after a write is. `fresh` (`staleTime` and `gcTime` 0)
  for a read a write is about to be confirmed against: it is read again on every mount and never
  served from the cache (today only «معاينة قبل الإصدار», `components/admin/fees/notice-preview.tsx`,
  which also reports no answer while `fetching`, so «إصدار المطالبات» waits for the re-read).
  Share the key of a read another screen invalidates: the fee wizard read the titles under
  `fees-filter-options` while every invalidation named `fee-filter-options`, and under
  `reference` its list was never refreshed (fixed 2026-10-24).
  - **Leaving a half-filled form**: `useLeaveGuard(active)` (`lib/use-leave-guard.ts`) holds a
    click on an in-app link for the caller's `ConfirmDialog` (`pendingHref`, `leave`, `stay`) and
    asks through `beforeunload` on a reload or a closed tab. It cannot hold the browser's back
    button (the app router has no way to refuse a `popstate`). First user: the fee wizard.
  - **A failed re-read keeps the page.** TanStack keeps the last data when a background
    re-read fails, and `error` comes back beside it. Show `ErrorState` only when nothing has
    loaded (`error && !data`); with data on screen, keep it and show `RefreshFailedAlert`
    (`components/admin/refresh-failed-alert.tsx`) above it, with a retry. `readView(data, error)`
    (`lib/read-view.ts`) makes that choice once; the day-closing pages, the print pages, «وصولات
    الفاتورة» (which keeps the reversal dialog open on a failed re-read) and the
    commission payout dialog's hosts (the payout history, the inspector's dashboard, the earnings
    roster; `lib/payout-hosts.test.ts` reads every host) use it. Replacing the page unmounted
    whatever was open on it: a failed treasury re-read after an in-doubt handover unmounted the
    custody panel and its key, and the retry recorded the handover twice; a failed re-read of the
    inspector's profile after an in-doubt payout unmounted the dialog with what was typed in it. A relative label («آخر ظهور»)
  needs the re-render as much as the data does, and the server's clock: the presence read
  carries `now`, and `useStaffPresence` judges «متصل الآن» against it, not the browser's clock.
- **A poll is a background request.** Anything that re-reads on a timer MUST pass
  `background: true` to `apiFetch` (it sends `x-background-request`), as `getStaffPresence`
  and the notifications bell's `getPendingPayments` do. The server skips the presence stamp
  for it; without it, an unattended open tab keeps its user «متصل الآن» all day.
- **Writes** are imperative: an `inFlight` ref and a `busy` state, `await apiFn()`, then
  `queryClient.invalidateQueries` on the key prefix (STA-3, STA-4). Model:
  `components/admin/landlord-proposal-card.tsx`.
  - A write that moves money carries a `clientRequestId` held in `lib/request-id.ts`
    (`heldKey(tenant, scope)`, `spendKey`): module state, so the key outlives every unmount of
    the form for the life of the tab. Scopes — `KeyScope`, nineteen of them (`arrears:export` and `arrears:line` added for old debts, 2026-11-21; `case:*`, `visit:*` and `damage:*` for the census writes, SUBMIT-09, 2026-12-01, built by `CENSUS_KEY_SCOPES` and sent through `sendWithRetryKey` in `lib/census-retry-keys.ts`; occupancy takes none, open-decisions §27): `building:<parcel>` (a new
    building, whose key is its id; the building editor), `bulk-settle:<ids>` (the
    selected bills' ids, sorted; `bulkKeyScope`), `commission:<staffId>` (one per inspector paid;
    `commissionScope` in `lib/commission-payout.ts`; sent before go-live too, by `payoutRequest`,
    since the payout row keeps it, `0089`), `custody:<accountId>`, `expense:pay`,
    `expense:request`, `charge:new` («تكليف مالي», the one-off charge on `/fees`, 0102), `fee-notice:new` (the notice wizard, `fees/new`), `income:new`, `request:new`
    (a municipal request filed at the counter), `request:mine:<citizenId>` (one the citizen files in
    the portal; per citizen, because a shared phone signs one out and the next in on the same tab),
    `salary:<staffId>` (one per person paid),
    `settle:<paymentId>` (the settle page and the citizen cash page settle the same bill and
    share it), `transfer:new`. The key belongs to one act: it is minted when a screen first asks
    for it and kept across **every** failure (any 4xx, 401, 403, 408 and
    429 included, status 0, 5xx) and every edit, because a refusal proves only that this attempt
    wrote nothing, never that an earlier one with the key did not. The server binds a key to its
    act (an expense: wallet, amount, clerk, band, payee, reason; a salary: also the staff
    account; an income voucher: wallet, amount, clerk, category, description, payer; a handover:
    custody wallet, amount, clerk; a counter payment: the bill, the method, the collector, the
    reference and the sum, or the notes handed over (B6), the payer of a shared bill and the day
    (F18, 2026-11-15) — and both counter pages send `expected`, the credit and change they show, which
    the server refuses as `PAYMENT_FIGURES_CHANGED` when its lock reads others: nothing is written, the
    key is kept, and the page re-reads the bill (and the cash page the rate); the cash page asks a
    reason for change worth more than the manager's `largeExchangeThreshold` (F19,
    `counterPayment.largeChange`); a notice: title, figure, basis, bearer,
    recurrence, target, due date), so an edit after a lost answer is refused with
    `TREASURY_REQUEST_KEY_REUSED` (`PAYMENT_IDEMPOTENCY_KEY_REUSED` at the counter,
    `FEE_NOTICE_REQUEST_REUSED` for a notice) instead of recorded twice. Another notice that bills the
    same people for the same period is not a replay but a second act (finding F11): the preview lists it
    (`duplicates`), «قبل الإصدار» asks the clerk to confirm it by id (`NoticeDraft.duplicatesConfirmed`,
    `duplicatesConfirmed` in `lib/fee-notice-draft.ts`) before «إصدار» is live, and a refusal with
    `FEE_NOTICE_DUPLICATE` — one issued since the preview — keeps the key, nothing having been written,
    and re-reads the preview (`['fee-notice-preview', tenant]`). The key is spent (`spendKey`) only
    when the server confirms its act exists: a 2xx, or one of the refusals `keyIsSpent` names —
    `ACT_RECORDED`, the one list: `TREASURY_REQUEST_KEY_REUSED`, `EXPENSE_ALREADY_VOID`,
    `INCOME_ALREADY_VOID`, `TRANSFER_ALREADY_VOID`, `TRANSACTION_ALREADY_REVERSED`,
    `PAYMENT_IDEMPOTENCY_KEY_REUSED`, `BULK_SETTLE_REQUEST_REUSED`, `FEE_NOTICE_REQUEST_REUSED`, `FEE_CHARGE_REQUEST_REUSED`; the commission payout dialog
    also spends on `INSPECTOR_PAYOUT_REQUEST_REUSED` (`payoutKeyAfterFailure`) — after which the
    treasury queries are re-read. The expense, income and salary forms also
    re-read them after a failure `outcomeInDoubt` names, keeping the key. On the settle and cash
    pages such a refusal names the earlier receipt (`earlierRecorded`, `earlierReversed`) and re-reads
    the bill — the settle page in place (`rereadBill`), the cash page through
    `['citizen-profile', tenant, citizenId]` — with the button held until the read ends, and off
    while it has failed (`billStale`), so the next press is not judged against the old balance. No form
    renews a key in an effect on its fields. Regenerating it in a `catch` is how a dropped
    connection paid twice ([gotchas](../../docs/gotchas.md)).
  - A failure `outcomeInDoubt` names also marks the held key in doubt (`markInDoubt`;
    `heldInDoubt` reads it, `spendKey` clears it; module state like the key, so a reopened dialog
    still knows). While it is marked, a check made before the request is a warning, never a
    refusal: the salary dialog's «الرصيد لا يكفي» keeps the button live and says to press again
    unchanged, and the expense form's urgent ceiling neither refuses nor offers «أرسلها طلباً»
    until the server itself refuses the retry. The re-read balance may already carry the lost
    act, the server answers a replay before it judges the balance or the ceiling, and the old way
    out (another wallet, a request) was a new act under a new key.
  - The bulk-settle dialog holds its key under `bulk-settle:<the selected ids, sorted>`, so the same
    selection retries the same act and another selection is a new one; `BULK_SETTLE_REQUEST_REUSED`
    is among the refusals that spend a key. On a 2xx it writes the server's answer into
    `['fees-settlement', tenant, id]` and moves to the receipt page, which opens on it without a
    fetch (STA-6); the page reads the letterhead's names through `['tenant-config', tenant]`.
  - A reopened handover dialog therefore retries the same act. After a failure `outcomeInDoubt` names (status 0, 408, 429, 5xx) it re-reads
    `['treasury', tenant]`, so the reopened dialog prefills what the collector holds now.
  - «عكس الوصل» moves money and carries no key, by design: the receipt's id is the act's key.
    The server reverses a receipt once (asked under the bill's lock, with the unique index on
    `reversalOfId` behind it) and its body takes no key (`reverseTransactionSchema`), so a press
    repeated after a lost answer is refused with `TRANSACTION_ALREADY_REVERSED` and never recorded
    twice. The dialog answers that refusal as done — a warning that the receipt was already
    reversed, the dialog closed — never as a failure. A press the server did not confirm
    (`outcomeInDoubt`) is judged with the receipts read again, and only if that read answered
    after the press: after `invalidateQueries` TanStack keeps the list from before the press when
    the re-read fails or waits for a connection, so `getQueryData` alone is not a re-read
    (`receiptsReadAgain` checks `getQueryState`). Shown reversed, the press went through; not
    shown, the dialog stays open and says to press again; not read, it says so (`reversalFailure`
    in `lib/bill-receipts.ts`, one outcome per wording).
  - A 2xx with `replayed: true` answers a retry with the act an earlier attempt recorded. The
    screen says so — the document number, and that the first attempt's details stand — with a
    warning toast, never the fresh-success one (expense form, request, income form, salary
    dialog, handover, order, settle and cash pages, and the notice wizard, which names the
    notice's title and id). Since B6 a counter replay carries the sum, or the notes, the form sent;
    the rate is not compared, so the cash page's ليرة credit can differ from its preview when the
    official rate moved in between, and the receipt prints the server's.
  - After a 2xx the form stays locked — the in-flight ref is never released, the button stays
    off — until the page moves on or the form is reset for a new act: a page stays mounted until
    the next route is ready (`fees/new`, the expense form). The settle page reads the citizen's
    file for the receipt *after* `settlePayment` resolves, in its own `try`: a failed read shows
    «سُجّلت الدفعة — إيصال RCP-…، وتعذّر تحميل الوصل الكامل» with a retry of that read only.
  - A money write invalidates `['treasury', tenant]` as well as its own keys, because a payment
    moves a wallet. The expense form leaves the band list (`expense-categories`) out of that
    while its select is open, and `NewCategoryFields` writes a new band into the cached list
    (`setQueryData`): a reference read is never re-read by itself, and refetching it under an
    open Radix select empties the selection. The income form does the same with
    `income-categories`: `IncomeCategoryEditor` writes what it saves into both cached lists
    (`['treasury', tenant, 'income-categories']` and `[…, 'all']`) through
    `withSavedCategory` (`lib/category-cache.ts`).
- **One citizen picker.** A screen that chooses a citizen's file uses `CitizenPicker`
  (`components/admin/citizen-picker.tsx`): «تكليف مباشر», «إصدار رسم جديد», a sale's new owner
  (`BuyerPicker`), a case's people (`LinkCaseCitizenDialog`, which keeps `value` null and adds each
  pick), and the other half of a merge. It is controlled (`value: PickedCitizen | null`, `onChange`);
  the chosen file shows as a card with «تغيير». A row shows the name, the mother's name and the رقم
  مرجعي; never the document number or the phone. Never write another one: a screen with a flow of its
  own around the results uses the same search, `useCitizenSearch` («إضافة شخص إلى الوحدة» in
  `AddPersonForm`, whose «ليس بينهم؟» opens a new file). The command palette is a navigation search,
  not a picker, and uses the same hook asking for what a navigation may open and a picker may not
  (`includeArchived` and `includeMerged`: a file «دمج ملفين» folded into another is still a page).
- `useCitizenSearch` (`lib/use-citizen-search.ts`) searches the register on the server as the clerk
  types: `SEARCH_DEBOUNCE_MS` 350 ms, an `AbortController`, `limit: 8`. Files folded by «دمج ملفين» are
  never offered (but to the command palette, `includeMerged`), archived files only where the screen asks (`includeArchived`: the census and
  ownership screens, where they are shown marked «مؤرشف» and not taken — the row says to restore the
  file first, so the person is not filed twice, and the server refuses a new filing on an archived
  file, `CITIZEN_FILE_ARCHIVED`, #115; never a fee, `FEE_CITIZEN_ARCHIVED`), and `exclude` drops the files a screen may not offer
  (the seller, the file being merged into, the people already listed). The server has no filter for
  either, so `more` says when the register holds more matches than are listed. The last term's
  matches are emptied the moment another is typed, so nothing stale is there to click. A failed search
  is told apart from «no match» (`failed`, with the API's own words in `error`) and can be retried
  (`retry`). `CitizenSearchStatus` under the field keeps one `role="status"` line mounted and draws a
  failure as a warning `Alert` with «إعادة المحاولة». Never a `listCitizens({ limit: 200 })` filtered in
  the browser: a file filed after that page cannot be found (the direct-charge dialog and «إصدار رسم
  جديد» did that until 2026-10-11).
- `lib/request-cache.ts` (`cachedRequest`, `invalidateRequests`) is a second, memory-only
  cache inside api-client (tenant config, zones, census, fee summary, settings). Legacy for
  new reads. **Kept** (decision U-3, 2026-11-24, CACHE-02): its callers are listed in the header of `lib/request-cache.ts`; a read a screen makes through `useStaffQuery` uses TanStack's cache, and nothing new goes into this one.
  Its keys name the tenant, never who asked, so a read whose answer depends on the session kind stays
  out of it: the portal's settings (`getCitizenPortalSettings`, a citizen's three fields) are read
  uncached, while the staff screens share `settings:<tenant>:…` (review of 2026-11-20).
- The owner-link queue and its summary are keyed and invalidated by tenant, `['landlord-links', tenant]` and
  `['landlord-links-summary', tenant]` (CACHE-03, 2026-11-24): the bare keys cleared every municipality's cache in the tab.

## Session

- `lib/session.ts`: key `mechanization.session.<tenant>`. `saveSession` uses sessionStorage,
  localStorage only for "remember me"; `updateSession` keeps the store it found (use it on
  refresh); `clearSession` clears both stores and the tab searches.
- Staff renewal is `apiFetch`'s job, never a screen's. A 401 on a staff call runs
  `exchangeStaffToken`: storage first, then, holding the `mechanization.refresh.<tenant>` Web Lock,
  a renewal another tab announced on the `mechanization.session` `BroadcastChannel`, and only then
  `POST /auth/staff/refresh` with `credentials: 'include'`. The tab that renews announces it inside
  the lock, so three tabs waking together make one exchange. Sign-in and sign-out (`loginStaff`,
  `logoutStaff`) take the same lock. A renewal that cannot be reached is
  `SESSION_REFRESH_UNAVAILABLE` (status 0, a connection problem), never a sign-out. Rules:
  [docs/security.md](../../docs/security.md#tokens-passwords-and-totp).
- Staff pages MUST use `useStaffSession(tenant, base)` (`{token, user}`, null until its
  effect runs; redirects unless `kind === 'STAFF'`) and show a skeleton while the token is
  null (CODE-1). `StaffRouteGuard` checks `canAccessPath`, which opens a path with no
  `NAV_GROUPS` row to every role (CODE-4). Citizen pages read the session through
  `useCitizenSession(tenant, signIn)` (`lib/use-citizen-session.ts`: `{token, citizenId, name, endIfSignedOut}`;
  `signIn` is where a staff session, none, or a 401 sends the visitor): «ملفّي» and the request pages with the front
  door, «مدفوعاتي» (PAGE-16, 2026-12-01) with its own `payments/login`, the pay-only door decision U-23 kept. Only the
  front door still calls `loadSession` itself, to send a signed-in citizen on to «ملفّي» (`lib/session-reads.test.ts`).
- A screen about the signed-in account reads `getStaffSelf` (`GET auth/staff/me`), never the
  roster (`getStaff` is `SUPER_ADMIN`'s, and answered every other role 403). A password change
  (`changeStaffPassword`) ends this session too, so «أمان الحساب» signs out as `AdminHeader` does
  and goes to `signInAfterPasswordChange(base)`; the sign-in page shows why
  (`openedAfterPasswordChange`, both in `lib/password-change.ts`). So do confirming and removing
  the second factor (audit SEC-02): `signInAfterSecondFactorChange(base, 'on' | 'off')` and
  `secondFactorNoticeOf`. Starting an enrolment, first or again, goes through the card's
  confirmation dialog, which sends the password and, while a factor is confirmed, its current code
  (`beginStaffTotpEnrolment` and `disableStaffTotp` take `TotpReauth`); a refusal shows `error.message`.
- The portal's «خروج» ends the citizen's sessions on the server before clearing the browser
  (`signOutCitizen`, `lib/citizen-sign-out.ts`, over `logoutCitizen`; task S14); a 401 handler clears
  the local copy alone, since the server already ended that session. The staff reset page reads its
  token from the fragment with `parseResetLink` (`lib/reset-link.ts`), the shared rule the server
  writes the link with.
- Drafts and the offline queue survive sign-out: [docs/security.md](../../docs/security.md#known-gaps).
- **The console's session is not the staff session** (D3-198, docs/platform-admin-plan.md §4.4, §9.5). The operator's access
  token lives **in memory only** (`lib/platform-session.ts`: `getPlatformSession`, `setPlatformSession`,
  `subscribePlatformSession`; no `sessionStorage`, no `localStorage`, no cookie written by script; a reload asks the
  server again), and the refresh credential is the httpOnly `platform_refresh` cookie, sent only to the three
  `/platform/auth/*` routes (`credentials: 'include'` there, `'omit'` everywhere else). Every call is `platformFetch`
  (`lib/platform-api-client.ts`, `${API_URL}/platform…`): never `apiFetch`, never a `/t/<tenant>` URL, and a
  console screen reads no staff session. A 401 on any other route renews once (`renewPlatformSession`, one flight in
  the tab and the Web Lock `mechanization.platform.refresh` across tabs) and sends the request again; a renewal the
  server **refuses** clears the session, one that could not be **asked** (status 0, a 5xx) does not — an unreachable
  server is `usePlatformGate`'s `unreachable` state with a retry, never a sign-out. The sign-in is one step (email,
  password, six-digit code), and the server's refusal is shown as `error.message` and the code cleared. Sign-out
  clears the memory even when the server could not be reached, and says so. The page to return to (`?next=`) is kept
  only when it is a path of this console in this language (`consoleDestination`; `//…`, a scheme or another section
  fall back to the console's home). `lib/platform-api-client.test.ts`, `lib/platform-paths.test.ts` and
  `lib/platform-login-form-dom.test.ts` pin all of it.

## Copy and i18n (decision D-i18n)

- New copy MUST go in next-intl messages, `messages/ar.json` and `messages/en.json`, with
  the same keys in both (7,001 leaf keys each, counted 2026-12-05 on `feat/platform-console-shell`, with `platform.*`; 6,955 counted 2026-12-02 on `feat/day3ati-staff-roles`, `staff.day3ati` in place of `staff.complaints` and five codes; 6,931 counted 2026-12-02 on `chore/merge-page-08-rest` (PAGE-08's parts 2 to 4 on `develop@91681ed6`); 6,837 counted 2026-12-02 on `refactor/cleanup-page-08-links-requests`, with `landlordLink.queue`, `.claim`, `.card` and `.status`; 6,541 counted 2026-12-02 on `chore/merge-page-08-1` (PAGE-08 part 1 on `develop@48bb6059`, PAGE-16 merged); 6,696 counted 2026-12-02 on `refactor/cleanup-page-08-properties-payment`, with `citizenProperties.*` and `counterPayment.cash.*`; 6,544 counted 2026-12-02 on `refactor/cleanup-page-08-citizen-file`, with `citizenFile.*`; 6,447 counted 2026-12-02 on `refactor/cleanup-page-08-citizens`, with `citizens.register.*` and `reviewFile.*`; 6,360 counted 2026-12-01 on `feat/complaints-integration` with `develop@907b50bd` merged in: `complaints.*` and `staff.complaints.*`; 5,895 counted on `chore/merge-train-2026-12-01`: the cleanup sprint's passes #270–#285 and the request forms (#194: `requests.forms.*`, `requestForms.fill.*` and the `REQUEST_FORM_*` refusals in, `requests.types.*` out with F1), merged as JSON, which also left `errors.STAFF_NOT_FOUND` written once (the wording the app already showed); 4,981 counted 2026-12-01 on `refactor/cleanup-pag-03-cases-server-paging`, `cases.page.truncated` removed; 4,429 counted 2026-11-22 on `feat/request-forms-fill` with `requestForms.fill`; 5,312 counted 2026-12-01 on `refactor/cleanup-page-09-rest` part 4, with the building editor's `buildingEditor.*`; 5,099 counted 2026-12-01 on `refactor/cleanup-page-09-buildings` part 2, with `zones.page`, `zones.modal` and `zones.map`; 5,032 counted 2026-12-01 on `refactor/cleanup-page-11-rest`, with `fees.corrections.*`; 4,983 counted 2026-12-01 on `refactor/cleanup-page-11-fees`, with the fees register's `fees.register.*`; 5,131 counted 2026-12-01 on `refactor/cleanup-page-15-settings`, with the settings sections' `settings.*`; 5,052 counted 2026-12-01 on `refactor/cleanup-page-15-account`, with `accountSecurity.*`; 4,992 counted 2026-12-01 on `refactor/cleanup-page-15-system`, with `staff.directory` and `staff.totp`; 5,056 counted 2026-12-01 on `refactor/cleanup-page-07-dashboard`, with `dashboard.*`; 4,992 counted 2026-12-01 on `refactor/cleanup-page-07-landing`, with `inspectorEarnings.profile.*` and `.roster.*`, `staff.commission.history.refresh` gone; 4,960 counted 2026-12-01 on `fix/cleanup-submit-09-retry-keys`, with `censusReplay.*`; 4,982 counted 2026-12-01 on `refactor/cleanup-page-13-audit-report`, with `audit.trail.*`; 4,957 counted 2026-11-30 on `feat/map-loading-news-gate-quality-tables`, with `mapScreen.*`, `qualityOfficers.*`, `inspectorEarnings.*` and the `table` blocks of `recordReview` and `qualityChecks`; 4,733 counted 2026-11-26 on `refactor/cleanup-page-13-finding-compare`, with `qualityCompare.*`; 4,673 counted 2026-11-26 on `refactor/cleanup-page-13-findings-list`, with `qualityFindings.*`; 4,608 counted 2026-11-25 on `refactor/cleanup-page-13-review-queue`, with `recordReview.*` and `qualityChecks.*`; 4,514 counted 2026-11-25 on `fix/cleanup-page-12-10`, with `cases.*` and `common.listSeparator`; 4,461 counted 2026-11-25 on `fix/cleanup-page-04-14`, with `fees.header`; 4,458 counted 2026-11-25 on `fix/cleanup-nav-05-page-01-nav-10`, with `nav.items` and `nav.groups` in place of the 13 unread `nav` keys; 4,430 counted 2026-11-25 on `fix/cleanup-nav-03-04-11`, with `quality.*` and `fieldWorklists.*`; 4,420 counted 2026-11-25 on `fix/cleanup-nav-02-06-07`, with `access.*`; 4,417 counted 2026-11-25 on `fix/cleanup-err-05-pag-05`, with PR #239's block refusals and `fees.notices.truncated` gone; 4,374 counted 2026-11-24 on `refactor/cleanup-arch-20-23-cache-03-err-07`, with `common.errorHome`; 4,239 counted 2026-11-21 on `feat/unit-types`, with `unitTypes.*`, the `UNIT_TYPE_*` codes and their audit labels; 4,194 on `feat/arrears-approval-ui` merged with `develop`, with `arrears.review`, `.match` and `.settings`; 4,115 on `feat/arrears-import-ui` merged with `develop`, with `arrears.*`; 3,950 on `feat/arrears-write-off` with `counterPayment.writeOff` and the «شطب» codes; 3,907 counted 2026-11-21 with the News load-failure title and retry, the article media panel and `news.*` («الأخبار», categories, publishers and articles) and with `feeExemptions.*`, `buildingTypes.*` and the 2026-11-15/16 fixes; 3,422 on 2026-10-26 on `fix/fee-wizard-review`, with «من يشمل الإشعار» under `fees.scope`; 3,121 on 2026-10-15 on PR #122 rebased onto `develop@3211140`, with municipal requests: `requests.*` for the staff screens, `citizenRequests.*` for the portal's, `citizenPicker.*`; `finance.movements` holds the copy of both «الإيرادات والنفقات» and «الحركات المالية»). Read it with `useTranslations`.
  `lib/messages-parity.test.ts` checks that both files hold the same keys, the same ICU
  placeholders and the same rich-text tags, and that no Arabic message outside `errors`
  writes a count as `#`: inside a plural branch write `{count}`, because `#` is formatted
  with the page's locale and plain `ar` prints Arabic-Indic digits on some engines.
- A plain module that needs copy (no React context: a formatter, a table-cell helper) builds
  a translator over its own slice of the message files with `createTranslator` and
  `FORMAT_LOCALE` (`ar-u-nu-latn`, Latin digits) from `lib/api-errors.ts`, as `api-errors.ts`,
  `fee-assessment.ts`, `owner-billing.ts` and `audit-describe.ts` do. Plain labels with no placeholders are a lookup
  (`audit-labels.ts` reads `auditActions` and `auditEntities`).
- Enum and status labels MUST come from `getLabels(locale)` (shared-schemas).
- Legacy, convert when you touch a file: inline `en ? '…' : '…'` (129 `.ts`/`.tsx` files under
  `apps/frontend` branch on the locale inline — `en ?`, `locale === 'en' ?` or `isAr ?` — 118 of
  them under `app/` and `components/`, the rest in `lib/`; 62 files declare
  `const en = locale === 'en'`; counted by grep 2026-10-13, one file fewer than `develop`'s 130
  since the payout history moved to messages). `lib/settings-i18n.ts` (`settingsCopy`) is deleted (PAGE-15,
  2026-12-01): settings reads `settings.*` and «أمان الحساب» `accountSecurity.*`. A nav row's name is a key
  in `messages.nav.items` (NAV-10, 2026-11-25): the sidebar, the header's crumb, the palette and the page's own title
  (`navLabel(key, locale)`) read that one message, so a row and its page cannot say different things.
- `i18n/routing.ts` `defaultLocale` (`'ar'`) is the one default language: the middleware redirects to it, `i18n/request.ts` falls
  back to it, and `TenantLayout` reads an unrecognised `[locale]` as it, in its direction.

## Errors (decision D-errors)

- Rule (UI TXT-6): the words for an API refusal live in `messages/{ar,en}.json` under `errors`,
  keyed by the code from `ERROR_CODES` (`packages/shared-schemas`). `ApiRequestError` builds its
  `message` through `localizeApiError` (`lib/api-errors.ts`) in the page's language, so a screen shows
  `error.message` and nothing else. The server's own text is shown only for a refusal with no code yet,
  a code this build does not know, or params that do not fit. A param that is a calendar day
  (`YYYY-MM-DD`: a closed day, a go-live day) is written through `formatDay` first, so a refusal reads
  09/10/2026 like the page around it (PRIM-12), and a month (`YYYY-MM`: a salary's period) through
  `formatMonth`, «تشرين الأول 2026», as the salary dialog offers it.
- Branch on `error.kind` (`CONFLICT`, `VALIDATION_FAILED`, …) for the class and `error.code` for one
  case, never on the message. Offline is `status === 0`, never a string match. The older
  `details.code` / `details.reason` values (`STALE_PREVIEW`, `FIGURE_CHANGED`, `NOT_OPEN`, …) are still
  sent, and `merge-citizens-dialog.tsx` and the `fees/corrections` page read them.
- Adding a code: [apps/backend/CLAUDE.md](../backend/CLAUDE.md#error-codes). Its `errors.<CODE>` entry
  is ICU (`{amount, number}`, plural, select); `lib/api-errors.test.ts` checks both files have it with
  the same placeholders.
- A preview's blocks (a landlord link, «دمج ملفين» and its undo, «حذف تصحيحي», «دمج كدوبلكس») each carry a
  `refusal: { code, params }` (ERR-04): render it with `blockText(block, locale)` (`lib/api-errors.ts`; it is
  `localizeApiError` over the block's refusal, and falls back to `block.message` only for a code this build does not
  know), never `block.message`, which is the server's Arabic sentence (ERR-05, 2026-11-25). `message` is still sent,
  so a page from before ERR-05 keeps working; it goes in a later release. (A caught API error is shown as
  `error.message`, never `error.payload.message`: that sweep is ERR-01, PR #205.)
- Today: every API refusal carries a code (ARCH-14, 2026-11-28), so `/en/` shows Arabic only for a zod
  issue message (shared guide, **Undecided**) and for a block's `message` until ERR-05. `ErrorState` is told `offline` by its caller (`useStaffQuery` returns it, from `status === 0`;
  a screen that holds its own error sets it from the same test), never by matching text.
  `duplicateBuildingsOf`, `duplicateUnitsOf`, `staleEditOf`, `duplicateReviewOf` and
  `unitCorrectionRefusal` narrow on `kind` and details; copy that shape.

## Offline

- `lib/offline-db.ts`: IndexedDB `mechanization.offline` (`DB_VERSION = 3` since 2026-11-16), stores
  `citizenSubmissions` and `buildingSubmissions`, and `referenceData` (`saveReference`/`loadReference`: a list
  the server owns and a screen needs offline, one row per tenant and list — the building types, 0106; not
  citizen data; the upgrade is additive), keyed by `id`, a `clientSubmissionId` from
  `newSubmissionId` (`lib/offline-sync.ts`) that the server's unique index deduplicates. `lib/offline-sync.ts` runs one engine per tenant (`queueSubmission`,
  `queueBuilding`, `syncQueue`, `retrySubmission`, `retryBuilding`, `discardBuilding`, `useOfflineQueue`, …).
- The building editor sends a creation's `clientSubmissionId` (also the building's id) from a held key,
  one per parcel (`heldKey(tenant, 'building:<parcel>')`, `lib/request-id.ts`), so the key outlives a
  remount the draft survives. The key policy is every retry key's (`keyIsSpent`): kept across every
  failure, marked in doubt after a lost answer, spent once the building is on file or handed to the
  queue. An offline save is queued under the same id, flagged `afterLostAnswer` when it is in doubt. An
  `inFlight` ref guards the save, and after one that landed the form stays locked while the page moves
  on. A `deduplicated` answer is said as such (`buildingEditor.deduplicated`).
- A queued registration is marked `inDoubt` once a send under its id may have landed unanswered (no
  answer, a 408, a 5xx; not a 429) or it was queued by an online save that fell back under its own id.
  A revision made after that carries `revisedAt` (`withRevision`), and only then. Answered `deduplicated`,
  such a record is kept, `blocked`, with the `citizenId` it reached, never dequeued: the file may hold
  the record as it stood before the revision. `OfflineQueuePanel` then offers «فتح الملف»,
  «عرض التعديلات» (the editor shows the copy and sends nothing) and «حذف», and no «إعادة المحاولة»,
  which could only replay it. These fields are optional and unindexed, so `DB_VERSION` did not change.
- A registration that names a building still queued on the device (pending, or refused before its
  shell landed) is not sent: it waits, saying which building, and goes out once that building lands
  (`namesQueuedBuilding` in `syncQueue`). A building whose shell landed and only its flats were refused
  carries `deliveredCode` and holds nobody back.
- A refused queued building is retried or discarded from `BuildingQueueNotice`; the discard
  confirmation names it, says whether it reached the register, and counts the registrations that name
  it or its flats (`registrationsOnBuilding`); `discardBuilding` blocks those, saying why. A building
  queued after a lost answer and found on file is kept as a notice (`deduplicated`). No screen edits a
  queued building's payload.
- `public/sw.js`: `VERSION` is the build's commit, read from the worker's own address (`/sw.js?v=<sha>`: `serviceWorkerUrl` in
  `lib/service-worker-url.ts`, `COMMIT_SHA` in `lib/public-config.ts`), so every deploy installs a new worker that deletes the
  old caches, and is `unversioned` where there is no commit (ARCH-23); GET only, never `/api/`, never localhost;
  network-first navigations with `/offline.html`. `useServiceWorker` registers it (staff
  side) and unregisters it in development.
- Drafts: `lib/citizen-draft.ts` (localStorage), `lib/building-draft.ts` (sessionStorage). A building
  draft of an edit is written only once it differs from the building as loaded (`editDraftFingerprint`),
  stores `baseUpdatedAt`, the version its edits were made against, and is restored silently only while
  the server holds that version (`draftIsCurrent`). Otherwise the editor keeps the draft on screen,
  disables «حفظ», and asks: the latest version (read again, the draft deleted), or the draft saved over
  it (flats removed since are drawn again as new, so the save is what is on screen).
- A session that cannot write the register (`CITIZEN_RECORD_EDIT_ROLES`: «مشاهد فقط», an
  auditor, the accountant, on a device an officer queued records on) never drains:
  `syncQueue` reports `writerRequired` and leaves every record as it was, and a 403 leaves a
  record pending, because the refusal is the session's, not the record's. The queue panels
  (`OfflineQueuePanel`, `BuildingQueueNotice`, prop `canSend`) list the records for such a
  session and offer nothing that sends, edits, retries, discards or acknowledges them.

## URL and list state

`lib/use-url-state.ts` with `param.*` from `lib/url-state.ts`: `useUrlState` (schema at
module scope), `useUrlPagination`, `PAGE_SIZE_OPTIONS`. The search term lives in tab
sessionStorage through `useTabSearch`, never in the URL. Two views on one page that each
page their own list (the «الحركات المالية» register and its queue) share `?page=` / `?limit=`, so a
view switch clears the other view's parameters in the same write. A list whose rows leave it as they
are acted on steps back to the last page with rows once its answer is in (`pageWithRows` in
`lib/url-state.ts`; «مراجعة السجلات», which pages its cards with `Pager`).

`useUrlState` writes with `replaceState`: a filter is not a place. A page that opens something
over its list — the voucher `Sheet` of «الحركات المالية» — writes that one change with `pushState`
instead (Next keeps `useSearchParams` in step with both), so the back button closes it; closing it
from its own control steps back the same way. Opened by its address, it closes with a replace.

## Printing

A page prints one region of itself by marking it `data-print-root` (`app/globals.css`): on
paper everything outside it leaves the flow, the shell's one-viewport frame is released so a
long table runs over several sheets, the region prints black on white whatever the theme, and
it takes the named page `register` (A4 portrait). Print-only parts inside it use `hidden
print:block` (the statement's heading and its signature lines); controls inside it use
`print:hidden`. One print root per page. The receipt keeps its own rules
(`#receipt-print-area`, A5 landscape), and is let out of its dialog the same way — the dialog
is fixed and one screen tall, and printed as it was it repeated the receipt's top strip on every
sheet. It prints on **one** sheet: `fitReceiptToSheet` (`components/admin/payment-receipt.tsx`)
measures the receipt in hand on `beforeprint` and on «طباعة الوصل» and sets
`--receipt-print-zoom`, which the print rule applies as `zoom` with a width of the sheet divided
by it (fallback 0.68). A field that truncates on screen wraps on paper. A receipt built from a recorded movement (`RecordedMovement`) prints that movement's
`method` and no review note.

The consolidated receipt (`bulk-settle/bulk-payment-receipt.tsx`, on `fees/settlements/[settlementId]`)
is a document page like the statement: one `data-print-root`, A4 portrait, drawn in the theme's tokens
on screen and black on white on paper. Its heading is `ReceiptLetterhead`, exported from
`payment-receipt.tsx` and shared with the single receipt; it takes `currentColor`, which the single
receipt's `#receipt-print-area` sets to black. `renderReceiptPdf` (`lib/receipt-pdf.ts`) takes
`{ orientation, breakBefore }`: portrait, and a capture taller than one sheet cut between `tr` rows over
several; the default stays the single receipt's one A4 landscape sheet. Every capture is taken in the
light theme (`onclone` drops `dark` from the copy, never from the page).

A municipal request's paper (`requests/request-document.tsx`, on `requests/[requestId]/print`) is a
document page too: one `data-print-root`, A4 portrait, the letterhead and the signature lines of
`finance/official-document.tsx`, a QR code holding the request number alone (D7), and the citizen's
identity number — never the رقم مرجعي.

## Citizen record kinds

A file is a household, «غير مقيم في البلدة», «تركة (ورثة المرحوم)» or «جهة أو وقف» (`0076`).
`ResidenceChooser` (`components/admin/citizen-form/residence-chooser.tsx`) asks it in two steps («صاحب الملف»: a person, or an
estate or a body; then which), and each kind has its own first two steps
(`PersonalStep`/`ContactStep`, `OwnerPersonalStep`/`OwnerContactStep`,
`NonPersonPersonalStep`/`NonPersonContactStep`). Branch on `isOwnerRecord` / `isNonPersonRecord`
from shared-schemas, not on one value. `withResidence` joins or splits an institution's one-line
name (`namesForKind` in `lib/residence-move.ts`); it and `withSeededSearch` (which takes the kind
the form opens as) live in `lib/citizen-seed.ts`, re-exported by `citizen-form.tsx`. A card
never sends a shown owner name: `landlordNameToSend` (`lib/citizen-field-edit.ts`) strips
«ورثة المرحوم», and `landlordLink.displayName` is what the locked field shows; `PropertyCard` takes `recordKind` (an estate
offers «مالك» only); `RecordKindBadge` marks the kind beside a name. On a saved file a death
(person → estate) goes through `ResidenceChangeDialog`, like a move; switching to or from an
institution is a correction. «المستحق على عقار» is `fees/parcel`.

The citizen form's logic that is not a component lives in `lib` since GOD-22 phase 1 (2026-11-24), and
`citizen-form.tsx` re-exports it so no importer changed: which fields the form asks and how its flags are renumbered
when a card or a row goes (`citizen-form-askable.ts`: `askableFields`, `askablePaths`, `reindexFlags`,
`reindexRowFlags`), what goes on the wire (`citizen-form-payload.ts`: `toSubmission`, `toPayloadProperty`), and the
shared schema's complaints keyed by field (`citizen-form-validation.ts`: `validate`, `submissionFieldErrors`).
`ResidenceChooser`, `StepNotesField`, `FormSection`, `StepBar` (the wizard's step bar), `MobileActionBar` / `DesktopActionBar`,
the three pages (`PersonalSection`, `ContactSection`, `PropertiesSection`, each choosing the step component its kind of file
asks, which live in `components/citizen/steps`) and the desktop `NotesSection` are in `components/admin/citizen-form/`.
Phase 2c (2026-11-24) took the rest apart. The state transitions are plain functions in `lib/citizen-form-state.ts`
(`withFlag`, `withAddedProperty`, `withRemovedProperty`, `withEndedRowsRemoved`, `groupProperties`, `phoneNoteOf` …, tested
without rendering). `use-citizen-form-record.ts` holds the values, which cards are folded and the four effects, in the order
they ran in: re-seed when the record loads, tell the parent (the draft: through a ref, on `values` alone), clear a property
type the صفة الإقامة no longer permits, withdraw a flag on a field no longer asked. `use-residence-change.ts` holds
switching نوع الملف and «تغيير الإقامة» (`applyMove` keeps the form as it stood for «تراجع»), `use-citizen-form-wizard.ts`
the page, the review step and «السابق» / «التالي», `property-cards.tsx` the cards grouped by رقم العقار and
`citizen-form-dialogs.tsx` the five dialogs. `CitizenForm` itself is 637 lines of props, `handleSubmit` and the page's JSX.
The render test sees the first paint and no effect or click; `lib/citizen-form-hooks.test.ts` reads the sources for the
contracts a move could break (the effects' order and the draft's dependency, the hooks' call order, the dialogs' order, when
a move is remembered). **A person still has to try each kind of file on staging**: create, edit, switch the residence and
undo, flag a field, remove a card, save offline.

## Request forms (0120, 0121)

- **The builder** (`requests/forms` lists every form, archived included; `requests/forms/[formId]` edits one) is read by `REQUEST_READ_ROLES` and written by `REQUEST_SETTINGS_ROLES` alone, with the same checks on the server (CODE-4). `FormSettings` saves the form's own settings (name, fee, property, capacity, purpose, statement draft) on their own; `FormBuilder` edits the questions of a **draft** and saves them whole under the revision it read (`REQUEST_FORM_EDIT_CONFLICT` offers «تحميل آخر نسخة»), publishes it once (a `ConfirmDialog`; the button waits for a saved, sound draft) and switches, archives and deletes the form. A published form with no draft is read as it stands, with «تعديل النموذج» to start a draft from a copy. The page remounts `FormSettings` and `FormBuilder` on every answer from the server (`key`), so local state always starts from what the server holds; `useLeaveGuard` holds a dirty draft.
- **Questions are plain data** (`lib/request-form-draft.ts`): a `FieldDraft` holds what was typed, `toDefinition` turns it into the shared schema's input and `requestFormFieldSchema` is the one judge; `fieldProblems` only names, in the manager's own words, what can be fixed. A key (`q1`, `q2` …, `c1` for a choice) is made once and never typed, so it stays the same across versions. Every question is required (F4): there is no switch for it. A linked question (a name part, the phone, an identity or civil record number) has no options of its own: its value is the citizen's file's. The builder warns when no question asks for an identity copy (F12): the portal adds the standard step.
- **Filling a form** (Story 8). `components/request-forms/form-renderer.tsx` is the one renderer: `AnswerFields` draws each question on the kit's own control by type (text, long text, number, date on `DatePicker`, phone, document number, a single choice on `Select`, several on `Checkbox`, yes/no on `SegmentedControl`), a question copied from the citizen's file as a read-only line that says where it comes from, or, when the file holds nothing, that the request waits for a clerk (F4); `PaperFields` draws a file question's papers. It holds no state and every problem comes in as a code read as `requestForms.fill.issues.<CODE>`. `lib/request-form-fill.ts` is the pure side the portal and the counter share (`stepsFor`, `answersToSend`, `answerIssues` over the shared `parseAnswers`, `blockedFields`, `firstMissingStep`). The portal's wizard (`my-file/requests/new`) lists the forms the manager switched on; a form has «العقار» only when it asks the card, the capacity or the purpose, «الأجوبة» for its questions, «المستندات» always (every online request carries an identity copy, F12: a form's own identity question stands in for the standard one), then «المراجعة»; a refusal of the answers (`REQUEST_ANSWERS_INVALID`) returns the person to the question it names. The counter (`CounterRequestForm`) takes `forms` and, once a citizen and a form are chosen, reads `GET requests/forms/:formId/prefill` so a clerk sees an empty copied question before filing. The staff panel shows the form and its version, every answer with where it came from, the questions still holding no paper, and adds a paper to a question; the citizen's own page shows their answers with identity numbers masked (F8), refuses «ادفع الآن» while a paper is missing and lets them add one to its question; «جاهزة للاستلام» starts the statement from the form's own draft (F9). **Not rendered yet against a mocked API** (UI §16.4), and the printed paper does not carry the answers: the statement the clerk writes is what is printed.

## Recipe: add a staff screen

Model: `app/[tenant]/[locale]/[adminPath]/(protected)/citizens/review/page.tsx` `ReviewQueuePage`.

1. **API function** in `lib/api-client.ts` beside its feature, shaped like `getReviewQueue`.
2. **Route** `app/[tenant]/[locale]/[adminPath]/(protected)/<section>/page.tsx`: `'use client'`,
   `use(params)`, `base = /<tenant>/<locale>/<adminPath>`.
3. **Roles**: a `NAV_GROUPS` row (in the group of the job it serves; at most five rows a group,
   an icon no other row uses — `lib/nav.test.ts` fails otherwise; its name a `key` in `messages.nav.items`, which the page's `PageHeader` reads through `navLabel`, `lib/nav-10.test.ts`) with `roles` from the same shared set as the controller's
   `@Roles` (`role-sets.ts` in shared-schemas); gate controls with an allow-list in
   `lib/staff-roles.ts` and `hasRole`. Never a deny-list: the next read-only role, or an
   undefined role on first paint, would get the write controls. A write page that a role
   can reach by its address sends a role that cannot write back to the read page, as
   `case-editor`, `building-editor` and the settle page do (the citizen cash page sends a
   collector, who may settle but not into the safe, to the settle page: `CASH_COUNTER_ROLES`,
   and the citizen file's row button follows it), and a component that offers an
   action takes the permission as a required prop (`canSend`, `canAnswer`, `canOpen`)
   rather than a default that fails open.
4. **Messages**: a namespace in both message files, including `aria-label`, `title`,
   toasts, units and error texts (TXT-2).
5. **Read**: `useStaffSession`, then `useStaffQuery`; list state from `useUrlPagination`,
   `useTabSearch`, `useUrlState`.
6. **Layout**: root `w-full space-y-6 px-4 py-6 sm:px-6 lg:px-8`, `PageHeader` (a title and
   no subtitle — the prop no longer exists, PRIM-1; a page with a way back declares it with
   `HeaderBackLink`, which the header draws, PRIM-2), `Card` > `CardContent className="p-0"` > borderless `DataTable`
   (`manualPagination manualFiltering sortable={false}`, `loading`, `error`, `onRetry`,
   labels from `useTableLabels`, with `{ columnsMenu: true }` when the table passes
   `columnStorageKey`) (LAY-1, BAN-4, PRIM-3). A failed write above it is `Alert`
   (`variant="destructive" live="alert"`), never a red `<p>` (CTL-12).
7. **Panels and cells**: `LoadingState`, `EmptyState`, `ErrorState`; `CellTag`, `Money`,
   `formatDate` and friends, `formatPhone` (PRIM-5 to PRIM-12). `Money` isolates the signed
   figure left to right (minus U+2212, `moneyParts` in `lib/currency.ts`) and leaves the unit in
   the page's direction; `currency` draws a dollar or euro figure the same way, `signed` adds «+»
   for a ledger movement, and `wrap` lets the unit drop under the figure — a figure in a
   `StatItem` passes it, because `StatItem` wraps and never truncates; its `hint` is a short muted
   line that qualifies the figure («منها متأخرات», «آخر دفعة: …»), not a local tile. The treasury draws every
   figure through `TreasuryAmount`, which is `Money` with `exact`.
8. **Writes**: in-flight ref, `invalidateQueries`, `useToast`; destructive actions through
   `ConfirmDialog`; `closeLabel` on every `DialogContent` (STA-3, STA-4, PRIM-16).
9. **Split** into `components/admin/<feature>/*` past about 600 lines (CODE-6, model `cases/`).
10. **Test** pure logic as `lib/<name>.ts` plus `lib/<name>.test.ts`; run the UI §16 pre-merge checklist.

## Environment variables

Names only. Nothing validates them; there is no frontend env schema. `NEXT_PUBLIC_*` values
are inlined at build time. The local `.env.local` block is in
[docs/database-environments.md](../../docs/database-environments.md).

| Name | Read in |
|---|---|
| `NEXT_PUBLIC_API_URL` | `lib/public-config.ts` (`API_URL`), the one read and the one fallback (`'http://localhost:4000/api/v1'`); `lib/api/core.ts` re-exports it, `middleware.ts`, the dashboard's export link and `lib/tenant-config.server.ts` import it |
| `NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN` | `lib/public-config.ts` (`MAPBOX_ACCESS_TOKEN`); `fullscreen-map.tsx`, `parcel-pin-picker.tsx` and `zone-editor-map.tsx` import it |
| `NEXT_PUBLIC_DAY3ATI_MEDIA_ORIGIN` | `middleware.ts` (adds it to the CSP's `img-src`) and `lib/news-media.ts` (`thumbnailSrc`): the https origin of Day3ati's media host, which for complaint photos is the Day3ati API's own origin, so News and complaint pictures load. Unset, malformed or plain http: no thumbnail, and the policy is unchanged (`httpsOrigin`) |
| `NEXT_PUBLIC_SENTRY_DSN`, `NEXT_PUBLIC_SENTRY_ENVIRONMENT`, `NEXT_PUBLIC_VERCEL_ENV`, `NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA` | `lib/sentry-options.ts`; the commit also in `lib/public-config.ts` (`COMMIT_SHA`), for the service worker's version |
| `SENTRY_ORG`, `SENTRY_PROJECT`, `CI`, `VERCEL`, `NEXT_DIST_DIR` | `next.config.mjs`, build time |

## Commands

| Purpose | Command |
|---|---|
| Dev server, port 3000, Turbopack (`next dev --turbo`; `next build` still compiles with webpack; its warnings: [gotchas](../../docs/gotchas.md#next-dev---turbo-warns-about-the-workspace-root-and-import-in-the-middle)) (root `pnpm dev` checks the env first) | `pnpm --filter @mechanization/frontend dev` |
| Typecheck | `pnpm --filter @mechanization/frontend typecheck` |
| Lint, as CI runs it (whether `next lint` reads the flat config is **Unverified**) | `pnpm lint` |
| Unused files, exports and dependencies, every workspace (knip; root `knip.jsonc`, new findings fail) | `pnpm lint:unused` |
| Unit tests, watch mode | `pnpm --filter @mechanization/frontend test`, `pnpm --filter @mechanization/frontend test:watch` |
| Production build that leaves the dev server's `.next` alone | `pnpm build:check` |
| First, after a shared-schemas change (the app reads its `dist/`) | `pnpm --filter @mechanization/shared-schemas build` |

Node is the major in the root `.nvmrc` (24). `apps/frontend/Dockerfile` takes it as `ARG NODE_VERSION`, held to the
file by `pnpm check:parity`. The Node version Vercel builds and serves with is a project setting outside this repo
(**Unverified** that it is 24).

## Tests

Vitest (`apps/frontend/vitest.config.mts`): `environment: 'node'`, only `lib/**/*.test.ts`,
with `vitest.setup.ts` stubbing `navigator.onLine` and `window`, and `oxc.jsx.runtime: 'automatic'` because `tsconfig` says `jsx: preserve` for Next, which the runner cannot parse (a test that imports a `.tsx` needs it). 164 test files, 2,809 cases (counted 2026-12-02 on `chore/merge-page-08-rest`: PAGE-08's parts 2 to 4 (#294, #296, #297) on `develop@91681ed6`, run alone; 158 and 2,690 counted 2026-12-02 on `chore/merge-page-08-1` (PAGE-08 part 1 on `develop@48bb6059`, PAGE-16 merged), run alone; 155 and 2,619 counted 2026-12-02 on `refactor/cleanup-page-08-citizens`, `lib/page-08-register.test.ts` and `lib/page-08-review.test.ts` added and the NAV-11 pin in `lib/nav-03-04-11.test.ts` reading the register's message; 153 and 2,597 counted 2026-12-01 on `feat/complaints-integration` with `develop@907b50bd` merged in: `lib/complaints.test.ts`; 152 and 2,563 counted on `chore/merge-train-2026-12-01`: the cleanup sprint's passes #270–#285, `lib/citizen-form-dom.test.ts`'s timer case (#286) and the request forms (#194, `lib/request-form-draft.test.ts` and `lib/request-form-fill.test.ts`) together, run alone: under a busy machine the PAGE-07 and PAGE-09 DOM tests can time out; 131 and 2,274 counted 2026-12-01 on `refactor/cleanup-pag-03-cases-server-paging`, `lib/pag-03.test.ts` added and the PAG-03 pin in `lib/page-10.test.ts` rewritten; 134 and 2,320 counted 2026-12-01 on `refactor/cleanup-page-09-rest` part 4, `lib/page-09-editor-dialogs.test.ts` added; 133 and 2,290 on part 3, `lib/page-09-census-summary.test.ts` and `lib/page-09-types.test.ts` added; 131 and 2,276 counted 2026-12-01 on `refactor/cleanup-page-09-buildings` part 2, `lib/page-09-zones.test.ts` added; 130 and 2,259 on part 1, `lib/page-09-buildings.test.ts` added; 135 and 2,310 counted 2026-12-01 on `refactor/cleanup-page-11-rest`, `lib/page-11-corrections.test.ts`, `lib/page-11-lists.test.ts` and `lib/tiered-matrix-editor-render.test.ts` added; 132 and 2,289 counted 2026-12-01 on `refactor/cleanup-page-11-settle`, `lib/page-11-settle.test.ts` added; 131 and 2,272 counted 2026-12-01 on `refactor/cleanup-page-11-payments`, `lib/page-11-payments.test.ts` added; 130 and 2,260 counted 2026-12-01 on `refactor/cleanup-page-11-fees`, `lib/page-11-fees.test.ts` added; 132 and 2,285 counted 2026-12-01 on `refactor/cleanup-page-15-settings`, `lib/page-15-settings.test.ts` added; 131 and 2,271 counted 2026-12-01 on `refactor/cleanup-page-15-account`, `lib/page-15-account.test.ts` added and `lib/dialog-write-guards.test.ts` reading the account guards in their new files; 130 and 2,256 counted 2026-12-01 on `refactor/cleanup-page-15-system`, `lib/page-15-staff.test.ts` added; 133 and 2,292 counted 2026-12-01 on `refactor/cleanup-page-07-dashboard`, `lib/page-07-dashboard.test.ts` and `lib/dashboard-figures.test.ts` added; 131 and 2,271 counted 2026-12-01 on `refactor/cleanup-page-07-landing`, `lib/page-07-profile.test.ts` and `lib/page-07-roster.test.ts` added; 130 and 2,263 counted 2026-12-01 on `fix/cleanup-submit-09-retry-keys`, `lib/submit-09.test.ts` added; 130 and 2,264 counted 2026-12-01 on `refactor/cleanup-page-10-case-editor`, `lib/page-10.test.ts` and `lib/localised-labels.test.ts` extended; 130 and 2,257 counted 2026-12-01 on `refactor/cleanup-page-13-audit-report`, `lib/page-13.test.ts` added; 129 and 2,246 counted 2026-11-30 on `feat/map-loading-news-gate-quality-tables`, `lib/quality-tables-dom.test.ts` added and the review DOM tests reading the table layout through the harness's `field`; 124 and 2,217 counted 2026-11-26 on `refactor/cleanup-page-13-finding-compare`, `lib/quality-compare-dom.test.ts` and `lib/quality-compare-render.test.ts` added; 122 and 2,125 counted 2026-11-26 on `refactor/cleanup-page-13-findings-list`, `lib/quality-findings-dom.test.ts` and `lib/quality-findings-render.test.ts` added; 120 and 2,036 counted 2026-11-25 on `refactor/cleanup-page-13-review-queue`, `lib/quality-review-dom.test.ts`, `lib/quality-review-render.test.ts` and `lib/quality-files.test.ts` added; 117 and 1,934 counted 2026-11-25 on `refactor/cleanup-page-12-transfer-form`, `lib/record-transfer-form-dom.test.ts` and `lib/record-transfer-form-render.test.ts` added; 115 and 1,862 counted 2026-11-25 on `refactor/cleanup-page-12-expense-form`, `lib/record-expense-form-dom.test.ts`, `lib/record-expense-form-render.test.ts` and `lib/treasury-form-files.test.ts` added; 112 and 1,805 counted 2026-11-25 on `feat/time-picker-u8`, `lib/time-input.test.ts` and `lib/time-picker-dom.test.ts` added; 110 and 1,703 counted 2026-11-25 on `fix/cleanup-page-12-10`, `lib/print-roots.test.ts` and `lib/page-10.test.ts` added; 108 and 1,663 counted 2026-11-25 on `fix/cleanup-page-04-14`, `lib/page-04.test.ts` and `lib/page-14.test.ts` added; 106 and 1,615 counted 2026-11-25 on `fix/cleanup-nav-05-page-01-nav-10`, `lib/nav-05-page-01.test.ts` and `lib/nav-10.test.ts` added, `lib/settings-roles.test.ts` deleted; 105 and 1,555 counted 2026-11-25 on `fix/cleanup-nav-03-04-11`, `lib/nav-03-04-11.test.ts` and `lib/page-tabs-dom.test.ts` added, the NAV-12 test's section removed; 103 and 1,520 counted 2026-11-25 on `fix/cleanup-nav-02-06-07`, `lib/nav-02-06-07.test.ts` and `lib/use-role-gate-dom.test.ts` added; 101 and 1,482 counted 2026-11-25 on `fix/cleanup-err-05-pag-05`, `lib/err-05-pag-05.test.ts` added, with PR #239's `lib/block-refusals.test.ts` and its cases; 99 and 1,425 counted 2026-11-24 on `refactor/cleanup-god-21-building-editor-phase-3`, `lib/building-editor-hooks.test.ts` added and five cases in `building-editor-dom.test.ts`; 98 and 1,394 on `refactor/cleanup-god-21-building-editor-phase-2`, `lib/building-editor-files.test.ts` added; 97 and 1,367 on `refactor/cleanup-god-21-building-editor-phase-1`, `building-editor-render`, `-dom`, `-grid` and `-rules` tests added; 93 and 1,323 on `chore/test-renderer-jsdom`, `lib/citizen-form-dom.test.ts` added; 92 and 1,307 on `refactor/cleanup-god-22-citizen-form-phase-2c`, `lib/citizen-form-state.test.ts` and `lib/citizen-form-hooks.test.ts` added; 90 and 1,261 on `refactor/cleanup-ux-09-10-datatable`, `lib/ux-09-10-data-table.test.ts` added; 89 and 1,247 on `chore/cleanup-decided-dead-13-page-03-cache-02-page-05-06`, `lib/dead-13-page-03-cache-02.test.ts` added and the «حسابي» test removed; 88 and 1,239 on `refactor/cleanup-god-22-citizen-form-phase-2b`, three render scenarios added; 88 and 1,236 on `refactor/cleanup-god-22-citizen-form-phase-2a`, `lib/citizen-form-render.test.ts` added; 87 and 1,226 on `refactor/cleanup-god-22-citizen-form-phase-1`, `lib/citizen-form-logic.test.ts` added; 86 and 1,187 on `refactor/cleanup-low-god-23-ux-04-08-10-24-nav-12`, `lib/map-palette.test.ts` and `lib/ux-08-22-24-nav-12.test.ts` added; 84 and 1,156 on `refactor/cleanup-arch-20-23-cache-03-err-07`, `lib/arch-20-23-cache-03-err-07.test.ts` added; 83 and 1,132 on `chore/cleanup-dead-06-07-14`, `lib/dead-06-07-14.test.ts` added; 82 and 1,116 on `refactor/cleanup-ux-12-13-16`, `lib/ux-12-13-16.test.ts` added; 81 and 1,092 on `fix/cleanup-ux-06-17-23`, `lib/ux-06-17-23.test.ts` added; 80 and 1,082 on `refactor/cleanup-dry-16-17-18`, `lib/dry-16-17-18.test.ts` added; 67 and 850 on `feat/unit-types`, `lib/unit-types.test.ts` added; 66 and 842 on `feat/arrears-import-ui`, `lib/arrears.test.ts` added; 65 and 832 the same day, `lib/use-staff-query.test.ts` added; `lib/news-media.test.ts` and the News rows of `lib/nav.test.ts` added; `lib/news.test.ts` and `lib/news-article-form.test.ts` added; 57 and 742 counted
2026-10-26 on `fix/fee-wizard-review`). Several read components rather than render them:
`back-navigation.test.ts` every page and component under `app/` and `components/`, so that only
the header and the two toolbars PRIM-2 names draw a `BackLink`; `print-pages.test.ts` and `payout-hosts.test.ts` read every
print page and every payout-dialog host, `transfer-screens.test.ts` the transfer screens,
`commission-payout.test.ts` the payout dialog, `bulk-settle.test.ts` the bulk dialog's gate,
`bill-receipts-screens.test.ts` the bill page, the citizen file's bill rows, «وصولات الفاتورة» and
the reversal dialog, `citizen-payments.test.ts` the portal's pay dialog, «ملفّي» and payments page,
and `inspector-payouts.test.ts` the payout history page. `bill-receipts-screens.test.ts` parses
its pages with TypeScript's own parser to ask under which condition an element is drawn, so a
re-layout does not fail it and a new condition does.
What a component does once it is mounted is tested with `jsdom` (a dev dependency since 2026-11-24, no Testing Library): a
test file opts in with `// @vitest-environment jsdom` on its first line, and every other file stays on `node`. The setup file
stubs `window` and `navigator` only where there is no `document`. `lib/citizen-form-dom.test.ts` mounts `CitizenForm`
(`act` and `react-dom/client`) and drives it: the draft written on mount and on a typed value, a record that arrives late, the
effects that clear a disallowed type and withdraw a flag on a field no longer asked, a flag raised and withdrawn, a card
removed with its flags renumbered, «تراجع», a step change that hides a page without unmounting it, a refused save. jsdom has
no layout and no scrolling (`scrollTo` and `scrollIntoView` are stubbed in the file), so it says nothing about 360/768/1440px;
see [gotchas](../../docs/gotchas.md) for what a DOM test needs. The treasury's expense form is mounted too (`lib/record-expense-form-dom.test.ts`, the select, wallet select and date picker
stood in for): two presses in one tick make one payment; `expense:pay` and `expense:request` are separate keys, kept across a
refusal, a lost answer and a remount, spent when the server says the act exists; the urgent ceiling refuses, offers the
request, and only warns after a lost answer; each field reaches the payload. `lib/record-expense-form-render.test.ts`
fingerprints thirteen states with the real controls and a frozen clock (`EXPENSE_FORM_DUMP`, `UPDATE_EXPENSE_FORM_RENDER`).
The transfer form is mounted the same way (`lib/record-transfer-form-dom.test.ts`; the two wallet lists and the date picker
stood in for by `lib/transfer-form-harness.ts`): one transfer per press, `transfer:new` kept and spent by the same rules, a
shortage and a rate reason that only warn on the retry of a lost press, and what each field does to the others.
`lib/record-transfer-form-render.test.ts` fingerprints eighteen states (`TRANSFER_FORM_DUMP`, `UPDATE_TRANSFER_FORM_RENDER`).
The review queue and the quality checks are mounted with the real query cache (`lib/quality-review-dom.test.ts`; the API,
the toasts, the address and the lists stood in for by `lib/quality-review-harness.ts` and the transfer form's harness): what
each reads and sends, the toasts in both languages, one write per record, and what a failed re-read leaves on screen.
`lib/quality-review-render.test.ts` fingerprints twenty states in Arabic and English with dates stood in for
(`QUALITY_REVIEW_DUMP`, `UPDATE_QUALITY_REVIEW_RENDER`).
The findings list is mounted the same way (`lib/quality-findings-dom.test.ts`, the comparison stood in for; fixtures in
`lib/quality-findings-harness.ts`, which mounts nothing: no `lib` module imports a component), and
`lib/quality-findings-render.test.ts` fingerprints twelve states in both languages, the dialog included
(`QUALITY_FINDINGS_DUMP`, `UPDATE_QUALITY_FINDINGS_RENDER`).
The comparison is mounted too (`lib/quality-compare-dom.test.ts`, fixtures in `lib/quality-compare-harness.ts`, the merge
dialog stood in for): which file's copy is read and when, what is refused before anything is sent, the exact body of a
correction (the file as read, one field moved, its version and reason), what a refusal and a stale version leave on screen;
`lib/quality-compare-render.test.ts` fingerprints fourteen states in both languages (`QUALITY_COMPARE_DUMP`,
`UPDATE_QUALITY_COMPARE_RENDER`).
The second component mounted is the building editor
(`lib/building-editor-dom.test.ts`, the map stubbed because jsdom has no WebGL): two presses of «إنشاء المبنى» in one tick make one
building, and the creation key `building:<parcel>` goes out as the `clientSubmissionId`, is kept across a refusal and across a
lost answer (marked in doubt), survives a remount (the draft puts the officer back on the last step), is spent once the building
is on file, and is the id the offline queue gets. It also drives the sector list and the debounced parcel lookup, the gate a
structure already on the parcel puts on the facility step (acknowledge it and say why; the next letter predicted), a correction
(the building loaded into the form, the save rehearsed with `dryRun` and the version it was made against, nothing written until
«Confirm and save»), what was typed in a correction surviving a remount, and the stale-draft question when a colleague has saved
since. The editor's state and effects are in seven hooks under `components/admin/building-editor/`
(`lib/building-editor-hooks.test.ts` pins their call order, the thirteen effects, the in-flight guard and the held key). `lib/building-editor-render.test.ts` fingerprints each step's first paint, the
same net as the citizen form's (`BUILDING_EDITOR_DUMP`, `UPDATE_BUILDING_EDITOR_RENDER`); it does not see the map or an edit,
which shows a spinner until its building loads.
No accessibility or end-to-end tests exist, and one test is a net rather than a test of behaviour: `lib/citizen-form-render.test.ts` renders
`CitizenForm` on the server (`react-dom/server`, `next-intl`, `next/navigation` mocked) for ten pages (a household in
`ar` and `en`, a non-resident owner, an estate, an institution, a household with a house, a building and a tenant's
card in edit mode, a residence move applied (with «تراجع»), an estate after a death, a phone note, and the offline/saving state) and compares each page's length and SHA-256 with
`lib/__fixtures__/citizen-form-render.json`. The form keeps every step in its first paint, hidden by CSS, with the step bar
and both action bars, so a change that only moves markup must leave it identical. It cannot see effects, clicks or the
five dialogs (closed on first paint). Run with `CITIZEN_FORM_DUMP=<dir>` to write the pages one tag per line and diff them
against a dump from another commit, and with `UPDATE_CITIZEN_FORM_RENDER=1` to rewrite the fixture when the markup
changed on purpose. A rendered check otherwise uses the uncommitted headless harness of UI §16.4. Untested, so add a test
when you touch them: `lib/session.ts`. The Sentry scrubber and `csvCell` moved to
`@mechanization/shared-schemas` (DRY-04, DRY-05, 2026-11-24) and are tested from the backend
(`sentry-redaction.spec.ts`, `csv-cell.spec.ts`); `lib/sentry-options.ts` calls `scrubEvent` with
`{ request: 'url-only' }`.
`lib/nav.test.ts` (2026-10-09) covers `components/admin/nav.ts`: each role's landing page,
`canAccessPath`, `activeNavItem`, and the sidebar's shape — every path once, at most five rows
a group, one icon per row. A path under no row, or under a row wider than the page, is reachable by address
(`canAccessPath` reads `NAV_GROUPS` only), so a page that is not for every role the row above it admits turns the others away
itself: `useRoleGate` (`components/admin/use-role-gate.ts`) gives the page its token only when the role is allowed, and for the
others says why in a toast (`access` messages) and `router.replace`s once. «تسجيل مواطن جديد» (`CITIZEN_RECORD_EDIT_ROLES`),
«فواتير تأثّرت بتصحيحات» (`PAYMENT_REVIEW_READ_ROLES`) and «أمان الحساب» have no sidebar row since 2026-11-25 (NAV-02, NAV-07,
NAV-06): `OFF_SIDEBAR_PAGES` in `nav.ts` names them for the header's crumb (`pageNavItem`) and, for the first, the command
palette (`paletteOnlyItems`); `lib/nav-02-06-07.test.ts` and `lib/use-role-gate-dom.test.ts` pin it. (`lib/currency.ts` gained `currency.test.ts` on 2026-10-09, with
`currencyUnit`, the one home of the «ل.ل»/«$» field unit that three finance components had
each copied.)

## Current state and known issues

- UI debt with counts and files, including the contrast failures:
  [docs/ui-ux-standards.md](../../docs/ui-ux-standards.md) §17.
- Code debt (49 `.tsx` files over 600 lines, counted 2026-11-23 before the GOD-21 and GOD-22 splits; `lib/api-client.ts` at 622 lines after the splits of 2026-11-24 (7,815 on 2026-11-23), dead
  modules, UTC "today"): [docs/code-quality.md](../../docs/code-quality.md).
- Traps (tailwind-merge 3 on Tailwind 3, missing providers on the
  citizen side, null token on first paint, `sw.js` `VERSION`, the CSP nonce, `[adminPath]` is not a control):
  [docs/gotchas.md](../../docs/gotchas.md).
- Client security gaps (offline PII in plaintext that survives sign-out):
  [docs/security.md](../../docs/security.md#known-gaps).
