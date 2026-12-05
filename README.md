# Mechanization (منظومة المكننة البلدية)

Last verified against the code: `feat/platform-tenants-api` (on `feat/platform-operator-auth` with `feat/tenant-cache-eviction` merged in): `tenant:provision` over the provisioning service shared with the System Admin console, a reserved slug refused, 2026-12-04; `feat/platform-operator-auth` (on `feat/platform-shared-schemas`): `platform:create-operator`, the System Admin console's operators, 2026-12-04; `feat/day3ati-staff-roles` (on `chore/migration-0124`, `develop@c453c379`): `staff:create --day3ati-role`, the Day3ati role chosen in the staff form, 2026-12-02; `fix/day3ati-staff-create-sync` (on `develop@a0bfcec9`): `staff:create` sends the new account to Day3ati, 2026-12-01; `feat/complaints-integration` (on `develop@a0bfcec9`): the Day3ati staff backfill covers complaints officers, 2026-12-01; `chore/cleanup-dead-08-12` (on `chore/cleanup-dead-01-05-15-17`, #260): `@supabase/supabase-js` out of the backend's dependencies (DEAD-08), the backend's Vercel files deleted (DEAD-09); no command, setup step or onboarding step here changed, 2026-11-29; `chore/cleanup-dead-01-05-15-17` (on `refactor/cleanup-arch-15-16-21-22-24`, #259): the backend's `test:e2e` script gone (DEAD-03); no command here changed, 2026-11-29; `refactor/cleanup-arch-15-16-21-22-24` (on `refactor/cleanup-arch-10-14-err-03`, #258): Node 24 from `.nvmrc`, the shared-schemas tests in `pnpm test`, `pnpm check:parity` (ARCH-21, ARCH-22, ARCH-24), 2026-11-28; `refactor/cleanup-god-06-10` (on `refactor/cleanup-god-01-05-arch-03`, #253, with #198 merged in): `pnpm db:seed:census` unchanged in use (its services rewired, GOD-06), 2026-11-27; `fix/cleanup-sec-10-dead-18-dry-01` (on `develop@5bf5856`): `pnpm lint:unused` under Test (DEAD-18), 2026-11-24; `fix/review-follow-ups` (on `develop@e8bb71f`): `--reset-totp` clears the TOTP lockout, 2026-11-20; `feat/day3ati-staff-sync` (on `feat/day3ati-token-service@c10c166`): the `day3ati:backfill-staff` script and the News accounts it creates, 2026-11-20; `fix/pr88-review` (on `develop@be4f053`), 2026-10-06; the frontend dev server on Turbopack, `develop@4634bdb`, 2026-10-15.

A registration system for Lebanese municipalities: the citizen register, the
building and unit census, the cadastre map, fees and payments. Each
municipality's data lives in its own Postgres schema. A NestJS API
(`apps/backend`) serves a Next.js staff dashboard and citizen portal
(`apps/frontend`), with contracts shared through `packages/shared-schemas`.

The tenant schemas hold national ID numbers, addresses, phone numbers and
residency and refugee status. Read [CLAUDE.md](CLAUDE.md) before you change
anything that touches a database.

## Prerequisites

- Node 24, the major in `.nvmrc` (`nvm use` / `fnm use` read it; CI, the deploy and the Dockerfiles read it too, decided 2026-11-28). `engines` asks for 24 or later.
- pnpm 9.12.0, as pinned in `packageManager` (Corepack picks it up).
- Docker Desktop, for the local Postgres 17 and Redis.

## Setup

```bash
pnpm install --frozen-lockfile
pnpm --filter @mechanization/shared-schemas build
pnpm db:generate

# Create apps/backend/.env and apps/frontend/.env.local first.
# Their contents: docs/database-environments.md §0.1, "The env files".
pnpm db:check                                  # expect: local → appuser_local@127.0.0.1:5434/municipality_db_local
docker compose up -d --wait postgres redis     # the local database and cache
pnpm db:deploy:local                           # the registry migration (later: every municipality's too)
pnpm db:seed                                   # 2 municipalities, the real parcel map, every staff role, synthetic citizens
```

`pnpm db:seed` prints the staff logins. `pnpm db:seed:census` adds buildings,
units and map points on top.

`apps/backend/.env` points at a Postgres 17 container on your own machine
(`127.0.0.1:5434`) that holds seeded, synthetic data only. `pnpm dev` refuses
to start if the file names staging or production. Never load a copy of either
into it. Details, logins and the reset procedure:
[docs/database-environments.md](docs/database-environments.md#0-the-local-database).

## Run

```bash
pnpm start    # starts Postgres and Redis in Docker, builds the shared package once, runs both apps
pnpm dev      # runs both apps; the database must already be up
```

- Backend only: `pnpm --filter @mechanization/backend dev` (port 4000).
- Frontend only: `pnpm --filter @mechanization/frontend dev` (port 3000, Turbopack).
- `pnpm dev` does not rebuild `packages/shared-schemas`. When you edit it, keep
  `pnpm --filter @mechanization/shared-schemas dev` running alongside.
- Redis is optional: with `REDIS_URL` unset or unreachable, `RedisCacheService`
  serves from its in-memory tier.
- `docker compose up --build` runs the database, Redis, backend and frontend in
  containers. The database must already be migrated and seeded. Document
  storage (S3) is deliberately not configured locally, so document views fail
  instead of reaching the real bucket.

## Test

```bash
pnpm lint
pnpm lint:unused                              # unused files, exports, dependencies (knip); fails on new ones
pnpm typecheck
pnpm --filter @mechanization/backend test     # integration suites skip without TEST_DATABASE_URL
pnpm --filter @mechanization/frontend test
pnpm db:test                                  # the database target guard and migration scanner
pnpm build:check                              # a production frontend build that leaves .next alone
```

The backend integration suites drop and rebuild schemas in whatever database
`TEST_DATABASE_URL` names. Run them only against a throwaway Postgres 17
container: [docs/database.md](docs/database.md#test-a-migration-on-a-throwaway-postgres-17).

## Onboarding a municipality

On your local database, two deliberate steps. Provisioning creates the schema
and applies every tenant migration; it creates no account. The second step
makes the municipality reachable.

```bash
pnpm --filter @mechanization/backend tenant:provision \
  --slug <slug> --name <name> --name-ar <name-ar> --prefix <prefix>

pnpm --filter @mechanization/backend staff:create \
  --slug <slug> --email <email> --password '<password>' \
  --first-name <name> --last-name <name>
```

**On staging and production a municipality is onboarded from the System Admin console**
(«بلدية جديدة»: its names, its identifier and the features it starts with; the console
watches the set-up until READY, [docs/platform-admin-runbook.md](docs/platform-admin-runbook.md)). Its
first administrator is still made on the server with `staff:create`. `tenant:provision` is the
**fallback**, and what your local database uses: it runs the same steps as the console's
provisioning job (the registry row with every feature on, the schema, every tenant migration, then
READY), refuses a slug the system keeps for itself (`platform`, `api`), and running it again is safe.

`staff:create` creates a `SUPER_ADMIN` unless you pass `--role` (any role the
register knows, `STAFF_ROLE` in the shared schemas: `--role VIEWER` is «مشاهد فقط»,
the municipality head's read-only account). For a
`SUPER_ADMIN` it issues an authenticator secret, already confirmed, and prints
it once with an `otpauth://` URI, so that account needs a code from its first
sign-in. Hand it to its owner over a channel you trust, then delete it. If it
never arrives, reissue it with `--reset-totp`; nothing reads it back out of the
database. A reissue also clears the account's lockout after wrong codes (`0101`),
so it is the way back in for an administrator who locked themselves out. Staff added later come from the dashboard, and a `SUPER_ADMIN`
created there gets its enrolment secret in the same response.

When the four `DAY3ATI_*` settings are set, an account given a Day3ati role
(«حساب على دعيتي» in the staff form, one of the roles Day3ati lists for the
municipality) gets that account on Day3ati as it is created or changed. From the
dashboard the administrator chooses the role; `staff:create` gives the role the
form would suggest (`news_editor` for an administrator or administrative officer)
when Day3ati lists it, or the one `--day3ati-role <key>` names, `none` for none,
and prints what Day3ati answered and the command to run again if it did not take
the account.
Without that account News refuses them («لا يملك حسابك صلاحية الوصول إلى الأخبار»,
Day3ati's `oauth.invalid_grant`). Staff who existed before are brought across with
`pnpm --filter @mechanization/backend day3ati:backfill-staff --slug <slug>`
(a dry run; add `--apply` to send).

**The server does not require 2FA for a `SUPER_ADMIN`.** An admin whose factor
was disabled or never confirmed signs in with the password alone
(`staff-login.spec.ts`). Whether it should be mandatory is an open decision:
[docs/security.md](docs/security.md).

Both scripts read `apps/backend/.env`, which is pinned to the local database.
There is no supported way to onboard a municipality onto staging or production
from a laptop: production credentials never sit on a developer machine, and no
workflow provisions one yet. `scripts/db/provision.mjs` (not a package script)
is the guarded wrapper for a named target. Ask before you use it.

## The System Admin console's operators

The console's operator signs in at `/api/v1/platform/auth` with a password and an
authenticator code, and is made only from the server's terminal:

```bash
pnpm platform:create-operator --email <email> --name '<display name>'
pnpm platform:create-operator --email <email> --reset-totp      # a new authenticator
pnpm platform:create-operator --email <email> --reset-password
pnpm platform:create-operator --email <email> --disable          # or --enable
```

It asks for the password twice without echo, prints the `otpauth://` address once,
and writes the operator only after a correct code. It needs `PLATFORM_TOTP_KEY`
(the secret is stored encrypted with it) and writes to the registry `DATABASE_URL`
names. A new factor, a new password and a disable end every session. Without
`PLATFORM_JWT_SECRET` and `PLATFORM_TOTP_KEY` the console is off (its routes answer
404), which is the default on a developer machine; production requires both. On
the production box it runs from the live release's `dist/`, as the Day3ati backfill
does ([docs/database-environments.md](docs/database-environments.md) §0.6).

## Reissuing citizen references

`reissue-references` replaces every citizen رقم مرجعي in a municipality.
References minted before the CSPRNG fix came from `Math.random()`, and the
reference alone signs a citizen in, so that corpus is predictable. Reissuing
invalidates every printed receipt: announce it first.

```bash
pnpm --filter @mechanization/backend reissue-references --slug <slug> --dry-run
pnpm --filter @mechanization/backend reissue-references --slug <slug> --confirm <slug>
```

The dry run is the default. The real run prints an `old,new,name,phone` CSV to
stdout, which is the only record of whom to notify. That output is citizen data
and a list of live credentials: never commit it, never leave it on a laptop,
and delete it once the citizens are notified. Whether the script should print
it at all is undecided ([docs/security.md](docs/security.md#known-gaps)).
It reads `apps/backend/.env`, which is pinned to the local database, but has
no target guard of its own: never run it with a staging `DATABASE_URL` exported.

## Deploying

- **API**: AWS Lightsail, nginx in front of pm2.
  `.github/workflows/deploy-backend.yml` runs on every push to `main`. It
  migrates staging and then production (`migrate-database.yml`, which takes an
  encrypted pre-migration backup when something is pending), builds the
  backend, boots a candidate on port 4001, checks `/api/v1/health`, then
  switches the `current` release and reloads pm2. **A push to `main` migrates
  production**, unattended.
- **Staging migrations**: `.github/workflows/deploy-staging.yml`, on pushes to
  `develop` that touch the migrations or the database tooling.
- **Portal**: Vercel. The project is configured outside this repository;
  `apps/frontend/vercel.json` holds its install and build commands.

Runbooks: [docs/database-environments.md](docs/database-environments.md)
(environments, the migration pipeline, backups, secrets) and
[docs/deploy-vercel.md](docs/deploy-vercel.md) (the portal).

## Where the rules are

[CLAUDE.md](CLAUDE.md) is the hub, for people and agents alike: how to work
here, the commands, the non-negotiables, and which doc to read for which task.
[AGENTS.md](AGENTS.md) points other agents to it.
