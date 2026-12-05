# System Admin console: implementation plan
## لوحة إدارة المنصة

> **Status: planning, 2026-12-04. Nothing is built, and nothing is decided.** The console lets a platform
> operator create and deactivate municipalities, switch product features on and off for each one, and record
> what each municipality pays. The product questions (P1–P14) are in
> [open-decisions.md §33](open-decisions.md#33-system-admin-console-what-the-product-owner-must-decide-2026-12-04);
> every one is still Undecided. This file is written in pieces, one Jira sub-task each:
> **§1 (D3-206, this change)** is what exists today; §2 decisions, the data model, the auth and gating design,
> the API contract, the file plan, the PR order and the test plan follow from D3-207 to D3-210 and D3-191. Where a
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
| `CitizenLandlordLinksController` | `citizens` | 9 | Census and buildings (owner links); to confirm |
| `RegistrationController` | `registrations` | 1 | Core: registration (public) |
| `StaffController` | `staff` | 13 | Core: staff |
| `AuditController` | `audit` | 3 | Core: audit |
| `DocumentController` | `documents` | 2 | Core: documents |
| `TenantController` | `tenant` | 2 | Core: tenant settings (`config` is public) |
| `BuildingsController` | `buildings` | 28 | Census and buildings |
| `BuildingTypesController` | `building-types` | 3 | Census and buildings |
| `UnitTypesController` | `unit-types` | 3 | Census and buildings |
| `CorrectionsController` | `corrections` | 4 | Census and buildings; to confirm |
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
