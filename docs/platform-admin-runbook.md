# The System Admin console: operating it, the staging pass, the release

Last verified against the code: `docs/billing-release-no-staging` (on `develop@360f41a5`): the staging pass is walked on `develop` and the local stack, there being no staging environment (the user, 2026-12-10); `docs/platform-admin-release` (on `feat/feature-enforcement`, PR G2), 2026-12-05. The
console's code is the stack of pull requests listed in [the table below](#the-pull-requests). **Nothing in the staging
pass or the release below has been run: every box is unchecked, and the file says so until a person ticks one with
evidence.** Code wins: where this file and the code disagree, the code is the fact and this file is the bug.

The console is where the **platform operator** (a person at the company that runs the platform, not a municipality's
staff) creates and runs municipalities: it creates one and watches its schema being built, turns its features on and
off, deactivates and reactivates it, records what it pays, and reads the log of all of it. The design and every
decision behind it are in `docs/platform-admin-plan.md` (with the plan's pull requests, #311–#323); the rules a
change must keep are in [security.md](security.md) (the realm, the feature gate), [database.md](database.md) (the
registry) and [database-environments.md](database-environments.md) (the environments and the pipeline).

## The pull requests

| Part | What | PR |
|---|---|---|
| A | Registry migration `0002` | #325 |
| B | Shared contracts | #326 |
| C | Tenant cache eviction | #324 |
| D | The operator's auth realm | #327 |
| E | Municipalities API, provisioning, the audit log | #328 |
| F | Subscriptions API | #332 |
| G1 | `@Feature` on every tenant route | #333 |
| G2 | The feature gate, the features API | #334 |
| H | The console's frame | #335 |
| I | The municipalities screens | #336 |
| J | The tabs, the Features tab, the Subscription tab, the audit log | #337, #338 |
| K | Hiding disabled features in the staff and citizen portals | #339 (partly done: its PR lists what is left) |

## Secrets and who holds them

The console is **off** until both of these are set, and the API **refuses to start in production** without them
(`envSchema`; the deploy's candidate check turns that into a failed deploy, not an outage):

- `PLATFORM_JWT_SECRET`: at least 32 characters, and **never equal to** `JWT_SECRET`;
- `PLATFORM_TOTP_KEY`: 32 random bytes, the key operators' authenticator secrets are stored encrypted with.

Optional: `PLATFORM_JWT_TTL`, `PLATFORM_SESSION_TTL`, `PLATFORM_SESSION_IDLE_TTL` (the defaults are the plan's:
a ten-minute access token, a refresh session with an idle limit and a cap).

**A person makes both, and writes them to the staging and production `.env` on the server.** They are not in the
repository, not in a pull request and not in a log; the ticket names the person who holds the production values.
An agent never invents, guesses or stores one (CLAUDE.md: a value that must be real comes from the system of record or
the user).

## Day to day

### Operators

Made only on the server's terminal, from the live release's `dist/` (a release installs runtime packages only, so there
is no `ts-node` there; the Day3ati backfill is run the same way, [database-environments.md](database-environments.md)):

```bash
pnpm platform:create-operator --email <email> --name '<display name>'    # asks for the password twice, prints the otpauth:// URI once
pnpm platform:create-operator --email <email> --reset-totp              # a new authenticator; ends every session
pnpm platform:create-operator --email <email> --reset-password          # ends every session
pnpm platform:create-operator --email <email> --disable                 # or --enable
```

It writes the operator only after a correct code. Hand the otpauth address to its owner over a channel you trust, then
delete it. There is no sign-up page and no password reset by email.

### Onboarding a municipality

1. **Console → «بلدية جديدة»**: the two names, the identifier (its length, its characters and the reserved
   `platform` and `api` are checked as you type; a taken one is said when the server answers), an optional reference
   prefix and the features it starts with (all on by default). The dialog then watches the set-up: `PENDING` →
   `PROVISIONING` → `READY`, or `FAILED` with the server's code and **«إعادة المحاولة»**. Closing the dialog loses
   nothing: the job (`ProvisioningJob`, every minute) runs on and the list shows the state.
2. **The first administrator is not made in the console** (decision P3): on the server, `staff:create --slug <slug> …`
   as in [README.md](../README.md#onboarding-a-municipality). It issues the administrator's authenticator secret, once.
3. The command line `tenant:provision` does what the console's job does, for a machine with database access; it is the
   fallback, not the way.

A creation that never answered (status 0) may have succeeded: **look at the list before pressing again**, since a second
press is refused as «identifier already taken» by the municipality the first one made.

### Features

Console → a municipality → **«الميزات»**. Switches are held where the server would refuse them (a feature that others
need stays on, and names them; one that needs a feature that is off stays off, and names it). «مراجعة التغييرات» shows
what goes on and off and the **open work** in what goes off (a count of open bills, old-debt batches, requests, cases,
payment orders; it must be acknowledged). **Turning a feature off keeps all its data**: it is hidden from staff and
citizens and comes back as it was. The municipality's routes of that feature answer the same 404 a missing route gets
within **five seconds** (the tenant cache's L1 cap), its UI rows go on the staff shell's next read of `admin-config`
(on focus), and the citizen portal's links can outlive a switch by up to five minutes (the public config is cached).
Tiers cannot be applied yet: **their contents are undecided** (`TIER_PRESETS` is empty; the server answers
`PLATFORM_TIER_NOT_DEFINED`).

### Deactivating and reactivating

Console → a municipality → «إيقاف»: a required reason and the identifier typed. Its staff and citizens lose access
within five seconds (the next request after the tenant cache's L1 cap is refused; nothing is deleted). «إعادة التفعيل» needs the identifier typed. Every write is
audited.

### Subscription

Console → a municipality → **«الاشتراك»**: a plan version (written once; a mistake is a new version with the same date,
and the one entered last is in force), a payment (its currency is the plan's on the day received; never in the future)
and a reversal (a reason; final). Nothing is edited or deleted. Amounts are shown as the server returned them, never
rounded. The statement has balances per currency, paid-through and overdue days; **a period-by-period table and the next
due date are not in the contract yet**.

### The log

Console → «سجل عمليات المنصة»: every change the console made, by whom and when, filterable by municipality, action and
day, each opening to its before and after (registry fields only).

## When something is wrong

| What you see | What it means, and what to do |
|---|---|
| A console route answers 404, sign-in included | The realm is off: `PLATFORM_JWT_SECRET` or `PLATFORM_TOTP_KEY` is unset (a developer machine's default). Set both (a person) and restart. |
| A municipality sticks at `PENDING` | `ProvisioningJob` has not claimed it: check the API process is up and the job's lock; a claim older than 30 minutes is reclaimed (the timeout is **unmeasured**). |
| `FAILED` with a code | Read the code on the municipality's card; fix the cause (the usual one is the API's database role lacking `CREATE SCHEMA`, **unverified** on staging and production) and press «إعادة المحاولة». |
| `PLATFORM_TENANT_CHANGED_SINCE_LOADED` | Another operator changed it since the page was read. The dialog says so and the page reads again; review, then repeat. |
| A disabled feature still shows in a portal | Staff: on the next focus. Citizens: up to five minutes. The API already answers 404 (`FeatureGuard`); a UI that lags is not a hole. |
| «معرّف محجوز» / `TENANT_SLUG_RESERVED` | `platform` and `api` are kept by the system. |
| An operator is locked out | `platform:create-operator --reset-totp` and/or `--reset-password` on the server. |

## The staging pass (before release 3)

**Decided 2026-12-10 (the user): there is no staging environment, and none is coming soon.** Everything is tested on `develop` and the local stack. Wherever this pass says "staging API" or "staging", read it as a backend run from `develop` against the local Docker database (`apps/backend/.env` pinned to `municipality_db_local`), with the registry migration applied by `pnpm db:deploy:local`, both secrets in that local `.env` made by a person, and the operator made with `platform:create-operator`. It proves less than a staging run would: the local database holds the synthetic seed only, and the pm2 cluster's real instance count (plan §12.6) is not exercised, so the cache lag of a feature switched off is read on production after R3.

**Preconditions, none of them checked here.** A staging API exists and is reachable (**unverified**: [security.md](security.md)
lists whether a staging API process exists among what this repository cannot answer; if there is none, a staging API
is its own piece of work first); the two secrets are in its `.env`; the registry migration is applied there; an
operator exists. **Synthetic data only, one fixed slug reused on every run** (nothing is ever deleted from the
console, and a second creation of the same slug is a replay). **No citizen data moves in or out**
(non-negotiable 4): the municipality is empty, or holds the repository's synthetic seed. Never run any of this against
production.

For each box, attach the evidence (command output or a screenshot) in the release pull request's description. A step
that was skipped is **named, not implied**.

- [ ] **Create and provision.** Create the synthetic municipality in the console; watch `PENDING → PROVISIONING → READY`; create its first administrator with `staff:create` on the server. *Evidence:* the list row at `READY`; the CLI's output with the secret blanked.
- [ ] **Sign in and open every screen** as that administrator. *Evidence:* a note per screen group that it loaded.
- [ ] **A tier.** *N/A while `TIER_PRESETS` is empty* (the contents of the tiers are undecided): record that the picker says so, and that applying one answers `PLATFORM_TIER_NOT_DEFINED`.
- [ ] **Disable a feature with open work** (create some open bills first). The preview's counts match a hand count. After confirming: the feature's routes answer 404 (`curl -i` a route of it with the administrator's token), the sidebar loses its rows after the shell's next read, and a job of that feature is skipped (`RecurringBillingJob` for Fees: check the log line). *Evidence:* the preview dialog, the 404 responses, the sidebar before and after, the log line.
- [ ] **Re-enable it.** The data is exactly as it was (the same counts, the same bills). *Evidence:* the counts before and after.
- [ ] **Deactivate with a reason, then reactivate.** While deactivated its staff and citizen routes refuse. *Evidence:* the refusals and the audit rows.
- [ ] **A plan, a payment and a reversal.** The statement matches a hand calculation, and the reversal leaves the balance as before the payment. *Evidence:* the hand calculation and the statement.
- [ ] **Cross-realm checks.** An operator's token on a municipality's route answers `401 SESSION_INVALID`; a staff token and a citizen token on the console's routes answer `401 SESSION_INVALID` (`apps/backend/src/presentation/cross-realm-routes.spec.ts` holds the same for every route in CI). With the realm off the console's routes, sign-in included, answer 404. *Evidence:* the responses.
- [ ] **The log** shows one row per change above, with the operator and the municipality. *Evidence:* a screenshot.

## The release

A release is the pull request of [CLAUDE.md](../CLAUDE.md#git): `develop` → `main` with one human approval; CI and the
audit, then production migrates, then the API deploys by `deploy-backend.yml`'s candidate and cutover. **Four releases,
each stopping at a state worth checking** (plan §11.3). **Nothing below has been done, and none of it is done by an
agent**: production credentials never sit on a developer machine, a secret is made by a person, and a release needs a
person's approval.

| | Holds | Before it | After it, check |
|---|---|---|---|
| **R1** | A, C | none: the registry migration goes to `main` **alone** (the pipeline's backup runs first) | `pnpm db:status:production` lists `0002` finished; `tenant_features` holds municipalities × keys; the API still serves |
| **R2** | B, D, E, F, G1 | **both secrets set in the staging and production `.env`** (above); R1 live | the API started (the candidate's health check refuses a missing variable); **the first operator created on the box** from `dist/`; a login works; every `/t/` route still answers as before |
| **R3** | G2, K | **the two checks below**, and the staging pass above | the production counts again; both live municipalities' staff reach every screen they reached before (the backfill enabled all); one deliberate disable and re-enable on a test municipality shows the 404 and the return within five seconds; `/metrics` and health are green |
| **R4** | H, I, J | R2 live | the console loads at its path (`/platform/<locale>`) and signs in; a municipality created and deactivated through it |

**Before R3** (read-only, through the tunnel, the output kept in the pull request):

1. `SELECT t.slug, count(f.*) FROM tenants t LEFT JOIN tenant_features f ON f."tenantId" = t.id GROUP BY t.slug` shows the full key count (10) for every municipality, and every row is enabled.
2. A municipality created since R1 has its rows (E creates them at creation); if E is not live, the backfill of the migration is run again for those without.

R3 is the only release that can change what a municipality sees: schedule it with the product owner, not on a Friday.

**Rollback.** `rollback-production.yml` switches the box to the previous release and leaves the schema alone. The new
registry tables and columns are ignored by the old code, so each release can be rolled back one at a time. After R3,
rolling back to R2 returns to ungated routes and leaves `tenant_features` as it was: nothing is lost, and the next
R3 is the same release again.

## What is not covered, said in advance

The console's behaviour on a real phone; the production Redis and pm2 process count; a registry outage during a
switch; the auditor's reading of the log; and every item above that needs staging or production.
