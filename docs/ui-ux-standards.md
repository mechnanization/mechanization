# UI/UX standards: binding for every change to `apps/frontend`

Last verified against the code: `feat/dr-20-browser-check` (on `feat/dr-15-dashboard-batch-2b-cards`, D3-728), 2026-12-14: the dashboard sprint checked in headless Edge at 360 and 1440, both languages and themes, on a mocked API; `DialogContent` returns focus to whatever had it when it opened (PRIM-16, PRIM-17), `DialogTitle` is `leading-snug`, since a wrapped Arabic title's hamza ran into the line under it, a `field`-size `SegmentedControl` still truncates and the other sizes wrap, and what was found and left is in §17.3 and §17.4; the previous entries: `feat/dr-11-dashboard-batch-1-cards` (on `feat/dr-10-dashboard-layout`, D3-719): `ChartCard`'s table toggle worded in both languages and 44px tall (measured in headless Edge at 360 and 1440), 2026-12-14; `feat/dr-10-dashboard-layout` (D3-718): §17.1, the dashboard's `KpiCard` is gone (the four figures are a `StatStrip`), 2026-12-14; DR-04 (D3-712) adds focus restoration to PRIM-16 after a cancellation removes its trigger, 2026-12-13; `feat/live-location-dot`: the debt counts of `fullscreen-map.tsx` and `zone-legend.tsx` after the map's bar and sectors panel were rebuilt, 2026-12-12; FX-04 (D3-680): the unverified-fields review uses the shared Dialog, reveals the destination field, and fits the visual viewport during mobile keyboard entry, 2026-12-11; D3-681 (FX-05) removed the unused citizen form focus mode, 2026-12-11; `feat/fx-06-action-bars` (on `fix/fx-03-citizen-wizard`, D3-682, FX-06): the citizen form's bars brought under LAY-10 (two buttons and a ⋯ menu on a phone, 48px under `coarse:`, a refused save's reason as text), and three faults its browser pass found outside the bars added to §17.4, 2026-12-11; `fix/fx-03-citizen-wizard` (D3-679, FX-03): the citizen wizard saves from step three on phones, with the former field focus provider recorded in §17.1, 2026-12-11; `feat/fx-09-citizen-controls` (on `develop@d89f02a2`, D3-685 FX-09): the citizen form's raw reason inputs (a flagged `Field`, the units reason) and the unit picker's floor input at 16px on a phone (TYP-6), and their buttons, the two `SelectTrigger`s and the add-unit row at the 48px touch floor (LAY-7); class changes read, not rendered, 2026-12-10; `feat/fx-02-citizen-column` (on `develop@d89f02a2`, D3-678 FX-02): LAY-9 applied to the citizen editor (its root, and its load-error state, `mx-auto max-w-3xl`, the desktop action bar spanning that root) and its duplicate-reason Textarea at 16px on a phone (TYP-6); class changes read, not rendered, 2026-12-10; `docs/confirm-form-widths` (on `develop`, D3-677): LAY-9's three widths confirmed by the product owner, no longer proposed, 2026-12-10; `test/fx-30-16px-guard` (on `develop@d89f02a2`, D3-707 FX-30): TYP-6 names its guard, `apps/frontend/lib/fx-30-16px-guard.test.ts`, checked by running it on a local merge of the seven 16px fixes (D3-678, 685, 689, 703 to 706), 2026-12-10; `feat/fx-29-fees-quality-16px` (on `develop@d89f02a2`, D3-706 FX-29): the §17.4 16px row, the bill-type select, the checks panel and the review return form now at 16px on a phone (class changes read, not rendered), 2026-12-10; `feat/fx-26-kit-search-16px` (on `develop@d89f02a2`, D3-703 FX-26): PRIM-24 and PRIM-29, `SearchField` (`text-base sm:text-sm`) and `FilterInput` (`text-base sm:text-xs`) at 16px on a phone and 48px under touch, and the pair out of the §17.4 debt row; read from the classes by `lib/fx-26-kit-16px.test.ts`, not measured in a browser, 2026-12-10; `feat/fx-28-16px-search-signin` (on `feat/fx-11-municipality-frame`, FX-28, D3-705): §17.4's TYP-6 row without the staff sign-in, the command palette and the census map's parcel search, which are `text-base sm:text-sm` now (`lib/fx-28-16px-search-signin.test.ts`); the row's count of the rest not recounted, 2026-12-10; the previous entries: `feat/fx-14-pin-overlay` (on `feat/fx-13-zone-chips`, FX-14): PRIM-17's `DialogContent` takes `fullScreen` (the entrance pin map, `building-editor/pin-overlay.tsx`), and the pin picker takes `cooperative`, `tapToPin` and `frameSignal`, 2026-12-10; the previous entries: `feat/fx-13-zone-chips` (on `feat/fx-12-editor-layout`, FX-13): PRIM-14's `ChipGroup` takes a `swatch`, 2026-12-10; `feat/fx-27-citizen-file-16px` (on `develop@d89f02a2`, D3-704 FX-27): the citizen file's five files (`complete-record-dialog`, `unverified-fields-dialog`, `duplicate-review-dialog`, `citizen-detail-drawer`, `after-tenancy-question`) at 16px on a phone and 48px under touch, and out of the §17.4 debt row; read from the classes by `lib/fx-27-citizen-file-16px.test.ts`, not measured in a browser, 2026-12-10; `docs/forms-ux-rules` (on `develop@e08fb73f`, D3-677 FX-01): TYP-6 extended to raw inputs and caller overrides, LAY-9 (centred column per form kind, widths proposed), LAY-10 (the sticky action bar), their §16 rows and the §17.4 debt row; rules only, no code checked, 2026-12-10; `fix/claim-calendar-clip` (on `develop@99a8426b`): FRM-6's calendar placement — below its field, above when the viewport has no room below, never clipped by a card around it; rendered on «إصدار مطالبة» in headless Chromium, 2026-12-08; `chore/merge-train-2026-12-08`: §17.6's «التفاصيل» crumb on the fees page's sub-pages, found rendering `fees/holidays`, 2026-12-08; `feat/billing-merge-carries-credits` (on `feat/billing-credits-screens`): §17.6, raw money in «دمج ملفين» found, 2026-12-08; `refactor/cleanup-page-16-payments` (on `develop@a0bfcec9`, cleanup sprint PAGE-16, part 1): §17.6's Arabic-Indic digits, the pay dialog's steps, 2026-12-01; `chore/merge-train-2026-12-01` (on `develop@a0bfcec9`: the cleanup sprint's page passes #270–#285, #286, and the request forms #194 on `0120`–`0122`): `useGoBack` gone from `components/ui/back-link.tsx` (no caller since PAGE-07; `BackLink` is the way back), and the digits note in §17 with PAGE-07's and PAGE-09's fixes together (only `map-export-dialog.tsx` still open), 2026-12-01; `refactor/cleanup-page-09-rest` (cleanup sprint PAGE-09, part 4): §17.6's distance badge, now on `FORMAT_LOCALE`, 2026-12-01; `refactor/cleanup-page-11-fees` (on `develop@a0bfcec9`, cleanup sprint PAGE-11, part 1): §17's double-submit row no longer says «تكليف مباشر» takes no retry key (it has since 0102), 2026-12-01; `refactor/cleanup-page-15-settings` (on `refactor/cleanup-page-15-account`, cleanup sprint PAGE-15, part 3): TXT-1 and §17's copy-mechanisms row without `settingsCopy`, which is deleted, 2026-12-01; `refactor/cleanup-page-15-system` (on `develop@a0bfcec9`, cleanup sprint PAGE-15, part 1): §17's UX-13 note names the staff page's one-time key dialog in its own file, 2026-12-01; `refactor/cleanup-page-07-dashboard` (on `refactor/cleanup-page-07-landing`, cleanup sprint PAGE-07, part 2): §17's digits row without the dashboard's inspector tiles, 2026-12-01; `refactor/cleanup-page-07-landing` (on `develop@a0bfcec9`, cleanup sprint PAGE-07, part 1): §17's digits row without the inspector roster and profile (their counts through `FORMAT_LOCALE`), and the profile's hand-rolled tab strip replaced by the kit's `Tabs`, 2026-12-01; `feat/map-loading-news-gate-quality-tables` (on `develop@671db9e4`): `DataTable`'s `expanded` / `onExpandedChange` and the `data-layout` of its two layouts (PRIM-3), and §17.1's lists moved to it («الجودة»'s three card lists, the earnings page's three), 2026-11-30; `refactor/cleanup-god-21-building-editor-phase-2` (on `refactor/cleanup-god-21-building-editor-phase-1`, cleanup sprint GOD-21, phase 2): the building editor's «no pin» reason box, the one hand-tinted box §17.2 allows there, now lives in `building-editor/map-section.tsx`, 2026-11-24; `refactor/cleanup-ux-09-10-datatable` (on `chore/cleanup-decided-dead-13-page-03-cache-02-page-05-06`, cleanup sprint UX-09, UX-10, decision U-2 of 2026-11-24): the collector custody panel, the payouts page, the users section and the daily audit drawn with `DataTable`, whose phone cards now draw an expanded row (§17.1 recounted: 12 tables in 10 files, 39 `DataTable` users), 2026-11-24; `chore/cleanup-decided-dead-13-page-03-cache-02-page-05-06` (on `refactor/cleanup-god-22-citizen-form-phase-2b`, cleanup sprint DEAD-13, PAGE-03, CACHE-02, PAGE-05, PAGE-06, the decisions U-15, U-21, U-3, U-22 and U-23 of 2026-11-24): the accent swatch in §17.2 and the «Accent palettes» comment in §17.7 removed with the accent system, 2026-11-24; `refactor/cleanup-god-22-citizen-form-phase-1` (on `refactor/cleanup-low-god-23-ux-04-08-10-24-nav-12`, cleanup sprint GOD-22, phase 1 of 2): the citizen form's pure logic moved out of `components/admin/citizen-form.tsx` into `lib/citizen-form-askable.ts` (which fields it asks, how flags are renumbered), `citizen-form-payload.ts` (what goes on the wire) and `citizen-form-validation.ts`, with `emptyCitizen` in `citizen-form-values.ts` and `flagsToArray` in `field-flags.ts`; `ResidenceChooser`, `StepNotesField` and `FormSection` into `components/admin/citizen-form/`; the file 2,542 → 1,758 lines, `CitizenForm` itself (1,648 lines) not yet split (`lib/citizen-form-logic.test.ts`), 2026-11-24; `refactor/cleanup-low-god-23-ux-04-08-10-24-nav-12` (on `refactor/cleanup-arch-20-23-cache-03-err-07`, cleanup sprint GOD-23, UX-04, UX-08, UX-22, UX-24, NAV-12): the fullscreen map's layer ids and sector strengths in `components/admin/map/map-layers.ts` and every map colour in `map/map-palette.ts` (the legend reads the roles the map paints), a `Tabs` primitive (`components/ui/tabs.tsx`, `@radix-ui/react-tabs`) under the case queues and the review queue, `DialogHeader`'s end padding clearing the close button, `/quality` forwarding on the server, and the account page's invented login history removed (`lib/map-palette.test.ts`, `lib/ux-08-22-24-nav-12.test.ts`), 2026-11-24; `refactor/cleanup-arch-20-23-cache-03-err-07` (on `chore/cleanup-dead-06-07-14`, cleanup sprint ARCH-20, ARCH-23, CACHE-03, ERR-07): no `lib` module imports a component (the citizen form's values, the grid's unit draft, a recorded payment, the building unit types and the Pager and DataTable labels now live in `lib`, and the components re-export them); the service worker's version is the build's commit, read from its own address (`/sw.js?v=<sha>`); the owner-link queue and its summary are invalidated by tenant; a staff page that throws keeps the shell, through `(protected)/error.tsx` (`lib/arch-20-23-cache-03-err-07.test.ts`), 2026-11-24; `chore/cleanup-dead-06-07-14` (on `refactor/cleanup-ux-12-13-16`, cleanup sprint DEAD-06, DEAD-07, DEAD-14): `confirm-cash-payment-dialog.tsx`, `workflow.tsx` and `lib/use-section-nav.ts` deleted (nothing imported them), `zod` removed from `apps/frontend/package.json` and the lockfile (no source imports it; `pnpm build:check` and the typecheck pass without it, `shared-schemas` brings its own), and seven exports nothing read deleted (`ROLLUP_KINDS`, `LocalOnlyNotice`, `hasUnitFigure`, `MIN_GRID_SIZE`, `MAX_GRID_SIZE`, `geometryCenter`, `isRtlLocale`); `backup-section.tsx` (DEAD-10, U-11), `useAccent` and `isAccent` (DEAD-13, U-15) kept for their decisions, `SHARED_SENTRY_OPTIONS` kept (the three Sentry configs spread it) (`lib/dead-06-07-14.test.ts`), 2026-11-24; `refactor/cleanup-ux-12-13-16` (on `fix/cleanup-ux-06-17-23`, cleanup sprint UX-12, UX-13, UX-16): the citizens import, the cadastre import and the crest picked through `FileInput` (the crest's zone shown with and without a logo, its «استبدال» button gone); the hand-rolled warning and info banners (the unit-correction dialog's `Callout`, the unlink, import, building-editor, matrix, `property-card`, cash-page and staff-dialog boxes) drawn as `Alert`, and the warning-sign emoji gone from the one-time key notice; `fees/corrections`' margin pair removed and the citizen form's mobile bar on `inset-x-0`, `unit-figures.tsx` reviewed and left as deliberate (`lib/ux-12-13-16.test.ts`), 2026-11-24; `fix/cleanup-ux-06-17-23` (on `refactor/cleanup-dry-16-17-18`, cleanup sprint UX-06, UX-17, UX-23): the toast's side stripe (`border-s-4`) removed, each tone now the icon and a 1px border of its colour; the survey progress bar grown with `scaleX` from the reading start, which leaves no `transition-all` in the source; the citizen wizard's and the citizens import's step numbers typed as Latin digits and the audit page's count written with `FORMAT_LOCALE.ar` (`lib/ux-06-17-23.test.ts`), 2026-11-24; `refactor/cleanup-dry-16-17-18` (on `fix/cleanup-ux-03-14-err-06`, cleanup sprint DRY-16, DRY-17, DRY-18): `normalizeArabic` imported from shared-schemas by `bill-type-select.tsx` (its local copy deleted) and used by `ConfirmDialog` to compare `requireText` (DES-3); the command palette's citizen search moved onto `useCitizenSearch` (new option `includeMerged`, with `includeArchived`, so a navigation search still offers merged and archived files); the offline `enabledPropertyTypes` fallback (`lib/api-client.ts` and the citizen editor's own copy) read from `PROPERTY_TYPE` (`lib/dry-16-17-18.test.ts`), 2026-11-24; `fix/cleanup-ux-03-14-err-06` (on `refactor/cleanup-dry-13-14-15`, cleanup sprint UX-03, UX-14, ERR-06): the unit grid's ten palette colours (and the inspector tiles' two, a slate label) as the ten `--identity-N` tokens, named by role, measured in both themes (`lib/identity-colours.test.ts` recomputes the contrast from `globals.css`); the Arabic-only toasts and attributes (the shell's menu, the citizens import's steps, the map, the receipt's crest, `ThemeToggle`, the toast's close button, `Field`'s «حقل إلزامي», the WhatsApp link, the zone delete and the receipt toasts) from messages (`lib/localised-labels.test.ts`); and `ErrorState` told `offline` by its caller (`useStaffQuery`'s `offline`, from the status) with its words from `messages.errorState`, the four `Alert`s that stood in for it (parcel roster, case editor, citizen editor, the users section) now an `ErrorState` with a retry, 2026-11-24; `fix/cleanup-ux-18-19-20` (on `fix/cleanup-ux-05-15-21`, cleanup sprint UX-18, UX-19, UX-20): the six large `CurrencyInput` figures given their `sm:` twin, `DataTable`'s phone-card buttons given a floor (`min-h-9 min-w-9`) instead of `size-9`, and `PageHeader`'s actions wrapping instead of scrolling sideways (`lib/layout-fixes.test.ts`), 2026-11-24; `fix/cleanup-ux-05-15-21` (on `refactor/cleanup-ux-11-arch-19-18`, cleanup sprint UX-05, UX-15, UX-21): the seven `text-[8px]`…`text-[11px]` classes raised to `text-xs` (the notifications bell's badge grown to `size-5` to hold it), `Field`'s «(اختياري)» read from the page's locale (`useLocale`) when no citizen-form flagging context names one, and the three calendar days (`reinspectAt`, `endedAt`, `paidOn`) shown with `formatDay` (`lib/ui-polish.test.ts`), 2026-11-24; `refactor/cleanup-ux-11-arch-19-18` (on `fix/cleanup-submit-06-err-02-ux-07`, cleanup sprint UX-11, ARCH-19, ARCH-18): `Pager` takes its words as `labels` (`usePagerLabels`, `lib/use-pager-labels.ts`, the new `pager` messages) and a `disabled` state, which all five screens pass from their read's `fetching`; the staff session read through `useStaffSession` on the fifteen protected pages and the seven components (`useStaffViewer` and `useStaffRole` in `lib/use-staff-session.ts` for a component that only needs to know who is signed in), a page that turns a role away giving it no token meanwhile; only `AdminShell`, `StaffRouteGuard`, the staff login page and the citizen pages still call `loadSession` (`lib/session-reads.test.ts`, `lib/pager-screens.test.ts`), 2026-11-24; `fix/cleanup-submit-06-err-02-ux-07` (on `fix/cleanup-nav-09-submit-03-04`, cleanup sprint SUBMIT-06, ERR-02, UX-07): the request sheet's paper upload and the corrections review guarded by in-flight refs; a failed damage read (the matrix and its drawer, `components/admin/damage/damage-read-failed.tsx`), property-number check and prefill read (`getCase`, `getBuilding` in the citizen editor) said on screen instead of read as «nothing there», the `damage.readFailed`, `citizenForm.prefillFailed` and `buildingEditor.cadastreUnchecked` messages; `DialogContent`'s close label defaulted to Arabic and passed by every caller, its close button and `Badge` on `focus-visible:` (`lib/dialog-close-label.test.ts`), 2026-11-24; `fix/cleanup-nav-09-submit-03-04` (on `refactor/occupants-datepicker-bills-panel`, cleanup sprint D3-244, SUBMIT-03, SUBMIT-04): the user menu's «أرباح المسح الميداني» drawn only when `canAccessPath` admits the role to its row (NAV-09), and the ownership, tenancy, unlink, duplex-merge, parcel-correction and unit-delete dialogs, the account-security writes (email, authenticator enrol, confirm, disable, reconfigure), «استعادة» of a deleted staff account, «نقل السكن»'s deactivation, the cadastre import, `createStaff`, the finance, numbering and profile saves, the backup, snapshot and restore buttons, the citizens import's check and run, «مراجعة حالة الوحدات», the finding-compare save and the quality list's writes each guarded by an in-flight ref checked and set before the busy state (`lib/dialog-write-guards.test.ts` reads every one), 2026-11-24; `refactor/occupants-datepicker-bills-panel` (cleanup sprint D3-285): the citizen file's bills drawn by `DataTable` (`components/admin/citizen-file/bills-panel.tsx`), a debt row of §17.1 removed, 2026-11-24; `chore/cleanup-dead-08-12` (on `chore/cleanup-dead-01-05-15-17`, #260): `settings/backup-section.tsx` (DEAD-10) and `settings/numbering-section.tsx` with the «تسلسل الترقيم» tab (DEAD-12) deleted, and §17.6's counts that named them recounted (file pickers, tables, native time input), 2026-11-29; `refactor/cleanup-arch-10-14-err-03` (on `refactor/cleanup-arch-04-05-06-08-09`, #257): §17.6's `payoutRefusal` entry removed: it answers a coded refusal the payout dialog words in the page's language (ERR-03), 2026-11-28; `fix/cleanup-err-01-payload-message` (on `develop@5bf5856a`, cleanup sprint ERR-01), 2026-11-23: the §17.6 TXT-6 row removed — all 24 `caught.payload.message` reads across 13 files now read `caught.message`; `docs/arch-17-debt-counts` (on `develop@5bf5856a`): §17.6 recounted (audit ARCH-17) — the TXT-1 copy-mechanism files, the native date and time inputs with the news `type="time"`, 2026-11-23; `fix/fee-wizard-review` (on `feat/tiered-fees-cancel-and-wizard@aa35d4a`, uncommitted), 2026-10-27: the fee wizard at the page's width, its details and scope steps as `FormSection` rows (`components/admin/fees/form-section.tsx`), the bearer cards without descriptions, a refused «التالي» said in a toast and FRM-2's exception for it (`Field`'s `errorElsewhere`, PRIM-13); before that, the fee wizard's review — TXT-1 on `issue-fee-form.tsx` (`fees.issueForm`), `ChoiceCard` radiogroups for the bearer and the target (PRIM-27, A11Y-3), Latin step numbers (TYP-4), FRM-2 checks on «التالي», `CurrencyInput` for the amount (PRIM-25), `formatDay` for the due date (PRIM-12), `useLeaveGuard`, the §17 rows for money formatting and the wizard's toasts; 2026-10-24; the same day, the bracket editor's template, chained ceilings, unit-type `ChipGroup` and coverage bars, and the preview's pinned figures, bracket chips and paged `DataTable`s, with the §17.1 `DataTable` count (uncommitted); 2026-10-25, «جدول الفئات» as its own wizard step, an editable `ui/table` added to §17.1 (uncommitted); `fix/fee-wizard-review` (on `feat/tiered-fees-cancel-and-wizard@aa35d4a`): §17.1 a `ConfirmDialog` title under the close X and §17.4 the phone card's 36px footer buttons, from the render check of the notices page, 2026-10-26; `fix/pr116-review` (PR #116 merged with `fix/pr115-review`, which stacks #123, #124 and #115 on `develop@5e8f5c3`, with its review fixes): `DatePicker`'s Escape and year list (FRM-6), the PRIM-2 guard, TXT-1 on four files #116 touched, the stat tones at zero; phase 1 of the kit adoption, `StatItem`'s `hint`, §17.1 recounted; «أمان الحساب» on the kit `invalid` prop, its error state, `rounded-lg`; the double-submit entries, `Pager` users, 2026-10-15; and `bugs-fix` (on `develop@5e8f5c3`; the finance audit remediation: the fee wizard's retry key, the salary dialog's month, the salary ceiling in الإعدادات, «إلغاء الفاتورة» on the bill page, the collector's fixed method on the settle page), 2026-10-12; the review of PR #120 (a cancelled bill named on every owed screen, the cash page closed to collectors, the counter pages re-read after a refused retry, §17.6) against `fix/finance-audit-remediation` rebased on `chore/migration-0090-0091@8d386b5`, 2026-10-13; §17 recounted where the fees-page fixes touched it (stat components, banners, `loadSession`, double frames, physical utilities, toasts, header actions) on `fix/fees-page-ux` from `develop@5e8f5c3` (uncommitted), 2026-10-12; the merged «الإيرادات والنفقات» register (the PRIM-3 exception for a register grouped by day, PRIM-29 `SearchField`, money received in COL-2, `ChoiceCard` taking a node and a `trailing` figure, its `transition-all` and `shadow-2xs` gone from §17, PRIM-18's exception for a form that stays for the next act, the `CurrencyInput` size that stops at `sm` added to §17.4) on the same branch (uncommitted), 2026-10-12; the same day, the register moved to its own page «الحركات المالية» (`/finance/transactions`, PRIM-3), the wallet became `WalletSelect` (PRIM-27) and `ChoiceCard` lost `trailing` (uncommitted); later that day «الحركات المالية» became one frame of dated rows under a filter bar with the voucher in a side panel (PRIM-3), and `Sheet` moved onto Radix Dialog, its focus-trap debt gone from §17.1 and its 300ms from §17.5 (PRIM-17, CTL-6), the `StatStrip` and `Pager` counts and a controlled `DialogContent`'s lost focus in §17.1 (uncommitted); municipal requests on the same branch (uncommitted), 2026-10-13: PRIM-30 `FileInput` and CTL-13, the five native file pickers it leaves in §17.1, the queue as a PRIM-3 `DataTable` with its request in a `Sheet`, the counter form, the paper as a PRIM-28 document page.; `feat/claim-flow-one-draft-model` (on `feat/billing-foundation`, BF-30): §17's money-formatting row (the last local `formatLbp`, the direct-charge dialog's, went with the dialog) and the double-submit row's file, 2026-12-03 Merged with develop: `fix/citizen-form-fields-heatmap-view`: PRIM-13's `FieldRow` and `footer`, PRIM-14 never cutting a label, §17's cut «شاغل بتسامح» closed (headless Chromium at 360, 768, 1024 and 1440, both languages), 2026-12-14; `feat/dr-11-dashboard-batch-1-cards` (on `feat/dr-10-dashboard-layout`, D3-719): `ChartCard`'s table toggle worded in both languages and 44px tall (measured in headless Edge at 360 and 1440), 2026-12-14; `feat/dr-10-dashboard-layout` (D3-718): §17.1, the dashboard's `KpiCard` is gone (the four figures are a `StatStrip`), 2026-12-14; DR-04 (D3-712) adds focus restoration to PRIM-16 after a cancellation removes its trigger, 2026-12-13; `feat/live-location-dot`: the debt counts of `fullscreen-map.tsx` and `zone-legend.tsx` after the map's bar and sectors panel were rebuilt, 2026-12-12; FX-04 (D3-680): the unverified-fields review uses the shared Dialog, reveals the destination field, and fits the visual viewport during mobile keyboard entry, 2026-12-11; D3-681 (FX-05) removed the unused citizen form focus mode, 2026-12-11; `feat/fx-06-action-bars` (on `fix/fx-03-citizen-wizard`, D3-682, FX-06): the citizen form's bars brought under LAY-10 (two buttons and a ⋯ menu on a phone, 48px under `coarse:`, a refused save's reason as text), and three faults its browser pass found outside the bars added to §17.4, 2026-12-11; `fix/fx-03-citizen-wizard` (D3-679, FX-03): the citizen wizard saves from step three on phones, with the former field focus provider recorded in §17.1, 2026-12-11; `feat/fx-09-citizen-controls` (on `develop@d89f02a2`, D3-685 FX-09): the citizen form's raw reason inputs (a flagged `Field`, the units reason) and the unit picker's floor input at 16px on a phone (TYP-6), and their buttons, the two `SelectTrigger`s and the add-unit row at the 48px touch floor (LAY-7); class changes read, not rendered, 2026-12-10; `feat/fx-02-citizen-column` (on `develop@d89f02a2`, D3-678 FX-02): LAY-9 applied to the citizen editor (its root, and its load-error state, `mx-auto max-w-3xl`, the desktop action bar spanning that root) and its duplicate-reason Textarea at 16px on a phone (TYP-6); class changes read, not rendered, 2026-12-10; `docs/confirm-form-widths` (on `develop`, D3-677): LAY-9's three widths confirmed by the product owner, no longer proposed, 2026-12-10; `test/fx-30-16px-guard` (on `develop@d89f02a2`, D3-707 FX-30): TYP-6 names its guard, `apps/frontend/lib/fx-30-16px-guard.test.ts`, checked by running it on a local merge of the seven 16px fixes (D3-678, 685, 689, 703 to 706), 2026-12-10; `feat/fx-29-fees-quality-16px` (on `develop@d89f02a2`, D3-706 FX-29): the §17.4 16px row, the bill-type select, the checks panel and the review return form now at 16px on a phone (class changes read, not rendered), 2026-12-10; `feat/fx-26-kit-search-16px` (on `develop@d89f02a2`, D3-703 FX-26): PRIM-24 and PRIM-29, `SearchField` (`text-base sm:text-sm`) and `FilterInput` (`text-base sm:text-xs`) at 16px on a phone and 48px under touch, and the pair out of the §17.4 debt row; read from the classes by `lib/fx-26-kit-16px.test.ts`, not measured in a browser, 2026-12-10; `feat/fx-28-16px-search-signin` (on `feat/fx-11-municipality-frame`, FX-28, D3-705): §17.4's TYP-6 row without the staff sign-in, the command palette and the census map's parcel search, which are `text-base sm:text-sm` now (`lib/fx-28-16px-search-signin.test.ts`); the row's count of the rest not recounted, 2026-12-10; the previous entries: `feat/fx-14-pin-overlay` (on `feat/fx-13-zone-chips`, FX-14): PRIM-17's `DialogContent` takes `fullScreen` (the entrance pin map, `building-editor/pin-overlay.tsx`), and the pin picker takes `cooperative`, `tapToPin` and `frameSignal`, 2026-12-10; the previous entries: `feat/fx-13-zone-chips` (on `feat/fx-12-editor-layout`, FX-13): PRIM-14's `ChipGroup` takes a `swatch`, 2026-12-10; `feat/fx-27-citizen-file-16px` (on `develop@d89f02a2`, D3-704 FX-27): the citizen file's five files (`complete-record-dialog`, `unverified-fields-dialog`, `duplicate-review-dialog`, `citizen-detail-drawer`, `after-tenancy-question`) at 16px on a phone and 48px under touch, and out of the §17.4 debt row; read from the classes by `lib/fx-27-citizen-file-16px.test.ts`, not measured in a browser, 2026-12-10; `docs/forms-ux-rules` (on `develop@e08fb73f`, D3-677 FX-01): TYP-6 extended to raw inputs and caller overrides, LAY-9 (centred column per form kind, widths proposed), LAY-10 (the sticky action bar), their §16 rows and the §17.4 debt row; rules only, no code checked, 2026-12-10; `fix/claim-calendar-clip` (on `develop@99a8426b`): FRM-6's calendar placement — below its field, above when the viewport has no room below, never clipped by a card around it; rendered on «إصدار مطالبة» in headless Chromium, 2026-12-08; `chore/merge-train-2026-12-08`: §17.6's «التفاصيل» crumb on the fees page's sub-pages, found rendering `fees/holidays`, 2026-12-08; `feat/billing-merge-carries-credits` (on `feat/billing-credits-screens`): §17.6, raw money in «دمج ملفين» found, 2026-12-08; `refactor/cleanup-page-16-payments` (on `develop@a0bfcec9`, cleanup sprint PAGE-16, part 1): §17.6's Arabic-Indic digits, the pay dialog's steps, 2026-12-01; `chore/merge-train-2026-12-01` (on `develop@a0bfcec9`: the cleanup sprint's page passes #270–#285, #286, and the request forms #194 on `0120`–`0122`): `useGoBack` gone from `components/ui/back-link.tsx` (no caller since PAGE-07; `BackLink` is the way back), and the digits note in §17 with PAGE-07's and PAGE-09's fixes together (only `map-export-dialog.tsx` still open), 2026-12-01; `refactor/cleanup-page-09-rest` (cleanup sprint PAGE-09, part 4): §17.6's distance badge, now on `FORMAT_LOCALE`, 2026-12-01; `refactor/cleanup-page-11-fees` (on `develop@a0bfcec9`, cleanup sprint PAGE-11, part 1): §17's double-submit row no longer says «تكليف مباشر» takes no retry key (it has since 0102), 2026-12-01; `refactor/cleanup-page-15-settings` (on `refactor/cleanup-page-15-account`, cleanup sprint PAGE-15, part 3): TXT-1 and §17's copy-mechanisms row without `settingsCopy`, which is deleted, 2026-12-01; `refactor/cleanup-page-15-system` (on `develop@a0bfcec9`, cleanup sprint PAGE-15, part 1): §17's UX-13 note names the staff page's one-time key dialog in its own file, 2026-12-01; `refactor/cleanup-page-07-dashboard` (on `refactor/cleanup-page-07-landing`, cleanup sprint PAGE-07, part 2): §17's digits row without the dashboard's inspector tiles, 2026-12-01; `refactor/cleanup-page-07-landing` (on `develop@a0bfcec9`, cleanup sprint PAGE-07, part 1): §17's digits row without the inspector roster and profile (their counts through `FORMAT_LOCALE`), and the profile's hand-rolled tab strip replaced by the kit's `Tabs`, 2026-12-01; `feat/map-loading-news-gate-quality-tables` (on `develop@671db9e4`): `DataTable`'s `expanded` / `onExpandedChange` and the `data-layout` of its two layouts (PRIM-3), and §17.1's lists moved to it («الجودة»'s three card lists, the earnings page's three), 2026-11-30; `refactor/cleanup-god-21-building-editor-phase-2` (on `refactor/cleanup-god-21-building-editor-phase-1`, cleanup sprint GOD-21, phase 2): the building editor's «no pin» reason box, the one hand-tinted box §17.2 allows there, now lives in `building-editor/map-section.tsx`, 2026-11-24; `refactor/cleanup-ux-09-10-datatable` (on `chore/cleanup-decided-dead-13-page-03-cache-02-page-05-06`, cleanup sprint UX-09, UX-10, decision U-2 of 2026-11-24): the collector custody panel, the payouts page, the users section and the daily audit drawn with `DataTable`, whose phone cards now draw an expanded row (§17.1 recounted: 12 tables in 10 files, 39 `DataTable` users), 2026-11-24; `chore/cleanup-decided-dead-13-page-03-cache-02-page-05-06` (on `refactor/cleanup-god-22-citizen-form-phase-2b`, cleanup sprint DEAD-13, PAGE-03, CACHE-02, PAGE-05, PAGE-06, the decisions U-15, U-21, U-3, U-22 and U-23 of 2026-11-24): the accent swatch in §17.2 and the «Accent palettes» comment in §17.7 removed with the accent system, 2026-11-24; `refactor/cleanup-god-22-citizen-form-phase-1` (on `refactor/cleanup-low-god-23-ux-04-08-10-24-nav-12`, cleanup sprint GOD-22, phase 1 of 2): the citizen form's pure logic moved out of `components/admin/citizen-form.tsx` into `lib/citizen-form-askable.ts` (which fields it asks, how flags are renumbered), `citizen-form-payload.ts` (what goes on the wire) and `citizen-form-validation.ts`, with `emptyCitizen` in `citizen-form-values.ts` and `flagsToArray` in `field-flags.ts`; `ResidenceChooser`, `StepNotesField` and `FormSection` into `components/admin/citizen-form/`; the file 2,542 → 1,758 lines, `CitizenForm` itself (1,648 lines) not yet split (`lib/citizen-form-logic.test.ts`), 2026-11-24; `refactor/cleanup-low-god-23-ux-04-08-10-24-nav-12` (on `refactor/cleanup-arch-20-23-cache-03-err-07`, cleanup sprint GOD-23, UX-04, UX-08, UX-22, UX-24, NAV-12): the fullscreen map's layer ids and sector strengths in `components/admin/map/map-layers.ts` and every map colour in `map/map-palette.ts` (the legend reads the roles the map paints), a `Tabs` primitive (`components/ui/tabs.tsx`, `@radix-ui/react-tabs`) under the case queues and the review queue, `DialogHeader`'s end padding clearing the close button, `/quality` forwarding on the server, and the account page's invented login history removed (`lib/map-palette.test.ts`, `lib/ux-08-22-24-nav-12.test.ts`), 2026-11-24; `refactor/cleanup-arch-20-23-cache-03-err-07` (on `chore/cleanup-dead-06-07-14`, cleanup sprint ARCH-20, ARCH-23, CACHE-03, ERR-07): no `lib` module imports a component (the citizen form's values, the grid's unit draft, a recorded payment, the building unit types and the Pager and DataTable labels now live in `lib`, and the components re-export them); the service worker's version is the build's commit, read from its own address (`/sw.js?v=<sha>`); the owner-link queue and its summary are invalidated by tenant; a staff page that throws keeps the shell, through `(protected)/error.tsx` (`lib/arch-20-23-cache-03-err-07.test.ts`), 2026-11-24; `chore/cleanup-dead-06-07-14` (on `refactor/cleanup-ux-12-13-16`, cleanup sprint DEAD-06, DEAD-07, DEAD-14): `confirm-cash-payment-dialog.tsx`, `workflow.tsx` and `lib/use-section-nav.ts` deleted (nothing imported them), `zod` removed from `apps/frontend/package.json` and the lockfile (no source imports it; `pnpm build:check` and the typecheck pass without it, `shared-schemas` brings its own), and seven exports nothing read deleted (`ROLLUP_KINDS`, `LocalOnlyNotice`, `hasUnitFigure`, `MIN_GRID_SIZE`, `MAX_GRID_SIZE`, `geometryCenter`, `isRtlLocale`); `backup-section.tsx` (DEAD-10, U-11), `useAccent` and `isAccent` (DEAD-13, U-15) kept for their decisions, `SHARED_SENTRY_OPTIONS` kept (the three Sentry configs spread it) (`lib/dead-06-07-14.test.ts`), 2026-11-24; `refactor/cleanup-ux-12-13-16` (on `fix/cleanup-ux-06-17-23`, cleanup sprint UX-12, UX-13, UX-16): the citizens import, the cadastre import and the crest picked through `FileInput` (the crest's zone shown with and without a logo, its «استبدال» button gone); the hand-rolled warning and info banners (the unit-correction dialog's `Callout`, the unlink, import, building-editor, matrix, `property-card`, cash-page and staff-dialog boxes) drawn as `Alert`, and the warning-sign emoji gone from the one-time key notice; `fees/corrections`' margin pair removed and the citizen form's mobile bar on `inset-x-0`, `unit-figures.tsx` reviewed and left as deliberate (`lib/ux-12-13-16.test.ts`), 2026-11-24; `fix/cleanup-ux-06-17-23` (on `refactor/cleanup-dry-16-17-18`, cleanup sprint UX-06, UX-17, UX-23): the toast's side stripe (`border-s-4`) removed, each tone now the icon and a 1px border of its colour; the survey progress bar grown with `scaleX` from the reading start, which leaves no `transition-all` in the source; the citizen wizard's and the citizens import's step numbers typed as Latin digits and the audit page's count written with `FORMAT_LOCALE.ar` (`lib/ux-06-17-23.test.ts`), 2026-11-24; `refactor/cleanup-dry-16-17-18` (on `fix/cleanup-ux-03-14-err-06`, cleanup sprint DRY-16, DRY-17, DRY-18): `normalizeArabic` imported from shared-schemas by `bill-type-select.tsx` (its local copy deleted) and used by `ConfirmDialog` to compare `requireText` (DES-3); the command palette's citizen search moved onto `useCitizenSearch` (new option `includeMerged`, with `includeArchived`, so a navigation search still offers merged and archived files); the offline `enabledPropertyTypes` fallback (`lib/api-client.ts` and the citizen editor's own copy) read from `PROPERTY_TYPE` (`lib/dry-16-17-18.test.ts`), 2026-11-24; `fix/cleanup-ux-03-14-err-06` (on `refactor/cleanup-dry-13-14-15`, cleanup sprint UX-03, UX-14, ERR-06): the unit grid's ten palette colours (and the inspector tiles' two, a slate label) as the ten `--identity-N` tokens, named by role, measured in both themes (`lib/identity-colours.test.ts` recomputes the contrast from `globals.css`); the Arabic-only toasts and attributes (the shell's menu, the citizens import's steps, the map, the receipt's crest, `ThemeToggle`, the toast's close button, `Field`'s «حقل إلزامي», the WhatsApp link, the zone delete and the receipt toasts) from messages (`lib/localised-labels.test.ts`); and `ErrorState` told `offline` by its caller (`useStaffQuery`'s `offline`, from the status) with its words from `messages.errorState`, the four `Alert`s that stood in for it (parcel roster, case editor, citizen editor, the users section) now an `ErrorState` with a retry, 2026-11-24; `fix/cleanup-ux-18-19-20` (on `fix/cleanup-ux-05-15-21`, cleanup sprint UX-18, UX-19, UX-20): the six large `CurrencyInput` figures given their `sm:` twin, `DataTable`'s phone-card buttons given a floor (`min-h-9 min-w-9`) instead of `size-9`, and `PageHeader`'s actions wrapping instead of scrolling sideways (`lib/layout-fixes.test.ts`), 2026-11-24; `fix/cleanup-ux-05-15-21` (on `refactor/cleanup-ux-11-arch-19-18`, cleanup sprint UX-05, UX-15, UX-21): the seven `text-[8px]`…`text-[11px]` classes raised to `text-xs` (the notifications bell's badge grown to `size-5` to hold it), `Field`'s «(اختياري)» read from the page's locale (`useLocale`) when no citizen-form flagging context names one, and the three calendar days (`reinspectAt`, `endedAt`, `paidOn`) shown with `formatDay` (`lib/ui-polish.test.ts`), 2026-11-24; `refactor/cleanup-ux-11-arch-19-18` (on `fix/cleanup-submit-06-err-02-ux-07`, cleanup sprint UX-11, ARCH-19, ARCH-18): `Pager` takes its words as `labels` (`usePagerLabels`, `lib/use-pager-labels.ts`, the new `pager` messages) and a `disabled` state, which all five screens pass from their read's `fetching`; the staff session read through `useStaffSession` on the fifteen protected pages and the seven components (`useStaffViewer` and `useStaffRole` in `lib/use-staff-session.ts` for a component that only needs to know who is signed in), a page that turns a role away giving it no token meanwhile; only `AdminShell`, `StaffRouteGuard`, the staff login page and the citizen pages still call `loadSession` (`lib/session-reads.test.ts`, `lib/pager-screens.test.ts`), 2026-11-24; `fix/cleanup-submit-06-err-02-ux-07` (on `fix/cleanup-nav-09-submit-03-04`, cleanup sprint SUBMIT-06, ERR-02, UX-07): the request sheet's paper upload and the corrections review guarded by in-flight refs; a failed damage read (the matrix and its drawer, `components/admin/damage/damage-read-failed.tsx`), property-number check and prefill read (`getCase`, `getBuilding` in the citizen editor) said on screen instead of read as «nothing there», the `damage.readFailed`, `citizenForm.prefillFailed` and `buildingEditor.cadastreUnchecked` messages; `DialogContent`'s close label defaulted to Arabic and passed by every caller, its close button and `Badge` on `focus-visible:` (`lib/dialog-close-label.test.ts`), 2026-11-24; `fix/cleanup-nav-09-submit-03-04` (on `refactor/occupants-datepicker-bills-panel`, cleanup sprint D3-244, SUBMIT-03, SUBMIT-04): the user menu's «أرباح المسح الميداني» drawn only when `canAccessPath` admits the role to its row (NAV-09), and the ownership, tenancy, unlink, duplex-merge, parcel-correction and unit-delete dialogs, the account-security writes (email, authenticator enrol, confirm, disable, reconfigure), «استعادة» of a deleted staff account, «نقل السكن»'s deactivation, the cadastre import, `createStaff`, the finance, numbering and profile saves, the backup, snapshot and restore buttons, the citizens import's check and run, «مراجعة حالة الوحدات», the finding-compare save and the quality list's writes each guarded by an in-flight ref checked and set before the busy state (`lib/dialog-write-guards.test.ts` reads every one), 2026-11-24; `refactor/occupants-datepicker-bills-panel` (cleanup sprint D3-285): the citizen file's bills drawn by `DataTable` (`components/admin/citizen-file/bills-panel.tsx`), a debt row of §17.1 removed, 2026-11-24; `chore/cleanup-dead-08-12` (on `chore/cleanup-dead-01-05-15-17`, #260): `settings/backup-section.tsx` (DEAD-10) and `settings/numbering-section.tsx` with the «تسلسل الترقيم» tab (DEAD-12) deleted, and §17.6's counts that named them recounted (file pickers, tables, native time input), 2026-11-29; `refactor/cleanup-arch-10-14-err-03` (on `refactor/cleanup-arch-04-05-06-08-09`, #257): §17.6's `payoutRefusal` entry removed: it answers a coded refusal the payout dialog words in the page's language (ERR-03), 2026-11-28; `fix/cleanup-err-01-payload-message` (on `develop@5bf5856a`, cleanup sprint ERR-01), 2026-11-23: the §17.6 TXT-6 row removed — all 24 `caught.payload.message` reads across 13 files now read `caught.message`; `docs/arch-17-debt-counts` (on `develop@5bf5856a`): §17.6 recounted (audit ARCH-17) — the TXT-1 copy-mechanism files, the native date and time inputs with the news `type="time"`, 2026-11-23; `fix/fee-wizard-review` (on `feat/tiered-fees-cancel-and-wizard@aa35d4a`, uncommitted), 2026-10-27: the fee wizard at the page's width, its details and scope steps as `FormSection` rows (`components/admin/fees/form-section.tsx`), the bearer cards without descriptions, a refused «التالي» said in a toast and FRM-2's exception for it (`Field`'s `errorElsewhere`, PRIM-13); before that, the fee wizard's review — TXT-1 on `issue-fee-form.tsx` (`fees.issueForm`), `ChoiceCard` radiogroups for the bearer and the target (PRIM-27, A11Y-3), Latin step numbers (TYP-4), FRM-2 checks on «التالي», `CurrencyInput` for the amount (PRIM-25), `formatDay` for the due date (PRIM-12), `useLeaveGuard`, the §17 rows for money formatting and the wizard's toasts; 2026-10-24; the same day, the bracket editor's template, chained ceilings, unit-type `ChipGroup` and coverage bars, and the preview's pinned figures, bracket chips and paged `DataTable`s, with the §17.1 `DataTable` count (uncommitted); 2026-10-25, «جدول الفئات» as its own wizard step, an editable `ui/table` added to §17.1 (uncommitted); `fix/fee-wizard-review` (on `feat/tiered-fees-cancel-and-wizard@aa35d4a`): §17.1 a `ConfirmDialog` title under the close X and §17.4 the phone card's 36px footer buttons, from the render check of the notices page, 2026-10-26; `fix/pr116-review` (PR #116 merged with `fix/pr115-review`, which stacks #123, #124 and #115 on `develop@5e8f5c3`, with its review fixes): `DatePicker`'s Escape and year list (FRM-6), the PRIM-2 guard, TXT-1 on four files #116 touched, the stat tones at zero; phase 1 of the kit adoption, `StatItem`'s `hint`, §17.1 recounted; «أمان الحساب» on the kit `invalid` prop, its error state, `rounded-lg`; the double-submit entries, `Pager` users, 2026-10-15; and `bugs-fix` (on `develop@5e8f5c3`; the finance audit remediation: the fee wizard's retry key, the salary dialog's month, the salary ceiling in الإعدادات, «إلغاء الفاتورة» on the bill page, the collector's fixed method on the settle page), 2026-10-12; the review of PR #120 (a cancelled bill named on every owed screen, the cash page closed to collectors, the counter pages re-read after a refused retry, §17.6) against `fix/finance-audit-remediation` rebased on `chore/migration-0090-0091@8d386b5`, 2026-10-13; §17 recounted where the fees-page fixes touched it (stat components, banners, `loadSession`, double frames, physical utilities, toasts, header actions) on `fix/fees-page-ux` from `develop@5e8f5c3` (uncommitted), 2026-10-12; the merged «الإيرادات والنفقات» register (the PRIM-3 exception for a register grouped by day, PRIM-29 `SearchField`, money received in COL-2, `ChoiceCard` taking a node and a `trailing` figure, its `transition-all` and `shadow-2xs` gone from §17, PRIM-18's exception for a form that stays for the next act, the `CurrencyInput` size that stops at `sm` added to §17.4) on the same branch (uncommitted), 2026-10-12; the same day, the register moved to its own page «الحركات المالية» (`/finance/transactions`, PRIM-3), the wallet became `WalletSelect` (PRIM-27) and `ChoiceCard` lost `trailing` (uncommitted); later that day «الحركات المالية» became one frame of dated rows under a filter bar with the voucher in a side panel (PRIM-3), and `Sheet` moved onto Radix Dialog, its focus-trap debt gone from §17.1 and its 300ms from §17.5 (PRIM-17, CTL-6), the `StatStrip` and `Pager` counts and a controlled `DialogContent`'s lost focus in §17.1 (uncommitted); municipal requests on the same branch (uncommitted), 2026-10-13: PRIM-30 `FileInput` and CTL-13, the five native file pickers it leaves in §17.1, the queue as a PRIM-3 `DataTable` with its request in a `Sheet`, the counter form, the paper as a PRIM-28 document page.; `feat/claim-flow-one-draft-model` (on `feat/billing-foundation`, BF-30): §17's money-formatting row (the last local `formatLbp`, the direct-charge dialog's, went with the dialog) and the double-submit row's file, 2026-12-03

This file binds every AI agent and every person who builds or reviews an
interface in this repository. [CLAUDE.md](../CLAUDE.md) (non-negotiable 9) and
[apps/frontend/CLAUDE.md](../apps/frontend/CLAUDE.md) point here. Read it
**before** you write UI code and **before** you review a UI diff. A review that
does not check these rules has not reviewed the interface.

Every rule has an ID (`COL-1`, `PRIM-3` …). Cite the ID in reviews, commit
messages and code comments so findings are traceable and arguable. IDs are
never renumbered; a new rule takes a new ID. Rules live here; token values live
in [DESIGN.md](../DESIGN.md).

---

## 0. What wins when sources disagree

1. **The code's design tokens**: `apps/frontend/app/globals.css` and
   `apps/frontend/tailwind.config.ts`. Every colour there was solved against
   measured contrast targets. Never nudge one by eye; compute the contrast
   (COL-5, COL-8).
2. **The shared primitives** in `apps/frontend/components/ui/*`, as their doc
   comments describe them.
3. **This file.**
4. [DESIGN.md](../DESIGN.md) and [PRODUCT.md](../PRODUCT.md) at the repo root.
   `DESIGN.md` records the values of 1 and 2 as of its "Last verified" line, in
   the frontmatter-plus-sections format that design skills (impeccable) load.
   `PRODUCT.md` records who the users are and what the product does. Where
   either disagrees with 1 to 3, 1 to 3 win and the doc is the bug.

Three user decisions are binding here and are written into the rules below:
**D-i18n** (new copy in next-intl messages, TXT-1), **D-errors** (errors shown
by stable code, TXT-6) and **D-kit** (a missing primitive is hand-ported from
shadcn/ui on its Radix package, §3.2).

The rules distil three design skills installed at `~/.agents/skills/`:
`impeccable` (Operate mode, craft floor, polish, harden, clarify),
`ui-ux-pro-max` (priority rules, quick reference) and `emil-design-eng`
(component polish and motion). Use them for depth (§18). They never override
the order above.

---

## 1. Who this interface serves

This is **Operate-mode** software. People open it to finish a task, not to be
impressed.

- Clerks and collectors at a counter take cash, often with a queue, and print
  a «وصل».
- Field inspectors survey buildings on a phone, outdoors, one-handed, often on
  a weak connection.
- Accountants, auditors and the council read registers, ledgers and reports for
  hours at a time.
- The data is citizens' homes, money and legal status. A misleading screen is
  not a cosmetic bug: it bills the wrong person or hides a debt.

What follows from that:

- **UX-1. Familiar beats novel.** A category-fluent clerk must trust each
  screen immediately. A control that looks subtly different from its twin on
  another page is a defect: if "save" looks different in two places, one is
  wrong.
- **UX-2. Arabic and RTL first.** `ar` is the primary locale; English is a full
  second locale, not a fallback.
- **UX-3. Density is allowed; noise is not.** Registers may be dense. Decoration
  may not.
- **UX-4. The record must be legible as a record.** Legal and evidential facts
  (vacancy basis, who declared what and when, the name as the tenant typed it,
  the receipt number) are content. Do not drop one to "simplify" a card without
  an explicit product decision.

---

## 2. Banned patterns (the "AI slop" list)

Each of these is refused in review unless a written product decision earns it.
Most come from the impeccable craft floor and Operate guidance.

| ID | Banned | Do instead |
|---|---|---|
| BAN-1 | Raw colours in components: hex (`#e9dcc4`, `bg-[#…]`), `rgb()`, Tailwind palette classes (`text-violet-600`, `bg-amber-900/10`, `border-red-500`) | Semantic tokens (§4). A missing colour becomes a token by COL-8. The only exceptions are listed in COL-9. |
| BAN-2 | Gradient text, decorative glass/blur, glow halos | Emphasis through weight and size. |
| BAN-3 | Coloured side stripes thicker than 1px on cards, list items, callouts or alerts (`border-s-4 border-primary`) | Tint the surface (`bg-warning/10`), or use an icon plus text. |
| BAN-4 | Nested cards, and a bordered table inside a bordered card with padding | One frame. Use `CardContent className="p-0"` around a borderless `DataTable` (as `buildings/page.tsx` does). |
| BAN-5 | Eyebrow or kicker labels above a heading; section numbers (01/02/03) that carry no meaning | Let the heading carry its own weight. |
| BAN-6 | The hero-metric template (big number, small label, accent) as page structure; same-size icon+heading+text card grids as the page layout | A real layout derived from the task. |
| BAN-7 | Emoji or Unicode glyphs as icons (`‹ ›`, `✓`, a warning-sign glyph) | `lucide-react`, one stroke family. |
| BAN-8 | The "ghost card": a 1px border plus a wide soft shadow. Random radii | Declare elevation once: border **or** shadow. Radii from the token scale (LAY-3). |
| BAN-9 | `font-mono` as a costume for "technical" or for money | `font-mono` is for codes only: reference, parcel, unit and receipt numbers. Figures use `tabular-nums` in the body font. |
| BAN-10 | A modal for a task that needs neither interruption nor protected focus | Inline, a page, or progressive disclosure. A page has an address a collector can be sent to. |
| BAN-11 | Arbitrary type sizes (`text-[11px]`, `text-[8px]`) and arbitrary spacing (`p-[13px]`) | The Tailwind scale. 12px (`text-xs`) is the floor for any text a user must read. Exceptions: LAY-8. |
| BAN-12 | Inline `style={{…}}` for anything a class or token can express | Classes. Inline style only for values computed at runtime (a drag offset, a grid track count). |
| BAN-13 | Sketch-style or "illustrative" SVG standing in for content; decorative sparklines and progress rings | Real data, or nothing. Diagrams that show real geometry (the building elevation, the unit grid) are allowed, with token colours. |
| BAN-14 | `transition-all`, `ease-in` on UI, entrances from `scale(0)`, UI animation over 250 ms, animation on keyboard-initiated or high-frequency actions | §13. |
| BAN-15 | Dead code and orphaned or stacked doc comments: a comment block that documents a deleted symbol, or sits above the wrong function | Delete it, or move it to the symbol it describes. This has recurred in this repo; check every diff for it. |

---

## 3. Use the shared primitive

A page never hand-rolls what `components/ui` already does. If it seems to need
to, the primitive gets a prop instead.

| ID | Need | Use | Never |
|---|---|---|---|
| PRIM-1 | Page heading | `PageHeader` (icon, title, actions). **No subtitle** — removed from every page on 2026-10-08 and from the component. Something the reader needs goes in the title (a cash screen's title names the bill and the payer) or in the page body, never in a line under the heading | A bespoke `<header>` with its own tile and sizes; a description line under the title |
| PRIM-2 | Back navigation | `HeaderBackLink` with a real `fallbackHref`: the page declares it, and `AdminHeader` draws it as a `BackLink` at the start of the sticky bar (the arrow below `xl`, with the label as tooltip; the label written out from `xl`). An inline `BackLink` only inside a page's own toolbar, beside other controls (`building-editor`, `building-unit-matrix-view`) | A fixed link to the index; a `BackLink` above the `PageHeader` |
| PRIM-3 | A list or register | `DataTable`. Server paging: `manualPagination manualFiltering sortable={false}`. Shape phone cards with `meta.mobile`. A row's details or a form opened from the row go in `renderSubRow`; when the caller's own state decides which rows are open (the row whose form is open), it passes `expanded` (and `onExpandedChange`). `DataTable` mounts both layouts (`data-layout="cards"`, `data-layout="table"`), so a control in a cell exists twice: give it an id from `useId()`, never a fixed one. **One exception, a register read in rows**: the treasury's «الحركات المالية» (`/finance/transactions`, `components/admin/finance/movements/movement-list.tsx`) is one frame drawn as `DataTable`'s is — the search row, the muted filter band (`movement-filters.tsx`: period, direction, wallet, category, cancelled), the lines, `Pager` at the foot — but each line is one button in reading order: the day in a column of its own, the party over the number · category · wallet, the signed amount over «قبض»/«صرف». It opens the voucher in a `Sheet` (`voucher-sheet.tsx`). Chosen on 2026-10-12 over a `DataTable`'s seven columns and over lines grouped under day headings. It uses the kit for everything else: `SearchField`, `FilterSelect`, `DatePicker`, `Pager`, `EmptyState`/`ErrorState`, `Skeleton`. A new register read the same way copies it; any other list stays a `DataTable` | A hand-rolled `<table>`, pager, search or empty row |
| PRIM-4 | Pagination outside a table | `Pager` (`components/ui/pager.tsx`): its words come in as `labels` (`usePagerLabels`, from `messages.pager`) and `disabled` holds it while the list's read is in flight (the landmark's own `label` still wins), a `<nav aria-label>` landmark, the position read as one phrase, scroll-to-top through `scrollTarget`, like DataTable's footer | A page-local pager or `‹ ›` text buttons |
| PRIM-5 | Loading, empty or failed panel | `LoadingState`, `EmptyState`, `ErrorState` from `ui/states` | `<p>جارٍ التحميل…</p>`, a dashed empty `div`, a red `<p>` |
| PRIM-6 | Placeholder shapes | `Skeleton`, `SkeletonText`, `SkeletonStat` | An inline `div animate-pulse` |
| PRIM-7 | Label/value facts | `FactRow`/`FactCell` (facts in cards and logs); `SummaryList`/`SummaryRow` (read-back of one record) | A page-local `FactRow`, `InfoCard` or `<dl>` |
| PRIM-8 | A value in a table cell | `CellTag` | `Badge` in a column |
| PRIM-9 | An annotation chip | `Badge` with a `soft-*` variant | `Badge` with colour overrides in `className` |
| PRIM-10 | LBP on screen | `<Money>`; `formatLbp` only for plain strings (toast, aria, CSV). `Money` isolates the signed figure left to right — a negative keeps its minus, U+2212, on the left of the digits on an Arabic page — and leaves the unit in the page's direction, so «ل.ل» sits after the figure in reading order on every screen. `signed` adds «+» for a ledger movement; `wrap` lets the unit drop under the figure in a narrow box. The treasury's `TreasuryAmount` is `Money` with `exact` | `toLocaleString()` plus «ل.ل» by hand; a figure wrapped in `dir="ltr"` with its unit, which puts «ل.ل» on the other side from every other screen (UX-1) |
| PRIM-11 | USD/EUR on screen | `<Money currency>` in a figure or a table (drawn as PRIM-10, never compacted); `formatForeign(amount, currency)` or `formatMoney(amount, currency, locale)` from `lib/currency.ts` for plain strings | A page-local USD formatter, `$${x.toFixed(2)}`, or a third spelling |
| PRIM-12 | Dates | `formatDate` / `formatTime` / `formatDateTime` / `formatMonthList` from `lib/dates`; a calendar day (`YYYY-MM-DD`, a business day with no time) through `formatDay` / `formatDayLong`, which never pass it through a zone | `toLocaleDateString('ar')`, raw month numbers joined with «، » |
| PRIM-13 | A labelled input | `Field` (label, required `*`, «(اختياري)», `caution`, error with `role="alert"`; `errorElsewhere` for FRM-2's one exception; `footer` for what stays under a flagged field) wrapping `Input`/`Select`/`Textarea`/`DatePicker`. Fields side by side sit in a `FieldRow`, which keeps their boxes on one line when a caption wraps or an error shows | A bare `<label>` plus input; a native `<select>`; a native `type="date"` in new code |
| PRIM-14 | Two to four options | `SegmentedControl` (it never cuts a label: a long one takes more of the row, then the options wrap); three or more filter chips: `ChipGroup` (an option may carry a `swatch` colour dot, as the building editor's sector chips do) | Hand-rolled toggle buttons |
| PRIM-15 | Foldable section | `CollapsibleSection` | A `useState` toggle with a chevron |
| PRIM-16 | Confirmation of a destructive or irreversible action | `ConfirmDialog` (`requireText` when typing the subject's name is warranted). Throw from `onConfirm` to show the server's refusal inline. Use `onCloseAutoFocus` to restore focus to the opening control or a nearby element that survives the action (DR-04, 2026-12-13). | `window.confirm`, a custom dialog |
| PRIM-17 | Any other modal; a panel over a list | `Dialog`, always with a `closeLabel` in the current locale. `fullScreen` makes it edge to edge, for what is used with a thumb: the entrance pin map (`components/admin/building-editor/pin-overlay.tsx`, FX-14), which also closes on the back gesture and returns the focus to its button (A11Y-6). A record opened from a list, read beside it rather than in the middle of the screen, is a `Sheet` (`components/ui/sheet.tsx`, Radix Dialog since 2026-10-12: focus trapped and given back to its opener, Escape, a press outside), also with a `closeLabel`: «الحركات المالية»'s voucher, the unit matrix's unit | A hand-rolled overlay; a side panel that narrows the list it was opened from |
| PRIM-18 | Feedback after a write | `useToast()`. **One exception, a form that stays on screen for the next act** (the treasury's recording page, «الإيرادات والنفقات», `movements/movement-composer.tsx`): it confirms in place, an `Alert` with `live="status"` above the next entry, saying what the server wrote (STA-6) with its print and view, in `warning` for a replay. It replaces the next act's line, «مسح» and a change of direction clear it, and it closes. It is never also a toast: the toast repeated it and lay over the next entry's submit | `alert()`, a page-local banner that never clears |
| PRIM-19 | Icon-only control | `Button size="icon*"` + `aria-label` + `ActionTooltip` | A bare `<button>` with only an icon |
| PRIM-20 | KPI or stat row | `StatStrip` with `StatItem` (`components/ui/stat-strip.tsx`), up to five figures. `StatItem` takes an optional `icon` (decorative, in a tinted circle above the number), `href` (the whole cell becomes one stretched link named by its label) and `hint` (a short muted line under the label that qualifies the figure, «منها متأخرات», «آخر دفعة: …» on the payout history; a second `<dd>`, never a tone — the tone stays on the number). A tone is conditional: «مبانٍ متضررة» is red when there is one, and a zero carries none (COL-2). The citizen properties page uses `icon`; `href` has no caller since the treasury's wallets became statement lines (2026-10-09). A list of places money is kept, each opening its own statement, is lines with a total, not a strip. The value wraps and is never truncated: a sum of money in it passes `wrap` to its `Money`, so at 360px the unit drops under the figure rather than the figure losing digits (LAY-6). A PR that touches a page with a local stat component replaces it | A new local copy (§17.1 lists the ones left) |
| PRIM-23 | DataTable strings | `useTableLabels(overrides, { columnsMenu })` (`lib/use-table-labels.ts`, reads `messages.table`). `columnsMenu: true` adds the column picker's strings, for a table that keeps its column choice (`columnStorageKey`); it is opt-in because `DataTable` draws the picker whenever its label is set | A page-local `getTableLabels`; the picker's three strings passed by hand |
| PRIM-24 | A filter control above a table | `FilterSelect`, `FilterInput` (`components/ui/filter-controls.tsx`); the search box is PRIM-29. `FilterInput` is a raw `<input>`, so it writes the twin itself: `text-base sm:text-xs` (16px on a phone, TYP-6) and `h-9 coarse:h-12` (48px under touch, LAY-7). `FilterSelect` is a button and stays 36px | A hand-styled select or search box |
| PRIM-25 | Typing a money amount | `CurrencyInput`. The unit gets a segment of its own beside the digits, never laid over them: an `dir="ltr"` field on an RTL page reserves its padding on one side while `end-0` pins the unit to the other, and «ل.ل» lands on the «0». `inputClassName` styles the digits, only where the figure is the point of the task: the cash counter, the commission payout dialog, and the treasury's record forms (`text-xl font-semibold sm:text-xl`). Give the size at both breakpoints: `Input`'s `sm:text-sm` otherwise wins from 640px ([gotchas](gotchas.md), §17.4) | A local `formatLbp(value: string)` that shadows `lib/currency`; an input with the unit absolutely positioned over it |
| PRIM-26 | A menu of actions | `DropdownMenu` and its parts | A hand-rolled menu panel |
| PRIM-27 | A yes/no field; a choice drawn as a card; a record picked by a figure | `Checkbox`; `ChoiceCard` (`components/ui/field.tsx`), its `description` a node. A disabled radio, as in a locked `fieldset`, dims the card; `disabled` dims one answer that is not available, its `description` saying why; `children` puts more than a line (badges, a comparison) inside the card, which still selects as one. A record chosen by a figure it carries is a `Select` whose trigger and every item show that figure: the treasury's `WalletSelect` (`components/admin/finance/wallet-select.tsx`), each wallet with its type icon and balance, and under it the chosen wallet's balance after the entry. A dropdown rather than a column of cards (2026-10-12): the wallet is picked once and rarely changed, and five cards took the height the rest of the form needed | A native checkbox or radio (CTL-3, CTL-4); a wallet select whose items hide the balance it is chosen by |
| PRIM-28 | A page that is a document to print (the statement, the daily register, the consolidated receipt `fees/settlements/[settlementId]`) | `data-print-root` on the one region that is the document (`app/globals.css`): only it reaches the paper, black on white whatever the theme, over as many A4 sheets as it needs. Print-only parts inside it (a sheet heading, signature lines) are `hidden print:block`; controls inside it are `print:hidden`. One per page; the receipt keeps `#receipt-print-area`, released from its dialog the same way (fixed and one screen tall, it printed its top strip on every sheet), and prints on one A5 landscape sheet, zoomed to fit by `fitReceiptToSheet` (`--receipt-print-zoom`, with a width of the sheet divided by it) | A page printed as it is (it printed blank: the receipt rule hides everything else); a second print stylesheet; colour as the only signal on paper (COL-3) |
| PRIM-30 | Picking a file to upload | `FileInput` (`components/ui/file-input.tsx`, 2026-10-13): the native `<input type="file">` kept in the page, visually hidden, as the control (focus, Enter, Space, the screen reader's name), with its `<label>` as a drop zone at least 48px tall; `accept`, `multiple`, `disabled`, `invalid`, a label and a one-line hint as props (Arabic defaults). It only hands the files over (`onSelect`): the caller checks each one (`attachmentProblem` in `lib/request-attachments.ts` for a request's papers) and keeps the list it shows. First users: the municipal request screens | A visible native file input; a hand-rolled drop zone; a button that `click()`s a hidden input with no label |
| PRIM-29 | A list's search box | `SearchField` (`components/ui/search-field.tsx`): `text-base sm:text-sm` (16px on a phone, TYP-6; 14px from 640px up, as it rendered before) and `Input`'s `coarse:h-12` (48px under touch, LAY-7); the box shows every keystroke, the term is committed on Enter (a «Enter» key hint shows while a draft is pending), and emptying the box applies at once. `DataTable`'s own search box is this component; a list that is not a table (the treasury register) uses it directly. The term itself lives in tab storage (`useTabSearch`), never the URL | A hand-rolled search input; a search that fires on every keystroke or on a timer |

**PRIM-21. A new primitive** goes in `components/ui/` with a doc comment that
says what it replaces and why. It takes every user-visible string as a prop
(with an Arabic default, as the house primitives do). It is adopted where the
pattern already exists, or the PR names the follow-up. A primitive that wraps a
Radix part follows §3.2.

**PRIM-22. Page-local helpers that duplicate logic are refused.** When a
function such as `occupancyDot`, a role list such as `EDIT_ROLES`, or a label
map is needed by two files, it moves to `lib/` or `packages/shared-schemas`
first. Never add a second copy of a helper. Role lists must mirror the
controller's `@Roles` and say so in a comment.

### 3.1 Native and hand-rolled controls

Never use a native or hand-rolled control where the kit has a primitive. Where
the replacement is missing, add it by §3.2 before the second copy appears.
Counts and files: §17.1.

| ID | Banned | Use instead | Exists today | Legitimate exception |
|---|---|---|---|---|
| CTL-1 | `<input type="date">` | `DatePicker` inside `Field` | yes | none |
| CTL-2 | `<input type="time">`, `datetime-local`, `month` | `TimePicker` (`components/ui/time-picker.tsx`): a typed 24-hour `HH:MM` field with Latin digits, the colon put in as you type, ArrowUp/Down stepping and the digits an Arabic keyboard types | **built** 2026-11-25 (U-8: a focused primitive, not an extension of `DatePicker`); `datetime-local` and `month` have no user | none |
| CTL-3 | native checkbox | `Checkbox` | yes | none |
| CTL-4 | native radio | `ChoiceCard` or `SegmentedControl` | yes | the radio inside `ChoiceCard` itself |
| CTL-5 | native `<select>` | `Select`, `FilterSelect` | yes | `DatePicker`'s in-tree `JumpDropdown` listbox, which must stay inside the calendar's DOM subtree |
| CTL-6 | `<dialog>`, a `div` overlay used as a modal | `Dialog` or `Sheet` (both Radix) | yes | none |
| CTL-7 | `window.confirm`, `alert`, `prompt` | `ConfirmDialog`, `useToast` | yes | none |
| CTL-8 | `title=` as the only name or tooltip of a control | `aria-label` plus `ActionTooltip` | yes | `title` on truncated text (LAY-6); `title` that repeats an existing `aria-label` (DataTable, `Pager`) |
| CTL-9 | hand-rolled tabs (`role="tablist"` built by hand) | a `Tabs` primitive | yes (2026-11-24, UX-08: `components/ui/tabs.tsx` on `@radix-ui/react-tabs`, looks `line` and `pill`; pass `dir`, [gotchas](gotchas.md)) | `SegmentedControl` driving plain regions that are not tab panels (A11Y-3) |
| CTL-10 | hand-rolled switches, `aria-pressed` buttons used as an option group | a `Switch` primitive for on/off; `SegmentedControl` or `ChipGroup` for options | Switch **missing** (`@radix-ui/react-switch` not installed) | a single `aria-pressed` toggle button such as show-password |
| CTL-11 | hand-rolled popovers and comboboxes | a `Popover` primitive; `DropdownMenu` for menus | Popover **missing** (`@radix-ui/react-popover` not installed) | none |
| CTL-13 | a visible native `<input type="file">` | `FileInput` (PRIM-30) | yes (2026-10-13) | the hidden input inside `FileInput` itself |
| CTL-12 | a hand-rolled inline alert or error banner | `Alert` (`components/ui/alert.tsx`), with `ErrorState` for a failed panel | yes (ported 2026-10-06 per KIT-1: shadcn's Alert has no Radix part, so plain markup with `cva`) | none |

### 3.2 Adding a missing primitive (decision D-kit)

- **KIT-1. Port, don't install a generator.** A missing primitive is hand-ported
  from the shadcn/ui source for that component onto its matching Radix
  package. There is no shadcn components.json and no shadcn CLI, and neither is added.
  A component with no Radix part (shadcn's Alert) is ported as plain markup
  with `cva`.
- **KIT-2. Add the Radix package explicitly.** Check `apps/frontend/package.json`
  and `pnpm-lock.yaml` first. Direct dependencies today: `@radix-ui/react-checkbox`,
  `react-dialog`, `react-dropdown-menu`, `react-label`, `react-select`,
  `react-slot`, `react-tooltip`. Not present: popover, tabs, switch,
  radio-group, toggle-group, scroll-area, alert-dialog. Add one with
  `pnpm --filter @mechanization/frontend add @radix-ui/react-<name>`. Never
  state a version from memory; read the one the lockfile resolved. A package
  change also updates the docs in the [CLAUDE.md](../CLAUDE.md#keeping-the-docs-true) table.
- **KIT-3. Adapt to the house before merging.** Tokens only (shadcn's
  `bg-black/80` and palette defaults become tokens, COL-9); logical properties
  (RTL-1); the 48px `coarse:` floor (LAY-7); `focus-visible:` rings (A11Y-1);
  motion inside MOT-2 and MOT-4; no letter-spacing on Arabic (TYP-5).
- **KIT-4. Export the way `components/ui` does.** `'use client'` when it wraps
  Radix; `React.forwardRef` on each styled part with
  `X.displayName = Primitive.Part.displayName`; class names merged with `cn`;
  variants in an exported `cva` (`buttonVariants`, `badgeVariants` are the
  models); named exports in one `export { … }` block; no default export.
  `checkbox.tsx` and `tooltip.tsx` are the reference ports.
- **KIT-5. Doc comment.** The file opens with what it was ported from ("Ported
  from shadcn/ui … on `@radix-ui/react-…`"), what it replaces (name the
  hand-rolled copies), and every house deviation from the source.
- **KIT-6. Strings and adoption.** Every user-visible string, including
  `aria-label`, is a prop with an Arabic default; callers on `/en/` pass the
  English text from messages (TXT-1, TXT-2). Adopt it where the pattern exists
  (PRIM-21), add its row to the §3 or §3.1 table, and update §17 and
  [apps/frontend/CLAUDE.md](../apps/frontend/CLAUDE.md).

---

## 4. Colour and tokens

Token values, light and dark: [DESIGN.md](../DESIGN.md) "Colors".

- **COL-1. Tokens only.** `background`, `foreground`, `card`, `popover`,
  `primary`, `secondary`, `muted`, `accent`, `destructive`, `warning`,
  `success`, `info`, each with its `*-foreground`, plus `border`, `input`,
  `ring`, the decorative `illustration-concrete` and `illustration-shade`, and `identity-1` … `identity-10` (colours for telling
  neighbours apart, never a status).
  Chart marks only from `--viz-*` (`var(--viz-series-1)` …), which are hex and
  not mapped in Tailwind. `--primary` and `--ring` resolve through a tenant's
  `--brand-primary`. See BAN-1.
- **COL-2. Fixed meanings:**
  - `success`: paid, settled, verified, active, owner-occupied.
  - `warning`: arrears, pending, needs attention. It is **text-only**, never a
    solid fill.
  - `destructive`: overdue, refused, delete. Mostly a text colour.
  - `info`: neutral notes and explanations, "how this works".
  - `primary`: the one primary action, the current selection, links.
  - Money in a treasury movement: what was **received** is `success` with its
    «+» (money that arrived is settled money), what was **paid out** is
    `foreground` with its «−» (U+2212). Paid money is never `destructive`: an
    expense is not an error. The sign, a banknote-up or banknote-down icon and
    the word «قبض»/«صرف» travel with the colour (COL-3). Only a wallet a payment
    would take below zero turns `destructive`, with «لا يكفي».

  One colour never carries two meanings on one screen. For example, blue cannot
  mean both "occupant" and "selected".
- **COL-3. Colour is never the only signal.** Pair every status colour with a
  word or an icon: owner versus tenant, paid versus partial, ended.
- **COL-4. Contrast floors:** text 4.5:1 (including `text-X` on its own
  `bg-X/10` tint), meaningful icons, control borders and focus indicators 3:1,
  in **both** themes, on every surface the colour sits on. Dimming with
  `opacity-*` or `grayscale` on text needs a measured check. The current tokens
  miss these floors in places: §17.3.
- **COL-5. Changing or adding a token** means computing its contrast against
  both themes with a script (COL-8), never by eye. No validator is committed;
  the method and the last measurement are in §17.3.
- **COL-6. Solid fills** use the matching `-foreground` token, never
  `text-white`, which fails in dark mode.
- **COL-7. Illustrations and diagrams.** A drawing such as a building elevation
  or a unit grid uses tokens too. Material colours (wall, glass, slab,
  basement, timber) MUST live as `--illustration-*` tokens in `globals.css`,
  light and dark, and in `tailwind.config.ts` as `illustration-*`; two exist
  today (`illustration-concrete`, `illustration-shade`), and a new material adds
  its own. Never scatter them as hex or palette classes inside the component.
  - Material fills are decorative surfaces, and no contrast ratio is asked of
    them.
  - What must read is held to 3:1 against `--card` in both themes: the
    outline that carries a shape, and every mark that carries meaning (the
    citizen's lit units, a selected unit). Those use `foreground`, `success`,
    `info` and `ring`.
  - Semantic marks inside a drawing (hazard tape, a clinic cross, a
    demolition band) use the semantic token for that meaning (`warning`,
    `success`, `destructive`), not a material.
- **COL-8. Adding a colour.** In this order:
  1. Name it by **role**, never by hue: `--overlay`, `--paper`, `--ink`, not
     `--purple`.
  2. Give it an HSL channel triple in both `:root` and `.dark` of
     `apps/frontend/app/globals.css`, in the brand hue family (the warm
     neutrals or the cedar blue) unless its role demands another hue. Add a
     `-foreground` if it can be a solid fill. sRGB values only: no `oklch()`,
     `color()` or P3.
  3. Map it in `tailwind.config.ts` `theme.extend.colors` as
     `hsl(var(--name))`.
  4. Compute WCAG 2.2 contrast with a script (sRGB relative luminance, tints
     alpha-composited over the surface): 4.5:1 for text, 3:1 for icons,
     boundaries and focus, against `--background`, the page surface
     (`bg-muted/30` over `--background`), `--card`, `--popover` and `--muted`,
     and against its own `/5`, `/10` and `/15` tints, in both themes.
  5. Write the measured ratios into the token's comment in `globals.css`, as
     `--warning` and `--info` do.
  6. Add it to COL-1 and to the frontmatter and "Colors" section of
     [DESIGN.md](../DESIGN.md).
- **COL-9. The only places a literal colour is allowed**, each kept in one
  module, never scattered:
  - Mapbox paint expressions, which cannot read CSS variables: one module,
    `components/admin/map/map-palette.ts` (UX-04, 2026-11-24), which holds the
    values. **Undecided:** whether they should be *derived* from the tokens, which
    needs a build step that turns the HSL triples into strings.
  - The printed receipt and the receipt PDF canvas, which must print black on
    white whatever the theme, and the printed treasury documents —
    «تقرير الصندوق اليومي», «أمر الصرف», «سند القبض» and «سند المناقلة» — through the print
    root's rules in `app/globals.css` (on screen they use tokens). They should become `--paper` and `--ink` tokens.
  - QR codes, which need fixed dark-on-light.
  - `app/global-error.tsx`, which renders outside the token tree, and the web
    manifest's `background_color` and `theme_color`.
  - A colour chosen by the user as data (a zone's colour in `zone-modal.tsx`).
  - Layout arithmetic and grid templates are not colours: `calc()`, `env()`
    and `grid-template-columns` in arbitrary classes are covered by LAY-8.

---

## 5. Typography and numbers

Font families, the loaded weights and the scale as defined: [DESIGN.md](../DESIGN.md) "Typography".

- **TYP-1. Fonts.** Body is `font-sans` (IBM Plex Sans Arabic). `font-display`
  (Noto Kufi Arabic) is for marketing-grade headings only: the staff login,
  reset-password and not-found pages. Never use it in labels, buttons or data.
- **TYP-2. Scale.** Page heading `text-xl md:text-2xl font-bold` (PageHeader).
  Card titles `text-base`/`text-lg font-semibold`. Body `text-sm`; dense rows
  `text-xs`. Nothing a user must read goes below `text-xs`.
- **TYP-3. Weights.** `font-medium` for labels, `font-semibold` for titles and
  key values, `font-bold` only for page headings and the one key figure on a
  card.
- **TYP-4. Figures.** Every number that sits in a column, a total or a running
  figure gets `tabular-nums`. Use Latin digits everywhere (`lib/dates`,
  `lib/currency`, `toLocaleString('en-US')`). Never mix Arabic-Indic and Latin
  digits on one screen: `toLocaleString('ar')` and `ar-LB` without `-u-nu-latn`
  are refused.
- **TYP-5. No `uppercase` and no letter-spacing** on Arabic text; tracking
  breaks the joins.
- **TYP-6. Inputs** are 16px on phones (`text-base sm:text-sm`, as `Input`
  does) so Safari does not zoom on focus. The rule covers every text-entry
  control below `sm`: `Input`, `Textarea`, a raw `<input>` or `<textarea>`, and
  a caller's `className` override. The override is how it breaks: `cn()`
  (tailwind-merge) drops the primitive's `text-base` when a caller passes
  `text-sm` or `text-xs`, so the field renders at 14px or 12px on a phone and
  zooms (`citizen-editor.tsx:2187` did). Write the twin, `text-base sm:text-sm`,
  as the `CurrencyInput` gotcha does. `lib/fx-30-16px-guard.test.ts` fails the
  build on a bare `text-xs`, `text-sm` or `text-[<16px]` with no `text-base`
  twin, and on a raw `<input>` or `<textarea>` with no size, with no allowlist;
  it reads source, so a `className={variable}` is out of its sight. A `SelectTrigger` is a button and does
  not zoom; its size falls under LAY-7. Pinch zoom stays on:
  `app/layout.tsx` sets no `maximumScale`.
- **TYP-7. A weight needs a loaded face.** Use only weights the font import in
  `globals.css` loads: Plex 400, 500, 600; Kufi 500, 700. Plex has no 700 face,
  so `font-bold` on body text renders the 600 face (§17.4). **Undecided:** add
  Plex 700 to the import, or cap body text at `font-semibold`.

---

## 6. Layout, spacing, responsive

Spacing, radius and shadow values as defined: [DESIGN.md](../DESIGN.md) "Layout", "Elevation & Depth", "Shapes".

- **LAY-1. Page root:** `w-full space-y-6 px-4 py-6 sm:px-6 lg:px-8`, then
  `PageHeader`. A form, an editor or a matrix caps and centres its column
  inside that root (LAY-9); lists, tables and dashboards stay full width. A detail page's way back goes in the header bar, through
  `HeaderBackLink` (PRIM-2), not above the heading.
- **LAY-2. Spacing rhythm:** `gap-1.5`/`gap-2` inside a control group, `gap-3`
  between related items, `gap-4` between cards, `space-y-6` between page
  sections. Put more space above a heading than below it.
- **LAY-3. Radii:** `rounded-md` for controls and chips, `rounded-lg` for cards
  and panels, `rounded-full` for avatars and dots. New code does not introduce
  `rounded-xl`/`2xl` for cards.
- **LAY-4. Elevation:** card `shadow-sm` plus border; overlays `shadow-md`/`lg`.
  `shadow-xs` and `shadow-2xs` generate nothing on Tailwind 3.4, so do not
  write them (CODE-8 explains why they also break `cn()`).
- **LAY-5. Mobile-first.** Check at 360px, 768px, 1024px and 1440px. No
  horizontal page scroll at 360px. Grids collapse to one column below `sm`.
  Fixed-width column templates (`grid-cols-[…rem_…rem]`) need a defined phone
  layout.
- **LAY-6. Overflow.** Flex and grid children holding user text get `min-w-0`
  plus `truncate` or wrapping. Long Arabic names, a 1,250,000,000 ل.ل figure,
  and a 30-character parcel code must not break the layout. Truncated text
  exposes its full value (`title` or a tooltip).
- **LAY-7. Touch.** Interactive targets are at least 24×24px on a cursor
  (WCAG 2.5.8) and 48px on a coarse pointer, through the `coarse:` variant and
  `min-h-touch`/`min-w-touch`. Field-inspector surfaces (matrix, unit forms,
  survey) are touch-first.
- **LAY-8. Arbitrary values.** An arbitrary Tailwind value (`-[…]`) is allowed
  only for what the scale cannot express: layout arithmetic (`calc()`,
  `max(…, env(safe-area-inset-bottom))`, `100dvh`), grid templates
  (`grid-cols-[…]`, `[grid-template-columns:…]`), and the coordinates of an SVG
  drawing that shows real geometry. Never for type size, spacing, radius or
  shadow. Counts: §17.4.
- **LAY-9. A centred column per form kind** (widths confirmed by the product
  owner, 2026-12-10). The root keeps LAY-1's padding. The content column
  inside it carries `mx-auto w-full` and a cap:
  - a form: `max-w-3xl` (768px);
  - an editor with a map: `max-w-5xl` (1024px);
  - a matrix: `max-w-6xl` (1152px).

  Lists, tables and dashboards are not forms and stay full width.
- **LAY-10. The sticky action bar.** A bar fixed to the bottom of the viewport:
  - never covers content: the scroller's bottom padding is at least the bar's
    height plus `env(safe-area-inset-bottom)` (LAY-8 allows the `max()`);
  - keeps the primary save reachable on the last step without opening a menu;
  - on a phone holds at most two buttons plus an overflow (⋯) menu, each at
    least 48px under `coarse:` (LAY-7);
  - states the reason of a disabled action as text, not only in `title=` (CTL-8).

---

## 7. RTL and bidi

- **RTL-1. Logical properties only:** `ms-/me-/ps-/pe-/start-/end-/border-s/-e/text-start/text-end`.
  `ml-*`, `mr-*`, `pl-*`, `pr-*`, `left-*`, `right-*`, `text-left`, `text-right`, `rounded-l-*`, `rounded-r-*`, `divide-x` and
  `space-x` are refused, and so is the `rtl:ml-* ltr:mr-*` pair that spells
  `me-*` the long way. For a divider between items use `[&>*+*]:border-s`, not
  `divide-x rtl:divide-x-reverse`. Physical positions are allowed only for maps,
  for symmetric centring (`DialogContent`), for print, and for diagrams that
  are deliberately drawn `dir="ltr"` (the unit grid and the elevation). Comment
  why.
- **RTL-2.** Wrap values inside running text in `<bdi>`. Codes, phones and IDs
  get `dir="ltr"`.
- **RTL-3. Directional icons flip.** Use `rtl:rotate-180` for an icon drawn for
  LTR, or `ltr:rotate-180` for one drawn for RTL. Pick one convention per
  component and test both locales.

---

## 8. States and feedback

- **STA-1. Every data surface has four states:** loading, empty, error and
  content. Use the primitives (PRIM-5) or DataTable's built-ins. An empty state
  says why it is empty (first use, filtered, no permission) and what to do
  next. The error state is for a read that never answered: when a re-read fails
  with data already on screen, the content stays and `RefreshFailedAlert` says
  so above it, with a retry. Swapping a page for `ErrorState` unmounts what is
  open on it — a half-filled form, a dialog in the middle of a payment.
  `readView(data, error)` (`lib/read-view.ts`) makes the choice in one place.
- **STA-2. Every interactive control has its states:** default, hover,
  `focus-visible`, active, disabled, loading. A button that starts async work
  is disabled with a spinner until the work ends.
- **STA-3. Writes:** `try { await api(); invalidate; toast.success } catch {
  logApiError; show the message for the error's code (TXT-6); toast.error }
  finally { busy off }`. A failed **read** shows `ErrorState` with retry. A
  failed **write** keeps the user's input and shows the message next to the
  action.
- **STA-4. Money and record-creating actions guard against double submission**
  with an in-flight ref, not only a `busy` state, and where the API supports
  it, an idempotency or client-submission key. A second click must never
  record a second payment.
- **STA-5. Optimistic UI** only where a rollback is exact. Money is never
  optimistic.
- **STA-6. Success** confirms the completed outcome briefly. A receipt shows
  what the server recorded (its receipt number, its date), never a
  client-side reconstruction.

---

## 9. Forms and money entry

- **FRM-1.** Every input has a visible label through `Field`. A placeholder is
  an example, never the label. Required and optional fields are marked the
  same way everywhere.
- **FRM-2. Validation.** Validate on blur or submit, not per keystroke. The
  error goes under the field with `role="alert"`. On a failed submit, focus the
  first invalid field. Keep what the user typed. **One exception, the fee
  wizard** (`fees/new`, the user's decision 2026-10-27): a refused «التالي» says
  the first refusal in a warning toast, with how many more fields need fixing,
  and nothing is drawn under the field. The field keeps its mark until it is
  fixed — a red label (`Field`'s `errorElsewhere`), a red border on a bracket
  cell — and its message as `sr-only` text, without `role="alert"`, since the
  toast announced it. The bracket table's own line about gaps between brackets,
  which belongs to no one cell, stays on screen. Any other form keeps the rule.
- **FRM-3. Labels describe the outcome.** A button says what will happen («سجّل
  الدفعة»), never the gesture («موافق», «إرسال»).
- **FRM-4. Money entry:**
  - Show the currency next to the field.
  - Format thousands as the user types without moving the caret.
  - Accept Arabic-Indic digits and normalise them.
  - Show the equivalent in the bill's currency live.
  - Never let the client's arithmetic be the record: the server computes the
    credit, and the screen shows the server's result.
- **FRM-5. Official values are shown, not typed.** An exchange rate or tariff
  taken from الإعدادات is displayed with its date. Overriding it for one
  transaction is a deliberate act with a reason, shown on the receipt and
  audited server-side. A client-typed figure (a rate, a total) never becomes
  the record unchecked.
- **FRM-6. Dates** come from `DatePicker`. A date that back-dates a financial
  or legal record asks for confirmation and states the consequence. A recorded
  date takes `max` (nothing later than today); a planned one, such as a
  re-inspection day, takes `min` (nothing before today), and with no `max` its
  year list runs forward from `min`. A date open both ways (a due date, a
  filter's end) lists 100 years back and five forward, and the year on screen is
  always in the list. Escape closes the calendar, or its month or year list
  first, and never the dialog around it. "Today" is the municipality's calendar
  day (`municipalToday`), never `toISOString().slice(0, 10)`. The calendar opens
  below its field, and above it when the viewport ends before the panel does and
  there is more room above; it stays in the DOM beside its field (a portal would
  be dead inside a Radix dialog), so **no card or section around a date field
  may clip** (`overflow-clip`, `overflow-hidden`): «إصدار مطالبة»'s card did, and
  cut the calendar off at its bottom edge (2026-12-08).

---

## 10. Destructive and irreversible actions

- **DES-1.** Name the object and the consequence in the title and the button:
  «حذف الموظف أحمد…» and «احذف الحساب», never «نعم» or «موافق».
- **DES-2.** Prefer reversible designs (hide, end, archive) and say they are
  reversible. If something can be restored, the copy must not say "for good"
  or "never". If it cannot, say so plainly.
- **DES-3.** Use `requireText` (type to confirm) only for high-impact
  operations. Match on a **unique** key (an email or code, not a display name
  two people can share). Normalise Arabic variants (أ/إ/آ→ا, ة/ه, ى/ي) and
  whitespace before comparing (`normalizeArabic` in shared-schemas).
- **DES-4.** `destructive` styling means data or access is lost. A geometry
  change that loses nothing is not destructive.
- **DES-5.** Every path to a destructive action asks the same way. If a drag
  confirms, the panel button that does the same thing confirms too.

---

## 11. Copy and language

- **TXT-1. Where copy lives (decision D-i18n).** New copy goes in next-intl
  messages, `apps/frontend/messages/ar.json` and `apps/frontend/messages/en.json`,
  with identical keys, read through `useTranslations`. Enum and status text
  always comes from `getLabels(locale)` in `packages/shared-schemas/src/labels.ts`,
  never re-typed. Legacy, converted when you touch the file: inline
  `const en = locale === 'en'` with `en ? '…' : '…'` (`settingsCopy` is gone: settings and «أمان الحساب» read
  `settings.*` and `accountSecurity.*`, PAGE-15, 2026-12-01; the nav's own `labelEn` is gone: a row is a key in
  `messages.nav.items`, NAV-10). **Undecided:**
  whether "touch" means the whole file or only the components you change, for
  files above the CODE-6 limit.
- **TXT-2. No language leaks.** Every user-visible string, including `title`,
  `aria-label`, toasts, `closeLabel`, units such as «م²», and SVG labels,
  exists in both locales. A server message is not a translated string (TXT-6).
- **TXT-3. One term per concept,** matching the rest of the product and the
  law the screen implements: «إنهاء الإيجار» for a tenant and «إنهاء الإشغال»
  for a free occupant, «الوحدات المحتسبة» for billable units. Do not rename a
  shipped concept in passing.
- **TXT-4. Errors** answer three questions: what failed, why (when known), and
  how to recover. Never show an internal code as the message.
- **TXT-5. Complete, translatable sentences.** No string concatenation of
  fragments; variables stay structured.
- **TXT-6. Errors by code (decision D-errors).** The API refuses with a code
  from `ERROR_CODES`; the words live in `messages/{ar,en}.json` under
  `errors`, and `ApiRequestError.message` is already translated
  (`lib/api-errors.ts`). Show `error.message`; branch on `error.kind` or
  `error.code`, never on the text. A new code ships with both entries
  ([apps/frontend/CLAUDE.md](../apps/frontend/CLAUDE.md)). A network failure
  is recognised by status 0 or the `NETWORK_ERROR` code, never by matching
  text.

---

## 12. Accessibility

- **A11Y-1.** Keep the global `:focus-visible` ring. Never remove an outline
  without an equal replacement. Use `focus-visible:`, not `focus:`.
- **A11Y-2.** Icon-only controls have an `aria-label` in the current locale.
  Decorative icons have `aria-hidden`.
- **A11Y-3. Semantics match the pattern.** Tabs are `role="tablist"`/`tab`/
  `tabpanel` with `aria-controls`/`aria-labelledby`, or are not tabs. A
  `radiogroup` does not drive `tabpanel`s. Headings form an outline: a card
  title that is a section heading is an `h2`/`h3`.
- **A11Y-4. Every drag has a single-pointer and keyboard alternative**
  (WCAG 2.5.7) that is **discoverable** where the drag is, not three clicks
  away.
- **A11Y-5.** Async status changes are announced (`role="status"`,
  `aria-live="polite"`). Toasts never steal focus.
- **A11Y-6.** Dialogs trap and restore focus, close on Escape, and have a
  visible close control.
- **A11Y-7.** Dynamic counts in badges and pagers are read as a complete
  phrase («صفحة 2 من 5»), not as loose numbers.

---

## 13. Motion

Motion in Operate software conveys state. It is never decoration (emil-design-eng
and impeccable agree). Durations and easing as the code defines them:
[DESIGN.md](../DESIGN.md) "Overlays and motion".

- **MOT-1. Should it animate at all?** Anything used tens or hundreds of times a
  day (row hover, keyboard actions, the command palette, pager clicks) gets no
  movement. Occasional surfaces (dialogs, drawers, toasts) get a standard
  entrance.
- **MOT-2. Durations:** UI motion sits at 150–250ms. Within that: press
  feedback 100–160ms; tooltips and small popovers 125–200ms; dropdowns
  150–250ms; dialogs and drawers 200–250ms. Exit faster than enter.
- **MOT-3. Easing:** `ease-out` (or a strong custom ease-out) for entrances and
  feedback, `ease-in-out` for on-screen movement. Never `ease-in` for UI.
- **MOT-4. Animate only `transform` and `opacity`** (plus `colors` for hover).
  No `width`/`height`/`top`/`left`. Use `transition-colors` or name the
  property; `transition-all` is refused.
- **MOT-5. Press feedback:** `active:scale-[0.97] motion-reduce:transform-none`
  on pressable cards and dialog buttons. Never start an entrance from
  `scale(0)`; start at 0.95 with opacity 0.
- **MOT-6. Reduced motion** is honoured globally in `globals.css`. Any new
  `transform` animation also gets `motion-reduce:`. Pulses and attention
  animations stop under reduced motion.
- **MOT-7. Interruptible.** Use CSS transitions for UI that can re-trigger
  quickly, not keyframes. Never block input while something animates.
- **MOT-8.** Gate hover-only motion with `@media (hover: hover)`; on touch,
  hover fires on tap.

---

## 14. Icons, illustrations and charts

- **ICO-1.** Icons come from `lucide-react` only. `size-4` is the default,
  `size-3.5` in dense rows and `text-xs` lines, `size-5` in card and section
  titles. One style per hierarchy level.
- **ICO-2. Illustrations that show real geometry** (the building elevation, the
  unit grid):
  - token colours only (COL-7);
  - labels in both locales;
  - selectable parts are real buttons with names and at least 24px targets,
    or the drawing is decorative (`aria-hidden`) and the list beside it is
    the control;
  - classification by shared predicates (`isStructuralUnitType`,
    `isUnoccupied`, `effectiveUnitStatus`), never by re-listing enum values in
    a `switch`.
- **ICO-3. Two drawings of the same building must agree.** A lifecycle state
  (PERMITTED, UNDER_CONSTRUCTION) is drawn the same way in the elevation, the
  grid picker and the matrix.
- **ICO-4. Charts:** `--viz-*` colours, a legend, a table or text alternative,
  locale-aware axis numbers, and empty, loading and error states. See the
  `dataviz` skill.

---

## 15. How a page is put together (code shape)

The full staff-screen recipe: [apps/frontend/CLAUDE.md](../apps/frontend/CLAUDE.md).

- **CODE-1. Session:** `useStaffSession(tenant, base)`, with a skeleton while
  the token is null. Do not copy the `loadSession` effect into new pages.
- **CODE-2. Reads:** `useStaffQuery` with key `[resource, tenant, …every param
  that changes the answer]`. Writes invalidate that key. Do not use imperative
  `useEffect` fetch chains in new pages.
- **CODE-3. API:** functions in `lib/api-client.ts`, shaped
  `fn(tenant, token, args, signal?)`. Request and response types come from
  `packages/shared-schemas` when a schema exists. Never re-declare a shared
  type inline.
- **CODE-4. Role gating:** the route roles in `components/admin/nav.ts` decide
  who reaches the page. A page under `/citizens/**` inherits **every** staff
  role, so a money or admin screen placed there gates itself. In-page role
  checks hide controls; the server is the enforcement, and the page's list
  says which `@Roles` it mirrors.
- **CODE-5. N+1 fetches.** A page does not fetch one resource per row (for
  example `getBuilding` per property) when one endpoint can return what the
  screen draws. Fetch only what the role may see; do not download other
  citizens' names and phones to draw a picture.
- **CODE-6. Size.** A page file over ~600 lines is split into
  `components/admin/<feature>/*` pieces with one job each.
- **CODE-7.** Doc comments sit directly on the symbol they describe and match
  what the code does (BAN-15). A comment that contradicts the code is a bug.
- **CODE-8. `cn()` does not know this Tailwind.** `lib/utils.ts` `cn` is plain
  `twMerge(clsx(…))` from tailwind-merge 3.6, which is built for Tailwind 4,
  while the app runs Tailwind 3.4.19. Observed on 2026-10-03 with the installed
  packages:
  - `min-h-9 min-h-touch` stays `min-h-9 min-h-touch`, and so do `h-10 h-touch`,
    `p-2 p-touch` and `coarse:h-12 coarse:h-touch`: the `touch` spacing is not
    recognised, both classes survive, and stylesheet order decides.
  - `shadow-sm shadow-xs` becomes `shadow-xs`: the real shadow is dropped for a
    class Tailwind 3.4 does not generate, so the element loses its shadow.
  - Colour tokens (`text-success text-sm`, `bg-illustration-concrete bg-card`)
    and `rounded-*` merge correctly.

  So: never pass `shadow-xs`/`shadow-2xs`, and never rely on `cn` to override a
  `*-touch` class; remove the class you are replacing instead. Reproduce with
  `pnpm --filter @mechanization/frontend exec node --input-type=module -e "import { twMerge } from 'tailwind-merge'; console.log(twMerge('min-h-9 min-h-touch'), twMerge('shadow-sm shadow-xs'))"`.
  The trap and its fix options: [docs/gotchas.md](gotchas.md).

---

## 16. Reviewing UI: the protocol

1. **Read the neighbours first.** Find the closest existing screen for the same
   job and compare. Drift is classified (from impeccable's polish guidance):
   - *missing token*: the system needs a reusable value;
   - *one-off implementation*: a shared primitive should replace it;
   - *conceptual mismatch*: the flow or terms differ from comparable screens;
   - *local defect*: incomplete or inconsistent.
2. **Triage in this order:**
   - **P0**: a broken task, data loss, a misleading state about money or legal
     status, an inaccessible path.
   - **P1**: missing loading, empty, error, disabled or permission states;
     copy that contradicts behaviour.
   - **P2**: flow, hierarchy, responsive or design-system drift (BAN/PRIM/COL
     violations).
   - **P3**: visual and motion polish, cleanup.
3. **Write every visual or code-level finding as a table:**

   | Before | After | Why (rule ID) |
   |---|---|---|
   | `bg-violet-500/10 text-violet-600` | `bg-primary/10 text-primary` (or a new validated token) | BAN-1, COL-1 |

4. **Verify by rendering.** Use the headless harness (temp route plus
   playwright-core plus mocked API; never staging, never real citizens). It is
   not committed and playwright-core is not in any `package.json`. Check:
   - 360px and 1440px;
   - light and dark themes;
   - `ar` and `en`;
   - long names and huge figures;
   - empty, error and loading states;
   - keyboard only.

   Clean up the harness afterwards. A screenshot you did not take is not
   evidence.
5. **Do not blame a PR for pre-existing debt.** Do require that it adds none,
   and that files it rewrites leave cleaner than they arrived.

### Pre-merge checklist (copy into the PR description for UI changes)

- [ ] No raw colours, hex or palette classes outside COL-9 (BAN-1, COL-1)
- [ ] A new colour follows COL-8, with its ratios computed in both themes
- [ ] Shared primitives used; no new local copies (PRIM-*)
- [ ] No native or hand-rolled control the kit replaces (CTL-*); a new primitive follows KIT-*
- [ ] Loading, empty, error and success states, using the primitives (STA-1)
- [ ] New copy in both message files, including aria, title, toasts and units (TXT-1, TXT-2)
- [ ] Errors shown by code, server message only as fallback (TXT-6)
- [ ] Logical properties only; checked in RTL and LTR (RTL-1)
- [ ] `tabular-nums`, Latin digits, shared formatters (TYP-4, PRIM-10–12)
- [ ] Destructive copy matches behaviour; confirmation on every path (DES-*)
- [ ] Double-submit guard on money and record writes (STA-4)
- [ ] Keyboard path for every drag; names on icon controls (A11Y-2, A11Y-4)
- [ ] Motion within MOT-*, honouring reduced motion; no `transition-all`, no `shadow-xs` (MOT-4, LAY-4)
- [ ] 16px on every text-entry control at 360, raw elements and caller overrides included (TYP-6)
- [ ] A form, editor or matrix column capped and centred (LAY-9)
- [ ] A sticky bar covers nothing, and save is reachable on the last step (LAY-10)
- [ ] Rendered at 360/1440, light/dark, ar/en (§16.4)
- [ ] No orphaned comments or dead code (BAN-15)

---

## 17. Known debt on `develop` (do not copy it)

These exist today. None of them is a precedent. Counts were taken on
`develop@8742c5b` with grep and a TypeScript AST scan over `app/` and
`components/` (excluding `components/ui` unless named). When you touch a file
listed here, leave it with less of this debt, not more, and update the count.
Code-pattern debt outside the UI rules lives in
[docs/code-quality.md](code-quality.md).

### 17.1 Primitives and controls

- **Local stat and KPI components, 1** (PRIM-20; the others moved to `StatStrip`,
  their second lines as `StatItem`'s `hint`: the payout history's in PR #113,
  nine more and the payments page's `SummaryTile` in PR #116; the dashboard's
  `KpiCard` went with its redesign, D3-718): `StatusTile` (`settings/settings-ui.tsx`), which is a labelled fact holding a
  date or a list of badges, not a figure (PRIM-7). Also `BreakdownTile` in
  `inspector-profile-detail.tsx` (six cells; the two palette tones moved to `identity-N`, UX-03).
  `StatStrip` has 19 uses in 18 files (counted 2026-10-15).
- **Native file pickers: none left** (CTL-13, PRIM-30): fixed 2026-11-24 (UX-12) in `import-citizens-dialog.tsx`,
  `settings/cadastre-section.tsx` (its zone is off while an import runs) and `settings/profile-section.tsx` (one zone
  for the crest, «رفع شعار» or «استبدال» by whether a logo is set, in place of the zone and the «استبدال» button);
  the two in `settings/backup-section.tsx` went with that file (DEAD-10, 2026-11-29). Not yet seen
  rendered: `FileInput`'s zone is a different size from the three it replaced (`lib/ux-12-13-16.test.ts`).
- **Tables not drawn by `DataTable`, 9 in 8 files** (PRIM-3; recounted 2026-11-24, when
  `DataTable` had 39 users). The four registers PRIM-3 covers moved to it on 2026-11-24 (UX-09, UX-10,
  decision U-2): `finance/collector-custody-panel` (`finance/collectors`), the payouts page
  (`inspector/profile/[staffId]/payouts`), `audit-daily` (`audit`), whose day
  detail is `renderSubRow`. `DataTable` grew what the last needed: an expanded row is drawn under its phone
  card too (it was drawn under the table row only, so a control that opens one did nothing on a phone).
  (The bills on a citizen's file were a register too, a `<ul>` on a CSS subgrid with its own header row and
  paging; they are a `DataTable` since 2026-11-24, `components/admin/citizen-file/bills-panel.tsx`, GOD-24.)
  Lists drawn as a card per line moved to `DataTable` on 2026-11-30 (the product owner's request):
  «الجودة»'s «اعتماد السجلات» (`quality/review-queue.tsx`, the record in full and the return form in its
  row's details), «التحقق الميداني» (`quality/checks-panel.tsx`, the answer form in the row's details) and
  «حسب الموظف» (`quality/officer-quality.tsx`, also the one-row table on an inspector's page), and
  «أرباحي والمسح الميداني»'s breakdown, survey log and payouts (`inspector/earnings-tables.tsx`); `DataTable`
  is in 42 files since.
  Not registers, built from `ui/table`: `bulk-settle/bulk-bills-table` (in a dialog, a remove button per
  row), `bulk-settle/bulk-payment-receipt` (the printed receipt's items), `finance/daily-cash-report` (the
  day's report, `finance/daily/report`), `arrears/arrears-batch-sheet` (the printed sheet, 2),
  `fees/notice-preview` (the preview's conflicts) and
  `fees/tiered-matrix-editor` (the fee wizard's «جدول الفئات», 2026-10-25) (an input in every cell);
  `settings/numbering-section` and `settings/backup-section` (2) left with their files (DEAD-12, DEAD-10, 2026-11-29). The account page's login history, four invented rows
  (`SAMPLE_ROWS`, BAN-13), was removed 2026-11-24 (UX-22) with its copy; a real one needs an endpoint that
  does not exist. Not registers, a raw `<table>`: `charts.tsx` (each chart's «عرض البيانات كجدول») and
  `merge-citizens-dialog.tsx` (the conflicting fields). **Undecided:** whether PRIM-3 names these non-register
  uses of `ui/table` as allowed, or `DataTable` grows what they need (decision U-2 of 2026-11-24 settled the
  four registers above and no more).
- **`Pager`** (PRIM-4) has 5 users; the three hand-rolled pagers (`audit/page.tsx`,
  `fees/corrections/page.tsx`, `audit-daily.tsx`) moved to it on 2026-10-11.
  Fixed 2026-11-24 (UX-11): its words are `labels` from the messages and it takes
  `disabled`, which every screen passes from `fetching`; a caller with no `labels`
  still gets the inline Arabic/English fallback.
- **Red error banners** (CTL-12): 68 moved to `Alert` in 50 files on
  2026-10-11 (PR #116), and `duplicate-review-dialog`'s «stopped» notice in its
  review. Left as they are: `OfflineQueueNotice` (`offline-queue.tsx`, a
  one-line bar holding a link and a sync button), the «not found» line in
  `fullscreen-map.tsx`'s search overlay, and `complete-record-dialog`'s
  per-path error (a one-line note beside the path it names). Four of the moved
  ones stand in for a panel whose read failed, which is `ErrorState`'s job
  (STA-1), and stay `Alert` because `ErrorState`'s default title is Arabic only
  and they have no retry: `parcel-roster-dialog`, `case-editor`,
  `citizen-editor`. **Hand-rolled warning and info
  banners** moved to `Alert` on 2026-11-24 (UX-13): `unit-correction-delete-dialog`'s local
  `Callout` (deleted), the boxes in `landlord-unlink-dialog`, `import-citizens-dialog`, `building-editor`
  (seven), both matrix files' «is it a different unit?» box, `property-card` (three), the citizen cash page and
  the one-time key notice on the staff page (its dialog `components/admin/staff/created-totp-dialog.tsx` since PAGE-15, its
  words `staff.totp`; and in `settings/users-section.tsx`, deleted with PAGE-01), which no longer draws a
  warning-sign emoji (BAN-7). Left on purpose, because they are not notes: `building-editor/map-section.tsx`'s «no pin» reason box
  (a group of controls) and `property-card`'s success row linking an owner (a row with a button). Several bodies
  were `text-xs` and are `Alert`'s `text-sm` now, and the editor's duplicate-structures box and the matrix
  boxes hold lists and buttons inside it; none seen rendered. `lib/ux-12-13-16.test.ts` fails on a new tinted
  box or an emoji.
- **Copied `loadSession` effects** (CODE-1): fixed 2026-11-24 (ARCH-18, ARCH-19). The sixteen pages under
  `(protected)` and the seven components read the session through `useStaffSession` (or `useStaffViewer` for a
  component that only needs to know who is signed in); a page that turns a role away gives it no token meanwhile.
  `lib/session-reads.test.ts` lists the legitimate callers: `StaffRouteGuard`, `AdminShell`, the staff login page
  and the four citizen pages.
- **Double frames** (BAN-4) and **page-local table labels** (PRIM-23): none
  since 2026-10-11. `useTableLabels` has 18 users; the six registers that keep
  a column choice pass `{ columnsMenu: true }`.
- **Native date and time inputs: none left** (CTL-1, CTL-2; `grep 'type="(date|time)"'` over `app/` and
  `components/`, 2026-11-29). The date inputs kept for a gap in `DatePicker` — the unit forms' visit, revisit,
  case-revisit and seasonal dates, whose empty value means something, and `end-ownership-dialog`'s, whose
  `aria-describedby` it could not pass on — moved to it once it became clearable and describable (2026-11-24,
  D3-326); the News publish time is a `TimePicker` since 2026-11-25 (U-8); `settings/backup-section.tsx`'s time
  went with that file (DEAD-10). Not yet checked with a
  screen reader: whether the chosen date is announced, since the trigger is a
  button named by its `<label>`; on «تكليف مباشر» the calendar opens inside the
  dialog's scrolling body and is reached by scrolling it.
- **Native radios**: none since 2026-10-11; `ChoiceCard` gained `disabled` and
  `children` for them. `ChoiceCard` has no `coarse:` 48px floor (LAY-7).
- **`title=` as a name** (CTL-8): 42 on intrinsic elements in 24 files and 27 on
  `<Button>` in 12 files (`fullscreen-map` 9, `citizen-form` 4, `zone-legend` 1 since 2026-12-12, named by `aria-label` too,
  …). Some are truncation titles, which are allowed. **Unverified:** how many
  of the 69 are the control's only name.
- **Hand-rolled tabs** (CTL-9): none left, fixed 2026-11-24 (UX-08). `cases/case-queue-tabs.tsx` is a `line` `Tabs` and
  `quality/review-queue.tsx` a `pill` one, each with its list or table in a `TabsContent` for the open tab, so the
  triggers' `aria-controls` point at something (A11Y-3). Not yet seen rendered, and the arrow keys not tried in Arabic
  (`lib/ux-08-22-24-nav-12.test.ts` reads the source).
- **`aria-pressed` buttons in 22 files** (CTL-10, PRIM-14). Some are single
  toggles (show password in the login page, `ThemeToggle`), others are option
  groups. **Unverified:** not triaged.
- **Hand-rolled popovers and comboboxes** (CTL-11): `bill-type-select.tsx`
  (combobox), `notifications-bell.tsx`,
  the `DatePicker` panel.
- **A `DialogContent` opened from state loses the focus when it closes** (A11Y-6):
  Radix gives it back to a `Dialog.Trigger`, and a dialog opened by setting `open` has
  none, so it lands on the body ([gotchas](gotchas.md)). `Sheet` remembers its opener
  since 2026-10-12; the controlled `DialogContent`s do not.
- **`DialogContent`'s `closeLabel`** (fixed 2026-11-24, UX-07): the default is Arabic like every other
  primitive's (KIT-6), every caller passes `common.close` or its own words (`lib/dialog-close-label.test.ts`
  scans all of `app/` and `components/`), and the close button and `Badge` use `focus-visible:` rings (A11Y-1).
- **`ConfirmDialog`**: `requireText` is compared through `normalizeArabic` on both
  sides since 2026-11-24 (DES-3, fixed by DRY-16, `lib/dry-16-17-18.test.ts`); the default `confirmLabel` «تأكيد» is a gesture label (FRM-3). A long
  title ran into `DialogContent`'s close X, which sits `absolute end-4 top-4` (LAY-6; seen at 360px on «إلغاء الإشعار
  «…»» with a long notice title, 2026-10-26): fixed 2026-11-24 (UX-24). `DialogHeader` takes `pe-6 sm:pe-4`, which
  clears the 16px X by half a rem under the panel's 16px and 24px padding, for every dialog that uses it. Not re-measured
  at 360px.
- **`Toast` side stripe** (BAN-3): fixed 2026-11-24 (UX-06). The toast root in
  `components/ui/toast.tsx` no longer has `border-s-4`; a tone is its icon and a 1px
  border of its colour (`border-<tone>/40`), on the card's own surface. Not yet seen
  rendered, in either theme (`lib/ux-06-17-23.test.ts` reads the source).

### 17.2 Colour

- **Palette classes** (BAN-1): fixed 2026-11-24 (UX-03). The unit grid's ten per-unit colours (`bg-sky-500/15 text-sky-700
  dark:text-sky-400 …`, forty classes with unmeasured `dark:` twins) are `--identity-1` … `--identity-10` (COL-8: named by role,
  measured in both themes, in `globals.css`, `tailwind.config.ts` and DESIGN.md), the inspector tiles' purple and indigo are
  `identity-2` and `identity-10`, and `settings/security-section.tsx`'s `text-slate-700` is `text-foreground`. Only
  `fullscreen-map.tsx` is left, which COL-9 allows. The unit grid's ring is at full strength: the old `/50` reached only 2.2–2.6:1
  against the 3:1 boundary floor.
- **White and black**: `payment-receipt.tsx` 42 (the print facsimile, allowed by
  COL-9 until `--paper` and `--ink` exist); `bg-white` behind the QR code and
  the logo plate in `settings/security-section.tsx` and
  `settings/profile-section.tsx`; `text-white` on a zone colour in
  `zone-info-dialog.tsx`; `border-black/20` swatch outlines in `zones/page.tsx`,
  `fullscreen-map.tsx`; a decorative `bg-white/10 blur-3xl`
  halo on the staff login page (BAN-2). Scrims in three opacities:
  `bg-black/80` (`DialogOverlay`), `bg-black/60` (`AdminShell`,
  `CommandPalette`), `bg-black/50` (`Sheet`). **Undecided:** one `--overlay`
  token and its value.
- **Hex literals, 17 in 6 files** (94 in 11 before UX-04, 2026-11-24, moved the maps' into `map/map-palette.ts`):
  `zone-modal.tsx` 8 (the user-chosen zone palette), `settings/security-section.tsx` 2 (QR colours),
  `app/global-error.tsx` 2, the manifest route 2 (still the old slate
  `#f8fafc` and blue `#1d4ed8`),
  `lib/receipt-pdf.ts` 1 (the canvas white). **`rgb()`/`hsl()` literals, 12 in
  6 files**: `fullscreen-map.tsx` 6, `payment-receipt.tsx` 2, `zone-editor-map.tsx`,
  `parcel-pin-picker.tsx`, `building-map-layer.ts`, `app/global-error.tsx`.
  `globals.css` itself holds an old slate value in the Mapbox popup shadow and a
  `#000` print border. Legitimate under COL-9: the map paint, print, QR,
  global-error, manifest and the zone palette. The maps' colours are in
  `components/admin/map/map-palette.ts` and the legend reads the roles the map paints (it had three dots that did not:
  unpaid, commercial and «other»); the active «تلوين» button is the `warning` token's tint, no longer an amber step.
  Not yet seen rendered: `lib/map-palette.test.ts` pins every value the map had.
- **Solid warning fills** (COL-2): `Badge` has solid `warning` and `success`
  variants, and `bg-warning` is a solid fill in `citizen-form.tsx`,
  `match-light.tsx`, `quality/finding-parts.tsx` and `unit-holdings-grid.tsx`.
  **Undecided:** remove the solid warning uses, or amend COL-2.
- **The brand colour is unchecked** (COL-4): `--brand-primary` is one triple for
  both themes, and `safeHslTriple` checks its syntax, not its contrast. A dark
  brand blue would fail `text-primary` in dark mode and the near-black
  `primary-foreground` on it. **Unverified:** whether any municipality sets
  `branding.primaryColor`. **Undecided:** where to check it.

### 17.3 Contrast measured from the tokens (COL-4)

Method: WCAG 2.x relative luminance in sRGB, computed from the HSL triples and
hex values in `globals.css` by a throwaway script (not committed; COL-5). Tints
are alpha-composited over `--card`; "page" is `bg-muted/30` over
`--background`, which is what the tenant layout paints. Rendered pixels were not
measured.

| Theme | Pair | Ratio | Floor |
|---|---|---|---|
| light | `text-destructive` on `bg-destructive/5` (the banner tint) / `/10` / `/15` | 4.42 / 4.12 / 3.82 | 4.5 |
| light | `text-warning` on `/10` / `/15` (`Badge` `soft-warning`) | 4.27 / 3.99 | 4.5 |
| light | `text-success` on `/10` / `/15` | 4.38 / 4.09 | 4.5 |
| light | `text-info` on `/5` / `/10` | 4.39 / 4.11 | 4.5 |
| light | on `--muted`: destructive, warning, success, info | 4.20, 4.31, 4.44, 4.15 | 4.5 |
| light | `text-info` on the page surface | 4.46 | 4.5 |
| dark | `text-primary` on `/10` / `/15`, on `--popover`, on `--muted` | 4.23 / 3.95, 4.35, 4.08 | 4.5 |
| dark | `text-destructive` on `/10` / `/15`, on `--popover`, on `--muted` | 4.34 / 4.06, 4.44, 4.16 | 4.5 |
| light / dark | `--input` against `--card` (control boundary) | 1.39 / 1.51 | 3.0 |
| light / dark | `--border` against `--card` | 1.30 / 1.30 | 3.0 where it carries a control |
| light | `--viz-step-1`, `--viz-step-2` on `--card` | 2.07, 2.93 | 3.0 |
| dark | `--viz-step-4` on `--card`; `--viz-step-3` on `--popover` | 2.15; 2.96 | 3.0 |

Passing: every solid fill with its `-foreground` (4.78 to 6.61 light, 5.30 to
8.58 dark); `foreground` and `muted-foreground` on every surface (4.58 and up);
**Measured on rendered pixels** 2026-12-14 (D3-728, headless Edge, mocked API), all under 4.5:1 and all left as they are:
tinted status badges in the light theme, 3.81 to 4.41 («قيد المراجعة» 4.08, «مرفوض» 3.92 to 4.13, «بانتظار الرسم» 4.02,
«جاهز» 4.41, «يقيم خارج البلدة» 3.81 to 3.99); the dashboard's trend chips, 4.13 to 4.41; the active sidebar item in the
dark theme, 4.20. The same token decision as below.

`--ring` everywhere against its 3:1 floor (4.08 and up; the lowest is dark on `--muted`). The `--viz-*` comment in `globals.css` says
the steps were validated at 3:1 against `#ffffff` and `#020817`; even against
those, light steps 1 and 2 (2.11, 2.99) and dark step 4 (2.47) fail.
**Undecided** (a visual change that needs approval): darken the light status
tokens, add dedicated tint surface tokens, or relax COL-4's tint clause; raise
`--input` to 3:1; re-pick the ordinal ramp against the warm surfaces.

### 17.4 Type, sizes and layout

- **Controls under 16px on phones** (TYP-6): fixed are the citizen editor's
  `Textarea` (D3-678 FX-02), the citizen form's reason, units-reason and floor
  inputs (D3-685 FX-09), the unverified-fields dialog's search and reasons (D3-680 FX-04), the kit's `SearchField` and `FilterInput` (D3-703 FX-26), the citizen-file dialogs and drawer (D3-704 FX-27), the staff sign-in's two inputs, the command palette's search and the census map's parcel search (D3-705 FX-28), and the bill-type select, the checks panel and the review return form (D3-706 FX-29); the guard against new ones is D3-707 FX-30. Full-width form
  roots with no cap (LAY-9) are the building editor and the matrix screen
  (D3-689, D3-696).

- **Unverified-field reasons and search** (TYP-6, LAY-7): the dialog uses `Input` for search
  and picker reasons, and the citizen form's reason inputs use 16px text on phones and
  48px targets on touch. When the keyboard reduces the visual viewport, the dialog fits
  above it and the footer scrolls with the fields (D3-680 FX-04).

- **Found by FX-06's browser pass, outside its bars** (D3-682, 2026-12-11, not fixed there):
  the citizen form's «إضافة عقار» (`citizen-form/properties-section.tsx`) is `h-9 text-xs`
  on a phone, 36px and 12px (LAY-7, TYP-2); and at 360px the sticky «قد يكون مسجَّلاً مسبقاً»
  alert (`step-bar.tsx`) covers it while open.

- **Weights without a face** (TYP-7): `font-bold` 156, `font-extrabold` 2,
  `font-black` 5, against Plex loaded at 400, 500 and 600 only.
- **Letter-spacing** (TYP-5): `PageHeader`'s `h1` and `CardTitle` carry
  `tracking-tight`. In all: 35 `tracking-tight`, 16 `tracking-wide`/`wider`/`widest`,
  8 `uppercase`.
- **`text-[Npx]` below the 12px floor** (BAN-11): fixed 2026-11-24 (UX-05), all seven now `text-xs` — the unit grid's
  cells too, with no LAY-8 exception; `lib/ui-polish.test.ts` fails on a new one outside `property-illustrations.tsx`.
- **Other `-[Npx]` values, 159 in 20 files** (LAY-8), 122 of them in
  `property-illustrations.tsx`, an SVG drawing that LAY-8 allows. `-[Nrem]`: 32.
- **`shadow-xs`/`shadow-2xs`, 33 in 11 files** (LAY-4, CODE-8), including the
  primitive `segmented-control.tsx` (2); `building-editor.tsx` has 11,
  `bill-type-select.tsx` 5 (recounted 2026-10-15; `ChoiceCard` in `field.tsx`
  dropped its `shadow-2xs` on 2026-10-10).
- **A large money figure that is 14px from `sm` up** (PRIM-25, TYP-2): fixed 2026-11-24 (UX-18). The six `CurrencyInput`
  callers (the settle page, the bulk-settle dialog twice, `collector-custody-panel.tsx`, `inspector-payout-dialog.tsx`,
  `staff-salary-dialog.tsx`) pass `text-lg sm:text-lg` / `text-xl sm:text-xl`, because `Input`'s `sm:text-sm` wins from 640px
  ([gotchas](gotchas.md)); `lib/layout-fixes.test.ts` fails on a large `inputClassName` without its twin.
- **`rounded-xl`/`2xl`/`3xl`, 127 uses** (LAY-3 applies to new cards; `security-section.tsx` moved
  to `rounded-lg` on 2026-10-14; counted 2026-10-15).
  `DialogContent`, Button `xl`, `DataTable` and `Skeleton` use `rounded-xl`.
- **Physical direction utilities, about 38 in 13 files** (RTL-1; grep over `app/` and
  `components/`, 2026-10-12): an `rtl:ml-* ltr:mr-*` pair instead of `me-*`: none left — the settle page's two went on 2026-10-09, the fees
  page's six on 2026-10-12 and `fees/corrections/page.tsx`'s on 2026-11-24 (UX-16; the icons sit in the button's
  own `gap-2`); `payment-receipt.tsx`
  12 (print); `fullscreen-map.tsx` 8 (map); the rest in map components, the
  building diagrams, `zones/page.tsx`, and `DialogContent`'s symmetric centring. `citizen-form.tsx`'s mobile bar is `inset-x-0` since 2026-11-24;
  `fullscreen-map.tsx` still has two `left-0 right-0` pairs on its search results. `unit-figures.tsx` (UX-16) was
  reviewed and is deliberate: its left and right are positions inside the elevation's `dir="ltr"`, and it has no
  margin, padding or text alignment (the file's own comment says so).
- **Header actions that do not wrap** (LAY-5): fixed 2026-11-24 (UX-20). `PageHeader`'s actions row used to be
  `overflow-x-auto` with no wrap, so at 360px the fees page's «إصدار رسم جديد» was wholly off-screen (measured
  2026-10-12) and the citizens page's second button cut off in English (2026-10-06). It wraps now, and the title
  keeps `sm:min-w-40`. Not yet re-measured at 360px. The fees page's own eight actions are three controls since PAGE-04
  (2026-11-25): «إصدار رسم جديد» primary and first, «تكليف مباشر», and a «المزيد» menu (`components/admin/fees/fees-header-actions.tsx`).
- **Labelled buttons squeezed in `DataTable`'s phone card** (LAY-6): fixed 2026-11-24 (UX-19). The card footer's
  `[&_button]:size-9` made every `<button>` in a `meta.mobile: 'actions'` column a 36px square, so a label spilled out of
  it ([gotchas](gotchas.md)); it is `[&_button]:min-h-9 [&_button]:min-w-9` now, a floor, so a labelled button keeps its
  width. The notices page's `!w-auto` override is no longer needed. Not yet re-measured at 360px.
- **`transition-all`**, none left (MOT-4; fixed 2026-11-24, UX-17; the other 23 named their
  property on 2026-10-11): the survey progress bar in `buildings/page.tsx` grows with `scaleX`
  from the reading start (`origin-left rtl:origin-right`), not by `width`, and
  `lib/ux-06-17-23.test.ts` fails on a new one. Not yet seen rendered, in either direction.
  Focus rings on the map buttons and in `segmented-control.tsx` no longer fade
  in, as BAN-14 asks for keyboard actions.
- **Dialog** exits at the same 200ms it enters, and `animate-in` runs on the CSS
  default `ease`, not an ease-out (MOT-2, MOT-3).
- **Over 250ms**: `citizen-detail-drawer.tsx`,
  `import-citizens-dialog.tsx`, `map-layer-control.tsx` at 300ms (`Sheet` is 200ms in and
  150ms out since 2026-10-12); the dashboard
  and `fullscreen-map.tsx` at 500ms.

- **The phone headers squeeze the title** (LAY-6), seen at 360px 2026-12-14 (D3-728): the staff header cuts its page title
  with an ellipsis, as short as «De…» on a citizen file (the `h1` below says it in full), and the citizen portal's header
  squeezes the municipality's name into a narrow column of about five lines. **Still open.**

### 17.6 Copy, locale and money

- **«التفاصيل» as the crumb of a page that is not a detail**, found 2026-12-08 rendering «العطل الرسمية» on the merge train:
  `admin-header.tsx`'s `leafLabel` names every sub-route of a nav row «التفاصيل» / "Details" unless it ends in `new` or `edit`,
  so `fees/holidays`, `fees/types`, `fees/arrears` and every other page under `/fees` without a nav row of its own read «الرسوم
  والجباية › التفاصيل» while their title names the page. The crumb should read the page's own title. **Still open.**
- **Money as raw text in «دمج ملفين»** (PRIM-10, PRIM-11), found 2026-12-08 rendering the dialog: «what.billsLeftBehind» in
  `merge-citizens-dialog.tsx` writes each bill as `amount.toLocaleString('en-US')` and the currency code, so on an Arabic page two
  bills' figures and codes are reordered by the bidi algorithm and a code can sit beside the other bill's figure. **Still open.**
  The «what.creditsCarried» line beside it draws each sum through `<Money currency exact>` since BF-83 (#389).
- **Arabic-only toasts and attributes** (TXT-2): fixed 2026-11-24 (UX-14). The fees register's two receipt toasts and the zone
  delete's toast, and the `aria-label` / `title` / `placeholder` / `closeLabel` of the shell's drawer, the citizens import, the map, the
  receipt's crest, `ThemeToggle` (whole component), the WhatsApp link, `Field`, the toast's close button and the profile section's
  example, come from `messages`. `lib/localised-labels.test.ts` fails on a new one. `confirm-cash-payment-dialog.tsx`, the one exception, was deleted 2026-11-24
  (DEAD-06). Left: the `••••••••` placeholders, which are not words.
- **Arabic-Indic digits** (TYP-4), found 2026-10-11: fixed 2026-11-24 (UX-23) for the citizen
  wizard's step numbers (`citizen-form.tsx`, six of them, and the same three in
  `import-citizens-dialog.tsx`), now typed «1 2 3», and the audit page's count, which uses
  `FORMAT_LOCALE.ar` (`lib/ux-06-17-23.test.ts` fails on a bare `'ar'` or `'ar-LB'` given to
  `toLocale*String`). `audit-daily.tsx`'s times moved to `ar-LB-u-nu-latn` on 2026-10-15.
  The building editor's distance badge (`building-editor/distance-badge.tsx`) writes its metres with `FORMAT_LOCALE`
  since 2026-12-01 (PAGE-09; it was `toLocaleString(en ? 'en' : 'ar')`).
  **Still open** (found, not fixed): `map-export-dialog.tsx` dates with `ar-LB`; on an engine whose data gives Arabic-Indic
  digits for `ar` it can print them beside Latin figures. (The inspector roster, profile and the dashboard's inspector tiles
  count in Latin digits since PAGE-07.)
- **Copy mechanisms** (TXT-1): 178 `.ts`/`.tsx` files under `apps/frontend/app`,
  `components` and `lib` match `en ?`, `locale === 'en' ?` or `isAr ?`, 161 of them
  under `app/` and `components/` and 17 in `lib/`; 62 files declare
  `const en = locale === 'en'`. The grep also counts a locale handed to a
  formatter or a `DatePicker`, which is not copy. Counted 2026-11-23 on
  `develop@5bf5856a`. `settingsCopy` is deleted (PAGE-15, 2026-12-01: settings reads `settings.*`, the account page
  `accountSecurity.*`); `messages.nav` is the nav's names now (NAV-10).
- **TXT-1 on #116's files**: PR #116 touched 47 files under 600 lines that
  branch on the locale inline. Its review moved four to messages — the three
  PR #124 left to it (`charge-citizen-dialog` → `fees.charge`, `case-editor` →
  `cases.editor`, `audit-daily` → `audit.daily`) and the cases page
  (`cases.page`), where #116 had moved the table's copy. The other 43 still
  branch inline. **Undecided:** one i18n sweep for them, or convert-on-touch as
  each is next changed.
- **`Field`'s «(اختياري)»** (TXT-1; fixed 2026-11-24, UX-15): `Field` reads its locale from the citizen form's
  flagging context and, with none, from the page (`useLocale`), so an English screen says «(optional)»
  (it said «(اختياري)» on the case editor, found 2026-10-15).
- **Search hints that offer «مشاهد فقط» the reference** (root rule 9): the
  register, «يتطلب مراجعة», the payments ledger and the fees screen invite a
  search by «الرقم المرجعي» for every role, but for «مشاهد فقط» the search leaves
  the reference out (`citizenSearchText`). Role-aware hints are not built
  (2026-10-06).
- **Money formatting** (PRIM-11, PRIM-25): the two local `formatLbp(value: string)` are gone.
  `issue-fee-form.tsx`'s went on 2026-10-24 (`fix/fee-wizard-review`) and `charge-citizen-dialog.tsx`'s with the
  dialog itself (BF-30, 2026-12-03): both kinds of `fees/new` type their amount in a `CurrencyInput` formatted by
  `formatTypedAmount`, and `typedAmount` in `lib/fee-notice-draft.ts` reads Arabic-Indic digits, which the local
  `\D` strip dropped. The pay
  dialog's local `lbp`, which wrote «ل.ل» into the English sentence too (PRIM-10, TXT-2),
  went on 2026-10-13 (PR #113), and so did the payout history's page-local `$` formatter
  (PRIM-11); the inspector's dashboard and the earnings roster keep theirs.
  The settle page's own hand-rolled field — an input with «ل.ل» absolutely placed
  over it — was replaced by `CurrencyInput` on 2026-10-07, which is what fixed
  the unit landing on the digits. Check the three above for the same shape.
- **A calendar day through `formatDate`** (PRIM-12): `formatDate('2026-10-09')` reads the
  string as midnight UTC and shows it in the browser's zone, the day before anywhere west of
  Greenwich. Found 2026-10-10 in `damage/damage-history.tsx` (`reinspectAt`),
  `end-ownership-dialog.tsx` (`endedAt`) and the citizen payment page
  (`citizens/[citizenId]/payments/[paymentId]/page.tsx`, `paidOn`); `formatDay` is the fix, applied to all
  three on 2026-11-24 (UX-21; `reinspectAt` arrives as a timestamp, so its date part is taken first).
  Harmless in Lebanon, wrong on a laptop set to another zone. A day named in an API refusal
  (`CLOSED_DAY_MUTATION_BLOCKED`, `DAY_ALREADY_CLOSED`, …) printed in its ISO form beside the page's
  09/10/2026; fixed 2026-10-11: `localizeApiError` writes any `YYYY-MM-DD` param through `formatDay`.
- **Leaving a half-filled form** (STA-3, 2026-10-24): `useLeaveGuard` (`lib/use-leave-guard.ts`)
  asks before a link or a reload leaves the fee wizard, but not before the browser's back button:
  the app router gives a page no way to refuse a `popstate`. No other long form uses it yet (the
  building editor keeps drafts instead).
- **Double submit** (STA-4): the fees register's «تكليف مباشر» used to take no retry key. It has carried one since
  0102 (2026-11-15, the `charge:new` scope, kept across a lost answer and spent once the bill exists), and lives in
  `components/admin/fees/use-claim-submit.ts` since BF-30 (2026-12-03, `fees/new?kind=charge`; it was `use-direct-charge.ts` from PAGE-11; `lib/claim-flow-dom.test.ts` drives the key).
  (This entry used to name `InspectorPayoutDialog` too; it has had an in-flight ref and a retry key since PR #109.)
  - «تكليف مباشر» and the case editor's save (`case-editor.tsx`) guarded with `busy` state only
    (found 2026-10-11). Fixed 2026-10-14: an in-flight ref each; the case editor stays locked
    after a save that landed.
  - Fixed 2026-11-24 (SUBMIT-03, SUBMIT-04): the ownership, tenancy, unlink, duplex-merge, parcel-correction
    and unit-delete dialogs, the account-security writes, `createStaff`, the settings saves, the backup and
    restore buttons, the cadastre import, the citizens import and the quality list's writes each take an in-flight
    ref checked and set before the busy state; `lib/dialog-write-guards.test.ts` lists them. A second
    «إنشاء حساب» was already refused by `users_email_key` (unique on `users.email`). Left as they were:
    `users-section`'s activate/deactivate (the same value twice; the section is gone, PAGE-01) and the backup schedule's save-on-change
    (each change is a different value).
  - The building editor (`building-editor.tsx`) created a second building on a double click and
    re-enabled «حفظ» while the page was leaving. Fixed 2026-10-11: an in-flight ref, a
    `clientSubmissionId` given to the offline queue too, the form locked after a save that landed,
    and a `deduplicated` answer said. 2026-10-14: the id is a held key per parcel
    (`building:<parcel>`), kept across every failure as every retry key is; held in the form, it
    died with a remount the draft survived, and a renewal on a 400 could make a second building.
  - The counter settle page (`fees/payments/[paymentId]/settle`) gained an in-flight ref and a
    retry key on the PR #104 review. It also prints the receipt the server wrote (its RCP number
    and moment), not the bill's reference. Fixed 2026-10-09: the profile read that builds the
    receipt was in the same `try` as the payment, so a throttled read re-enabled a payment already
    taken; it is now read after, on its own, and the page stays locked once the money moved.
  - The treasury's three forms (expense, request, handover), the settle page and the citizen cash
    page renewed their retry key on any 4xx and on every edit, so a lost answer followed by a 429,
    or by an edit, recorded twice. Fixed 2026-10-09: the key policy in
    [apps/frontend/CLAUDE.md](../apps/frontend/CLAUDE.md) (`keyIsSpent`), and every form locked after a 2xx.
  - A failed background re-read swapped the treasury page and the new-expense page for
    `ErrorState`, unmounting the custody panel and the expense form with their keys; the
    retry then recorded the act twice (reproduced 2026-10-09). Fixed: those pages keep their
    content and show `RefreshFailedAlert` (STA-1), and the keys live in `lib/request-id.ts`
    (`heldKey`, `spendKey`), out of any component, so they outlive every unmount.
  - The income form and the salary dialog (merged in from `fix/expense-retry-key-race`) minted a
    key per attempt and renewed it in the `catch`, and their pages swapped the form for
    `ErrorState` on any failed re-read. Fixed 2026-10-10: the same policy (`income:new`,
    `salary:<staffId>`, `INCOME_ALREADY_VOID` spends a key), `RefreshFailedAlert` on the new-income
    page, the income register and inside the salary dialog. Seen in the harness: a lost answer
    and then a retry, and a lost answer, a failed re-read and then a retry, each record once.
  - After a lost salary payout the re-read balance made «الرصيد لا يكفي» true, which disabled the
    button and refused before the request, so the held key could not be replayed, and the copy
    sent the clerk to another wallet, which is a second salary. The expense form's client-side
    urgent ceiling could likewise turn a retry into a request under a new key. Fixed 2026-10-10:
    `markInDoubt`/`heldInDoubt` in `lib/request-id.ts`; while a key is held in doubt both checks
    are warnings that say to press again unchanged, and the server answers from the key.
  - «جرد وإقفال اليومية» (PR #106) checked the error before the sheet, so a failed refocus read
    unmounted the typed counts and an open close dialog; the report page did the same. A save
    cleared every box, a correction typed while it was in flight included, and offered the close;
    after `COUNT_EXPECTED_CHANGED` a second press filed the old reason against the new difference;
    a close with a lost answer lost its message when the page moved on to the next day; the
    refusal under the button showed an ISO date and Arabic commas in English. Fixed 2026-10-10
    (seen in the harness): `readView` (`lib/read-view.ts`, STA-1) on both pages,
    `draftsAfterSave`, `draftsAfterExpectedChanged` (the moved boxes emptied and marked, FRM-2),
    `closeLanded` and a toast, `verdictParams` and `dayList` in `lib/daily-count.ts`.
  - An income category added inline on the recording form never reached the cached category
    lists (reference reads), so the register's filter and the next form missed it until a
    reload. Fixed 2026-10-10: `IncomeCategoryEditor` writes it into both (`withSavedCategory`).
  - «تسديد الفواتير المحددة» after a press with no answer: a rate changed or cleared since made the
    dialog's own preview refuse the same notes, which disabled the retry the server answers from the
    key and said «لم يُسجَّل شيء» of a settlement that was recorded. Fixed 2026-10-11 (the final-stack
    review): `previewGate` (`lib/bulk-settle.ts`) makes every check a warning while the key is in
    doubt, as the change check already was. A press of the same bills by another method after a lost
    answer was refused as «…لتسديد فواتير أخرى — أعد تحميل الصفحة»; it now says the earlier press was
    recorded and names its «BRC-».
  - The payout dialog's hosts (the payout history, the inspector's dashboard, the earnings roster)
    swapped the page for `ErrorState` when the dialog's own re-read after a lost answer failed, which
    unmounted the dialog with its amount, statement and message. Fixed 2026-10-11: `readView` on all
    three, pinned by `lib/payout-hosts.test.ts`.
  - «صرف عمولة» before go-live sent no retry key, so a lost answer pressed again recorded the
    payout twice. Fixed 2026-10-11 (the final-stack review): `payoutRequest`
    (`lib/commission-payout.ts`) sends the held `commission:<staffId>` key on both paths, a lost
    press is held in doubt before go-live too, and the server keeps the key on the payout row
    (`0089`).
  - The fee wizard's issue (`fees/new`) carries a retry key since 2026-10-12 (`fee-notice:new`,
    `fee_notices.clientRequestId`, 0091; finance audit B3): a retry is answered with the first
    notice («صدر الرسم من قبل…»). Still open: «تكليف مالي» (docs/security.md, known gaps).
  - The fee wizard (`fees/new`) gained an in-flight ref, and stays locked once it has issued, until
    «إصدار رسم آخر» opens a new wizard under a new key. A page, unlike the dialog it replaced, stays
    mounted until the next route is ready, and a second press there would bill every household twice.
    Since 2026-10-24 an issue's counts stay on screen (`IssueResultPanel`) instead of up to nine
    toasts, which also retired the row that said two of them fired twice.

- **Printing** (PRIM-28): a page with no print root prints the receipt rule's blank sheet;
  every printed document has one now. «تقرير الصندوق اليومي» (`finance/daily/report`, PR #106),
  «أمر الصرف», «سند القبض», «سند المناقلة» and the arrears sheet printed by a stylesheet each (`documentPrintCss`)
  until PAGE-12 (2026-11-25) moved them onto `data-print-root`; the daily report is A4 landscape through
  `data-print-page="landscape"` and `@page register-landscape` in `app/globals.css`. Not printed in the
  harness since the move.
  «طباعة الوصل» printed only the receipt's top strip,
  repeated on every A5 sheet, because its dialog is fixed and one screen tall (it predates
  PR #104); fixed 2026-10-09 by releasing the dialog in print. The drawn receipt is 653px
  tall at the A5-landscape width against a 484px sheet, so it printed whole over two A5
  sheets. Decided 2026-10-10 (the user): one A5 landscape sheet. Done the same day: the print
  rule zooms it by `--receipt-print-zoom`, which `fitReceiptToSheet` measures for the receipt
  in hand (0.72 for the usual one, about 0.62 with a long name, the building row and a tender
  line), and a truncating field wraps on paper instead of spilling over its neighbour. Seen as
  `page.pdf()` in the harness: one 595×420pt page with the amount and the RCP number, in
  Arabic and English, with a short and a long name.
- **Money in a stat cell** (PRIM-20, LAY-6): `StatItem` no longer truncates, but a `Money`
  passed without `wrap` stays on one line. The treasury's figures pass it; the compact totals
  on the citizens, citizen-detail and dashboard pages do not, and are short enough today.
- **The citizen cash page** (`citizens/[citizenId]/payments/[paymentId]`, 878 lines, over
  CODE-6): its new copy is in `counterPayment`; the rest is still inline `en ?` (TXT-1 leaves
  open whether touching a file over the limit means converting all of it).

### 17.7 Stale comments touching the UI (BAN-15)

- `globals.css`: the `--viz-*` comment cites surfaces (`#ffffff`, `#020817`) that are
  no longer the surfaces.
- `tailwind.config.ts`: the header says it mirrors the Albazourieh theme so
  components "render identically"; `globals.css` says that parity was given up.
- `theme-toggle.tsx` says there is no `DropdownMenu` in this design system; there is.

---

## 18. Going deeper: the skills

Run these for depth, then apply them **through** this file. Where a skill's
generic advice conflicts with §0's sources of truth, the sources win.

- `impeccable`. Use `critique` and `audit` for a review, `polish` for the final
  pass, `harden` for edge cases and i18n, `clarify` for copy. Choose **Operate**
  mode for every admin surface. It loads `DESIGN.md` and `PRODUCT.md`; this
  file still wins over both.
- `ui-ux-pro-max`: `~/.agents/skills/ui-ux-pro-max/references/quick-reference.md` for the full accessibility,
  interaction, forms and navigation rules; `search.py "<query>" --domain ux`
  for one concern at a time, `--stack nextjs` or `--stack shadcn` for
  implementation.
- `emil-design-eng`: component polish and motion decisions. Its Before/After
  review table is the format required by §16.
- Related: `review-animations`, `responsive-design`, `dataviz` (charts).
