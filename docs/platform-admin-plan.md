# System Admin console: implementation plan
## لوحة إدارة المنصة

> **Status: planning, 2026-12-04. Nothing is built. P1–P14 are decided (2026-12-04); §2.5 says what stays open.** The console lets a platform
> operator create and deactivate municipalities, switch product features on and off for each one, and record
> what each municipality pays. The product questions (P1–P14) are in
> [open-decisions.md §33](open-decisions.md#33-system-admin-console-what-the-product-owner-must-decide-2026-12-04);
> every one was decided on 2026-12-04. This file is written in pieces, one Jira sub-task each:
> §1 (D3-206) is what exists today, §3 (D3-207) the registry data model, §4–§7 (D3-208) the operator's auth
> realm, feature gating, cache invalidation and the provisioning claim, §8–§10 (D3-209) the
> API contract, the file plan and the shared exports, and §11–§13 (D3-210) the PR order and
> releases, the test plan and the break-down of the stories, and **§2 (D3-191, this change)** what each decision
> assumes and what an answer changes. Where a
> later section names a table, a route or a file, it takes the name from the code, never from a ticket.

## 0. How to use this document

- **Read first:** [CLAUDE.md](../CLAUDE.md), [database.md](database.md), [security.md](security.md),
  [apps/backend/CLAUDE.md](../apps/backend/CLAUDE.md), and [municipal-requests-plan.md](municipal-requests-plan.md),
  whose shape this plan follows.
- **Never invent a name.** Grep for every model, column, route, role set, component and message key before you
  use it ([CLAUDE.md](../CLAUDE.md#how-to-work-here)).
- **The migration is its own PR**, merged to `develop` before the code that needs it
  ([CLAUDE.md](../CLAUDE.md#git), non-negotiable 5). A registry migration is frozen by Prisma checksum once it
  is applied anywhere ([database.md](database.md#a-registry-migration)).
- **Undecided means undecided.** No story starts on an answer that is still open in §33.

---

## 1. What exists today (verified against `develop@0659e90f`, 2026-12-04)

Every file, class, route and setting below was found with a grep or by reading it on that commit. Where a number
is a count, it says how it was counted.

### 1.1 The municipality in the registry

- **The `Tenant` model** (`apps/backend/src/infrastructure/prisma/registry/schema.prisma`, table `tenants`):
  `id` (uuid), `slug` unique, `name`, `nameAr`, `schemaName` unique, `adminPathSegment` unique,
  `referencePrefix`, `config` (JSON, optional), `isActive` (default true), `provisionedAt` (nullable),
  `createdAt`, `updatedAt`. There is **no tier, no per-feature switch, no deactivation reason, no
  provisioning status and no subscription**. Its schema comments say `schemaName` is never changed
  ("renaming it would orphan every row") and `adminPathSegment` is scan-deterrence only.
- **One registry migration exists: `0001_init`**, tracked by checksum in `public._prisma_migrations`
  ([database.md](database.md)). The registry holds nothing else about people: staff and citizens are in each
  municipality's own schema.
- **The domain entity** `Tenant` (`domain/entities/tenant.entity.ts`) wraps `TenantProps` and offers
  `assertServable()`, `assertSchemaNameConsistent()`, `allowsPropertyType()`, `toProps()` and `rehydrate()`.
  `TenantProps` is what the cache stores (§1.2).
- **`TenantConfig`** is `tenantConfigSchema` in `packages/shared-schemas/src/tenant.schema.ts`:
  `enabledPropertyTypes`, `requiredDocuments`, `branding` (`logoUrl`, `primaryColor`, `accentColor`) and
  `supportPhone`. Its comment says it is hand-edited per municipality. Nothing in it switches a module.
- **`TenantRepository`** (`domain/interfaces/tenant-repository.interface.ts`, bound to the `TENANT_REPOSITORY`
  token): `findBySlug` and `listActive()`. `listActive()` returns rows with `isActive: true` and
  `provisionedAt` not null, ordered by slug.

### 1.2 Resolving the municipality on every request

- **`TenantMiddleware`** (`presentation/middleware/tenant.middleware.ts`) is bound in
  `presentation.module.ts` (`configure`) to the paths under `/t/:tenantSlug`. It takes the slug from the route
  params, or from the URL with the pattern `/t/([a-z0-9][a-z0-9-]*)`; calls `TenantService.resolve`; sets
  `req.tenant = { id, slug, schemaName, adminPathSegment }`; and runs the rest of the request inside
  `TenantRunner.runAsTenant`. Health checks sit outside it on purpose, so they answer when the registry is down.
- **`TenantService.resolve`** (`application/features/tenant/tenant.service.ts`): reads Redis key
  `tenant:resolve:<slug>`; on a miss reads the registry, caches `tenant.toProps()` for
  `TENANT_CACHE_TTL_SECONDS`, and copies it into `lastKnownGood`, a per-process `Map` with no expiry. A slug that
  is not found is never cached. `lastKnownGood` is used only when the registry call fails with a transient
  connection error. Then `assertServable()` and `assertSchemaNameConsistent()` run on whichever copy it has.
  **The cache holds the whole `TenantProps`**, so anything added to the props rides the same entry and the same
  TTL. Its comment accepts that a tenant deactivated mid-window stays servable for up to the TTL.
- **Two reads of the municipality's settings**, both in `TenantController` (`t/:tenantSlug/tenant`):
  `GET config` (`@Public()`, name, branding, property types, required documents, `supportPhone`) and
  `GET admin-config` (`WORKING_STAFF_ROLES`, the same plus `adminPathSegment`). The frontend reads the public one
  through `lib/tenant-config.server.ts` and `lib/api-client.ts`. No caller of `admin-config` was found in
  `apps/frontend/{lib,app,components}`.

### 1.3 How a request is authenticated today

- **Three global guards**, registered in `presentation.module.ts` as `APP_GUARD` in this order: `ThrottlerGuard`,
  `JwtAuthGuard`, `RolesGuard`. `TrustedOriginGuard` (three `AuthController` routes), `ComplaintsOfficerGuard` and
  `NewsEditorGuard` (the complaints and news controllers) are applied with `@UseGuards`.
- **`JwtAuthGuard`** verifies the session token, then requires `request.tenant?.slug` to equal
  `claims.tenantSlug` and throws `TenantMismatchError` otherwise. So **a route outside `/t/` that is not
  `@Public()` cannot pass it today**: there is no `request.tenant`. It then checks the session is still current
  (`SessionRevocationService`, `tokenVersion`) and the sign-in (`sid`, a staff refresh-token family).
- **`RolesGuard`** refuses a non-public route that declares neither `@Roles` nor `@SelfService`.
  `route-inventory.spec.ts` reads every controller on disk and checks that each route says who may call it. **It
  has no rule about features**; a feature rule would be new.
- **Two controllers answer outside the tenant path:** `HealthController` and `MetricsController`, both
  `@Controller()` with `@Public()` routes. That is the existing pattern for a route with no municipality.
- **Passwords and second factor:** `bcrypt-password.hasher.ts` and `totp.service.ts` in
  `infrastructure/security`. TOTP is the class `OtplibTotpService`, provided under the `TOTP_SERVICE` token
  (`infrastructure.module.ts`); `identity.service.ts` and `staff.service.ts` use it. A class called `TotpService`
  does not exist.

### 1.4 Provisioning a municipality

- **`provisionTenant(args)`** in `scripts/provision-tenant.ts`, run as `pnpm tenant:provision --slug … --name …
  --name-ar … [--prefix …]`. It creates the registry row, then the Postgres schema, then applies every tenant
  migration (`migrateTenantSchema` from `infrastructure/prisma/tenant-migrator`), and sets `provisionedAt` last.
  Every step is idempotent, so a half-finished run is fixed by running it again.
- It connects with a `pg` client over `process.env.DIRECT_URL ?? process.env.DATABASE_URL`, and generates the
  `adminPathSegment` as `admin-portal-` plus six random hex characters. `referencePrefix` defaults from the
  `--prefix` flag or the name. The slug goes through `TenantSlug.parse`.
- **No API route provisions anything.** The first administrator is made by `scripts/create-staff.ts`.
  `scripts/migrate-all-tenants.ts` migrates every row with `provisionedAt` not null, **whether or not it is
  active** (it does not use `listActive`), which is the right behaviour for a deactivated municipality and must
  stay so.

### 1.5 Background jobs

- **Three `@Cron` jobs exist**, all in `application/background-jobs`, and **each starts from
  `TenantRepository.listActive()`**: `OtpCleanupJob` (hourly, UTC), `RecurringBillingJob` (02:00 UTC) and
  `StaffRefreshTokenCleanupJob` (03:00 UTC). They are registered only when `isSchedulerEnabled()` is true
  (`SCHEDULER_ENABLED`, `app.module.ts`).
- **`RecurringBillingJob.runForAllTenants`** walks the list, runs `RecurringBillingService.runRecurringBilling()`
  inside `TenantRunner.runAsTenant(tenant, …)` for each, catches a failure per municipality, and counts the
  failures it reports. So **deactivating a municipality already stops all three jobs for it**, and a feature
  switch for fees would have to be checked inside that per-municipality callback. The cleanup jobs belong to core
  features and are not affected by a feature switch.

### 1.6 Slugs, URLs and the portal

- **`TenantSlug`** (`domain/value-objects/tenant-slug.vo.ts`, rules in `tenant-schema-name.ts`): 2–50 characters,
  lowercase letters and digits in runs joined by single hyphens. **It keeps no list of reserved names.**
  `scripts/db/tenant-schema-name.mjs` repeats the rule, and `tenant-schema-name.spec.ts` fails if the two drift.
- **`apps/frontend/middleware.ts`** reads the **first path segment as the municipality**. It rewrites to
  `/not-found` when that segment is `api` or `_next`, or when the second segment is `dashboard` or `admin`; the
  rest is locale handling. Nothing is reserved for a console.
- **The app tree.** Every page lives under `app/[tenant]/[locale]/`: the citizen portal in `(citizen)` (`login`,
  `my-account`, `my-file` with its `requests`, `payments` with its `login`) and the staff area in `[adminPath]`
  (`login`, `reset-password`, and `(protected)` with about 40 folders, from `account` to `zones`). The only files
  outside `[tenant]` are `layout.tsx`, `global-error.tsx`, `not-found.tsx` and the icon. **There is no route
  outside a municipality yet.**
- **`components/admin/nav.ts`** (1,055 lines) holds the staff navigation: `NAV_GROUPS`, `OFF_SIDEBAR_PAGES`,
  and the functions `visibleGroups`, `paletteOnlyItems`, `pageNavItem`, `defaultPathFor`, `canAccessPath` and
  `activeNavItem`. A `NavItem` is `{ path, key, icon, roles, keywords?, also? }`: **it has no feature field**.
  `admin-sidebar.tsx` and `command-palette.tsx` use these functions.
- **There is already a switch of this kind, for two features.** `visibleGroups(role, { newsEnabled,
  complaintsEnabled })` drops the rows whose path starts with `/news` or `/complaints`. `AdminShell`
  (`admin-shell.tsx`) computes both flags (`useNewsAvailability`, `complaintsRowsShown`) and hands them to the
  sidebar, the header and the palette. It is the only feature-shaped hiding in the staff portal today, and it is
  by path prefix.

### 1.7 Every tenant controller, and the feature it could belong to

The feature column is the **working list from [§33](open-decisions.md#33-system-admin-console-what-the-product-owner-must-decide-2026-12-04) P6, not a decision**. The route count is the number of
`@Get`, `@Post`, `@Put`, `@Patch` and `@Delete` lines in the file (a grep, so a multi-line decorator is missed;
`route-inventory.spec.ts` reads the real list). Every prefix is under `/api/v1/t/:tenantSlug/`. Thirty-three
controllers hold about 311 routes in all.

| Controller | Prefix | Routes | Candidate feature |
|---|---|---|---|
| `AuthController` | `auth` | 17 | Core: identity (8 `@Public()` markers: sign-in and reset) |
| `CitizenController` | `citizens` | 23 | Core: citizen register |
| `CitizenLandlordLinksController` | `citizens` | 9 | Census and buildings (owner links): `buildings`, §10.1 |
| `RegistrationController` | `registrations` | 1 | Core: registration (public) |
| `StaffController` | `staff` | 13 | Core: staff |
| `AuditController` | `audit` | 3 | Core: audit |
| `DocumentController` | `documents` | 2 | Core: documents |
| `TenantController` | `tenant` | 2 | Core: tenant settings (`config` is public) |
| `BuildingsController` | `buildings` | 28 | Census and buildings |
| `BuildingTypesController` | `building-types` | 3 | Census and buildings |
| `UnitTypesController` | `unit-types` | 3 | Census and buildings |
| `CorrectionsController` | `corrections` | 4 | Census and buildings: `buildings`, §10.1 |
| `CadastreController` | `cadastre` | 2 | Cadastre map and zones |
| `ZonesController` | `zones` | 6 | Cadastre map and zones |
| `FeesController` | `fees` | 32 | Fees (includes the citizen's own `mine`, `declare`, `whishCheckout`) |
| `FeeExemptionsController` | `fee-exemptions` | 4 | Fees |
| `ArrearsController` | `arrears` | 15 | Old debts |
| `TreasuryController` | `treasury` | 5 | Treasury |
| `TreasuryClosingController` | `treasury` | 6 | Treasury |
| `IncomeController` | `treasury/income` | 7 | Treasury |
| `ExpensesController` | `treasury/expenses` | 14 | Treasury |
| `TransfersController` | `treasury/transfers` | 9 | Treasury |
| `CitizenRequestsController` | `requests` | 19 | Municipal requests |
| `RequestFormsController` | `request-forms` | 11 | Request forms |
| `CasesController` | `cases` | 6 | Cases |
| `QualityController` | `quality` | 13 | Data quality |
| `DashboardController` | `dashboard` | 6 | Reporting and dashboard |
| `NewsController` | `news` | 7 | News and complaints (Day3ati) |
| `NewsArticlesController` | `news/articles` | 9 | News and complaints (Day3ati) |
| `NewsMediaController` | `news/articles/:id/media` | 3 | News and complaints (Day3ati) |
| `ComplaintsController` | `complaints` | 2 | News and complaints (Day3ati) |
| `ComplaintsReportsController` | `complaints` | 11 | News and complaints (Day3ati) |
| `ComplaintsSetupController` | `complaints` | 16 | News and complaints (Day3ati) |
| `HomeContentController` | `home-content` | 14 | News and complaints (Day3ati) |

The billing sprint, merged with the console on 2026-12-08 (`chore/merge-train-2026-12-08`), adds four controllers,
all `@Feature('fees')`: `FeeTypesController` (`fee-types`), `PublicHolidaysController` (`public-holidays`),
`ViolationTypesController` (`violation-types`) and `ViolationFinesController` (`violation-fines`). The class-level
feature of every controller is pinned in `route-inventory.spec.ts`.

`HealthController` (2 routes) and `MetricsController` (1) are outside `/t/` and public, and so are not in the
table. Two things the table shows: the feature folders under `application/features` and the controllers do not
line up one to one (`treasury` has five controllers, `citizens` has two controllers on one prefix), and several
public or self-service routes sit inside a feature that could be switched off (`FeesController` serves the
citizen portal's payments).

### 1.8 What §1 means for the design

These are findings, not decisions; each is picked up by the section that owns it.

1. **A platform route cannot pass `JwtAuthGuard` as it stands** (§1.3): it needs a marker the global guard
   recognises, or the guard changes. Owner: auth design (D3-208).
2. **A new field on `TenantProps` is cached for the whole TTL** (§1.2), and the existing comment accepts a lag on
   deactivation. «Takes effect at once» (P5) therefore needs an eviction on every write. Owner: D3-208.
3. **Nothing reserves a console name** (§1.6): the slug `platform`, or any path chosen in P2, is a valid
   municipality slug until the reserved list is added in both copies of the slug rule and in `middleware.ts`.
   Owner: D3-207 and D3-208.
4. **Features are not independent folders** (the import counts are in §33 P6): the core `citizens` and `staff`
   code reads from optional features, so each such read needs a feature check. Owner: D3-208.
5. **The only existing hiding is a path-prefix flag for two features** (§1.6). The plan decides whether to
   generalise it or replace it. Owner: D3-209.
6. **A tracked provisioning job** (P3) needs somewhere to keep `PENDING / PROVISIONING / READY / FAILED`; today
   readiness is only `provisionedAt` (§1.1), and `migrate-all-tenants` must keep migrating a deactivated row
   (§1.4). Owner: D3-207.

---

## 2. Decisions: what the plan assumes, and what an answer changes

> **D3-191, 2026-12-04.** The questions and their options are in
> [open-decisions.md §33](open-decisions.md#33-system-admin-console-what-the-product-owner-must-decide-2026-12-04),
> each with its **Decided** line, filled in on 2026-12-04. This section is the other half: for each question, **what §3–§13
> assumed** (the interim choice), **where** the plan relies on it, **what is rewritten if the answer differs**, and
> **which stories it blocks**. **All fourteen were decided as assumed**, and §2.5 lists what the answers fixed. If an
> answer is changed later, change its **Decided** line in §33, then the sections named here, in the same PR.

### 2.1 The fourteen questions

- **P1: the operator and their sign-in.** *Assumed:* a separate registry identity with mandatory TOTP, its own secret,
  audience and sessions, created by a CLI. *Relied on in:* §3.4, §3.5, §4, §8.2, §9. *If it is a flagged municipal
  `SUPER_ADMIN` or an external identity provider:* §3.4–§3.5 and §4 are replaced, not edited, and PRs D and H change
  with them; this is the largest rewrite of any answer. *Blocks:* Stories 3, 5, 9.
- **P2: where the console lives.** *Assumed:* a reserved path on the portal, outside `app/[tenant]`, its name not yet
  chosen. *Relied on in:* §1.6, §4.5, §9.1, §9.5, §10. *If a subdomain:* the frontend tree of §9.5 moves to its own
  host (Vercel and DNS work outside this repo, [deploy-vercel.md](deploy-vercel.md)), the reserved-slug list shrinks to
  `api`, and the residual risk of §4.5 goes. *If a path:* its name goes into the three copies of the reserved list
  (§9.1) and `middleware.ts`. *Blocks:* Stories 6, 9, 10.
- **P3: what «create a municipality» does.** *Assumed:* the row plus a tracked, retryable job; first administrator by
  CLI. *Relied on in:* §3.6, §7, §8.3, §9.2, §9.3. *If only the row:* the four provisioning columns, §7, the job and
  `TENANT_PROVISIONER` go, and Story 6 shrinks. *If inside the request:* §7 is replaced, and the request holds an HTTP
  connection through every tenant migration. *Blocks:* Stories 3, 6, 10.
- **P4: what is editable.** *Assumed:* `slug` and `schemaName` never, `referencePrefix` until a reference is issued,
  `adminPathSegment` not rotated in v1. *Relied on in:* §8.3, §9.2. *If the prefix is always editable:*
  `referencePrefixFrozen` and its cross-schema count go. *If the path segment may be rotated:* one more route, one more
  audit action. *Blocks:* Stories 6, 10.
- **P5: what «deactivate» means.** *Assumed:* `isActive = false` with a reason, applied within 5 seconds on every
  process, citizens shown a plain «الخدمة موقوفة» page. *Relied on in:* §3.6, §6, §8.3. *If it need not be immediate:* §6
  and PR C shrink to nothing and today's 300 s lag stays. *If citizens see a generic 404:* only PR K changes.
  *Blocks:* Stories 3, 6, 10.
- **P6: the feature catalogue.** *Assumed:* the working list of §33 (eleven candidates and a core), module-level, each
  with `requires`. *Relied on in:* §1.7, §3.7, §3.12, §5, §10, §13. *If the list changes:* the keys in the backfill's
  `VALUES` (§3.12), `FEATURE_KEYS`, each controller's annotation (§1.7) and each nav row change. *If the catalogue is
  finer than a module:* the annotation work in G1 multiplies. *The migration cannot be written without it.*
  *Blocks:* Stories 3, 4, 7, 11, 12.
- **P7: tiers.** *Assumed:* a named preset over the stored set, with «مخصّص» when edited by hand, named **Basic, Standard and Full** (what each contains is open).
  *Relied on in:* §3.6 (`tenants.tier`), §8.4, §10. *If free toggles only:* `tier` and `TIER_PRESETS` go. *If fixed
  tiers with no override:* the «مخصّص» state and half of the `PUT` body go. *Blocks:* Stories 3, 4, 11.
- **P8: disabling with work in progress.** *Assumed:* data is never changed, a preview with counts, open work warns
  (the operator confirms the counts). *Relied on in:* §5.2, §5.3, §8.4, §9.2 (`open-work.ts`). *If open work blocks:* the
  `confirmedOpenWork` field goes and the same code refuses outright. *If there is no preview:* `open-work.ts` and the
  counts go. *Also open here:* the Whish callback of a municipality whose fees are off, and whether periods missed while
  fees were off are billed on return (§13.4). *Blocks:* Stories 7, 11.
- **P9: «completely hidden».** *Assumed:* 404, identical to a missing route; everything listed in §5.5 hides.
  *Relied on in:* §5.1 (the guard runs first), §5.2, §5.4, §12.2. *If 403:* the ordering constraint of §5.1 relaxes and
  the equivalence spec goes, at the cost of revealing which features exist. *The audit-log question* (entries of a
  disabled feature) is still open and is answered in PR G2. *Blocks:* Stories 7, 12.
- **P10: the billing model.** *Assumed:* a versioned plan, a derived statement, money in `NUMERIC(14,2)` with a currency,
  no conversion; no values chosen. *Relied on in:* §3.3, §3.8, §8.5, §12.1. *If a model, cycle or currency differs:*
  the enums of §3.3 and the plan's CHECKs (§3.8) change **before the migration is written**, because they are frozen
  once applied. *Open inside it:* the anchor day of a monthly period (§13.4). *Blocks:* Stories 3, 4, 8, 11.
- **P11: what a «recharge» is.** *Assumed:* an append-only payment ledger corrected by reversal. *Relied on in:* §3.9,
  §8.5. *If it is a prepaid wallet that buys time:* §3.9 and the statement's meaning change completely, and so do
  Story 8 and PR J. *Blocks:* Stories 3, 8, 11.
- **P12: an overdue balance.** *Assumed:* shown only; the operator acts by hand. *Relied on in:* §8.5 (`overdueDays`),
  §8.3. *If it suspends automatically:* a job, an audit actor that is the system, and an interplay with P5 to decide.
  *Blocks:* Stories 8, 11.
- **P13: does the municipality see its plan.** *Assumed:* no. *Relied on in:* §8 (no tenant-side route for it).
  *If yes:* a tenant route, its role set, its feature class and a privacy review are added to PR F. *Blocks:*
  Stories 8, 12.
- **P14: audit and languages.** *Assumed:* every console write and every sign-in event is a registry audit row kept
  without expiry; Arabic and English complete. *Relied on in:* §3.10, §4.4, §8.6, §12.5. *If rows expire:* the
  append-only trigger of §3.11 conflicts and a retention job and a decision on it are added. *If only one language:*
  the `platform.*` messages halve. *Blocks:* Stories 3, 4, 9, 10, 11.

### 2.2 Which answers each story waits for

| Story | PR | Needs answers to |
|---|---|---|
| 3 · Migration | A | P1, P3, P5, P6, P7, P10, P11, P14 |
| 4 · Shared schemas | B | P6, P7, P10, P14 |
| 5 · Operator auth | D | P1 |
| 6 · Municipalities | E | P2, P3, P4, P5 |
| 7 · Entitlements | G1, G2 | P6, P8, P9 |
| 8 · Subscriptions | F | P10, P11, P12, P13 |
| 9 · Console shell | H | P1, P2, P14 |
| 10 · Municipalities screens | I | P2, P3, P4, P5, P14 |
| 11 · Municipality panel | J | P6, P7, P8, P10, P11, P12, P14 |
| 12 · Hiding features | K | P6, P9, P13 |
| 13 · Docs, test, release | L | none of its own; it inherits every answer |

**What could start with no answer:** PR C (the cache change of §6.2) touches no product question, only the plan's
choice of 5 seconds (§2.3, item 3), which the review of this plan settles. Every answer the migration (PR A) waited
on is now given, the feature keys included (§10.1).

**The order the decision session took** was the one that frees the most stories: **P6** (five stories), then
**P10, P14, P7, P11** (the rest of what the migration and the schemas wait for), then **P1, P2, P3, P5, P4**, then
**P8, P9, P12, P13**.

### 2.3 Choices the plan makes that §33 does not ask

These are design choices, made by the plan and open to the review of this document. None needs the product owner;
each is cheaper to change now than after Story 3 or 5.

1. **Operator enrolment by CLI only**, so the web has no enrolment route and §3.4's `totpPendingSecret` comes out
   (§4.4).
2. **The operator's TOTP secret encrypted at rest** with AES-256-GCM, unlike staff (§4.4).
3. **"At once" means within 5 seconds on every process**, by a 5 s cap on a tenant entry in each process's own
   layer, because a Redis eviction alone does not reach it (§6.1, §6.2).
4. **The operator's row read uncached on every request** (§4.2).
5. **`FeatureGuard` first among the global guards**, answering exactly as for a missing route (§5.1).
6. **`expectedUpdatedAt` on every municipality write**, so two operators never overwrite each other unseen (§8.1).
7. **Enforcement in its own release (R3)**, after the production backfill is counted (§11.3, §11.4).
8. **New timestamps include the time zone** while `tenants.createdAt` and `updatedAt` keep their type (§3.2).
9. **No UNIQUE on `(tenantId, effectiveFrom)`** for plans: a mistyped version is corrected by entering it again (§3.8).
10. **A response with no `features` field shows the rows**, so an API one deploy behind does not blank the sidebar
    (§12.5).
11. **`api` is added to the reserved slugs** (§9.1).
12. **The security argument for a subdomain** (P2), which §33 did not list (§4.5).

### 2.4 What is verified, and what is not

**Verified** on `develop@0659e90f`: every name §1 cites, the guard order, the unmatched-route 404, the cache layers,
the deploy and migration pipeline, the existing test layout. **Not verified, and said where it matters:** whether
production sets `REDIS_URL` and how many pm2 processes run (§6.1), whether the API's database role may
`CREATE SCHEMA` (§7), whether a staging API process exists (§12.6), and that Prisma 5 leaves hand-written CHECKs and
triggers alone (§3.14). Each is a fact to read from the environment by a person with access, and none is guessed here.

### 2.5 What the decisions fixed, and what stays open

Decided on **2026-12-04** by Abedallatif Srour, in the place of Hashem Nasrallah, who is asked to confirm them in the
review ([§33](open-decisions.md#33-system-admin-console-what-the-product-owner-must-decide-2026-12-04)'s
closing list). **All fourteen were decided as §2.1 assumed.** What the answers fixed beyond that:

- **P2:** the console's path is **`platform`**. It joins the reserved slugs (§9.1), and `app/platform/` is the tree of §9.5.
- **P6:** the working list of eleven modules, each with `requires`. The citizen portal's online payment is not on it.
- **P7:** the tiers are named **Basic, Standard and Full**, so `TIER_KEYS` is `basic`, `standard`, `full`.
  **`TIER_PRESETS` stays empty until what each contains is decided**; the migration does not need it (`tenants.tier`
  is a free-format key, §3.6).
- **P10:** all three payment models and all three cycles are offered, so the enums of §3.3 hold exactly those values.
  The currencies are **USD and LBP**. A monthly period keeps the start day, clamped to the last day of a shorter month.
  Prices and the setup fee are not decided: they are entered per municipality.
- **P8:** a preview with counts that warns; the operator confirms the counts shown (`confirmedOpenWork`, §8.4).
- **P9:** 404, with the audit-log entries of a disabled feature hidden with it (§5.4).
- **P12, P13, P14:** no automatic action, nothing shown to the municipality, audit without expiry in both languages.

**Still open**, each needing a person or a fact (the same list as the end of §33):

1. ~~The exact feature key strings, and each `requires` (P6).~~ **Decided 2026-12-04 in §10.1:** ten keys, request
   forms folded into `requests`. Nothing on this list blocks Story 3 any more.
2. **What each tier contains**, and the prices and setup fee (P7, P10). Nothing waits on them but the screens that
   show them.
3. **The first operator, and where their TOTP secret and recovery codes are kept** (P1). Needed at R2 (§11.5).
4. **That no municipality holds the slug `platform`** on staging and production (P2). A read-only query, by a person
   with access, before PR E.
5. **Whether the API's database role may `CREATE SCHEMA`**, and **whether a staging API process exists** (P3, §12.6).
6. **The Whish callback and the missed periods** of a municipality whose fees are switched off (P8), until online
   payment reopens.
7. **The payment methods** (P11), a list in shared-schemas that Story 4 writes.
8. **The twelve design choices of §2.3**, settled by the review of this plan.

---

## 3. Data model: the registry (`public`)

> **Drafted on the interim choices of [§33](open-decisions.md#33-system-admin-console-what-the-product-owner-must-decide-2026-12-04), D3-207, 2026-12-04, since decided as assumed (§2.5).** Every
> item that rests on an open question carries its number, for example **[P10]**. The migration is not written until
> those answers are in; where an answer changes a column, this section changes first. Names below are proposals
> for Story 3 (D3-192): none of them exists in the code yet.

### 3.1 What changes

| Object | Kind | Why | Rests on |
|---|---|---|---|
| `platform_operators` | new table | The operator's own identity, outside every municipality (§1.3: a staff row cannot span municipalities) | P1 |
| `platform_refresh_tokens` | new table | The operator's sessions, rotated like the staff ones | P1 |
| `tenants` | 7 new columns | Tier, the deactivation record, the provisioning job's state | P3, P5, P7 |
| `tenant_features` | new table | One row per municipality and feature: the switch | P6, P8, P9 |
| `tenant_subscription_plans` | new table, written once | The price, versioned by the date it takes effect | P10 |
| `tenant_subscription_payments` | new table, append-only | The recharge ledger, corrected by reversal | P11 |
| `platform_audit_log` | new table, append-only | Who did what in the console | P14 |
| 4 enum types | new | Closed sets the code switches on | P3, P10, P11 |

Nothing is dropped, renamed or retyped (§3.13). The registry holds **no citizen data** before or after this change.

### 3.2 Conventions

- **Names.** Tables `snake_case` through `@@map`, columns `camelCase` and quoted, as `0001_init` writes them. A
  constraint is named `<table>_<rule>` so that `violatedCheckConstraint` (`infrastructure/prisma/check-violation.ts`)
  can map a broken rule to a readable refusal.
- **Ids** are `UUID`, generated by Prisma (`@default(uuid())`), as `tenants.id` is. The one raw-SQL insert in
  this change (the backfill, §3.12) writes `tenant_features`, which has no surrogate id.
- **Instants are `TIMESTAMPTZ(3)`** (`@db.Timestamptz(3)`). `tenants.createdAt` and `updatedAt` stay
  `TIMESTAMP(3)`: changing their type is destructive (§3.13). Why the new columns differ: raw SQL that compares
  them with `now()` (a `timestamptz`) must not depend on the session's time zone.
- **Calendar dates are `DATE`** (`@db.Date`, as `units.feeExemptionValidUntil` is): a plan's `effectiveFrom` and a
  payment's `receivedOn` are days, not instants, so no time zone can move them.
- **Money is `NUMERIC(14,2)`** (`@db.Decimal(14, 2)`, the type of 32 money columns in the tenant schema), always
  beside a `currency`. Never a float, never converted between currencies.
- **Closed sets the code branches on are Postgres enums** (§3.3). A new value later goes in a migration of its
  own ([database.md](database.md), "a new enum value cannot be used in the transaction that adds it"). **Open or
  catalogue-driven sets are `TEXT` with a format CHECK** (`featureKey`, `tier`, `currency`, `method`,
  `action`): a new feature or currency is then a change in shared-schemas, not a migration.
- **What Prisma cannot model goes into `migration.sql` by hand:** every CHECK, every trigger. Prisma 5's schema
  language has no CHECK and no trigger. **To verify in Story 3, not assumed here:** that
  `prisma migrate diff --from-migrations … --to-schema-datamodel …` reports nothing after the hand edits, so the
  next registry draft does not try to undo them (§3.14, step 3).
- **Idempotent SQL**, as [database.md](database.md#applied-migrations-are-immutable) requires of both trees:
  `CREATE TABLE IF NOT EXISTS`, `ADD COLUMN IF NOT EXISTS`, and constraints and triggers inside `DO` blocks guarded
  on `pg_constraint` / `pg_trigger` with `n.nspname = CURRENT_SCHEMA()` (the registry connection's schema is
  `public`).
- **Nothing is ever deleted.** Every foreign key is `ON DELETE RESTRICT`. An operator is disabled, a municipality
  deactivated, a payment reversed.

### 3.3 Enums

| Type | Values | Used by | Rests on |
|---|---|---|---|
| `TenantProvisioningStatus` | `PENDING`, `PROVISIONING`, `READY`, `FAILED` | `tenants.provisioningStatus` | P3 |
| `SubscriptionPaymentModel` | `SETUP_AND_RECURRING`, `RECURRING_ONLY`, `SETUP_ONLY` | `tenant_subscription_plans.paymentModel` | P10 |
| `SubscriptionCycle` | `MONTHLY`, `QUARTERLY`, `ANNUAL` | `tenant_subscription_plans.cycle` | P10 |
| `SubscriptionEntryKind` | `PAYMENT`, `REVERSAL` | `tenant_subscription_payments.kind` | P11 |

The payment-model and cycle values are the options P10 lists. If the decision drops one, it is left out of the
enum; if it adds one, it goes in before the migration is written, not after.

### 3.4 `platform_operators` (model `PlatformOperator`) [P1]

The staff sign-in columns of `users` (`passwordHash`, `totpSecret`, `totpConfirmedAt`, `totpPendingSecret`,
`lastTotpStep`, `totpFailedAttempts`, `totpLockedUntil`, `tokenVersion`, `lastLoginAt`) are the model, so the
existing services and their tests carry over.

| Column | Type | Null | Default | Rule |
|---|---|---|---|---|
| `id` | `UUID` | no | Prisma `uuid()` | PK `platform_operators_pkey` |
| `email` | `TEXT` | no | | As typed, for display |
| `emailNormalized` | `TEXT` | no | | UNIQUE `platform_operators_emailNormalized_key`; CHECK `platform_operators_email_normalized`: `"emailNormalized" = lower(btrim(email))` |
| `displayName` | `TEXT` | no | | CHECK `platform_operators_display_name_present`: `btrim("displayName") <> ''` |
| `passwordHash` | `TEXT` | no | | bcrypt (`bcrypt-password.hasher.ts`) |
| `totpSecret` | `TEXT` | yes | | The confirmed factor. P1 makes it mandatory: no session while it is NULL (a rule of the code, since the row is created before enrolment) |
| `totpConfirmedAt` | `TIMESTAMPTZ(3)` | yes | | CHECK `platform_operators_totp_confirmed_whole`: `("totpSecret" IS NULL) = ("totpConfirmedAt" IS NULL)` |
| `totpPendingSecret` | `TEXT` | yes | | An enrolment not yet confirmed (as `users`, 0116) |
| `lastTotpStep` | `BIGINT` | yes | | Refuses a replayed code |
| `totpFailedAttempts` | `INTEGER` | no | `0` | CHECK `platform_operators_totp_failures_not_negative`: `>= 0` |
| `totpLockedUntil` | `TIMESTAMPTZ(3)` | yes | | |
| `tokenVersion` | `INTEGER` | no | `0` | A bump ends every session. CHECK `>= 0` |
| `lastLoginAt` | `TIMESTAMPTZ(3)` | yes | | |
| `disabledAt` | `TIMESTAMPTZ(3)` | yes | | Set instead of deleting. A disabled operator cannot sign in |
| `createdAt` | `TIMESTAMPTZ(3)` | no | `now()` | |
| `updatedAt` | `TIMESTAMPTZ(3)` | no | | Prisma `@updatedAt` |

**Left to the auth design (D3-208):** staff keep `totpSecret` in plaintext (security.md lists it so). For an account
that reaches every municipality, encrypting it at rest is worth deciding; the column is `TEXT` either way, so the
decision does not change this table. The production backup (`scripts/db/backup.mjs`) dumps the registry, so these
hashes and secrets will be in the encrypted backups. The read-only role `claude_ro` sees only the views in
`readonly_claude` (`setup-claude-ro.sql`), not `public`; no view may ever be added over this table or the next.

### 3.5 `platform_refresh_tokens` (model `PlatformRefreshToken`) [P1]

The same rotation as `staff_refresh_tokens` (a family per sign-in, a compare-and-set exchange, retries of a lost
response, revocation on reuse), without its `persistent` column: P1's recommendation is short sessions with no
«تذكّرني».

| Column | Type | Null | Default | Rule |
|---|---|---|---|---|
| `id` | `UUID` | no | Prisma `uuid()` | PK |
| `operatorId` | `UUID` | no | | FK `platform_operators(id)` ON DELETE RESTRICT |
| `familyId` | `UUID` | no | | The root row's id; the `sid` an operator token carries |
| `parentId` | `UUID` | yes | | The token this one replaced. No FK, as for staff |
| `tokenHash` | `TEXT` | no | | HMAC-SHA256, hex. UNIQUE `platform_refresh_tokens_tokenHash_key`; CHECK `platform_refresh_tokens_hash_format`: `"tokenHash" ~ '^[0-9a-f]{64}$'` |
| `tokenVersion` | `INTEGER` | no | | `platform_operators.tokenVersion` when the family began |
| `expiresAt` | `TIMESTAMPTZ(3)` | no | | The same on every row of a family |
| `createdAt` | `TIMESTAMPTZ(3)` | no | `now()` | |
| `usedAt` | `TIMESTAMPTZ(3)` | yes | | |
| `supersededAt` | `TIMESTAMPTZ(3)` | yes | | |
| `retryCount` | `INTEGER` | no | `0` | CHECK `>= 0` |
| `revokedAt` | `TIMESTAMPTZ(3)` | yes | | Authoritative on the root row |

Indexes, as for staff: `operatorId`, `familyId`, `parentId`, `expiresAt`. Expired rows are removed by a cleanup job
in Story 5. That is a `DELETE` in application code, not in a migration.

### 3.6 `tenants`: new columns [P3, P5, P7]

| Column | Type | Null | Default | Rule |
|---|---|---|---|---|
| `tier` | `TEXT` | yes | | The preset last applied; NULL when none or the set was changed by hand ("custom") [P7]. CHECK `tenants_tier_format`: `tier IS NULL OR tier ~ '^[a-z][a-z0-9_]{0,31}$'`. No FK: the tiers are a catalogue in shared-schemas |
| `deactivatedAt` | `TIMESTAMPTZ(3)` | yes | | |
| `deactivatedById` | `UUID` | yes | | FK `platform_operators(id)` ON DELETE RESTRICT. NULL when a script deactivated it |
| `deactivationReason` | `TEXT` | yes | | |
| `provisioningStatus` | `TenantProvisioningStatus` | no | `'PENDING'` | Backfilled to `READY` where `provisionedAt` is set (§3.12) |
| `provisioningError` | `TEXT` | yes | | A code and a short message from a fixed list, never the raw Postgres error (it can carry a connection string). CHECK `tenants_provisioning_error_length`: `length(...) <= 2000` |
| `provisioningAttemptedAt` | `TIMESTAMPTZ(3)` | yes | | When the job last claimed the row; lets a crashed `PROVISIONING` be claimed again after a timeout (the timeout is D3-208's) |

Constraints on the deactivation record:

- `tenants_deactivation_recorded_whole`: `("deactivatedAt" IS NULL) = ("deactivationReason" IS NULL) AND ("deactivatedById" IS NULL OR "deactivatedAt" IS NOT NULL)`.
- `tenants_deactivation_means_inactive`: `"deactivatedAt" IS NULL OR NOT "isActive"`.
- `tenants_deactivation_reason_present`: `"deactivationReason" IS NULL OR btrim("deactivationReason") <> ''`.

`isActive` stays the switch `assertServable()` and `listActive()` read (§1.1, §1.5). The new columns record it and
change nothing about who is served. The rule is one way only: an inactive row **without** a record is allowed,
because rows deactivated before this change have none. Reactivating clears the three columns; the history is in
`platform_audit_log`.

**Not in this migration:** a CHECK that `provisioningStatus = 'READY'` exactly when `provisionedAt` is set. The
current `provisionTenant` sets `provisionedAt` and knows nothing of the status, so that CHECK would refuse the
current release's CLI (§3.13). It goes in a later registry migration, once Story 6 makes the CLI a wrapper over
the same service.

### 3.7 `tenant_features` (model `TenantFeature`) [P6, P8, P9]

| Column | Type | Null | Default | Rule |
|---|---|---|---|---|
| `tenantId` | `UUID` | no | | FK `tenants(id)` ON DELETE RESTRICT |
| `featureKey` | `TEXT` | no | | CHECK `tenant_features_key_format`: `"featureKey" ~ '^[a-z][a-z0-9_]{0,47}$'`. Which keys exist is the catalogue in shared-schemas [P6] |
| `enabled` | `BOOLEAN` | no | | |
| `changedAt` | `TIMESTAMPTZ(3)` | no | `now()` | |
| `changedById` | `UUID` | yes | | FK `platform_operators(id)` ON DELETE RESTRICT. NULL for the backfill |

PK `tenant_features_pkey` on `(tenantId, featureKey)`; a municipality's set is read by that prefix. No other index:
a question across municipalities ("who has fees on") reads a few dozen rows at most.

**A missing row means the feature is off.** A feature added to the catalogue later stays dark everywhere until it is
switched on, which is the safe direction for "completely hidden" [P9]. The cost is a rollout step: a municipality
provisioned between this migration and Story 7's code would have no rows. Either Story 6 writes the rows at
creation, or Story 7 runs the backfill of §3.12 once more for municipalities that have none, just before the guard
goes live. Story 7 must check, not assume.

**Why a table and not more keys in `tenants.config`.** The ticket asks for this decision with its reason.

- **It can be constrained.** The PK forbids two answers for one feature, the FK forbids a row for a municipality
  that does not exist, and the CHECK forbids a malformed key. `config` is JSON that `tenantConfigSchema` validates
  only when the code reads it, and its own comment says it is hand-edited.
- **Each switch carries who and when** (`changedById`, `changedAt`), so the console can say "turned off by X on
  D" without reading the audit log.
- **Two operators can switch two features at once without losing a write.** Writing `config` is a read-modify-write
  of the whole JSON, so the slower writer erases the faster one's change. A row is an upsert of its own.
- **It can be queried.** A job or a report asks which municipalities have a feature on with a `WHERE`, not by
  loading and parsing every `config`.
- **What it costs:** one more read when a municipality is resolved. It belongs inside the cached `TenantProps`
  (§1.2), so it is paid on a cache miss only, and every write must evict that cache. That is D3-208's to design.

### 3.8 `tenant_subscription_plans` (model `TenantSubscriptionPlan`): written once [P10]

| Column | Type | Null | Default | Rule |
|---|---|---|---|---|
| `id` | `UUID` | no | Prisma `uuid()` | PK |
| `tenantId` | `UUID` | no | | FK `tenants(id)` ON DELETE RESTRICT |
| `effectiveFrom` | `DATE` | no | | The first day this version applies. The earliest version's `effectiveFrom` is the billing start date, so there is no separate `startDate` column |
| `paymentModel` | `SubscriptionPaymentModel` | no | | |
| `cycle` | `SubscriptionCycle` | yes | | |
| `currency` | `TEXT` | no | | CHECK `tenant_subscription_plans_currency_format`: `currency ~ '^[A-Z]{3}$'` (ISO 4217 shape; the allowed set is **USD and LBP**, decided under P10, held in shared-schemas) |
| `setupFee` | `NUMERIC(14,2)` | no | `0` | CHECK `tenant_subscription_plans_setup_fee_not_negative`: `>= 0` |
| `recurringAmount` | `NUMERIC(14,2)` | yes | | |
| `note` | `TEXT` | yes | | CHECK length `<= 500` |
| `createdAt` | `TIMESTAMPTZ(3)` | no | `now()` | |
| `createdById` | `UUID` | no | | FK `platform_operators(id)` ON DELETE RESTRICT |

- `tenant_subscription_plans_recurring_shape`: `("paymentModel" = 'SETUP_ONLY' AND cycle IS NULL AND "recurringAmount" IS NULL) OR ("paymentModel" <> 'SETUP_ONLY' AND cycle IS NOT NULL AND "recurringAmount" > 0)`.
- `tenant_subscription_plans_setup_shape`: `("paymentModel" = 'RECURRING_ONLY') = ("setupFee" = 0)`.
- Index `(tenantId, effectiveFrom, createdAt)`.
- **Written once:** row triggers refuse `UPDATE` and `DELETE`, and a statement trigger refuses `TRUNCATE` (§3.11).

**The version in force on day D** is the row with the greatest `effectiveFrom` that is on or before D; among rows
with that same `effectiveFrom`, the one created last. A mistyped version is therefore corrected by entering it
again, and the table still shows what was believed and when. This is a pure function in a `*.plan.ts` file
(Story 8), tested without a database. **There is no UNIQUE on `(tenantId, effectiveFrom)`, on purpose.**

### 3.9 `tenant_subscription_payments` (model `TenantSubscriptionPayment`): append-only [P11]

| Column | Type | Null | Default | Rule |
|---|---|---|---|---|
| `id` | `UUID` | no | Prisma `uuid()` | PK |
| `tenantId` | `UUID` | no | | FK `tenants(id)` ON DELETE RESTRICT |
| `kind` | `SubscriptionEntryKind` | no | | |
| `amount` | `NUMERIC(14,2)` | no | | CHECK `tenant_subscription_payments_amount_positive`: `> 0`. A reversal is positive too; `kind` gives the sign |
| `currency` | `TEXT` | no | | CHECK `^[A-Z]{3}$` |
| `receivedOn` | `DATE` | no | | The day the money arrived, not the day it was typed |
| `method` | `TEXT` | yes | | CHECK `tenant_subscription_payments_method_format`: `method IS NULL OR method ~ '^[A-Z][A-Z_]{1,31}$'`; the list (cash, transfer, …) is shared-schemas' [P11] |
| `reference` | `TEXT` | yes | | A bank or receipt reference. CHECK length `<= 120` |
| `note` | `TEXT` | yes | | CHECK length `<= 500`. The one free-text field: the screen warns not to type personal data into it [P14] |
| `reversesId` | `UUID` | yes | | FK `tenant_subscription_payments(id)` ON DELETE RESTRICT. UNIQUE `tenant_subscription_payments_reversesId_key`: a payment is reversed at most once |
| `clientRequestId` | `UUID` | yes | | Retry key. UNIQUE `(tenantId, clientRequestId)`, as the census retry keys (0117) |
| `createdAt` | `TIMESTAMPTZ(3)` | no | `now()` | |
| `createdById` | `UUID` | no | | FK `platform_operators(id)` ON DELETE RESTRICT |

- `tenant_subscription_payments_reversal_names_its_payment`: `(kind = 'REVERSAL') = ("reversesId" IS NOT NULL)`.
- `tenant_subscription_payments_payment_has_method`: `kind = 'REVERSAL' OR method IS NOT NULL`.
- `tenant_subscription_payments_reversal_has_reason`: `kind <> 'REVERSAL' OR btrim(coalesce(note, '')) <> ''`.
- Index `(tenantId, receivedOn)`.
- **Append-only** (§3.11), plus `guard_subscription_reversal()` (BEFORE INSERT): a reversal must name a `PAYMENT`
  of the same municipality, with the same amount and currency. A CHECK cannot see another row, so this is a
  trigger.

**The statement is derived, never stored** [P10, P12]: the periods due from the plan versions up to today, less
payments, plus reversals, give the balance per currency and the "paid through" date. A pure function in Story 8;
no job writes it and no column caches it.

### 3.10 `platform_audit_log` (model `PlatformAuditEntry`): append-only [P14]

The shape of `audit_log_entries` in the tenant schema, with the municipality as a column, because one console action
can concern any of them.

| Column | Type | Null | Default | Rule |
|---|---|---|---|---|
| `id` | `UUID` | no | Prisma `uuid()` | PK |
| `operatorId` | `UUID` | yes | | FK `platform_operators(id)` ON DELETE RESTRICT. NULL for a failed sign-in naming no known operator, and for a job |
| `action` | `TEXT` | no | | CHECK `platform_audit_log_action_format`: `action ~ '^[a-z][a-z0-9_.]{2,63}$'` (for example `tenant.deactivate`) |
| `tenantId` | `UUID` | yes | | FK `tenants(id)` ON DELETE RESTRICT. NULL for an action on no municipality (a sign-in) |
| `entityType` | `TEXT` | no | | |
| `entityId` | `TEXT` | yes | | |
| `before` | `JSONB` | yes | | Registry fields only, never anything from a tenant schema, never a hash or secret |
| `after` | `JSONB` | yes | | The same |
| `ipAddress` | `TEXT` | yes | | |
| `userAgent` | `TEXT` | yes | | |
| `createdAt` | `TIMESTAMPTZ(3)` | no | `now()` | |

Indexes: `createdAt`, `(tenantId, createdAt)`, `operatorId`. Kept without expiry [P14]. A failed sign-in stores
**nothing the person typed**: a mistyped password pasted into the email field must not land in a log
(non-negotiable 7).

### 3.11 Triggers

Written the way `0073_treasury_ledger` and `0103_append_only_no_truncate` write them, and created inside guarded
`DO` blocks:

- `reject_registry_mutation()`: raises `'% is append-only (attempted %)'` with `TG_TABLE_NAME`, `TG_OP`. Row
  triggers `BEFORE UPDATE` and `BEFORE DELETE` on `tenant_subscription_plans`, `tenant_subscription_payments` and
  `platform_audit_log`.
- `reject_registry_truncate()`: a `BEFORE TRUNCATE … FOR EACH STATEMENT` trigger on the same three tables. A row
  trigger does not stop `TRUNCATE` (0103's reason).
- `guard_subscription_reversal()`: `BEFORE INSERT` on `tenant_subscription_payments` (§3.9). Its message is fixed
  text, so the application can map it as `closedTreasuryDay` maps 0082's.

The scanner (`scripts/db/destructive-sql.mjs`) does not block a `BEFORE TRUNCATE` event or a `TG_OP` comparison
(since 0103), and these functions hold neither `DELETE FROM` nor a dynamic `TRUNCATE`.
`scripts/db/truncate-guards.mjs` (the local reset tools) lists tenant tables only. Nothing resets the registry, so
it needs no entry.

### 3.12 Backfill

In the same migration, idempotent, and over the registry only (a few rows; no citizen row is read or written):

1. **Provisioning status:** `UPDATE tenants SET "provisioningStatus" = 'READY' WHERE "provisionedAt" IS NOT NULL AND "provisioningStatus" = 'PENDING'`.
   A row never provisioned stays `PENDING`, which is the truth.
2. **Features:** every existing municipality (active or not, provisioned or not) gets every catalogue key,
   **enabled**, so nothing anybody uses disappears on the day this ships:
   `INSERT INTO tenant_features ("tenantId", "featureKey", enabled, "changedAt") SELECT t.id, k.key, true, now() FROM tenants t CROSS JOIN (VALUES …) AS k(key) ON CONFLICT DO NOTHING`.
   The `VALUES` list is P6's decided keys, written out in the file, not read from code.
   **The key strings are decided (§10.1)**, and this list is the one written there.
3. **No plan, payment or operator rows.** Existing agreements are typed in through the console once it exists
   [P10]; the first operator is made by the CLI [P1].

### 3.13 Why every change is additive

- **Only new tables, new columns and new types.** No `DROP`, `RENAME` or `ALTER COLUMN … TYPE`. The scanner blocks
  nothing. It warns on the backfill's `UPDATE` and on each `CREATE INDEX` without `CONCURRENTLY`; each is
  justified in the file's header by the size of the registry: a handful of rows, and a lock of milliseconds.
- **Every new `tenants` column is nullable or has a constant default.** `provisioningStatus` is `NOT NULL DEFAULT
  'PENDING'`; Postgres adds a constant default without rewriting the table (11 and later; the docs test on 17).
- **The previous release still works against the new schema** (the migration checklist in
  [database.md](database.md#migration-pr-checklist)):
  - its registry client selects the columns it knows, so new columns are invisible to it;
  - its one registry writer, `provisionTenant`'s upsert, sets no new column, and every new column it leaves out
    has a default or allows NULL;
  - no new CHECK can be broken by it (the one that could, `READY` ⇔ `provisionedAt`, is held back, §3.6);
  - it never touches the new tables.
- **Rolling the code back** (`rollback-production.yml`) leaves this schema in place, which the old code ignores.
  There is nothing to contract later, except dropping columns this plan might one day replace, which would be its
  own release.

### 3.14 The migration, and how `deploy.mjs` is proven to apply it

**This is the first registry migration since `0001_init`.** Facts on `develop@0659e90f`:
- `deploy.mjs` applies pending registry migrations (`pnpm --filter @mechanization/backend prisma:deploy:registry`,
  which is `prisma migrate deploy` on `registry/schema.prisma`) **before** the tenant loop, in the same run, and scans
  their SQL with the same scanner.
- `migration-state.mjs` reads `public._prisma_migrations` and refuses to go on if a registry migration was started
  and never finished. Such a failed row blocks every later deploy until a person resolves it.
- `deploy-staging.yml` migrates staging on every push to `develop` that touches
  `apps/backend/src/infrastructure/prisma/**`. A push to `main` migrates production after the promotion check
  confirms staging already has the migration.
- `migration-state.test.mjs` already covers a second registry folder in two states: started and never finished
  (refused) and rolled back (counted as pending). It does not yet cover the clean cases: the second folder
  pending after `0001_init`, and both applied.

**The file:** `registry/migrations/0002_platform_admin/migration.sql`. The registry is numbered on its own, apart
from the tenant tree. `pnpm db:migrate` drafts it under a timestamped folder name, which is renamed before it is
applied anywhere (the name is frozen only from its first apply). The order inside: enum types, `platform_operators`,
`platform_refresh_tokens`, the `tenants` columns, then `tenant_features`, the plans, the payments and the audit log
(each after the tables it references), then CHECKs, then triggers, then the backfill.

**Proof, in this order, each step reported with what it printed:**

1. **`pnpm db:test`:** the two missing cases in `scripts/db/migration-state.test.mjs`, with `registry:
   ['0001_init', '0002_platform_admin']`:
   - `0001` applied: `registryPending` is `['0002_platform_admin']` and `registryOutOfOrder` is empty;
   - both applied: `isUpToDate` is true.
   The started-but-unfinished and rolled-back cases are already there.
2. **A throwaway Postgres 17** (the docs' container, never `municipality_db_local`): a new
   `registry-platform-admin.integration.spec.ts` that creates **its own database** for the run. The other suites
   share `public` of `TEST_DATABASE_URL` and run in parallel, and this one runs `prisma migrate deploy` on it. It:
   - applies `0001` alone, inserts three municipalities (active and provisioned, inactive, never provisioned), then
     applies `0002`, and counts what the backfill wrote: every row × every key, the statuses `READY`, `READY` and
     `PENDING`;
   - shows each CHECK refusing its bad row by name;
   - shows the triggers refusing `UPDATE`, `DELETE` and `TRUNCATE` on the three ledgers, and a reversal of another
     municipality's payment;
   - applies `0002` a second time over itself (idempotency);
   - runs `prisma migrate diff --from-migrations … --to-schema-datamodel …` and requires empty output.
   CI's backend job runs it, since CI sets `TEST_DATABASE_URL`.
3. **The hand-written parts survive the next draft:** step 2's empty `migrate diff` is the proof. If it is not
   empty, Prisma would undo the CHECKs or triggers in the next registry migration, and the approach changes before
   anything is applied.
4. **Local:** `pnpm db:status:local` lists `registry/0002_platform_admin` as pending with the scanner's warnings and
   no block. Then `pnpm db:deploy:local`. Then a recount: `public._prisma_migrations` has a finished row for it,
   `tenant_features` holds municipalities × keys, and `pnpm db:status:local` reports nothing pending.
5. **Staging:** a dry run of `deploy-staging.yml` (its `dry_run` input) on the branch first. The merge to
   `develop` then migrates staging, and the same counts are read there through the tunnel.
6. **Production:** only through the release PR to `main`. The promotion check refuses it unless staging has `0002`.

### 3.15 What this section leaves open

- Every **[P…]** above, until §33 is answered. P6's keys and P10's sets change the file directly.
- **Encrypting the operator's TOTP secret** at rest, and the claim timeout of a stuck `PROVISIONING`: D3-208.
- **Whether `prisma migrate deploy` runs a registry file inside one transaction.** The docs do not say, and it is not
  assumed here. The file is idempotent either way (§3.2), so a re-run after `prisma migrate resolve --rolled-back`
  is safe. Story 3 reads Prisma 5's behaviour in `node_modules` and records it in database.md.

---

## 4. The platform auth realm [P1, P2, P14]

> **D3-208, 2026-12-04, drafted on §33's interim choices, since decided as assumed (§2.5).** Names are proposals for Story 5 (D3-194). Facts are
> read on `develop@0659e90f`, with the file named.

### 4.1 What the staff realm does today

- **One secret, one issuer, one audience for staff and citizens.** `JwtModule` is registered once with `JWT_SECRET`
  (`application.module.ts`). `identity/session-token.ts` pins HS256, issuer `mechanization-api` and audience
  `mechanization-session`, and runs a two-phase rollout: `SESSION_TOKEN_CLAIMS_REQUIRED` is `false`, so a token
  with **no** issuer and audience is still accepted.
- **Three global guards, in order:** `ThrottlerGuard`, `JwtAuthGuard`, `RolesGuard` (`presentation.module.ts`).
  Both auth guards return early on `@Public()`. `JwtAuthGuard` requires `claims.tenantSlug === request.tenant.slug`,
  a current `tokenVersion`, and a live refresh family (`sid`). `RolesGuard` fails closed: no `@Roles` and no
  `@SelfService` means 403 `ROUTE_ACCESS_UNDECLARED`.
- **The staff refresh cookie** (`presentation/http/staff-refresh-cookie.ts`) is `HttpOnly; Secure; SameSite=Strict`
  with **no `Path`**, so the browser sends it only under `/api/v1/t/<slug>/auth/staff`.
- **Throttles** (`presentation/http/throttlers.ts`): `default` per address, and `staffAccount` per municipality and
  email on routes marked `@CountPerStaffAccount()`. A new named throttler needs the same `skipIf`, or it counts on
  every route ([gotchas.md](gotchas.md)).
- **`TrustedOriginGuard`** refuses a request whose `Origin` is not in `CORS_ORIGINS`. It is put on three
  `AuthController` routes with `@UseGuards`.

### 4.2 The operator's token: why it can never be swapped with a staff or citizen token

| Layer | Staff and citizen | Operator (proposed) |
|---|---|---|
| Secret | `JWT_SECRET` | **`PLATFORM_JWT_SECRET`**, at least 32 characters; `envSchema` refuses it equal to `JWT_SECRET` |
| Algorithm | HS256 | HS256 |
| Issuer / audience | `mechanization-api` / `mechanization-session`, optional until phase 2 | `mechanization-platform` / `mechanization-platform-console`, **required from the first token**: there is no old session to keep |
| Claims | `sub`, `kind`, `role`, `tenantSlug`, `tokenVersion`, `sid` | `sub` (operator id), `typ: 'platform-operator'`, `tokenVersion`, `sid`; **no `tenantSlug`, no `kind`, no `role`** |
| Signed and read by | the module's `JwtService` | a `JwtService` built for the platform secret alone (the `PLATFORM_JWT` provider in `ApplicationModule`, §9.2), never the module's |
| Checked on each request | `tokenVersion` cached 30 s per process | the operator's row read from the registry **every request, uncached** (one operator, few requests), so a disabled operator or a bumped `tokenVersion` stops the next request on every process |

Each wrong pairing fails twice:
- **An operator token on a tenant route:** the signature fails under `JWT_SECRET` (401 `SESSION_INVALID`). If the
  secrets were ever the same, the audience would still be wrong, and the missing `tenantSlug` throws
  `TenantMismatchError`.
- **A staff or citizen token on a platform route:** the signature fails under `PLATFORM_JWT_SECRET`. Behind that,
  the issuer, the audience and `typ` are each required.

### 4.3 Guard order and the middleware

Platform routes live under `/api/v1/platform/…`. `TenantMiddleware` is bound to `t/:tenantSlug/*` only, so it never
runs for them, and `request.tenant` is undefined there. The global guards become, in this order:

1. **`FeatureGuard`** (§5): tenant routes only; a platform route has no `request.tenant` and is passed.
2. **`ThrottlerGuard`**: unchanged.
3. **`JwtAuthGuard`**: returns early for `@Public()` (as today) and for a route marked **`@PlatformRoute()`**, but
   only when `request.tenant` is undefined. A platform marker on a tenant route is therefore still authenticated as
   staff, which fails closed.
4. **`PlatformAuthGuard`** (new): passes every route not marked `@PlatformRoute()`. On a marked route, it passes
   `@Public()` (the login) and otherwise verifies the operator token. It refuses outright if `request.tenant` is set.
5. **`RolesGuard`**: passes a `@PlatformRoute()` route. The operator realm has no staff roles, and P1 has one
   operator, so there is nothing to check.

**What makes a hole here impossible rather than unlikely:** new rules in `route-inventory.spec.ts`, over every
controller `discoverRoutes()` finds. Platform controllers live in `presentation/controllers/` like every other,
because the discovery reads that folder alone.
- A controller whose path starts with `platform/` carries `@PlatformRoute()` on the class, and no other controller
  carries it anywhere.
- A platform route carries no `@Roles`, `@SelfService`, `@Feature` or `@CoreFeature`.
- Every `@Public()` platform route carries `@Throttle` (already the rule for every public route, SEC-07).
- A new `cross-realm-routes.spec.ts`, built like `cross-tenant-routes.spec.ts` over HTTP:
  - a staff token, a citizen token and no token get 401 on every non-public platform route;
  - an operator token gets 401 on every non-public tenant route.

### 4.4 Sign-in, second factor, sessions [P1]

- **Sign-in is one step:** email, password and the current TOTP code together (`POST platform/auth/login`). The
  refusal is the same for every wrong part, so it never says which part was wrong. bcrypt is through
  `PASSWORD_HASHER`; the code check reuses `TOTP_SERVICE` with the staff replay guard (`lastTotpStep`) and lockout
  (`totpFailedAttempts`, `totpLockedUntil`).
- **Enrolment is by the CLI only (recommended).** `platform:create-operator` asks for the password without echo,
  makes the TOTP secret, prints the `otpauth://` address once, and writes the row only after a correct code. Re-enrolment is
  the same CLI. So the web has no enrolment route and an operator never exists without a confirmed factor. If this
  is chosen, §3.4's `totpPendingSecret` is not needed and comes out before the migration is written.
- **The TOTP secret is encrypted at rest (recommended).** AES-256-GCM under `PLATFORM_TOTP_KEY` (32 bytes, validated
  config, kept in the server's env beside `JWT_SECRET`), stored as `v1:<iv>:<tag>:<ciphertext>`. The `v1` leaves room
  for a key change. **The threat it answers:** a registry dump or the production backup (`backup.mjs` dumps
  `public`). With the factor encrypted, such a copy plus a cracked bcrypt hash still does not sign in. It does not
  help against someone on the box, who holds the key too. Staff keep theirs in plaintext. That is outside this epic,
  and security.md already records it.
- **Sessions are short, and there is no «تذكّرني».** The access token lives 10 minutes (`PLATFORM_JWT_TTL`). The
  refresh family follows the staff rotation (`platform_refresh_tokens`, §3.5), with an idle limit of 15 minutes and a
  cap of 8 hours (`PLATFORM_SESSION_IDLE_TTL`, `PLATFORM_SESSION_TTL`). All are `envSchema` defaults, read with
  `getOrThrow`.
- **The refresh cookie** is `platform_refresh` with the staff cookie's attributes and no `Path`, so the browser sends
  it only under `/api/v1/platform/auth`. The two cookies never reach each other's routes.
  `TrustedOriginGuard` goes on login, refresh and logout.
- **Throttle:** login, refresh and logout carry `@Throttle` per address (`APP_CONFIG.throttle.platformLogin`, proposed
  5 a minute). No new named throttler: with one operator, the per-address count and the TOTP lockout cover it, and a
  named one would have to skip every other route (§4.1).
- **Audit** [P14]: sign-in, failure, lockout, refresh-family revocation and every console write each get a
  `platform_audit_log` row (§3.10). A failure stores nothing the person typed.
- **The console's own session in the browser:** the access token is held in memory, never in `localStorage`. It is
  a store of its own, not `use-staff-session`, so a staff session and an operator session in two tabs of the
  same browser never read each other's.

### 4.5 Threat model of the new realm

**What it protects:** the power to switch off a municipality or any of its features, to start DDL on the database
(provisioning), and the subscription ledger; and the operator's credentials, which reach every municipality.
**Who it is protected against:**
- an outside attacker on the login;
- a municipality's staff member, or a stolen staff or citizen token, trying to reach the console;
- script injected into the portal origin;
- someone holding a registry dump or a backup;
- a mistake by the operator.

**What answers each:**
- **The login:** a per-address throttle, a TOTP lockout, the same refusal for every wrong part, and an audit row
  per failure.
- **Staff or citizen tokens:** a separate secret, audience and guard, held by the route-inventory rules and the
  cross-realm spec (§4.2, §4.3). No staff role, however high, leads to the console.
- **Injected script:** a short-lived in-memory token and an `HttpOnly`, `SameSite=Strict`, path-scoped refresh
  cookie. **The residual risk is P2's to weigh:** on a path of the portal (P2 option a), the console shares an origin
  with the citizen portal, so script injected anywhere on that origin runs beside the console. A subdomain (P2
  option b) separates them, at the cost of Vercel and DNS work. That is a security argument for option b, which
  §33 did not list.
- **A dump or backup:** encrypted TOTP and bcrypt hashes. `claude_ro` cannot read `public` (§3.4).
- **Mistakes:** nothing is ever deleted, deactivation and disabling show a preview and need a typed confirmation
  (P8), every write is audited, and every change can be undone (re-enable, reactivate, reversal).

**What the operator never gets:** a read of a municipality's rows. The console reads the registry. The only
tenant-schema reads are P8's disable preview (counts of open work, in a read-only snapshot through
`TenantRunner.runAsTenant`, never a row returned) and provisioning's DDL (§7).

---

## 5. Feature gating: API, jobs, UI [P6, P8, P9]

### 5.1 What a disabled feature must look like

P9's recommendation is that the API answers **exactly as for a route that does not exist**. That is concrete
here. For an unmatched route, Nest throws ``new NotFoundException(`Cannot ${method} ${url}`)``, with `url` as
`request.originalUrl` (`@nestjs/core` 10.4.22, `router/routes-resolver.js`, `registerNotFoundHandler`; the express
adapter's `getRequestUrl`). `DomainExceptionFilter` turns it into 404 `{ code: 'HTTP_ERROR', kind: 'HTTP_ERROR',
message: 'Cannot GET /api/v1/t/…', correlationId }`. **And no guard runs for an unmatched route**, so even a request
without a token gets that 404, while an unknown municipality still gets `TENANT_NOT_FOUND` from the middleware,
which runs by path. Three consequences:

1. **`FeatureGuard` runs first, before the throttle and the auth guards.** If it ran after `JwtAuthGuard`, a request
   with no token would get 401 on a disabled route and 404 on a missing one, and that difference reveals the
   feature.
2. **It throws the same exception, built the same way:** ``new NotFoundException(`Cannot ${req.method} ${req.originalUrl}`)``, not a `DomainError`, so the filter gives the identical body.
3. **It runs before the body is parsed into anything.** Pipes and validation come after guards, so no 400 can
   leak either.

A spec holds it: for every route of a disabled feature, the status and body equal those of an unknown route with
the same method and URL shape (minus the correlation id), with no token, with a staff token, and with a citizen
token.

### 5.2 Declaring a route's feature

- **`@Feature(FEATURE.X)`** (one key, or several when a route needs all of them) and **`@CoreFeature()`**, on the class or
  the handler; the handler's replaces the class's, as `@Roles` does. The keys are the catalogue in shared-schemas
  [P6].
- **`FeatureGuard`:** a route not under `/t/` (`request.tenant` undefined) is passed. Otherwise the route's keys must
  all be in `request.tenant.features`, and a tenant route with no declaration is **refused as disabled**: it fails
  closed, as `RolesGuard` does (SEC-10). `TenantMiddleware` puts the enabled set on `req.tenant` from the cached
  `TenantProps` (§6), so the guard reads no database.
- **The enabled set is closed under `requires`** [P6]. A write that enables a feature also checks that what it requires is
  on, and disabling one checks that nothing on still requires it. This is a pure `featureSetProblems(set)` in
  shared-schemas, run by the console and by the service. So the guard checks only the route's own keys.
- **The rule in `route-inventory.spec.ts`:** every route under `t/:tenantSlug` declares exactly one of
  `@Feature(...)` and `@CoreFeature()`; every key it names is in the catalogue; no route outside `/t/` declares
  either. The test must fail for the right reason ([code-quality.md](code-quality.md#rules), rule 12): it is shown
  failing on a copy of a controller with its decorator removed.
- **Public and self-service routes are gated like any other.** The citizen portal's routes under `fees` and
  `requests` disappear with their feature. **Open for P8:** the Whish callback (`POST fees/whish/callback`, public)
  of a municipality whose fees were switched off while a payment was on its way. Today online payment is paused
  ([§21](open-decisions.md#21-online-payment-citizen-sign-in-and-notifications-decided-2026-10-13)), so this waits
  until it reopens, but the answer must be written down before it does.

### 5.3 Jobs

- **`Tenant.hasFeature(key)`**, read from the same props. `listActive()` gains the enabled set in the same query.
- **`RecurringBillingJob`** checks the fees feature inside its per-municipality callback and records the period
  as skipped, with the reason, the way it already records a period before the old-debts cutoff, so the books say
  why nothing was raised. **Open for P8:** whether periods missed while fees were off are billed when fees come
  back. Today a period the biller never covered is not retried (the job's own comment).
- **`OtpCleanupJob` and `StaffRefreshTokenCleanupJob`** serve core features and are not gated.
- **A new job cannot forget:** a `JOB_FEATURES` map lists every class in `application/background-jobs` that holds a
  `@Cron`, each with its feature or `core`. A spec fails on a class missing from it.

### 5.4 Reads that cross features, and work that must never stop

From the imports between the feature folders (§1.7, §33 P6) and the services that hold them:

| Reader | What it reads from another feature | When that feature is off |
|---|---|---|
| `CitizenProfileService.getCitizenProfile` (the citizen file, and «ملفّي» through `CitizenController.mySummary`) | bills (`billsOwedBy`), old debts (`arrearsView`), write-offs | the section is **left out of the answer** (the field absent, not `null` with a reason) |
| `CitizensService.list` (the register) | what each person owes (`billsOwedBy`, the SQL `owes`) | the figures are not computed and not sent |
| `ReportingService` (the dashboard) | fee totals, census counts; the `manager` section's units (`buildings`), collection (`fees`) and requests (`requests`) (DR-09), its damage, survey and visits (`buildings`), its non-resident files (core, DR-12), its old debts (`arrears`) and its treasury (`treasury`) (DR-13) | the widget's section is left out; `manager` for any role outside `DASHBOARD_STATS_ROLES` |
| `DataQualityService` | findings about billing (`OWNER_BILLING_BLOCKED`, `FEE_EXEMPTION_ENDED`, …) | findings of a disabled feature are not listed |

- **Mask after the cache, never bake into it.** The profile and the dashboard are cached per municipality
  (`dashboardCacheKey`). Each removes a disabled feature's sections from the answer **after** reading the cache, so a
  switch needs no eviction of those caches and cannot leave a stale copy on another process (§6).
- **Integrity work is never gated.** «دمج ملفين» moving bills and old-debt lines (`citizen-merge.service.ts`),
  ownership and tenancy writing occupancy and cases (`ownership.service.ts`, `tenancy.service.ts`), and the census
  sync all run whatever is switched off. Hiding a feature must never leave its data inconsistent, because
  re-enabling it shows that data "exactly as it was" [P8].
- **The listeners** (`@OnAppEvent`) follow the same rule: audit and integrity listeners always run. A listener that
  only refreshes a disabled feature's view may skip.

### 5.5 The UI

- **How the frontend learns the set** (the route and its shape are D3-209's to fix):
  - **Staff shell:** an authenticated read every staff session already makes carries `features`.
    `GET tenant/admin-config` is the candidate: it has no frontend caller today (§1.2), and its roles widen from
    `WORKING_STAFF_ROLES` to every staff role.
  - **Citizen portal:** the public `GET tenant/config` carries **only the keys that change what the portal shows**,
    not the whole set. That answer is unauthenticated, and the full list would tell anyone what a municipality
    has switched off.
- **`nav.ts`:** a `NavItem` gains `feature`, required (a key or `'core'`), like `roles`. `visibleGroups` and
  `paletteOnlyItems` filter on the enabled set, and `canAccessPath` refuses a path whose row is off, so the page
  answers with the admin 404 rather than a redirect. A frontend test fails on a row or off-sidebar page without
  `feature`. The path-prefix switches that exist (`newsEnabled`, `complaintsEnabled`, and since MECH Sprint 6
  `homeContentEnabled`, from Day3ati, §1.6) stay
  and are combined with the platform's (AND): News shows only if the platform enables it **and** Day3ati has it.
- **Pages, tabs and links inside other pages** (the citizen file's fees tab, the building's fees) read the same
  set. Story 12 lists each one; the API leaves the data out anyway (§5.4), so a missed tab renders empty, never
  another feature's data.
- **The UI may lag; the API may not.** `lib/tenant-config.server.ts` fetches with `next: { revalidate: 300 }`, so a
  portal page can show a link for up to five minutes after a switch. Following it reaches the API's 404. Shortening
  that, or revalidating by tag, is Story 12's choice.

---

## 6. Cache invalidation: how a switch reaches every process [P5, P9]

### 6.1 Why a Redis eviction alone is not enough

The ticket asks for a proof that "a TTL-bound Redis evict is enough". **Read against the code, it is not:**

- **`RedisCacheService` has a per-process layer** (`infrastructure/cache/redis-cache.service.ts`, "L1: in-memory Map
  cache … always active"). **`set()` writes it with the full TTL**: `TenantService.fetchAndCache` caches for
  `TENANT_CACHE_TTL_SECONDS`, 300 by default (`env.schema.ts`), so the process that fetched a municipality keeps its
  own copy for five minutes. A `get()` served from Redis refills that layer for at most 30 s (`L1_REFILL_MAX_MS`).
- **`invalidatePrefix()` clears the calling process's layer and Redis, not any other process's layer.**
  `SessionRevocationService` says so in its own comment: "the L1 tier is not invalidated across replicas … the
  pub/sub work tracked as F-14".
- **Without `REDIS_URL`, there is no path between processes at all.** Each one keeps its own copy for 300 s.
- **Whether production sets `REDIS_URL`, and how many pm2 processes run, are both unverified**
  ([security.md](security.md), the throttle gap row and the list of things outside the repo). The pm2 ecosystem file
  lives on the box.
- **`lastKnownGood`** is a per-process `Map` with no expiry, written only when a process reads the registry itself.

So after an eviction, another process can serve the old state for **up to 300 s** if it fetched the row itself, or
30 s if it read Redis. Without Redis it is 300 s everywhere. P5's "at once" does not hold.

### 6.2 The design

1. **A tenant entry lives at most 5 s in a process's own layer**, whatever its Redis TTL. `RedisCacheService.set`
   gains an option, `localMaxSeconds`, and the tenant read passes `APP_CONFIG.cache.tenantLocalMaxSeconds` (proposed 5).
   Redis keeps the 300 s. With Redis up, every process re-reads Redis within 5 s of an eviction. Without Redis,
   every process re-reads the registry within 5 s. The cost of the second case is one registry read per
   municipality per process every 5 s: with, say, four processes and twenty municipalities, sixteen small reads a
   second, which is nothing beside one page load.
2. **Every console write that changes what `resolve` returns** (deactivate, reactivate, features, tier, an edited
   name or branding) **deletes `tenant:resolve:<slug>`** after its commit. That is an exact-key `delete` on
   `RedisCacheService`, which has only `invalidatePrefix` today, and a prefix `abc` would also clear `abc-def`.
3. **`lastKnownGood` is refreshed on every successful resolution**, from Redis as well as from the registry. Each
   process's copy is then as fresh as its last request for that municipality. It still never expires, so today's
   protection against a registry blip (the incident its comment describes) is unchanged.
4. **"At once" is therefore defined as within 5 seconds on every process**, with or without Redis. This is the
   number to put to P5. If it must be zero, the answer is F-14's pub/sub (each process drops a key when told),
   which needs Redis and is not required for a 5-second bound.

**The residual case, stated so it is accepted on purpose:** a process with **no request** for a municipality since
it was deactivated, while the registry is **down** and the Redis entry has expired, serves its remembered copy from
before the deactivation. That takes three coincidences. What it reveals is the municipality's own portal to its own
staff and citizens: nothing crosses municipalities.

### 6.3 What else caches the municipality

- **The dashboard and the citizen profile:** masked after the cache read (§5.4), so they need no eviction.
- **The frontend's public config:** 300 s (§5.5). The API is the gate.
- **`SessionRevocationService`** (30 s, per process): not touched by this plan. A deactivated municipality's staff
  are refused by `assertServable()` within the 5 s above, before their token is even read.
- **The operator's own checks** read the registry uncached (§4.2).

### 6.4 How it is proven

- **Unit:** two `TenantService` instances over two `RedisCacheService` instances that share one fake Redis client:
  - a write's eviction in A is seen by B within `tenantLocalMaxSeconds` (fake timers);
  - the same with no Redis, B reading a fake registry;
  - `lastKnownGood` is refreshed by a Redis read;
  - deleting `abc` leaves `abc-def`.
- **On staging, by hand, recorded in the PR:** with the pm2 cluster's real instance count, switch a feature off and
  request its route in a loop through nginx. Every answer is 404 within 5 s of the commit. Then the reverse.

---

## 7. Carried over from §3: the provisioning job's claim [P3]

- **Who runs it:** the process that owns the schedule (`isSchedulerEnabled()`) runs a `ProvisioningJob` every
  minute. The console's create, and its retry, only set `provisioningStatus = 'PENDING'` and answer at once (202).
  No request runs DDL, and a pm2 restart loses nothing.
- **The claim** is one conditional update:
  `UPDATE tenants SET "provisioningStatus" = 'PROVISIONING', "provisioningAttemptedAt" = now() WHERE id = $1 AND ("provisioningStatus" = 'PENDING' OR ("provisioningStatus" = 'PROVISIONING' AND "provisioningAttemptedAt" < now() - $timeout)) RETURNING id`.
  `FAILED` is not picked up by itself: the operator's retry sets it back to `PENDING`.
- **The timeout** is `APP_CONFIG.platform.provisioningClaimTimeoutMinutes`, proposed 30. **To be measured before it is
  set:** a full provision of a new schema on staging (every tenant migration, each statement bounded by
  `MIGRATION_STATEMENT_TIMEOUT`, 300 s by default, `migrate-all-tenants.ts`). The timeout is set to at least three times the measured run.
- **A misjudged timeout cannot run two provisions at once:** the run also holds
  `pg_try_advisory_lock(hashtext('platform:provision:' || slug))` on its own connection for its whole length. A
  second claimant that cannot take it gives the row back untouched. `provisionTenant` is idempotent anyway, so the
  lock prevents wasted work and interleaved logs, not damage.
- **Still unverified (P3):** whether the API's database role may `CREATE SCHEMA` in staging and production. If it may
  not, the job runs with a role that can, from validated config, and the plan names it before Story 6.

---

## 8. API contract [P1–P14]

> **D3-209, 2026-12-04, drafted on §33's interim choices, since decided as assumed (§2.5).** Every name below is a proposal for Stories 4 to 12.
> Where the code already has a name (a code, a guard, a helper), it is reused and marked *existing*.

### 8.1 Rules every platform route follows

- **The prefix** is `/api/v1/platform/…`. Every controller is `@Controller('platform/<area>')` with `@PlatformRoute()`
  on the class, in `presentation/controllers/` (§4.3). No route takes a tenant slug: a municipality is addressed by its
  registry `id`, through `new UuidPipe()` (*existing*).
- **Authentication:** every route needs the operator token (`PlatformAuthGuard`) except login, refresh and logout,
  which are `@Public()` with `@Throttle` (*existing* SEC-07 rule) and `TrustedOriginGuard` (*existing*).
- **Bodies** go through `@Body(new ZodValidationPipe(<schema>))` with a schema from shared-schemas; query values
  through `queryLimit` / `queryOffset` / `optionalOneOf` (*existing*, `query-params.ts`). Lists answer
  `{ items, total }`, with the default and maximum in `APP_CONFIG.pagination.platform*` (PAG-07).
- **Concurrent edits:** every write to a municipality carries `expectedUpdatedAt`, the `tenants.updatedAt` the screen
  loaded. Every write touches that row, features included, in the same transaction. A mismatch is
  `PLATFORM_TENANT_CHANGED_SINCE_LOADED`, so two operators never overwrite each other unseen.
- **Retries:** a write that creates a row carries `clientRequestId`. A repeat is answered from the first row with
  `replayed: true`; the same key with another body is `PLATFORM_REQUEST_KEY_REUSED`. Creating a municipality needs no
  key: its slug is unique, so a repeat with the same body is answered from the existing row, and anything else is
  `TENANT_SLUG_TAKEN`.
- **Audit:** every write writes its `platform_audit_log` row in the same registry transaction (§9.3), the registry's
  equivalent of a Tier 1 row.
- **Errors** are `DomainError`s with a code from `ERROR_CODES`. The kind decides the status in `DomainExceptionFilter`
  (*existing*). No new `DomainError` subclass is needed: `NotFoundError`, `ConflictError`, `ValidationError`,
  `UnauthorizedError` and `ForbiddenError` cover every case below.

### 8.2 Sign-in (Story 5) — `PlatformAuthController`, `platform/auth`

| Route | Guard | Body | Answer | Refusals |
|---|---|---|---|---|
| `POST login` | `@Public`, `@Throttle(platformLogin)`, `TrustedOriginGuard` | `platformLoginSchema`: `email`, `password`, `totpCode` | `PlatformSession`: `accessToken`, `expiresAt`, `operator: PlatformOperatorSelf`; sets the `platform_refresh` cookie | `PLATFORM_LOGIN_INVALID` (any wrong part, or a disabled operator), `TOTP_LOCKED` *existing*, `ORIGIN_NOT_ALLOWED` *existing* |
| `POST refresh` | `@Public`, `@Throttle`, `TrustedOriginGuard`; the cookie | none | `PlatformSession`; rotates the cookie | `SESSION_INVALID` *existing* |
| `POST logout` | `@Public`, `@Throttle`, `TrustedOriginGuard`; the cookie | none | 204; revokes the family, clears the cookie | none (a missing cookie is already signed out) |
| `GET me` | operator token | none | `PlatformOperatorSelf`: `id`, `email`, `displayName` | `AUTHENTICATION_REQUIRED`, `SESSION_INVALID` *existing* |

No enrolment, password-change or operator-management route: those are the CLI's (§4.4) [P1].

### 8.3 Municipalities (Story 6) — `PlatformTenantsController`, `platform/tenants`

| Route | Body or query | Answer | Refusals |
|---|---|---|---|
| `GET` | `platformTenantListQuerySchema`: `search`, `status` (`ACTIVE`, `INACTIVE`, `PROVISIONING`, `FAILED`), `limit`, `offset` | `{ items: PlatformTenantListItem[], total }` | `INVALID_QUERY_VALUE` *existing* |
| `POST` | `createPlatformTenantSchema`: `slug`, `name`, `nameAr`, `referencePrefix?`, `tier?`, `features?` | 202, `PlatformTenantView` with `provisioning.status: 'PENDING'` | `TENANT_SLUG_LENGTH`, `TENANT_SLUG_CHARACTERS` *existing*, `TENANT_SLUG_RESERVED`, `TENANT_SLUG_TAKEN`, `PLATFORM_FEATURE_SET_INVALID` |
| `GET :tenantId` | none | `PlatformTenantView` | `PLATFORM_TENANT_NOT_FOUND` |
| `PATCH :tenantId` | `updatePlatformTenantSchema`: `expectedUpdatedAt` and any of `name`, `nameAr`, `branding`, `supportPhone`, `referencePrefix` [P4] | `PlatformTenantView` | `PLATFORM_TENANT_NOT_FOUND`, `PLATFORM_TENANT_CHANGED_SINCE_LOADED`, `TENANT_REFERENCE_PREFIX_FROZEN` |
| `POST :tenantId/deactivate` | `deactivatePlatformTenantSchema`: `expectedUpdatedAt`, `reason`, `confirmSlug` [P5] | `PlatformTenantView` | `…_NOT_FOUND`, `…_CHANGED_SINCE_LOADED`, `TENANT_ALREADY_INACTIVE`, `PLATFORM_CONFIRMATION_MISMATCH` |
| `POST :tenantId/reactivate` | `reactivatePlatformTenantSchema`: `expectedUpdatedAt`, `confirmSlug` | `PlatformTenantView` | `…_NOT_FOUND`, `…_CHANGED_SINCE_LOADED`, `TENANT_ALREADY_ACTIVE`, `PLATFORM_CONFIRMATION_MISMATCH` |
| `POST :tenantId/provisioning/retry` | `expectedUpdatedAt` | 202, `PlatformTenantView` | `…_NOT_FOUND`, `…_CHANGED_SINCE_LOADED`, `PLATFORM_PROVISIONING_NOT_FAILED` |

- `PlatformTenantListItem`: `id`, `slug`, `name`, `nameAr`, `isActive`, `provisioningStatus`, `tier`, `updatedAt`.
  Once Story 8 ships it also carries `overdueDays` (null when nothing is due).
- `PlatformTenantView`: the item's fields plus:
  - `referencePrefix`, `referencePrefixFrozen`, `branding`, `supportPhone`;
  - `deactivation: { at, by, reason } | null`;
  - `provisioning: { status, error, attemptedAt, provisionedAt }`;
  - `features: PlatformFeatureSwitchView[]`.

  It **never** carries `adminPathSegment` or `schemaName`. The operator does not need them, and `adminPathSegment`
  is kept off every answer that does not need it (`TenantService.getPublicConfig`'s comment).
- `referencePrefixFrozen` is true once the municipality has issued any رقم مرجعي. That is a count read in its own
  schema through `TenantRunner.runAsTenant`, a number and never a row (§4.5).
- The first `SUPER_ADMIN` of a new municipality stays `create-staff.ts` in v1 [P3].

### 8.4 Features (Story 7) — `PlatformFeaturesController`, `platform/tenants/:tenantId/features`

| Route | Body | Answer | Refusals |
|---|---|---|---|
| `GET` | none | `PlatformFeaturesView`: `tier`, `updatedAt`, `features: PlatformFeatureSwitchView[]` (`key`, `enabled`, `changedAt`, `changedBy`) for every key in the catalogue, a missing row shown as off | `PLATFORM_TENANT_NOT_FOUND` |
| `POST preview` | `featureChangeSchema`: `tier` **or** `enable[]` / `disable[]` | `FeatureChangePreview`: `resulting` (the set after), `problems` (`featureSetProblems`), `openWork: [{ feature, kind, count }]` [P8]; writes nothing | `…_NOT_FOUND`, validation |
| `PUT` | `applyFeatureChangeSchema`: the same, plus `expectedUpdatedAt` and `confirmedOpenWork` | `PlatformFeaturesView` | `…_NOT_FOUND`, `…_CHANGED_SINCE_LOADED`, `PLATFORM_FEATURE_SET_INVALID` (`details.problems`), `PLATFORM_FEATURE_OPEN_WORK_UNCONFIRMED` (`details.openWork`) |

- A tier writes its preset and sets `tenants.tier`. A change by hand sets `tier` to NULL, shown as «مخصّص» [P7].
- **`confirmedOpenWork`** carries the counts the operator was shown. If the open work has changed since, the write
  is refused, as the treasury's close refuses a recount. **If P8 decides that open work blocks**, the same code
  refuses whatever is confirmed, and the body field goes.
- After the commit the service deletes `tenant:resolve:<slug>` (§6.2).

**Tenant-side changes, same story:**

| Route (*existing*) | Change |
|---|---|
| `GET t/:tenantSlug/tenant/admin-config` | gains `features: FeatureKey[]`; its roles widen from `WORKING_STAFF_ROLES` to `EVERY_STAFF_ROLE`, so «مشاهد فقط» learns which rows to hide |
| `GET t/:tenantSlug/tenant/config` (`@Public`) | gains `portalFeatures: FeatureKey[]`, only the keys in `PORTAL_FEATURE_KEYS` (§5.5) |

Both read the cached `TenantProps`, so they cost nothing new.

### 8.5 Subscriptions (Story 8) — `PlatformSubscriptionsController`, `platform/tenants/:tenantId/subscription`

| Route | Body or query | Answer | Refusals |
|---|---|---|---|
| `GET` | `asOf?` (a date, default today in Beirut) | `SubscriptionStatementView`: `plans` (every version, newest first), `entries` (the ledger), `balances: [{ currency, due, paid, balance }]`, `paidThrough`, `overdueDays` | `PLATFORM_TENANT_NOT_FOUND`, `INVALID_QUERY_VALUE` |
| `POST plans` | `createSubscriptionPlanSchema`: `effectiveFrom`, `paymentModel`, `cycle?`, `currency`, `setupFee`, `recurringAmount?`, `note?`, `clientRequestId` | 201, `SubscriptionPlanVersionView` | `…_NOT_FOUND`, `SUBSCRIPTION_CURRENCY_NOT_OFFERED`, `PLATFORM_REQUEST_KEY_REUSED`, validation (the shape rules of §3.8, also in the schema) |
| `POST payments` | `recordSubscriptionPaymentSchema`: `amount`, `currency`, `receivedOn`, `method`, `reference?`, `note?`, `clientRequestId` | 201, `SubscriptionLedgerEntryView` | `…_NOT_FOUND`, `SUBSCRIPTION_NO_PLAN_ON_DATE`, `SUBSCRIPTION_PAYMENT_CURRENCY_MISMATCH`, `SUBSCRIPTION_RECEIVED_IN_FUTURE`, `PLATFORM_REQUEST_KEY_REUSED` |
| `POST payments/:entryId/reverse` | `reverseSubscriptionPaymentSchema`: `reason`, `clientRequestId` | 201, the reversal's `SubscriptionLedgerEntryView` | `SUBSCRIPTION_ENTRY_NOT_FOUND`, `SUBSCRIPTION_ENTRY_NOT_A_PAYMENT`, `SUBSCRIPTION_PAYMENT_ALREADY_REVERSED`, `PLATFORM_REQUEST_KEY_REUSED` |

- **The statement is computed on every read** by `subscription-statement.plan.ts` (§9.2) and is never stored (§3.9).
- **The payment's currency must be the currency of the plan in force on `receivedOn`** [P10]. A plan that changes
  currency starts a second balance and does not convert the first.
- Nothing here is shown to the municipality [P13].

### 8.6 The log (Story 11) — `PlatformAuditController`, `platform/audit`

| Route | Query | Answer | Refusals |
|---|---|---|---|
| `GET` | `platformAuditQuerySchema`: `tenantId?`, `operatorId?`, `action?`, `from?`, `to?`, `limit`, `offset` | `{ items: PlatformAuditEntryView[], total }` | `INVALID_QUERY_VALUE` |

`PlatformAuditEntryView`: `id`, `createdAt`, `action`, `operator: { id, displayName } | null`, `tenant: { id, slug } | null`,
`entityType`, `entityId`, `before`, `after`. The IP address and user agent are stored but not shown in v1.

### 8.7 New error codes

Twenty, in a new **Platform console** group of `ERROR_CODES`, each with `errors.<CODE>` in both message files
(`api-errors.test.ts` fails otherwise):

| Code | Kind | `params` / `details` |
|---|---|---|
| `PLATFORM_LOGIN_INVALID` | Unauthorized | none, on purpose |
| `PLATFORM_TENANT_NOT_FOUND` | NotFound | |
| `PLATFORM_TENANT_CHANGED_SINCE_LOADED` | Conflict | `params.updatedAt` (the current one) |
| `PLATFORM_CONFIRMATION_MISMATCH` | Validation | |
| `PLATFORM_PROVISIONING_NOT_FAILED` | Conflict | `params.status` |
| `PLATFORM_FEATURE_SET_INVALID` | Validation | `details.problems: [{ feature, requires }]` |
| `PLATFORM_FEATURE_OPEN_WORK_UNCONFIRMED` | Conflict | `details.openWork` |
| `PLATFORM_REQUEST_KEY_REUSED` | Conflict | `params.entity` |
| `TENANT_SLUG_RESERVED` | Validation | |
| `TENANT_SLUG_TAKEN` | Conflict | |
| `TENANT_REFERENCE_PREFIX_FROZEN` | Conflict | |
| `TENANT_ALREADY_INACTIVE` | Conflict | |
| `TENANT_ALREADY_ACTIVE` | Conflict | |
| `SUBSCRIPTION_CURRENCY_NOT_OFFERED` | Validation | `params.currency` |
| `SUBSCRIPTION_NO_PLAN_ON_DATE` | Conflict | `params.date` |
| `SUBSCRIPTION_PAYMENT_CURRENCY_MISMATCH` | Validation | `params.expected`, `params.sent` |
| `SUBSCRIPTION_RECEIVED_IN_FUTURE` | Validation | |
| `SUBSCRIPTION_ENTRY_NOT_FOUND` | NotFound | |
| `SUBSCRIPTION_ENTRY_NOT_A_PAYMENT` | Conflict | |
| `SUBSCRIPTION_PAYMENT_ALREADY_REVERSED` | Conflict | `params.reversalId` |

`TENANT_SLUG_RESERVED` is thrown by `TenantSlug.parse` itself, so the CLI refuses a reserved slug too.
`PLATFORM_FEATURE_OPEN_WORK_UNCONFIRMED` covers both a missing confirmation and one the counts have moved past, so there
is no second code for the latter.

---

## 9. File plan, by layer

Following the code, not the ticket's wording, in two places:

- **No feature module.** The backend has four layer modules (`DomainModule`, `InfrastructureModule`,
  `ApplicationModule`, `PresentationModule`), and [apps/backend/CLAUDE.md](../apps/backend/CLAUDE.md) says "a fifth
  import means something escaped its layer". New services are registered in `ApplicationModule`, adapters in
  `InfrastructureModule`, controllers and guards in `PresentationModule`, each in `providers` and `exports`.
- **New ports, on purpose.** "A new feature does not add a port" is the rule for tenant data, which goes through
  `TenantContextService`. The registry has no such context, and application code MUST NOT import
  `RegistryPrismaService`, so registry access goes through `Symbol` ports bound in `InfrastructureModule`. That is how
  `TENANT_REPOSITORY` → `PrismaTenantRepository` already works.

Paths are under `apps/backend/src/` unless said otherwise.

### 9.1 Domain

| File | What |
|---|---|
| `domain/value-objects/tenant-schema-name.ts` (*edit*) | `RESERVED_TENANT_SLUGS` (the P2 path, and `api`, which `middleware.ts` already turns away as a first segment although `TenantSlug` accepts it; `_next` needs no entry, since an underscore never passes the slug pattern) and `isReservedTenantSlug` |
| `scripts/db/tenant-schema-name.mjs` (*edit*, repo root) | the same list; `tenant-schema-name.spec.ts` already fails if the two drift, and is extended to the list |
| `domain/value-objects/tenant-slug.vo.ts` (*edit*) | `parse` refuses a reserved slug (`TENANT_SLUG_RESERVED`) |
| `domain/entities/tenant.entity.ts` (*edit*) | `TenantProps` gains `tier`, `features`, the deactivation record and the provisioning state; `hasFeature(key)` |
| `domain/entities/platform-operator.entity.ts` | the operator: `canSignIn()` (not disabled, factor confirmed), never exposing the hash or secret |
| `domain/interfaces/platform-*.interface.ts` | the ports below |
| `domain/interfaces/base-repository.interface.ts` (*edit*) | the symbols: `PLATFORM_OPERATOR_REPOSITORY`, `PLATFORM_REFRESH_TOKEN_REPOSITORY`, `PLATFORM_TENANT_REPOSITORY`, `PLATFORM_SUBSCRIPTION_REPOSITORY`, `PLATFORM_AUDIT_REPOSITORY`, `TENANT_PROVISIONER`, `TOTP_SECRET_CIPHER` |
| `domain/interfaces/tenant-repository.interface.ts` (*edit*) | `findBySlug` and `listActive` return the features too (one query, §5.3) |

### 9.2 Application

| File | What |
|---|---|
| `application/features/platform/platform-session-token.ts` | the issuer, audience and claims of §4.2, `PLATFORM_JWT` (the provider token of a `JwtService` built for `PLATFORM_JWT_SECRET`, registered in `ApplicationModule`), sign and verify |
| `application/features/platform/platform-auth.service.ts` | login (password, TOTP through `TOTP_SERVICE` and `TOTP_SECRET_CIPHER`), refresh, logout, `me` |
| `application/features/platform/platform-refresh-token.service.ts` | the family rotation, modelled on `StaffRefreshTokenService` |
| `application/features/platform/platform-tenants.service.ts` | list, create, read, edit, deactivate, reactivate, retry |
| `application/features/platform/platform-tenant.plan.ts` (+ `.spec.ts`) | pure: which fields a write may change [P4], the confirmation, the status a retry may leave |
| `application/features/platform/tenant-provisioning.service.ts` | the one provisioning path, over `TENANT_PROVISIONER`; the job and the CLI both call it |
| `application/features/platform/platform-features.service.ts` | read, preview, apply; evicts the tenant cache after commit |
| `application/features/platform/feature-change.plan.ts` (+ `.spec.ts`) | pure: the resulting set of a tier or a change, through the shared `featureSetProblems` |
| `application/features/platform/open-work.ts` | P8's counts, per feature, read in the municipality's schema in a read-only snapshot (`TenantRunner.runAsTenant`, `readInTenantSnapshot`); numbers only |
| `application/features/platform/platform-subscriptions.service.ts` | the statement, plans, payments, reversals |
| `application/features/platform/subscription-statement.plan.ts` (+ `.spec.ts`) | pure: the version in force on a day (§3.8), the periods due, balances per currency, paid-through, days overdue |
| `application/features/platform/platform-audit.service.ts` | the log's reads |
| `application/background-jobs/provisioning.job.ts` | §7's claim and run |
| `application/background-jobs/platform-refresh-token-cleanup.job.ts` | drops expired operator families |
| `application/background-jobs/job-features.ts` (+ spec) | `JOB_FEATURES` (§5.3) |
| `application/features/tenant/tenant.service.ts` (*edit*) | features in the props, `evict(slug)`, `lastKnownGood` refreshed on every read, the 5 s local cap (§6.2), `getAdminConfig` / `getPublicConfig` gain the feature lists |
| `application/background-jobs/recurring-billing.job.ts` (*edit*) | skips a municipality without fees, recorded with the reason (§5.3) |
| `application/features/reporting/citizen-profile.service.ts`, `citizens/citizens.service.ts`, `reporting/reporting.service.ts`, `quality/data-quality.service.ts` (*edit*) | the masks of §5.4 |
| `application/common/app.config.ts` (*edit*) | `cache.tenantLocalMaxSeconds`, `throttle.platformLogin`, `platform.provisioningClaimTimeoutMinutes`, `pagination.platformTenants`, `pagination.platformAudit` |

### 9.3 Infrastructure

| File | What |
|---|---|
| `infrastructure/prisma/registry/schema.prisma` (*edit*), `registry/migrations/0002_platform_admin/migration.sql` | §3; Story 3, its own PR |
| `infrastructure/repositories/platform-operator.repository.ts` | `PLATFORM_OPERATOR_REPOSITORY` over `RegistryPrismaService` |
| `infrastructure/repositories/platform-refresh-token.repository.ts` | the rotation's compare-and-set writes |
| `infrastructure/repositories/platform-tenant.repository.ts` | every registry write to a municipality **and its audit row in one `$transaction`**, the `expectedUpdatedAt` check inside it, the provisioning claim (§7) |
| `infrastructure/repositories/platform-subscription.repository.ts` | plans and ledger, each write with its audit row; the retry-key lookups |
| `infrastructure/repositories/platform-audit.repository.ts` | the log's page and count |
| `infrastructure/provisioning/tenant-provisioner.ts` | `TENANT_PROVISIONER`: `provisionTenant`'s steps, moved out of the script, with the advisory lock of §7 |
| `infrastructure/security/totp-secret-cipher.ts` (+ spec) | `TOTP_SECRET_CIPHER`: AES-256-GCM, `v1:` format (§4.4) |
| `infrastructure/cache/redis-cache.service.ts` (*edit*) | `delete(key)`; `set(…, { localMaxSeconds })` (§6.2) |
| `infrastructure/repositories/tenant.repository.ts` (*edit*) | the features joined into `findBySlug` / `listActive` |
| `infrastructure/infrastructure.module.ts` (*edit*) | the bindings |

**Why each registry write and its audit row share one `$transaction` inside the repository:** there is no
`runInTenantTransaction` for the registry, and splitting them would let a write commit without its row, which P14
forbids.

### 9.4 Presentation

| File | What |
|---|---|
| `presentation/controllers/platform-auth.controller.ts`, `platform-tenants.controller.ts`, `platform-features.controller.ts`, `platform-subscriptions.controller.ts`, `platform-audit.controller.ts` | §8 |
| `presentation/decorators/platform-route.decorator.ts` | `@PlatformRoute()` |
| `presentation/decorators/feature.decorator.ts` | `@Feature(...)`, `@CoreFeature()` |
| `presentation/guards/feature.guard.ts`, `platform-auth.guard.ts` | §5.2, §4.3 |
| `presentation/guards/jwt-auth.guard.ts`, `roles.guard.ts` (*edit*) | pass a platform route (§4.3) |
| `presentation/http/platform-refresh-cookie.ts` | the `platform_refresh` cookie (§4.4) |
| `presentation/middleware/tenant.middleware.ts` (*edit*) | `req.tenant.features` |
| `types/express.d.ts` (*edit*) | `tenant.features`, `platformOperator` |
| `presentation/config/env.schema.ts` (*edit*) | `PLATFORM_JWT_SECRET` (≠ `JWT_SECRET`), `PLATFORM_TOTP_KEY`, `PLATFORM_JWT_TTL`, `PLATFORM_SESSION_IDLE_TTL`, `PLATFORM_SESSION_TTL` |
| `presentation/presentation.module.ts` (*edit*) | the controllers; `APP_GUARD` order `FeatureGuard`, `ThrottlerGuard`, `JwtAuthGuard`, `PlatformAuthGuard`, `RolesGuard` |
| all 33 tenant controllers (*edit*) | `@Feature` or `@CoreFeature` (§1.7) |
| `presentation/controllers/route-inventory.spec.ts` (*edit*), `cross-realm-routes.spec.ts`, `feature-gate-routes.spec.ts` | §4.3, §5.1, §5.2 |
| `src/scripts/create-platform-operator.ts`, package script `platform:create-operator` | the CLI of §4.4 |
| `src/scripts/provision-tenant.ts` (*edit*) | a thin CLI over `TenantProvisioningService` (P3) |

### 9.5 Frontend (`apps/frontend/`)

The console's tree sits **outside `app/[tenant]`**, beside it, at the path P2 decided: **`platform`**. A static
segment is matched before the dynamic `[tenant]`, and the reserved-slug list (§9.1) is what stops a municipality
taking it.

| Path | What |
|---|---|
| `app/platform/[locale]/layout.tsx` | the console's shell: `dir` and `lang` from the locale, next-intl's provider (`i18n/request.ts` reads the `[locale]` segment), the platform session provider |
| `app/platform/[locale]/login/page.tsx` | email, password, code |
| `app/platform/[locale]/(protected)/layout.tsx` | the session gate and the console's navigation |
| `…/(protected)/tenants/page.tsx` | the list |
| `…/(protected)/tenants/new/page.tsx` | create, then the provisioning status |
| `…/(protected)/tenants/[tenantId]/page.tsx` | the municipality: details, edit, deactivate, retry |
| `…/(protected)/tenants/[tenantId]/features/page.tsx` | the Features tab: tiers, switches, the disable preview |
| `…/(protected)/tenants/[tenantId]/subscription/page.tsx` | the Subscription tab: plans, payments, statement |
| `…/(protected)/audit/page.tsx` | the log |
| `lib/platform-api-client.ts` | calls `/platform/…`, never through the tenant-bound `apiFetch(tenant, …)` |
| `lib/platform-session.ts` (+ test) | the in-memory access token and the refresh; not `use-staff-session` (§4.4) |
| `components/platform/` | the console's own components, built from the kit's primitives and tokens (non-negotiable 9; grep each one before use) |
| `middleware.ts` (*edit*) | the console's path handled before the municipality logic; the reserved list read from shared-schemas |
| `messages/ar.json`, `messages/en.json` (*edit*) | a `platform.*` namespace, both complete [P14], and the 20 `errors.*` |
| `components/admin/nav.ts`, `admin-shell.tsx` (*edit*) | `NavItem.feature`, filtering on `admin-config`'s `features` (§5.5) |
| the citizen portal's pages and `lib/tenant-config.server.ts` (*edit*) | `portalFeatures` |

These paths sit in rows of root CLAUDE.md's "Keeping the docs true" table (the frontend shell, a UI primitive if
one is added, a package script). Each story updates the docs those rows name.

---

## 10. What shared-schemas exports for both apps

Four new files, each exported from `src/index.ts`, plus edits:

| File | Exports | Read by |
|---|---|---|
| `src/platform-features.ts` | `FEATURE_KEYS` (the P6 list), `featureKeySchema`, `FeatureKey`, `FEATURE_CATALOGUE` (`key`, `requires`, `core`), `TIER_KEYS`, `TIER_PRESETS` [P7], `PORTAL_FEATURE_KEYS`, `featureSetProblems`, `RESERVED_TENANT_SLUGS` (a third copy beside the domain and `.mjs` ones; a backend spec compares it with the domain list, as `domain-enum-drift.spec.ts` does for enums) | backend guards, services and plans; frontend nav, console, portal, `middleware.ts` |
| `src/platform-auth.schema.ts` | `platformLoginSchema`, `PlatformLoginInput`, `PlatformSession`, `PlatformOperatorSelf` | auth controller and service; `platform-api-client.ts`, login page |
| `src/platform-tenants.schema.ts` | `platformTenantListQuerySchema`, `createPlatformTenantSchema`, `updatePlatformTenantSchema`, `deactivatePlatformTenantSchema`, `reactivatePlatformTenantSchema`, `featureChangeSchema`, `applyFeatureChangeSchema`, their `…Input` types, and the views `PlatformTenantListItem`, `PlatformTenantView`, `PlatformFeatureSwitchView`, `PlatformFeaturesView`, `FeatureChangePreview` | controllers; console pages |
| `src/platform-subscriptions.schema.ts` | `createSubscriptionPlanSchema`, `recordSubscriptionPaymentSchema`, `reverseSubscriptionPaymentSchema`, `platformAuditQuerySchema`, their types, and `SubscriptionPlanVersionView`, `SubscriptionLedgerEntryView`, `SubscriptionStatementView`, `PlatformAuditEntryView` | controllers; Subscription tab, log page |
| `src/enums.ts` and `src/labels.ts` (*edit*) | `TENANT_PROVISIONING_STATUS`, `SUBSCRIPTION_PAYMENT_MODEL`, `SUBSCRIPTION_CYCLE`, `SUBSCRIPTION_ENTRY_KIND`, `SUBSCRIPTION_PAYMENT_METHOD` [P11], each with `arabicEnum` and both labels | the schemas above; every console screen that shows a value |
| `src/tenant.schema.ts` (*edit*) | `publicTenantConfigSchema` gains `portalFeatures`; the admin config's type gains `features` | `TenantService`; the portal and the staff shell |
| `src/error-codes.ts` (*edit*) | the 20 codes of §8.7 | backend throws; frontend `errors.*` |

- **Currencies are not a new list.** A plan's and a payment's `currency` takes `CURRENCY_CODES` (*existing*, in
  `fee.schema.ts`: `LBP`, `USD`, `EUR`), narrowed by a refine in the schema to the two P10 offers, **USD and LBP**; EUR, which the list also knows, is not offered.
- **The registry's enum values stay in step by hand.** As [packages/shared-schemas/CLAUDE.md](../packages/shared-schemas/CLAUDE.md)
  says of the tenant enums, nothing compares the shared lists with the Prisma ones. A spec in Story 4 compares the four
  enums of §3.3 with the generated registry client's, closing that gap for these four.

### 10.1 The feature catalogue: keys, `requires`, and where each applies

> **Decided 2026-12-04** (Abedallatif Srour, in Hashem Nasrallah's place, as for §33). P6 decided the working list
> (§2.5) and left the key strings and each `requires` open; they are fixed here because the migration's backfill
> writes them (§3.12) and every route and nav row is annotated with them (G1, K). **It changes P6's list in one
> place:** request forms is folded into `requests` (judgment 1), so there are ten keys. Read against
> `develop@0659e90f`.

**Format.** Lower case, words joined by `_`, as `tenant_features_key_format` allows (§3.7). Each key names the module the
way the backend folders do, never a screen or a vendor, so a renamed screen or a new partner leaves it valid.

| Key | Module (P6) | Label (`labels.ts`, ar / en) | `requires` | Why the edge |
|---|---|---|---|---|
| `buildings` | Census and buildings | «سجل المباني» / Building census | none | |
| `cadastre` | Cadastre map and zones | «الخريطة والقطاعات» / Map & zones | `buildings` | `ZonesService` reads `BuildingsService`, and the map draws building pins: a map with no census is parcels and nothing else |
| `cases` | Cases | «الحالات» / Cases | `buildings` | a case is opened on a unit or a building (`CASE_ALREADY_OPEN_ON_UNIT`, `buildingCode`); the census opens and closes them |
| `fees` | Fees | «الرسوم والجباية» / Fees & collection | `buildings` | every rate-based bill reads the census (`holdingsOf`, owner billing, habitability, exemptions) |
| `arrears` | Old debts | «متأخرات سنوات سابقة» / Old debts | `fees` | an old debt is a fee bill («ARR-», `raiseArrearsBills` in `fees/arrears-bill.ts`), paid at the fees counter |
| `treasury` | Treasury | «الخزينة» / Treasury | none | see below |
| `requests` | Municipal requests **and** request forms | «طلبات المعاملات» / Requests & certificates | `fees` | a request's fee is a bill (`raiseOneOffBill`), and a براءة ذمة reads the dues (`ParcelDuesService`) |
| `quality` | Data quality | «الجودة» / Quality | none | its findings about another feature are masked when that feature is off (§5.4) |
| `reporting` | Reporting and dashboard | «لوحة التحكم والتقارير» / Dashboard & reports | none | its widgets are masked the same way |
| `news_complaints` | News and complaints (Day3ati) | «الأخبار والشكاوى» / News & complaints | none | shown only when Day3ati also offers it (§5.5) |

**Ten keys, acyclic.** With the closure rule of §5.2, switching `buildings` off asks first for `cadastre`, `cases`,
`fees`, `arrears` and `requests` to be off; switching `fees` off asks for `arrears` and `requests`. The core folders
(citizens, registration, staff, identity, audit, documents, tenant settings) have no key: their routes carry
`@CoreFeature()`.

**The backfill's list (§3.12), exactly:**
`('buildings'), ('cadastre'), ('cases'), ('fees'), ('arrears'), ('treasury'), ('requests'), ('quality'), ('reporting'), ('news_complaints')`.

#### Three judgments, confirmed on 2026-12-04

1. **Request forms is not a key of its own.** Since F1 (2026-11-22) every request is filed on a form and the built-in
   types are gone ([apps/backend/CLAUDE.md](../apps/backend/CLAUDE.md)), so requests cannot run without forms, and forms exist only
   to file requests. Two keys would require each other, which §12.1 forbids (no cycle). So `requests` covers
   `CitizenRequestsController` and `RequestFormsController`, and the list has ten keys, not eleven.
2. **`treasury` requires nothing.** §33's table read `treasury → fees` from the imports. At runtime the only imports
   from `treasury/` into `fees/` are in specs and `fee-services.testing.ts`. The one real coupling runs through the
   settings: the urgent ceilings and the exchange rule are saved by `FeesService.updateSettings` on `PATCH fees/settings`,
   which the core «إعدادات البلدية» page calls (`components/admin/settings/profile-section.tsx`). That route
   therefore becomes core (the table below), and treasury needs no fees.
   The other way, a fee payment posts to the treasury ledger once it is live; that is integrity work and keeps
   running whatever is switched off (§5.4).
3. **`fees`, `cases` and `cadastre` require `buildings`.** Each reads the census at runtime. The alternative,
   masking each read when the census is off, is code in every one of them for a municipality with no census, which a census and
   register system is not built for. **If** one ever needs fees without a census (flat and individual charges only), the
   edge is removed then, by a change to the catalogue and a migration that touches no row.

#### Routes whose feature is not their controller's

Annotated on the handler, which replaces the class's (§5.2). Everything else takes its controller's key from §1.7,
with `CitizenLandlordLinksController` and `CorrectionsController` on `buildings` and `DashboardController` on
`reporting`.

| Controller | Handler | Feature | Why |
|---|---|---|---|
| `FeesController` | `GET settings`, `PATCH settings` | core | the municipality's settings row; the core settings page reads and writes it (judgment 2) |
| `BuildingsController` | `PUT units/:unitId/owner-billing` | `fees` | how co-owners are billed (`OwnerBillingService`) |
| `BuildingsController` | `PUT units/:unitId/fee-exemption` | `fees` | a unit taken off bills |
| `DashboardController` | `GET map`, `GET map/buildings`, `GET map/parcels` | `cadastre` | «الخريطة»'s layers; `nav.ts` says these routes serve the map, not the dashboard |
| `HeatmapController` | `GET dashboard/heatmap` (DR-17) | `reporting`, `buildings` and `cadastre`, all three | squares of census units on the cadastre; its arrears layer is refused while `fees` is off |
| `DashboardController` | `GET export.csv` | core | the citizen register's export (`REGISTER_EXPORT_ROLES`, `registrations.csv`), not a dashboard figure |
| `StaffController` | `POST inspectors/:id/payouts` | `treasury` | a commission paid from a wallet |
| `StaffController` | `GET day3ati-roles`, `POST :id/day3ati-sync` | `news_complaints` | a staff account's Day3ati role exists only for News and complaints |

**Left to PR G2, named so it is not forgotten:** what a staff save carrying a `day3atiRole` does while
`news_complaints` is off (refused, or ignored), and whether `Day3atiStaffSyncService` keeps syncing then; the arrears
export scoped by a zone while `cadastre` is off.

#### Jobs and the portal

- `JOB_FEATURES`: `RecurringBillingJob` → `fees`; `OtpCleanupJob` and `StaffRefreshTokenCleanupJob` → core.
- `PORTAL_FEATURE_KEYS`: `fees` («مدفوعاتي», old debts included in its list) and `requests` (the portal's requests).
  Nothing else changes what the citizen portal shows.

#### The staff navigation (`nav.ts`, PR K)

| Feature | Rows (by their `nav.items` key) |
|---|---|
| core | `citizens`, `incompleteFiles`, `registerCitizen`, `earnings`, `audit`, `settings`, `staff`, `account` |
| `buildings` | `buildings`, `fieldWorklists`, `ownerLinks` |
| `cadastre` | `map`, `zones` |
| `cases` | `cases` |
| `fees` | `fees`, `payments`, `parcelDues`, `feeCorrections` |
| `treasury` | `treasury`, `movements`, `transactions`, `transfers`, `dailyClose`, `collectors`, `myRound` |
| `requests` | `requests` |
| `quality` | `quality` |
| `reporting` | `dashboard` |
| `news_complaints` | `news`, `newsCategories`, `newsPublishers`, `complaints`, `complaintStats`, `complaintSettings` |

`arrears` has no row of its own: its page lives under `/fees/arrears` and is hidden with `arrears`, inside a section
`fees` shows. `earnings` («أرباح المسح الميداني») stays core because an inspector's pay counts registrations as well as
census work; `myRound` («جولتي») is the collector's custody, so it is treasury's. **A role's landing page**
(`defaultPathFor`) must skip a hidden row: `/dashboard` is the first row for the roles of `DASHBOARD_READ_ROLES`
(SUPER_ADMIN, AUDITOR, VIEWER; the comment above the row in `nav.ts` still names FIELD_INSPECTOR, which the code no
longer does), and with `reporting` off they land on the next row they can see.

---

## 11. PR order and releases

> **D3-210, 2026-12-04, drafted on §33's interim choices, since decided as assumed (§2.5).** Branch names follow [CLAUDE.md](../CLAUDE.md#git). The
> Story numbers are the epic's (§33): 3 migration, 4 shared schemas, 5 operator auth, 6 municipalities, 7 entitlements,
> 8 subscriptions, 9 console shell, 10 municipalities screens, 11 municipality panel, 12 hiding features, 13 docs,
> staging test and release.

### 11.1 Why this order

- **The migration ships alone, first** (non-negotiable 5): a push to `main` migrates production, so a migration that
  reaches `main` must be additive and must land before the code that needs it. It is additive (§3.13), and it also
  reaches production **before any code reads it**, so production proves the file and its backfill while nothing
  depends on them.
- **Enforcement ships last among the backend PRs.** `FeatureGuard` fails closed (§5.2) and a missing `tenant_features`
  row means off (§3.7), so the guard going live before the rows exist would switch every feature off for every
  municipality. The enforcement PR therefore has two preconditions that are checked, not assumed (§11.4).
- **Everything before enforcement is inert for the municipalities.** The annotations (PR-G1), the cache change
  (PR-C), the operator realm and the console API change nothing a municipality's staff or citizens can see.

### 11.2 The PRs

All target `develop`. "After" means merged to `develop` (and, for the backend, deployed by the release it is in).

| PR | Branch | Story | Holds | After | Inert for municipalities? |
|---|---|---|---|---|---|
| **A** | `chore/migration-registry-0002` | 3 | the migration of §3, `schema.prisma`, the two `migration-state` cases and the registry integration spec (§3.14) | §33 answered and the feature keys decided (both done, §2.5, §10.1), and the review of this plan | yes: new tables and columns only |
| **B** | `feat/platform-shared-schemas` | 4 | §10: the four schema files, enums and labels, the 20 codes with `errors.*` in both languages, the reserved-slug list in its three copies | A merged | yes |
| **C** | `feat/tenant-cache-eviction` | 6, 7 | §6.2: `RedisCacheService.delete` and `localMaxSeconds`, `TenantService.evict`, `lastKnownGood` refreshed on every read | none | yes; it also tightens today's lag |
| **D** | `feat/platform-operator-auth` | 5 | §4: env vars, ports and repositories, `PlatformAuthService`, `PlatformAuthGuard`, `@PlatformRoute`, the controller, the CLI, `route-inventory` rules and `cross-realm-routes.spec.ts` | A, B | yes: no operator exists until the CLI makes one |
| **E** | `feat/platform-tenants-api` | 6 | `TenantSlug` refuses reserved slugs, `TENANT_PROVISIONER` and the job (§7), the municipalities controller, the log's reads, `provision-tenant.ts` as a thin CLI | C, D | yes |
| **F** | `feat/platform-subscriptions-api` | 8 | the plan function, the services, the repository, the controller | D | yes |
| **G1** | `feat/feature-annotations` | 7 | `@Feature` / `@CoreFeature`, `FEATURE` keys on all 33 controllers (§1.7), the `route-inventory` feature rule, `feature-gate-routes.spec.ts` with the guard **not yet registered** | B | yes: metadata only |
| **G2** | `feat/feature-enforcement` | 7 | features in `TenantProps` and on `req.tenant`, `FeatureGuard` registered first, the job checks, the masks of §5.4, the features controller, `features` / `portalFeatures` on the two config routes | A in production with its backfill verified, C, E, G1 | **no**: this is the switch |
| **H** | `feat/platform-console-shell` | 9 | the console's layout, login, session, API client, `middleware.ts`, `platform.*` messages | D, B | yes |
| **I** | `feat/platform-console-tenants` | 10 | list, create with provisioning status, edit, deactivate, reactivate | E, H | yes |
| **J** | `feat/platform-console-panel` | 11 | the Features tab (tiers, switches, disable preview) and the Subscription tab | G2, F, H | yes |
| **K** | `feat/hide-disabled-features` | 12 | `NavItem.feature`, the palette, tabs and links, the portal's `portalFeatures` | G2 | no: the municipality's UI changes |
| **L** | `docs/platform-admin-release` | 13 | docs per [CLAUDE.md](../CLAUDE.md#keeping-the-docs-true), the staging checklist's results, the operator runbook | all | yes |

A pull request that edits the plan itself is a `docs/` PR on its own.

**Parallel work.** After A and B, D, F and G1 do not touch each other's files, so they can be written at once. E needs D
and C. H needs D. Nothing in the frontend (H–K) can be merged ahead of the API it calls.

### 11.3 Releases (`develop` → `main`, one human approval each)

A release is the pull request of [CLAUDE.md](../CLAUDE.md#git): CI and the audit, then production migrates, then
the API deploys by `deploy-backend.yml`'s candidate and cutover. Four releases, each stopping at a state worth
checking:

| Release | Holds | Before it | After it, check |
|---|---|---|---|
| **R1** | A, C | none | `public._prisma_migrations` has `0002_platform_admin` finished; `tenant_features` holds municipalities × keys on production; the API still serves (C is inert) |
| **R2** | B, D, E, F, G1 | `PLATFORM_JWT_SECRET` (≠ `JWT_SECRET`) and `PLATFORM_TOTP_KEY` set in the staging and production `.env` (§11.5); R1 live | the API started (the candidate's health check refuses a missing variable); the first operator created by the CLI; a login works; **every `/t/` route still answers as before** (G1 is metadata) |
| **R3** | G2, K | §11.4's two checks, and the staging pass of §12.6 | the production counts again; every municipality's staff reach every screen they reached before; one deliberate disable and re-enable on a test municipality shows the 404 and the return within 5 s |
| **R4** | H, I, J | R2 live | the console loads at P2's path and signs in; a municipality created and deactivated through it |

R3 is the only release that can change what a municipality sees, so it is the one to schedule with the product
owner and not on a Friday.

### 11.4 What must be true before R3 (checked, with the output kept in the PR)

1. **The backfill is on production and complete:** `SELECT t.slug, count(f.*) FROM tenants t LEFT JOIN tenant_features f ON f."tenantId" = t.id GROUP BY t.slug` shows the full key count for every row, and every row is enabled. Run through the tunnel, read-only.
2. **A new municipality gets its rows at creation** (E), so none provisioned since R1 is dark. If E is not live, run §3.12's insert again for the municipalities that have none.

### 11.5 Operator and environment steps (a person, outside the repo)

- **Both secrets are made by a person** (`PLATFORM_JWT_SECRET`, at least 32 characters and different from `JWT_SECRET`; `PLATFORM_TOTP_KEY`, 32 random bytes) and written to the server's `.env` for staging and production before R2. The files are not in the repository ([security.md](security.md)); `envSchema` refuses to start without them, and the deploy's candidate check turns that into a failed deploy rather than an outage.
- **The first operator is made on the box, from `dist/`.** A release installs runtime packages only, so there is no `ts-node` there; the existing backfill is run the same way (`node dist/…` from the live release, [database-environments.md](database-environments.md)). The CLI of §4.4 must therefore be compiled into `dist/scripts/`, and Story 5 proves that by running it from a built release.
- **Nothing here is done by the agent.** A secret comes from the system of record or the user, never from a guess (CLAUDE.md).

### 11.6 Rollback

`rollback-production.yml` switches the box to the previous release and leaves the schema alone. The new registry tables and columns are ignored by the old code (§3.13), so every release above can be rolled back one at a time. After R3, rolling back to R2 returns to ungated routes and leaves `tenant_features` as it was: nothing is lost, and the next R3 is the same release again.

---

## 12. Test plan

The project's suites, from [apps/backend/CLAUDE.md](../apps/backend/CLAUDE.md), CI (`ci.yml`) and the package scripts: backend **jest**
(`pnpm --filter @mechanization/backend test`; the `*.integration.spec.ts` files run only when `TEST_DATABASE_URL`
is set, which CI does against a `postgres:17-alpine` service); shared-schemas **vitest**; frontend **vitest** over
`lib/**/*.test.ts` with jsdom per file; and `pnpm db:test` for `scripts/db`. A new test must fail only for the right
reason ([code-quality.md](code-quality.md#rules), rule 12): each one below is shown failing against the code it
guards before it is trusted.

### 12.1 Unit: the pure plans (jest and vitest, no database)

| Subject | File | What it pins |
|---|---|---|
| The statement | `subscription-statement.plan.spec.ts` | the version in force on a day (§3.8: the latest `effectiveFrom`, ties by `createdAt`); periods due by cycle; setup fee only in its models; payments and reversals in **integer cents** (as `arrears-report.plan.ts` sums); balance per currency, never converted; paid-through; days overdue; a plan that changes currency starts a second balance |
| Feature sets | `feature-change.plan.spec.ts` and `featureSetProblems` | `requires` closed in both directions; a tier preset equals its set; a hand change makes the tier NULL; the catalogue's `requires` never cycles; every key's dependencies are in the catalogue |
| Municipality writes | `platform-tenant.plan.spec.ts` | the editable fields [P4]; the typed confirmation; which statuses a retry may leave |
| Slugs | `tenant-slug.vo.spec`, `tenant-schema-name.spec` | every reserved name refused; the shared, domain and `.mjs` lists equal |
| Operator token | `platform-session-token.spec.ts` | issuer, audience and `typ` required; **a staff token and a citizen token refused**, and an operator token refused by the staff `verifySessionToken`; algorithm pinned |
| The cipher | `totp-secret-cipher.spec.ts` | round trip; a changed byte refused; the `v1:` prefix; a wrong key refused |

**The anchor day is decided (P10):** a monthly period keeps the plan's start day, clamped to the last day of a
shorter month. The cases: start 31 January, due 28 or 29 February, 31 March, 30 April; start 29 January in a
non-leap year, due 28 February, 29 March; quarterly and annual periods clamp the same way from their own start.

### 12.2 Backend, over HTTP, no database

- **`cross-realm-routes.spec.ts`** (§4.3), built like `cross-tenant-routes.spec.ts`, over every route `discoverRoutes()` finds: a staff, a citizen and no token get 401 on every non-public platform route; an operator token gets 401 on every non-public tenant route; every platform route is behind `@PlatformRoute()` and no other is.
- **`route-inventory.spec.ts`** gains the feature rule (§5.2): every `/t/` route declares one of `@Feature` and `@CoreFeature`, with keys in the catalogue; no platform route declares either. **Shown failing** on a copy of a controller with its decorator removed.
- **`feature-gate-routes.spec.ts`** (§5.1): for every route of a disabled feature, status and body equal those of an unknown route with the same method and URL shape (minus the correlation id), with no token, a staff token and a citizen token. This is the test that proves the guard runs first.
- **`job-features.spec.ts`**: every class holding a `@Cron` is in `JOB_FEATURES`.
- **The guards' order** is read off `PresentationModule`'s `APP_GUARD` list and pinned.
- **Sign-in:** the same refusal for a wrong password, a wrong code, an unknown email and a disabled operator; the TOTP lockout and replay guard as `totp-reauth.spec.ts` does for staff; the refresh family's rotation, reuse and revocation as `StaffRefreshTokenService`'s specs do.

### 12.3 Integration: a throwaway Postgres 17 (never `municipality_db_local`, staging or production)

| Suite | What it proves |
|---|---|
| `registry-platform-admin.integration.spec.ts` (§3.14), on **its own database** | `0001` then `0002` over three seeded municipalities: the backfill's counts and statuses; every CHECK refusing its bad row **by name**; the three ledgers refusing `UPDATE`, `DELETE` and `TRUNCATE`; a reversal of another municipality's payment refused; `0002` applied twice; an empty `prisma migrate diff` |
| `platform-tenant-writes.integration.spec.ts` | `expectedUpdatedAt`: two writers, the second refused; each write and its audit row commit together, and a forced audit failure rolls the write back; a retry key replays and a changed body is refused |
| `provisioning-claim.integration.spec.ts` | two claimants race and exactly one wins; a stuck `PROVISIONING` past the timeout is re-claimed; a second claimant that cannot take the advisory lock leaves the row untouched; `FAILED` is not picked up until retried |
| `tenant-provisioner.integration.spec.ts` | a new schema is created and every tenant migration applied; running it again is a no-op; a half-done run is completed |
| `platform-subscription.integration.spec.ts` | plans written once; a payment's currency against the plan in force; reversing twice refused; the statement from the ledger equals the pure plan's answer on the same rows |
| `tenant-features.integration.spec.ts` | the features join in `findBySlug` and `listActive`; a municipality with no rows has none enabled |

### 12.4 Cache, across processes

- **Unit** (§6.4): two `TenantService` instances over two `RedisCacheService` instances sharing one fake Redis client; a write's eviction in A is seen by B within `tenantLocalMaxSeconds` under fake timers; the same with no Redis, B reading a fake registry; `lastKnownGood` refreshed by a Redis read; an exact-key delete leaves `abc-def` when `abc` is deleted.
- **By hand, on the environment with the real pm2 instance count**, recorded in the PR: switch a feature off and request its route in a loop through nginx; every answer is 404 within 5 s of the commit; then the reverse.

### 12.5 Frontend

- **vitest, `lib/**`:** `platform-session.test.ts` (the token in memory only; a refresh on a 401; two stores never read each other's), `platform-api-client.test.ts` (never sends a tenant), `nav` tests: a row or off-sidebar page without `feature` fails; the staff shell hides a row whose feature is off; **a response with no `features` field shows the rows** (an API one deploy behind must not blank the sidebar; the API's 404 stays the authority); News shows only when the platform enables it **and** Day3ati has it.
- **jsdom, per file** (`// @vitest-environment jsdom`, the harness `lib/*-dom.test.ts` already uses): the login form, the create form's provisioning status, the disable dialog's preview and typed confirmation, the payment form's reversal.
- **`messages` parity:** `platform.*` and the 20 `errors.*` complete in both languages ([apps/frontend/CLAUDE.md](../apps/frontend/CLAUDE.md)).
- **The rendered pass of [ui-ux-standards.md](ui-ux-standards.md) §16**, for H, I, J and K, by the headless harness (a temporary route, `playwright-core`, a mocked API; never staging, never real citizens): 360 px and 1440 px, light and dark, `ar` and `en`, long names and huge figures, empty, error and loading states, keyboard only. The harness is not committed. Each PR says what was rendered and what was not, as the cleanup sprint's PRs do.

### 12.6 End to end on staging (Story 13)

**Decided 2026-12-10 (the user): there is no staging environment, and none is coming soon.** Everything is tested on `develop` and the local stack. Wherever this section says "staging API" or "staging", read it as a backend run from `develop` against the local Docker database (`apps/backend/.env` pinned to `municipality_db_local`), with the registry migration applied by `pnpm db:deploy:local`, both secrets in that local `.env` made by a person, and the operator made with `platform:create-operator`. It proves less than a staging run would: the local database holds the synthetic seed only, and the pm2 cluster's real instance count (§12.6) is not exercised, so the cache lag of a feature switched off is read on production after R3.

**Not yet runnable, and the plan says so.** [security.md](security.md) lists "whether a staging API process exists" among the things this repository cannot answer, so the first step is to find out; if there is none, a staging API is its own piece of work and goes into §13 before Story 13 can finish. With one:

1. A synthetic municipality, **one fixed slug reused on every run** (nothing is ever deleted from the console, §3.2, and a second creation of the same slug is a replay): create it through the console, watch `PENDING → PROVISIONING → READY`, create its first administrator by CLI.
2. Sign in as that administrator; open every screen; disable `fees` (the preview's counts match a hand count); the fees routes answer 404 and the sidebar loses its rows; re-enable and see the data exactly as it was.
3. Deactivate it with a reason; its staff and citizen routes refuse; reactivate.
4. Record a plan, a payment and a reversal; the statement matches a hand calculation.
5. **No citizen data** moves in or out (non-negotiable 4): the municipality is empty, or holds the repository's synthetic seed.

### 12.7 What is not covered, said in advance

The browser behaviour of the console on a real phone; the production Redis and pm2 count (§6.1); a registry outage during a switch (§6.2's residual case); and the auditor's reading of the log. Each PR repeats which of these it did not do.

---

## 13. Breaking the stories into sub-tasks

**To be created in Jira after this plan is merged and reviewed with Hashem**, as D3-210 says: the story names then
follow §8–§10 and the sub-tasks below. Models are the ones this sprint has used: **O** = Opus 5.5 (money, security,
anything frozen once applied), **S** = Sonnet 5.5.

### 13.1 Sub-tasks

| Story | Sub-task | PR | Model |
|---|---|---|---|
| 3 · Migration | Write `0002_platform_admin` and `schema.prisma` from §3 (idempotent, guarded) | A | O |
| | The two `migration-state` cases and the registry integration spec | A | O |
| | Apply locally, recount, document in database.md | A | S |
| 4 · Shared schemas | `platform-features.ts`: the catalogue, tiers, `featureSetProblems`, the reserved list and its three-copy spec | B | O |
| | The auth, tenants and subscriptions schemas and views | B | S |
| | Enums, labels, the 20 codes with `errors.*` in both languages; the enum-versus-registry-client spec | B | S |
| 5 · Operator auth | Config, ports, repositories, the cipher | D | O |
| | `PlatformAuthService`, refresh service, session token | D | O |
| | The guard, `@PlatformRoute`, the controller, the cookie, throttles | D | O |
| | The CLI, compiled into `dist/`, and the `route-inventory` and cross-realm specs | D | S |
| 6 · Municipalities | `RedisCacheService.delete` and `localMaxSeconds`, `TenantService` eviction (the two-process unit tests) | C | O |
| | Reserved slugs, `TENANT_PROVISIONER`, the provisioning service | E | O |
| | The provisioning job and its claim; the CLI as a thin wrapper | E | O |
| | The controller, the service, the audit service and their integration suite | E | S |
| 7 · Entitlements | Annotate the 33 controllers, the inventory rule, the guard spec (guard unregistered) | G1 | S |
| | Features in `TenantProps` and the repositories; the middleware | G2 | O |
| | `FeatureGuard` first, the 404 equivalence spec | G2 | O |
| | Jobs and `JOB_FEATURES`; the cross-feature masks; the features controller and the config fields | G2 | O |
| 8 · Subscriptions | The statement plan and its unit tests | F | O |
| | The repository, service and controller; the integration suite | F | O |
| 9 · Console shell | Layout, login, session store, API client, `middleware.ts` | H | S |
| | Messages and navigation; the §16 pass | H | S |
| 10 · Municipalities screens | List and create with provisioning status | I | S |
| | Detail, edit, deactivate, reactivate, retry; the §16 pass | I | S |
| 11 · Municipality panel | The Features tab and the disable preview | J | O |
| | The Subscription tab | J | S |
| | The log page; the §16 pass | J | S |
| 12 · Hiding features | `NavItem.feature` and the shell, palette and tabs | K | S |
| | The portal's `portalFeatures`; the lagging-API test | K | S |
| 13 · Docs, test, release | The docs per CLAUDE.md for every PR; the operator runbook | L | S |
| | Find or make a staging API; the §12.6 pass | L | O |
| | R1 to R4 with §11.3's checks recorded | L | O |

### 13.2 Names in the stories that this plan changes

Story titles say "toggle API", "FeatureGuard → 404", "console shell, route outside [tenant]". They stay, with these
corrections: **the operator's realm has no staff role** (§4.3), the **statement is derived and never stored** (§3.9),
and **the municipality's own features are read from the cached municipality** (§6), not by a separate request.

### 13.3 The order a person works in

A, B and C first (in any order: they share no file), then D, then E, F and G1 (they share none either), then G2,
then H to K, then L. The releases are cut as §11.3 says, not per PR.

### 13.4 Questions this plan found that §33 does not ask

Each goes to the decision session (D3-204) or is answered in the PR that needs it:

1. **P10:** the anchor of a recurring period. **Answered:** the start day, clamped to the last day of a shorter month (§12.1).
2. **P8:** the Whish callback of a municipality whose fees were switched off, and whether periods missed while fees were off are billed on return (§5.2, §5.3).
3. **P2:** whether the console's path is on the portal's origin or a subdomain. **Answered:** a path, `platform`. The security argument for a subdomain (§4.5) stands as a residual risk the reviewer accepts.
4. **P3:** whether the API's database role may `CREATE SCHEMA` (§7), and whether a staging API exists (§12.6). Both are facts to read from the environment, by a person with access.
5. **P1:** where the operator's TOTP secret and recovery codes are kept by a person (§33).
6. **Operations:** who owns the two new secrets (§11.5), and how a lost operator is replaced (the CLI, on the box).
