# Database environments

Last verified against the code: `fix/cadastre-missing-outlines`: the outline count of the local map, 2026-12-14; `feat/dr-06-lives-abroad` (on `chore/migration-0138`, D3-714): the seed answers «مغترب» on its non-resident files, 2026-12-13; `feat/fx-24-vacancy-writers` (D3-701 FX-24): `pnpm db:seed:census` leaves half its vacancies as an inspector's report awaiting the admin, 2026-12-11; `docs/billing-release-no-staging` (on `develop@360f41a5`): the one pointer to the console runbook's staging pass now says it is walked on `develop` and the local stack, there being no staging environment (the user, 2026-12-10); the staging database targets and workflows below are unchanged and not re-checked; `docs/platform-admin-release` (a pointer to [platform-admin-runbook.md](platform-admin-runbook.md) under the secrets, nothing else re-checked), 2026-12-05; `feat/platform-tenants-api` (on `feat/platform-operator-auth` with `feat/tenant-cache-eviction` merged in): `tenant:provision` a thin CLI over `TenantProvisioningService` (the row with every feature on and audit rows, a reserved slug refused, READY set), the seed writing READY and every feature, and `ProvisioningJob` building a console-created municipality over `DIRECT_URL` (no workflow, target or backup step changed), 2026-12-04; `feat/platform-operator-auth` (on `feat/platform-shared-schemas`): `platform:create-operator` writes the registry `DATABASE_URL` names and needs `PLATFORM_TOTP_KEY`, run from `dist/` on the box; the two `PLATFORM_*` secrets beside `JWT_SECRET` (no workflow, target or backup step changed), 2026-12-04; `feat/day3ati-staff-roles` (on `chore/migration-0124`, `develop@c453c379`): the backfill reads the stored Day3ati role and refreshes its permissions; `staff:create --day3ati-role`, 2026-12-02; `feat/complaints-integration` (on `develop@a0bfcec9`): the Day3ati staff backfill covers complaints officers, 2026-12-01; `fix/day3ati-staff-create-sync` (on `develop@a0bfcec9`): `staff:create` also calls Day3ati, and the backfill on the production box runs from `dist/` (no schema or target change), 2026-12-01; `chore/migration-0112` (on `develop@90cebdc`): `delete-local-citizens-and-buildings.mjs` deletes `citizen_request_answers` before the requests (their key is RESTRICT and their guard refuses a DELETE), 2026-11-22; `chore/migration-0120-0122` (on `develop@a0bfcec9`): `delete-local-citizens-and-buildings.mjs` deletes `citizen_request_answers` before the requests (their key is RESTRICT and their guard refuses a DELETE), since `0121`, 2026-12-01; `chore/cleanup-dead-08-12` (on `chore/cleanup-dead-01-05-15-17`, #260): the in-app backup page and its code deleted (DEAD-10), `dump-tenant.js` and `reset-2fa.ts` deleted (DEAD-11), `SUPABASE_*` and `CRON_SECRET` read by nothing (DEAD-08, DEAD-09); no workflow, target or backup step changed, 2026-11-29; `refactor/cleanup-arch-15-16-21-22-24` (on `refactor/cleanup-arch-10-14-err-03`, #258): every workflow takes Node from `.nvmrc` (`node-version-file`; 24, where `ci.yml` and `migrate-database.yml` ran 22), and `ci.yml` runs «Config parity» (`pnpm check:parity`) and «Test (shared-schemas)», with the tenant schema checked against its migrations inside «Test (backend)» (ARCH-21, ARCH-22, ARCH-24), 2026-11-28; `fix/cleanup-sec-04-06-07-09-12` (on `refactor/cleanup-god-11-13-pag-06-07`, #255): `Deploy Backend` runs CI and the dependency audit first, its deploy job and `Rollback Production` run in `db-production` on OpenSSH with the pinned host keys, every action is pinned by SHA, every workflow's token is read only and none holds `id-token: write`, a deploy and a rollback share one concurrency group (SEC-09, decision U-12: no approval beyond the release PR's review); not run in this change, 2026-11-28; `refactor/cleanup-god-06-10` (on `refactor/cleanup-god-01-05-arch-03`, #253, with #198 merged in): `pnpm db:seed:census` runs inside a real tenant scope and calls `UnitVisitsService` (ARCH-03, GOD-06); not run in this change, 2026-11-27; `fix/cleanup-dry-07-11` (on `develop@5bf5856`): `scripts/db/lib.mjs` (`Client`, `C`, `withClient`, `abort`, `fail`, `backendRequire`, `absentIfMissing`) shared by every tool, `provision.mjs` refusing a bad slug and a read it cannot make, `tenant-schema-name.mjs` (DRY-10, DRY-11), 2026-11-27; `fix/cleanup-sec-10-dead-18-dry-01` (on `develop@5bf5856`): CI's `lint:unused` step in the pipeline diagram (DEAD-18), 2026-11-24; `chore/migration-0107-old-debts` (on `develop@abc8644`): the two local reset tools empty the old-debts tables, 2026-11-21; `feat/day3ati-staff-sync` (on `feat/day3ati-token-service@c10c166`): the `day3ati:backfill-staff` script (reads one tenant's staff, calls Day3ati, no schema change), 2026-11-20; `chore/migration-0103` updated onto `develop@e8bb71f`: the scanner's TRUNCATE rule narrowed to the trigger event and `TG_OP` only, so a dynamic `EXECUTE 'TRUNCATE …'` blocks again, and `withTruncateGuardsOff` keeps the work's own error when the aborted transaction refuses the ENABLEs, 2026-11-20; `fix/citizen-otp-closed` (on `develop@e9e79ff`): the phone-code sign-in refused while no SMS provider is live (`SmsSender.isLive`, `CITIZEN_OTP_UNAVAILABLE`), `otp/verify` throttled (`APP_CONFIG.throttle.otpVerify`), `NODE_ENV` required with no default, security audit N-2, 2026-11-15; `chore/migration-0103` (on `chore/migration-0102@72f0974`): `0103_append_only_no_truncate`, TRUNCATE refused on the append-only and written-once tables, the scanner narrowed to the statement, the local reset tools switching the guards (`truncate-guards.mjs`), applied with `pnpm db:deploy:local` and its integration spec run on a throwaway Postgres 17, and the next free number `0104` (task S19), 2026-11-16; `fix/pr88-review` (on `develop@be4f053`), 2026-10-06; the rollback caveat for a new enum value against `chore/migration-0090-0091` (on `develop@5e8f5c3`), 2026-10-13.

Three databases, three targets, and a set of checks whose only job is to make
"I ran it against the wrong one" impossible rather than unlikely. This is the
runbook. The rules it serves (naming the target, migrations, moving data) live
in [database.md](database.md).

| Target | Database | Role | Where it is | Env file (in `apps/backend`) | Who runs it |
| --- | --- | --- | --- | --- | --- |
| `local` | `municipality_db_local` | `appuser_local` | Docker on your machine, `127.0.0.1:5434` | `.env` | `pnpm dev` and `db:*:local` on a laptop — §0 |
| `staging` | `municipality_db_staging` | `appuser_staging` | Lightsail, via SSH tunnel | `.env.staging` | CI: a push to `develop` that touches the migrations or the database tooling, and before every production run — §3 |
| `production` | `municipality_db` | `appuser` | Lightsail, via SSH tunnel | `.env.production` | CI: every push to `main`, before the code ships — §3 |

Staging and production live on the Lightsail box that also runs the backend
(moved off Supabase in September 2026). **Port 5432 there is closed to the
internet and must stay closed.** A machine reaches them through an SSH tunnel:

```bash
ssh -i <key.pem> -N -o ServerAliveInterval=30 -o ExitOnForwardFailure=yes \
    -L 5433:localhost:5432 <ssh-user>@<lightsail-host>
```

CI tunnels on 5433. On a laptop pick any free port. If another project's
container already holds 5433, `ExitOnForwardFailure` stops the tunnel and your
client silently talks to that container instead.

`local` is its own database, in its own container, and holds seeded data only.
Until 2026-09-25 it was pinned to the staging database, so `pnpm dev` read and
wrote staging, and running a feature branch left its migrations there
permanently. Six such orphans are still on staging (**Unverified:** as last
recorded; the repository cannot see staging's ledger).

The database names and roles above are pinned in
[`scripts/db/targets.mjs`](../scripts/db/targets.mjs). They are not secrets; the
passwords they pair with are, and those stay in ignored dotenv files and GitHub
Environment secrets. The local password (`localdev`) is the exception. It is
committed because the port is loopback-only and the data is synthetic.

---

## 0. The local database

A Postgres 17 container, the `postgres` service in
[`docker-compose.yml`](../docker-compose.yml), published on `127.0.0.1:5434`
only. It is built from the same migrations, through the same wrapper, as
staging and production, so its **schema** is theirs. Its **data** is the seed's
synthetic municipalities plus the real cadastre map, and never anything else.

### What goes in it, and what never does

| Goes in | Source |
| --- | --- |
| Schema: registry + every tenant migration | the repo's migration folders, via `pnpm db:deploy:local` and the seed |
| Two municipalities, `albazourieh` and `zahle`, with 9 staff logins each (every role) | `pnpm db:seed` (`apps/backend/src/scripts/seed.ts`) |
| A synthetic register: 1,500 citizens in Al-Bazourieh and 375 in Zahle by default, with their filings, cards, supervisor reviews, field re-checks, fee invoices and payments | `pnpm db:seed`, generated by `apps/backend/src/scripts/seed-register.ts` |
| Al-Bazourieh's 1,825 real parcels (1,822 with outlines) | `apps/backend/data/bazoreyye.kmz`, the survey office's file, imported by the seed |

**No map points are seeded.** No card carries coordinates and no census
building is created; the team places those through the app. Editing and saving
a seeded citizen looks the parcel up and adds its dot, which is the app's
normal behaviour.

The register is shaped like production, at several times the size production
was when frozen on 2026-09-22 (305 citizens):
- Mostly village residents, plus displaced people, refugees (tents are theirs
  alone) and owners who live elsewhere, who have no mother's name on file,
  as in production.
- Owners, tenants and free occupants. About 40% of tenants name a landlord who
  is also on the register, which feeds the owner-link queue.
- Real parcel numbers, with apartment buildings shared by several families.
- About 8% of filings flagged for review, for the reasons officers actually
  give.
- A handful of deliberate data-quality cases: double registrations, a tenant
  sharing the landlord's line.

Every filing is generated as the payload the officer's form sends, and put
through the API's own validation (`adminCreateCitizenSubmissionSchema`, the
cadastre flags, `PropertyEntry.create`) before it is written. A rule the
generator stops satisfying fails the seed, and `seed-register.spec.ts` in CI,
instead of seeding records the app would refuse to re-save. Every phone number
starts `+96177`, and the output is identical on every machine.

**Never** a dump, backup, export or query result from staging or production —
not with `pg_dump`, Navicat, the pre-migration backups, `verify-restore.mjs`,
the app's own export, or an MCP server. Citizen records carry national IDs,
addresses and residency/refugee status, and they do not leave staging
([database.md](database.md#moving-data-between-environments)). A laptop's database is outside every control
that protects them: no audit log, no access list, and no deletion when the
laptop is lost.

When the seed is too thin for what you are testing, the answer is more
synthetic data, not real data. See §0.5.

### 0.1 First-time setup

From the repository root, with Docker Desktop running:

```bash
# 1. Dependencies and generated clients (once per checkout)
pnpm install
pnpm --filter @mechanization/shared-schemas build
pnpm db:generate

# 2. Create apps/backend/.env and apps/frontend/.env.local with the contents
#    under "The env files" below, then:
pnpm db:check                 # ✓ local  apps/backend/.env → appuser_local@127.0.0.1:5434/municipality_db_local

# 3. Start the database (and the cache). --wait returns once it is healthy.
docker compose up -d --wait postgres redis

# 4. The registry schema, through the guarded wrapper
pnpm db:status:local          # expect: Registry migrations pending: 1 · 0001_init; 0 municipalities
pnpm db:deploy:local          # expect: ✓ Verified on appuser_local@127.0.0.1:5434/municipality_db_local

# 5. Municipalities, their tenant schemas (all migrations), the real parcel
#    map, staff and the synthetic register. About 15 seconds.
pnpm db:seed                  # or: pnpm db:seed --citizens=3000

# 6. Run it
pnpm dev                      # or: pnpm start
```

The seed refuses to run against anything but `municipality_db_local` on this
machine. It writes a published password and invented people. Re-running it is
safe: every id is derived, so existing rows are skipped and only what is missing
is written. `--citizens` sets Al-Bazourieh's size, and Zahle gets a quarter of it.

#### The env files

`apps/backend/.env`: generate your own `JWT_SECRET` with
`node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.
Never reuse staging's or production's: tokens carry no issuer, so a token signed
with a shared secret is accepted wherever that secret is.

```
PORT=4000
NODE_ENV=development
TZ=UTC
CORS_ORIGINS="http://localhost:3000"
# Off, so the 02:00 billing run and the OTP cleanup don't change data under you.
SCHEDULER_ENABLED=false

DATABASE_URL="postgresql://appuser_local:localdev@127.0.0.1:5434/municipality_db_local"
DIRECT_URL="postgresql://appuser_local:localdev@127.0.0.1:5434/municipality_db_local"

JWT_SECRET=<your generated value>
# citizen/otp/* is refused (CITIZEN_OTP_UNAVAILABLE) while no SMS provider is live, whatever this says.
OTP_ENABLED=false

REDIS_URL="redis://localhost:6379"
```

Leave out every `AWS_*`, `S3_*`, `SMTP_*`, `SENTRY_DSN`, `METRICS_TOKEN`,
`WHISH_*` and `SMS_*` variable. Each one points a local process at a shared
service: the real document and cadastre buckets, real mailboxes. (`SUPABASE_*`
and `CRON_SECRET` are read by nothing since DEAD-08 and DEAD-09.)

`apps/frontend/.env.local` (restart `next dev` after changing it; `NEXT_PUBLIC_*`
is inlined at build time):

```
NEXT_PUBLIC_API_URL="http://localhost:4000/api/v1"
NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN=<a Mapbox public token, pk.…; ask a teammate>
```

Never point `NEXT_PUBLIC_API_URL` at a deployed API: the pages would then read
and write its database.

#### Logins

`pnpm db:seed` prints the logins. Every staff password is `Password123!`:

| Municipality | Admin URL |
| --- | --- |
| Al-Bazourieh | `http://localhost:3000/albazourieh/ar/admin-portal-a91f` |
| Zahle | `http://localhost:3000/zahle/ar/admin-portal-4c7d` |

| Account (`@<slug>.gov.lb`) | Role |
| --- | --- |
| `admin@` | SUPER_ADMIN, with 2FA |
| `auditor@` | AUDITOR: reviews records, the quality screen |
| `officer@` | ADMINISTRATIVE_OFFICER |
| `accountant@` | ACCOUNTANT: fees and payment review |
| `collector@` | COLLECTOR |
| `inspector@`, `inspector2@` to `inspector4@` | FIELD_INSPECTOR, who filed most of the register |
| `viewer@` | VIEWER («مشاهد فقط»): the head's read-only account. Reads the dashboard, the reports and the register, changes nothing, and is never shown a رقم مرجعي |

The synthetic register includes the cases the screens have to handle: every
47th citizen has no phone of their own and is reached on the previous person's
number («رقم للتواصل»), and `pnpm db:seed:census` records some damage readings
«غير صالحة للسكن», some with a re-inspection day (always ahead: the schema
refuses a day already gone), so the fee hold and «بانتظار إعادة الكشف» have
something to show. Its field inspector's «تأكيد الشغور» is a report (D8c), and the
admin confirms every other one, so «شغور بحاجة إلى تأكيد» has reports to show. The seeds add to what is there and never rewrite it, so a
database seeded before 2026-10-06 shows neither until it starts over (§0.4).

The seed prints the `admin@` TOTP secret: add it to an authenticator app to get
the 6-digit code. It is random and generated per machine, so yours differs from
a teammate's. If someone resets the admin's 2FA in the app, the seed says so
instead, and the account signs in with the password alone. Every other account
signs in with the password alone.

Step 5 prints four `AWS_REGION/S3_CADASTRE_BUCKET not set` warnings. That is
correct: the import would otherwise upload over the **real** cartography bucket.
Keep every `AWS_*`, `S3_*` and `SUPABASE_*` variable out of `.env` and out of
your shell.

### 0.2 Checking it

```bash
pnpm db:status:local          # expect: 2 provisioned, ✓ Already up to date
docker compose exec postgres psql -U appuser_local -d municipality_db_local \
  -c "select slug, \"adminPathSegment\" from public.tenants"
docker compose exec postgres psql -U appuser_local -d municipality_db_local \
  -c "select kind, count(*) from tenant_albazourieh.users group by kind"
```

A GUI client (Navicat, DBeaver, pgAdmin) connects to host `127.0.0.1`, port
`5434`, database `municipality_db_local`, user `appuser_local`, password
`localdev`. Give it its own saved connection, named so it cannot be confused
with the tunnelled staging and production ones.

### 0.3 After pulling new migrations

```bash
pnpm db:status:local          # lists what is pending here
pnpm db:deploy:local          # applies registry + every municipality's tenant migrations
```

The same scanner and verification as production run here, so a migration that
fails or is refused on your machine would have failed or been refused there
too. Unlike staging, this database never carries migrations from other
people's branches.

### 0.4 Starting over

```bash
docker compose down -v        # deletes the database and the cache volumes
docker compose up -d --wait postgres redis
# then 0.1 steps 4 and 5
```

Nothing is lost that the seed cannot recreate, which is the point. Before a
risky experiment, keep a copy of the local database only:

```bash
docker compose exec postgres sh -c 'pg_dump -U appuser_local -Fc -f /tmp/before.dump municipality_db_local'
# … experiment …
docker compose exec postgres sh -c 'pg_restore -U appuser_local -d municipality_db_local --clean --if-exists /tmp/before.dump'
```

Both run inside the container, so no connection string is typed and none can
point at staging by mistake. The file stays in the container: it survives
`docker compose stop`, not `down`. The `sh -c '…'` wrapper is there because Git
Bash rewrites a bare `/tmp/…` argument into a Windows path before Docker sees
it. Don't redirect a dump to a file with `>` in Windows PowerShell 5.1, which
re-encodes binary output and corrupts it.

### 0.5 When the seed is not enough

The seed deliberately leaves out census buildings, units, occupancy, visits and
damage assessments, which are the map points. It also leaves out zones and
documents. It writes rows directly, so there is no audit trail for the seeded
filings, and a running backend may show cached dashboard and quality figures
for up to three minutes after seeding.

- **A filled map and سجل المباني:** `pnpm db:seed:census` (§0.5.1).
- **Map points by hand:** signed in as `admin@` or an inspector, add buildings
  on real parcels, then units and occupancy. This also exercises the audit
  trail and the census sync.
- **Volume** (paging, search, performance): `pnpm db:seed --citizens=10000`.
- **The census backfill** (`pnpm --filter @mechanization/backend backfill:buildings
  --slug albazourieh`, dry run unless `--apply`) turns property cards into
  census buildings with a pin on each parcel's survey point. It does not
  place pins where a building would stand. Prefer the census seed.
- **The Day3ati staff backfill** (`pnpm --filter @mechanization/backend
  day3ati:backfill-staff --slug albazourieh`, dry run unless `--apply`) reads one
  municipality's staff, creates or removes their Day3ati accounts in the role
  stored on each (`users.day3atiRole`, 0124), saves or clears each one's
  `users.day3atiUserId`, and refreshes the stored permissions from Day3ati's role
  list (`users.day3atiPermissions`). Run it once with `--apply` after the release
  that reads the stored role, so the existing News editors' Day3ati ids are known. It
  reads whichever database `apps/backend/.env` names and calls whichever Day3ati
  `DAY3ATI_*` names, so against the local database it would send seeded staff
  names to that Day3ati: run it for real only against staging, with a temporary
  env file and a tunnel. It prints ids and counts, never a name. On the
  production box there is no `ts-node` (a release installs runtime packages only)
  and `pnpm --filter` from the releases folder matches every old release: run the
  compiled script from the live release, which reads its `.env` link there:
  `cd /var/www/municipality-app-releases/current/apps/backend && node
  dist/scripts/day3ati-backfill-staff.js --slug <slug>` (then `--apply`).

The one thing this list does not contain is "copy it from staging".

#### 0.5.1 The census seed

```bash
pnpm db:seed:census                   # the register (as pnpm db:seed), then the census on top
pnpm db:seed:census --citizens=3000   # same --citizens as the base seed
```

About two minutes. It runs the base seed first (a no-op if already seeded),
then builds the census for every municipality with a cadastre. Zahle has none,
so it is skipped: a pin with no parcel to stand in would be an invented
coordinate. For Al-Bazourieh it writes:

- **6 zones**: the old centre and five sectors around it. Created first, so
  every building code carries its zone (`Z-3-1166-A`).
- **About 1,400 buildings, each pinned inside its real parcel outline.** Pins
  stand at least 2 m in from the parcel edge and 12 m from any other building
  on the parcel. The quality scan calls anything under 10 m a duplicate.
  - An apartment block for each group of apartment cards, floor by floor, with
    ground-floor shops or a columns floor, sometimes a basement, and flats for
    households not filed yet.
  - A house per house card, and a tent settlement where refugees filed tents.
  - About 35% more on parcels nobody has filed from: vacant, under
    construction, war-damaged, demolished.
- **The seeded households linked into their flats and houses.** About 1,300
  households, 1,580 occupancies. Owners and tenants carry the unit status
  their cards declare.
- **A census a few weeks in:** about a third of units not surveyed yet, plus
  visits (no answer, refused, inaccessible, partial), confirmed vacancies,
  UN-Habitat damage assessments (severe damage only where nobody lives), and a
  few ownership-dispute cases.
- **Registration dots:** every seeded card on a surveyed parcel gets the
  parcel's point, as filing does.

It goes through the app's own services — `ZonesService`, `BuildingsService.create`,
`CensusSyncService.syncRegistration`, `logVisit`, `confirmVacancy`,
`DamageService` — with every input parsed by the controller's schema. So the
census invariants hold: the dual occupancy record, unit status written with the
occupancy, the unit counts, and the claim rule. It prints three checks on
completion, all of which must read 0: pins outside their parcel, pins under
10 m apart, and linked flats without an occupancy.

A few households stay unlinked when their parcel has no room for another
building 12 m from its neighbours. The seed says how many. Re-running writes
nothing new. To go back to a map with no points, start over (§0.4) and run
`pnpm db:seed`.

### 0.6 What stops a mistake here

- `pnpm dev`, `pnpm start` and the backend's own `dev` script run
  `check.mjs local` first. It refuses to boot if `apps/backend/.env` names
  another database, role or address, mentions the staging or production
  database anywhere (comments included), or if a `DATABASE_URL`/`DIRECT_URL`
  exported in your shell would override the file.
- The check runs at launch. If you edit `.env` while `pnpm dev` is running,
  restart it.
- The seed refuses any database but `municipality_db_local` on this machine.
- `tenant:provision` registers a new municipality with every feature on and builds its schema through
  `TenantProvisioningService`, the path the System Admin console's `ProvisioningJob` runs too, writing
  `platform_audit_log` rows with no operator; `scripts/db/provision.mjs` still wraps it unchanged. A
  municipality the console creates is built by that job, every minute, on the process that runs the schedule,
  over `DIRECT_URL`: so the API's database role there must be allowed `CREATE SCHEMA` (**unverified** for staging
  and production, open item P3 of docs/platform-admin-plan.md §7).
- The other scripts in `apps/backend/src/scripts` (`staff:create`,
  `cadastre:import`, the backfills) have no guard of their own. They use
  `.env`, unless your shell overrides it. Run `pnpm db:check` before any of
  them, and never with a staging `DATABASE_URL` exported. `staff:create` also gives
  the new account a Day3ati role (`--day3ati-role`) and sends it to whatever Day3ati
  the `DAY3ATI_*` settings name.
- `platform:create-operator` writes a System Admin operator into the registry that
  `DATABASE_URL` names, and refuses to run without `PLATFORM_TOTP_KEY`. On the
  production box run it from the live release, as the backfill:
  `cd /var/www/municipality-app-releases/current/apps/backend && node
  dist/scripts/create-platform-operator.js --email <email> --name '<name>'`. It
  writes the operator only after a correct authenticator code.

---

## 1. The commands

```bash
pnpm db:check                 # validate every env file present. No network.
pnpm db:test                  # unit-test the guard itself
pnpm db:status:local          # what is pending on your local database, applies nothing
pnpm db:deploy:local          # apply to it
pnpm db:status:staging        # same for staging; reads .env.staging
pnpm db:status:production     # same for production
pnpm db:deploy:production     # CI only: a laptop has no .env.production; asks for the database name
```

The `db:*:staging` forms read `.env.staging`, which CI writes for each run. A
laptop has one only while someone is deliberately working on staging (§0,
[database.md](database.md#name-the-target)).

Every one of them names its target. There is deliberately no bare `db:deploy`
that reads ambient configuration and guesses.

Authoring a migration runs against the local database now, not staging:

```bash
pnpm db:migrate               # registry: prisma migrate dev --create-only
pnpm db:migrate:tenant        # tenant:  prisma migrate dev --create-only
```

`pnpm db:migrate` is for the registry. Tenant migrations are hand-written SQL
applied by the tenant migrator. Do not use `db:migrate:tenant`, even to draft:
it points Prisma's own engine at `public`, whose `_prisma_migrations` holds the
registry's history (**Unverified:** expected to report drift and offer to
reset `public`; reasoned, not run). Draft from the datamodel with
`prisma migrate diff` instead, as the `0001_init` header says
([database.md](database.md#a-hand-written-tenant-migration)). Apply with
`pnpm db:deploy:local`.

---

## 2. What stops a mistake

Seven checks, each one there because of a specific way this goes wrong.

**The env file must name the database and role the target is pinned to.** Both
connection strings are parsed, and a database name or role that differs from
the target's is a hard failure. Editing a dotenv file can no longer change which
database a command reaches — only naming a different target can.

For staging and production the host is deliberately *not* checked. Every
connection goes through a tunnel, so from the machine running the command, both
are `localhost`; a host check would pass either. The role is checked as well as
the database because it is the half the cluster enforces — `appuser_staging`
holds no `CONNECT` on `municipality_db`. `local` is the exception: it is not
tunnelled, so its URL must say `127.0.0.1:5434` (or `localhost:5434`), and a
`local` URL on the tunnel port is refused even with the right names.

**An env file may not mention an environment above it at all.** The staging
file may not mention production (`municipality_db`, `appuser`, the retired
Supabase production project). The local file may mention neither staging nor
production, including the retired Supabase staging project. Not even in a
comment. This catches the half-finished edit, and the duplicated key: on
2026-09-23 `apps/backend/.env` held a staging `DATABASE_URL` near the top and a
production one further down, and dotenv keeps the *last*.

**`pnpm dev` runs the check before it boots**, and so do `pnpm start` and the
backend's own `dev` script. The moment someone pastes a staging or production
connection string into `apps/backend/.env` — to read one row, to reproduce one
bug — the dev server stops starting instead of quietly attaching the whole
application to real data. The same check refuses a `DATABASE_URL` or
`DIRECT_URL` exported in the shell, which would otherwise win over the file
without the check ever seeing it.

**Anything that loses data blocks the deploy.** Pending migrations are scanned
(`scripts/db/destructive-sql.mjs`) before anything runs. A blocking statement
refuses to run without `--allow-destructive`, which only the manual
*Deploy production* workflow can pass; a heavy lock or a row rewrite prints a
warning and continues, because a backfill is expected to fill new columns and a
scanner cannot tell that from an overwrite. What blocks and what warns:
[database.md](database.md#destructive-changes-go-in-a-later-release). A `TRUNCATE` statement blocks, run
directly or as dynamic SQL (`EXECUTE 'TRUNCATE …'`); the word as a trigger event (`BEFORE TRUNCATE`,
`0103`'s guards on the append-only tables) or compared with `TG_OP` does not.

Every tool in `scripts/db` takes the `pg` client, the colours, `withClient` and its way of stopping
(`abort` for the deploy-side tools, `fail` for the local ones) from `scripts/db/lib.mjs`, and a tenant's
schema name from `scripts/db/tenant-schema-name.mjs` (the backend's rule, pinned by a spec). A read that
can only mean "not there yet" goes through `absentIfMissing`, which answers for a missing relation and
throws everything else: `provision.mjs` once read a refused login as "no municipality here".

The two local reset tools, `scripts/db/reset-local-money.mjs` and
`scripts/db/delete-local-citizens-and-buildings.mjs`, refuse any database but `municipality_db_local` on
loopback, and since `0103` switch its TRUNCATE guards off around their own TRUNCATE and on again, inside
their transaction (`scripts/db/truncate-guards.mjs`). Nothing else does that, and nothing may against
staging or production. Since `0108` both empty the old-debts tables too (`arrears_lines`,
`arrears_batch_citizens`, `arrears_batches`) with the bills: their keys onto a citizen are RESTRICT, so
the citizens' delete would otherwise be refused. Since `0121` the citizens tool also empties `citizen_request_answers`, first, for the same
reason; the forms themselves (`request_forms`, their versions and fields) are the municipality's configuration, not citizen data, and stay.

**Production only accepts migrations staging has already applied.** The deploy
reads staging's migration history, from `.env.staging` and nothing else, and
refuses anything staging has not seen. This is what turns "we have a staging
environment" into "staging is load-bearing". Until 2026-09-25 it would fall
back to `apps/backend/.env` when `.env.staging` was missing, which was harmless
while that file named staging. It now names your local database, which must
never vouch for production.

**Production needs the database name typed out.** Interactively, you type
`municipality_db` at a prompt; in CI, `--confirm=municipality_db` must match, so
a command copied from the staging runbook cannot fire at production.

**The restore drill refuses any pinned database.** `verify-restore.mjs` only
restores onto a loopback address — but a tunnel *is* a loopback address, so it
also refuses any URL naming a pinned database or role, wherever it points:
production's, staging's, and the local one's. It drops `public` before
restoring, and a production dump restored into your local database would be
citizen data on a laptop.

None of this is a substitute for reading the SQL. It is a floor, not a ceiling.

---

## 3. The normal path

```
feature branch
    ↓  write the migration        docs/database.md, "Recipes"
    ↓  pnpm db:deploy:local       it runs against your local database (§0.3)
  PR → develop
    ↓  CI: lint · lint:unused · typecheck · test · db:test
  merge to develop
    ↓  Actions: Deploy staging     migrates staging (automatic)
  PR → main, merge
    ↓  Actions: Deploy Backend     1. CI and the dependency audit (ci.yml, called)
                                   2. migrate staging, then production (automatic)
                                   3. build, boot the candidate, cut over
```

Every push to `main` runs CI and the dependency audit first
([`ci.yml`](../.github/workflows/ci.yml), called as the workflow's first job,
SEC-09): if either fails, nothing is migrated and nothing ships. Branch
protection on `main` requires no status check, so before this a release merged
with CI red migrated production. It then migrates production **before** the
code that needs the migration ships, and ships nothing if the migration fails. The migration job is
[`migrate-database.yml`](../.github/workflows/migrate-database.yml). A GitHub
runner opens an SSH tunnel to the Lightsail box (runner port 5433 → the box's
5432), writes the env files from the environment's secrets (`db-production`
for a production run, `db-staging` for a staging-only one) for the length of
the job, and runs `scripts/db/deploy.mjs`: staging first, then production. The guard's checks all apply, unattended:

- the connection strings must name the pinned database and role;
- a live schema whose migration history is missing stops the run (see below);
- production must report at least one municipality, since zero means the read
  went to the wrong place;
- every production migration must already be on staging, and staging must have
  a municipality to have run tenant migrations on;
- data-losing DDL is refused;
- afterwards the registry and every tenant schema are read again and must have
  nothing pending.

The previous release keeps serving traffic until the cutover, so it runs
against the new schema for a few minutes. That is why the automatic path only
ever applies additive migrations (§4).

**How CI reaches the box** (SEC-09). The tunnel, the deploy and the rollback
each run OpenSSH on the runner with the key from `SSH_PRIVATE_KEY` and the host
keys from `SSH_KNOWN_HOSTS` (`StrictHostKeyChecking yes`), never a third-party
action. The deploy streams the release over the session (`cat >`, so the box
needs no SFTP) into `releases/<name>-upload/`, then runs its boot-and-cut-over
script as the session's command, exactly as the action it replaced did. Every
`uses:` is pinned to a commit SHA with its version in a comment; a bump is a
reviewed change to that line. Every workflow's `GITHUB_TOKEN` is
`contents: read`, and none asks for `id-token: write`: the pre-migration backup
signs in with `db-production`'s access keys (§5), not through OIDC. A deploy
and a rollback share the concurrency group `production-deploy`, so neither
starts while the other runs (before, the rollback named a group the deploy did
not use). Changing `migrate-database.yml` triggers **Deploy staging** on the
merge to `develop` (its `paths`): a no-op when staging has nothing pending.

### The manual workflow

Actions → **Deploy production** is for the two things that never happen
automatically:

- **A dry run.** Type `municipality_db`, leave `dry_run` on. It lists what is
  pending on staging and production and changes nothing. Production's report
  fails for anything staging still lacks; a real run migrates staging first.
- **The contract step** of an expand/contract change (`DROP COLUMN`, `RENAME`, a
  type change), with `allow_destructive` ticked. Confirm a backup exists first
  (§5).

Afterwards `curl https://<api>/api/v1/health/ready` should return
`{"status":"ready"}`.

### When the migration history is missing

The databases on the Lightsail box are restores of the Supabase ones, so each
one's schema and its migration history arrived together in the dump. Each has
two histories: `public._prisma_migrations` for the registry (one migration,
`0001_init`), and `tenant_<slug>._tenant_migrations` inside each municipality's
own schema. The tenant migrator reads only the second.

If a history did not survive, `deploy.mjs` refuses before running anything:
"holds a live schema but not the history of how it got there". Re-running the
migrations would re-create tables that already hold citizens' records. The
repair is a production data correction, not a deploy:

1. Prove the schema matches the migrations: every migration's objects exist, in
   the right schema.
2. Record the history in a guarded, reviewed transaction: the folder names into
   `"<schema>"._tenant_migrations`, or `prisma migrate resolve --applied 0001_init`
   for the registry, and nothing else.

**Never `prisma migrate resolve` for tenant migrations**, and never `prisma
migrate deploy --schema …/tenant/schema.prisma`. Both aim at `public`: the first
writes rows the tenant migrator never reads, and the second runs tenant DDL in
the registry's schema and then blocks every later deploy with P3009.

---

## 4. Schema changes that cannot lose data

The rules are in [database.md](database.md#migrations); this section explains
the pattern behind them.

The scanner blocks destructive DDL; this is the discipline that means you rarely
need to unblock it. It is the **expand/contract** pattern (also called parallel
change), and it is the standard answer to schema changes on a live database.

A rename, done wrong, is one migration: `ALTER TABLE … RENAME COLUMN a TO b`.
Between that statement committing and the new code being live, every running
instance is querying a column that no longer exists. Done right it is three
releases:

**Expand** — add the new thing, change nothing about the old. Add column `b` as
nullable. The running application does not know it exists, and nothing breaks.

**Backfill** — fill `b` from `a` in batches, and deploy code that writes to
both and reads from `b` with a fallback to `a`. Both shapes are now correct, so
a rollback at any point is just a redeploy.

**Contract** — a release later, once nothing reads `a` and you have watched it
in production for a bake period, drop `a`. This is the one migration that runs
with `--allow-destructive`, and by then the flag is an accurate description of a
deliberate act rather than a way past an error message.

The same three steps cover retyping a column, splitting a table, and making a
column `NOT NULL` (add the constraint `NOT VALID`, backfill, then `VALIDATE`,
which takes a far weaker lock).

Two further rules for this codebase, whose home is
[database.md](database.md#migrations):

- **Indexes on tenant tables want `CREATE INDEX CONCURRENTLY`**, which the
  migrator's per-migration transaction cannot run; today a plain index, its lock
  justified in the header
  ([How tenant migrations run](database.md#how-tenant-migrations-run)).
- **Migrations are immutable once applied anywhere.** Fix forward
  ([Applied migrations are immutable](database.md#applied-migrations-are-immutable)).

### Rollback

There are no down-migrations here, by design. A down-migration is code that has
never run, being asked to work on the worst day. The rollback plan is:

- **Bad code, good schema** — redeploy the previous build. This works because
  expand/contract keeps the schema compatible with the release before it —
  except when the bad release has written an enum value the previous build does
  not know: that build's Prisma client throws on those rows, so roll forward.
  This is why a new value reaches `main` a release ahead of the code that writes
  it ([database.md](database.md#release),
  [gotchas.md](gotchas.md#the-previous-build-cannot-read-a-value-it-does-not-know)).
- **Bad schema** — write a forward migration that corrects it.
- **Data loss** — restore. See below.

---

## 5. Backups

Two kinds, kept apart:

- **Day-to-day backups of the Lightsail box are taken on the AWS side**, by
  DevOps, outside this repository. Nothing here schedules them or can see them.
- **A pre-migration backup of production** is taken by the migration pipeline
  itself, right before it applies a migration, so a migration that damages data
  can be undone from the moment before it ran. The rest of this section is
  about that one.

Retired in September 2026, when the database moved to Lightsail:

- the nightly backup workflow. It was built for Supabase and Cloudflare R2,
  never produced a backup after the move, and was deleted (`f1fa901`);
- the in-app **Backup & restore** settings page, which downloaded a
  municipality's snapshot to the admin's computer and could write one back over
  the live register. Its tab went first and its two routes were left
  unregistered; `BackupController`, `BackupService` and `BackupSection` were
  then deleted (DEAD-10, decision U-11 of 2026-11-29), with
  `apps/backend/backups/dump-tenant.js` (DEAD-11). Backups are this pipeline's.
- the API's Vercel runtime (DEAD-09) and the Supabase adapters (DEAD-08). The
  box's `.env` may still hold `CRON_SECRET` and `SUPABASE_*` lines: `envSchema`
  strips them and nothing reads them, so they can be deleted there.

### The pre-migration backup

It runs inside [`migrate-database.yml`](../.github/workflows/migrate-database.yml),
after staging has been migrated and before production is, and **only when
production has something pending**. `deploy.mjs production --check` (run by
the workflow; not a package script) answers that with its exit code: 0 up to
date, 3 pending, anything else refused. Most pushes to `main` apply nothing and take no backup.

```
dump → prove it restores → encrypt → upload (write-once, checksummed) → migrate
```

Every arrow is a gate. If any step fails, production is not migrated and the
code is not deployed.

- **It cannot write to production.** `scripts/db/backup.mjs` opens every
  connection, its own and `pg_dump`'s, read-only, and aborts unless the server
  confirms it.
- **The counts are exact.** The counts in the manifest and the rows in the dump
  are read from one database snapshot (`pg_export_snapshot`, then
  `pg_dump --snapshot`), so a restore must reproduce every count exactly, not
  "at least".
- **It is restored before it is trusted.** `scripts/db/verify-restore.mjs`
  restores the real dump into a throwaway Postgres 17 container on the runner
  and checks every schema, every count and every tenant's migration list. It
  refuses any address naming a pinned database or role, and any host that is
  not loopback. There is no override flag.
- **It is encrypted to a key CI does not hold.** `age`, to
  `BACKUP_AGE_PUBLIC_KEY`. The private key is held offline by DevOps. The
  plaintext dump exists only on the runner, and is shredded as soon as it is
  encrypted, or by the cleanup step if a step before that failed.
- **The pipeline never overwrites or deletes.** Each file is uploaded with
  `--if-none-match '*'` (S3 refuses to replace an existing object) and
  `--checksum-sha256` (S3 refuses bytes that do not match, and the stored
  checksum is compared again). It calls nothing but `PutObject`. Retention is a
  bucket lifecycle rule, not something the pipeline can shorten. **The
  credential can do more than the pipeline does:** as of 2026-09-25 the IAM
  user holds `s3:PutObject`, `s3:GetObject`, `s3:DeleteObject` and
  `s3:ListBucket` on the whole bucket, `daily/` included. DevOps accepted that to ship; step 3 is the
  policy it should be narrowed to.

Where it lands:

```
s3://nestjs-db-backups-687326766003-eu-west-3-an/pre-migrate/production-municipality_db-<time>-<commit>/
    <base>.dump.age         the register, encrypted
    <base>.manifest.json    schemas, exact counts, migrations, restore order
    <base>.dump.sha256      checksum of the plaintext dump
```

| Covered | Not covered |
| --- | --- |
| The registry (`public`) and every `tenant_*` schema, discovered at run time: rows, sequences, triggers, the audit trail, staff password hashes (`users.passwordHash`) | Document and cadastre **files** (objects in the S3 documents and assets buckets; the rows naming them are covered) |
| | Postgres roles and passwords, the server `.env`, nginx, pm2, GitHub and Vercel settings |
| | Staging (a test environment; the backup protects production) |

Schemas are **discovered**, not listed. This is the one place the "allowlist,
never discover" rule in [database.md](database.md#moving-data-between-environments)
inverts: that rule governs data *leaving*, where a discovered table is
incident 4 in [incidents.md](incidents.md). A backup's failure
mode is the opposite: a table nobody remembered to add, found missing on the day
it was needed.

### One-time setup (DevOps)

1. **The age key.** On a machine that is not CI and not a laptop that travels:
   `age-keygen -o backup-key.txt`. The public key (`age1…`) goes in the
   `BACKUP_AGE_PUBLIC_KEY` secret of `db-production`. The private key never goes
   into GitHub, the server or this repository. **Losing it loses every backup**;
   there is no recovery path.
2. **The IAM user `lightsail-db-backup`.** The pipeline signs in with its
   access keys, stored as `AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY` in
   `db-production` **only**. Not in `db-staging`: that environment admits the
   `develop` branch, so any workflow pushed to `develop` could read them, and
   staging takes no backup, so nothing there uses them. The keys do not expire;
   rotate them by creating the new key, updating the two secrets, then
   deactivating the old key once a backup has uploaded with the new one.
3. **The user's permissions policy**, write-only, one prefix. Not applied yet
   (see above), and until it is, a leaked key can read and delete every
   backup in the bucket:

   ```json
   {
     "Version": "2012-10-17",
     "Statement": [{
       "Effect": "Allow",
       "Action": "s3:PutObject",
       "Resource": "arn:aws:s3:::nestjs-db-backups-687326766003-eu-west-3-an/pre-migrate/*"
     }]
   }
   ```

   If the bucket encrypts with a customer-managed KMS key, the user also needs
   `kms:GenerateDataKey` on that key. Anything broader than this policy (read,
   list, delete, other prefixes such as `daily/`) is more than the pipeline
   needs, and would let a leaked key read or destroy backups.
4. **Retention, 90 days**, as a lifecycle rule on the `pre-migrate/` prefix.
   `put-bucket-lifecycle-configuration` **replaces the bucket's whole lifecycle
   configuration**: read the existing one first
   (`get-bucket-lifecycle-configuration`) and add this rule to it, or the rules
   that expire your other backups are silently removed.

   ```json
   { "ID": "pre-migrate-90-days", "Filter": { "Prefix": "pre-migrate/" },
     "Status": "Enabled", "Expiration": { "Days": 90 } }
   ```

   On a versioned bucket, add `"NoncurrentVersionExpiration": { "NoncurrentDays": 90 }`
   too, or expired backups are kept as hidden versions.

Until steps 1–3 are done, a push to `main` with nothing pending works as
normal, and one **with** a migration pending stops before migrating: "Production
has migrations pending and … is not set … Nothing was migrated."

**Do not schedule the AWS-side `pg_dump` over deploys.** A dump holds
`ACCESS SHARE` on every table while it runs, so a migration's `ALTER TABLE`
queues behind it, and every query arriving after that queues behind the
`ALTER`. The site stalls until the dump finishes.

### Restoring

Restoring is deliberately not automated. Decrypt with the offline private key,
and restore into a **new, empty** database first, never over the live one:

```bash
age -d -i backup-key.txt -o restore.dump <base>.dump.age
pg_restore --list restore.dump                     # read before you write
createdb -O appuser municipality_db_restore
psql -d municipality_db_restore -c 'DROP SCHEMA IF EXISTS public CASCADE'
pg_restore --no-owner --no-privileges --exit-on-error \
  -d municipality_db_restore restore.dump
```

**Then verify, do not assume ([CLAUDE.md](../CLAUDE.md#how-to-work-here)).** Compare every
count in `<base>.manifest.json` against the restored database. Only then decide
what to move back into production, and how. Usually one municipality, one
table, or a set of rows, because a whole-database swap discards every write
made since the dump was taken. The manifest carries these steps in its
`restoreOrder` field, because during a recovery the manifest is the file you
have to hand and this document may not be. Delete `restore.dump` afterwards: it
is the whole register in plaintext.

Archives taken before tenant migration `0048` (none from this pipeline; every
database is past it) do not restore with plain `pg_restore`: `search_compact`
called `search_normalize` unqualified. Convert to SQL, qualify the one call, and
load that instead:

```bash
pg_restore --no-owner --no-privileges -f restore.sql <archive>.dump
perl -0pi -e 's/(AS \$\$\s*\n\s*SELECT replace\()search_normalize\(/$1tenant_<slug>.search_normalize(/' restore.sql
psql "$TARGET" -c 'DROP SCHEMA IF EXISTS public CASCADE'
psql "$TARGET" -v ON_ERROR_STOP=1 -f restore.sql
rm -f restore.sql
```

---

## 6. Secrets

| Where | What |
| --- | --- |
| `apps/backend/.env` | The local database (`localdev`, not a secret) and a `JWT_SECRET` generated on that machine. Gitignored. Contents: §0.1. |
| `.env.staging` in `apps/backend` | Staging credentials. Gitignored. Written by CI per run; on a laptop only while working on staging, then deleted. |
| GitHub → Environments → `db-staging` | `STAGING_DATABASE_URL`, `STAGING_DIRECT_URL` |
| GitHub → Environments → `db-production` | `PRODUCTION_DATABASE_URL`, `PRODUCTION_DIRECT_URL`, **plus** the two `STAGING_` ones: a production run migrates staging first and checks its history. **Plus** `BACKUP_AGE_PUBLIC_KEY`, `AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY` for the pre-migration backup (§5); the AWS keys belong in `db-production` only. Without them, a push with a migration pending stops before migrating. |
| GitHub → repository secrets, **to move** | `SSH_HOST`, `SSH_USER`, `SSH_PRIVATE_KEY`, `SSH_KNOWN_HOSTS`: the tunnel, the deploy and the rollback all use the four. A repository secret is readable by a workflow on any branch, so they belong in `db-production` (the deploy, the rollback, a production migration) **and** `db-staging` (a staging migration from `develop`), with the repository copies deleted (docs/security.md, Known gaps). The workflows already name those environments (SEC-09); until the secrets move, the repository copies answer. |

The database URLs name the **runner's end of the tunnel**, not the box. The
`DIRECT_URL` is the same string, since there is no connection pooler:

```
PRODUCTION_DATABASE_URL  postgresql://appuser:<pw>@localhost:5433/municipality_db
STAGING_DATABASE_URL     postgresql://appuser_staging:<pw>@localhost:5433/municipality_db_staging
```

URL-encode `@ : / ? #` in a password. The `*_SUPABASE_URL` and
`*_SERVICE_ROLE_KEY` entries left from before the move are read by nothing and
can be deleted.

**`SSH_KNOWN_HOSTS`** is the box's public host keys. The tunnel checks the
server against them before it sends a database password, and refuses to open
without them: every runner is a fresh machine, so "trust the first key seen"
would trust whatever answered at that address. Take the lines from the box
itself, not from a network scan:

```bash
for f in /etc/ssh/ssh_host_*_key.pub; do echo "<SSH_HOST value> $(cut -d' ' -f1,2 "$f")"; done
```

The first word of each line must be exactly what `SSH_HOST` holds. A rebuilt
box has new keys: update both secrets together, or every deploy stops at
"Host key verification failed", which is the point.

`db-production` has **no required reviewer**, only a branch policy (protected
branches; read from the GitHub API on 2026-10-03 and again on 2026-11-28):
migrations run unattended on every push to `main`, and so does the deploy job,
which runs in the same environment since SEC-09. Decided 2026-11-28 (U-12):
no approval on the deploy beyond the one human review the release PR to `main`
already needs. Reinstating a reviewer would hold each push twice, at the
migration and at the deploy, even when nothing is pending. A rollback runs in
`db-production` too, so one dispatched from a branch that is not protected is
refused before it starts.

The `db-` prefix is not decoration. The Vercel integration creates its own
environments in this repository — `Production – mechanization-api` (from the
retired API project), `Preview – mechanization-web` and so on — which report
the status of *code* deployments. These two gate *database migrations*. **Do not add protection
rules to the Vercel-created ones**: a required reviewer there starts holding
every site deploy for approval, which is not what anyone intended and is
confusing to diagnose.

There is no `.env.production` in `apps/backend`, and on a working laptop there
should not be one. A copy of the production database password on a developer's
disk is a credential with no expiry, no audit trail and no revocation path.
**Undecided:** there is no break-glass procedure in the repository for when CI
is down and production is broken. The last one was written at the top of
`.env.production.example`, which was deleted in `c4efe07` and predates the
move to Lightsail. Ask before improvising one, and whatever is agreed, the
file is deleted afterwards.

`JWT_SECRET` **must differ between staging and production.** Sharing it means a
token minted by staging is accepted by production.

`PLATFORM_JWT_SECRET` and `PLATFORM_TOTP_KEY` (the System Admin console's operator
realm) live in the API host's `.env` beside it, made by a person, different on
staging and production, and `PLATFORM_JWT_SECRET` never equal to `JWT_SECRET`. The API
refuses to start in production without both, so the deploy's candidate check fails
rather than the console quietly disappearing ([security.md](security.md#secrets-at-rest)). The order the
console's releases go out in, what must be true before each, and the staging pass (walked on `develop` and the local stack, 2026-12-10) are in
[platform-admin-runbook.md](platform-admin-runbook.md) (a pointer only: nothing in it has been run).

### The API host and Vercel

The API no longer runs on Vercel; Vercel hosts the portal only. Where the API
host keeps its configuration, and the rule for both surfaces (every variable
that names an API, a database, a bucket or a signing secret is scoped to
**one** environment), are in
[security.md](security.md#configuration-this-repository-cannot-see). Incident 5
in [incidents.md](incidents.md) is why.

**Retired, kept for history:** the API used to run as the Vercel project
`mechanization-api`. Every variable on it was scoped `[production, preview]`,
which meant every pull-request preview deployment read and wrote the production
database. These five were split. **Unverified:** whether that project still
exists; if it does, its variables still name databases and secrets, and they
must be deleted or kept split:

| Variable | Production scope | Preview scope |
| --- | --- | --- |
| `DATABASE_URL` | `thbgwfbcqdougbjvgvyw` | `lzgbjcwtzqyrbeoolvdz` |
| `DIRECT_URL` | `thbgwfbcqdougbjvgvyw` | `lzgbjcwtzqyrbeoolvdz` |
| `SUPABASE_URL` | `thbgwfbcqdougbjvgvyw` | `lzgbjcwtzqyrbeoolvdz` |
| `SUPABASE_SERVICE_ROLE_KEY` | production key | staging key |
| `JWT_SECRET` | production secret | staging secret |

**Unverified**, as last recorded: on the portal project `mechanization-web`,
`NEXT_PUBLIC_API_URL` is shared between preview and production, so preview
builds of the portal call the production API. That breaks the rule above.

---

## 7. Sources

The practices above are the common industry ones, not invented here:

- [Managing Environments — Supabase](https://supabase.com/docs/guides/deployment/managing-environments)
  — separate projects per environment, migrations applied by CI, one-directional
  flow local → staging → production.
- [Expand and Contract](https://www.tim-wellhausen.de/papers/ExpandAndContract/ExpandAndContract.html)
  and [Parallel Change](https://medium.com/@jasminfluri/expand-and-contract-method-for-database-changes-414d236f236f)
  — the three-release pattern in §4.
- [Deploying database changes with Prisma Migrate](https://www.prisma.io/docs/orm/prisma-client/deployment/deploy-database-changes-with-prisma-migrate)
  — `migrate deploy` in CI, never `migrate dev`; immutable migration history.
- [Zero-downtime schema migrations in PostgreSQL](https://medium.com/@antoniodipinto/zero-downtime-schema-migrations-in-postgresql-c138017e7f90)
  — `lock_timeout` and `statement_timeout` on migration sessions, `NOT VALID`
  then `VALIDATE`, `CREATE INDEX CONCURRENTLY`.
