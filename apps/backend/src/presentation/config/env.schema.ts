import { z } from 'zod';
import { APP_CONFIG } from '../../application/common/app.config';

/**
 * Accepted spellings for `SCHEDULER_ENABLED`. Anything outside this set is a
 * typo, and a typo here must not be *interpreted* — see `isSchedulerEnabled`.
 */
const TRUE_WORDS = new Set(['true', '1', 'yes', 'on']);
const FALSE_WORDS = new Set(['false', '0', 'no', 'off']);

/**
 * Does this process own the in-process `@Cron` schedule?
 *
 * Read directly from the environment rather than through `ConfigService`
 * because `AppModule`'s `imports` array is evaluated when the module file is
 * loaded — before Nest has built an injector, and therefore before any
 * provider exists to ask.
 *
 * **Unset means on:** the schedule runs. That default is deliberate — shipping
 * the flag must not be the reason a municipality's billing quietly stops, and
 * since the Vercel runtime went (DEAD-09) the in-process schedule is the only
 * thing that runs the jobs. Set it
 * explicitly the moment more than one long-lived backend process exists,
 * because two processes with in-process timers are two schedulers, and the
 * second one is not idempotent for free (OTP pruning is; billing is only
 * idempotent *per period*, not against a concurrent run of itself).
 *
 * An unrecognised value throws rather than defaulting either way. Defaulting
 * to `true` on a typo gives you a second scheduler you did not intend;
 * defaulting to `false` silently stops billing. Neither is a failure anyone
 * would notice, so the boot fails instead.
 */
export function isSchedulerEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  const raw = env.SCHEDULER_ENABLED;

  if (raw === undefined || raw.trim() === '') return true;

  const value = raw.trim().toLowerCase();
  if (TRUE_WORDS.has(value)) return true;
  if (FALSE_WORDS.has(value)) return false;

  throw new Error(
    `Invalid environment configuration:\n  SCHEDULER_ENABLED: expected one of ${[
      ...TRUE_WORDS,
      ...FALSE_WORDS,
    ].join(', ')} (got '${raw}')`,
  );
}

/** A blank string is "not set", so a bare `NAME=` line in a dotenv file is not a value. */
function optionalWhenBlank<T extends z.ZodType>(schema: T) {
  return z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
    schema.optional(),
  );
}

/** The Day3ati variables, which are configured together or not at all. */
const DAY3ATI_VARIABLES = [
  'DAY3ATI_API_BASE_URL',
  'DAY3ATI_TOKEN_URL',
  'DAY3ATI_CLIENT_ID',
  'DAY3ATI_CLIENT_SECRET',
] as const;

/** The platform operator realm's two secrets, which are configured together or not at all. */
const PLATFORM_SECRETS = ['PLATFORM_JWT_SECRET', 'PLATFORM_TOTP_KEY'] as const;

/** A lifetime as the platform settings write it: `10m`, `8h`, `7d`. */
const DURATION = /^\d+[smhd]$/;

/** 32 bytes, base64: an AES-256 key. */
function isAes256KeyBase64(value: string): boolean {
  return /^[A-Za-z0-9+/]+={0,2}$/.test(value) && Buffer.from(value, 'base64').length === 32;
}

/**
 * Boot fails on a missing or malformed secret rather than surfacing it as a 500
 * on the first request that needs it — a JWT secret that is silently `undefined`
 * produces tokens anyone can forge.
 */
const envSchema = z
  .object({
    /**
     * Required, with no default (security audit N-2, 2026-11-15).
     *
     * It decides whether an OTP response carries `devCode`, whether
     * `OTP_ENABLED=false` is allowed, whether S3 is demanded and whether SMS
     * bodies are logged, and every one of those relaxes outside `production`.
     * The default was `development`, so a host that forgot to set it ran with
     * all of them relaxed and said nothing. Unset now fails boot: a deploy has
     * to say what it is. Jest sets `test` itself; the Dockerfile and the local
     * `.env` block in docs/database-environments.md set theirs.
     */
    NODE_ENV: z.enum(['development', 'test', 'production'], {
      error: (issue) =>
        issue.input === undefined
          ? 'NODE_ENV is required — set production, development or test explicitly (unset used to read as development, which returns OTP codes in responses and lifts every production check)'
          : 'NODE_ENV must be one of production, development, test',
    }),
    PORT: z.coerce.number().int().positive().default(4000),

    /** The application's connection: the box's Postgres since September 2026, Supabase's pooler (pgbouncer) before. */
    DATABASE_URL: z.string().url(),
    /** Session-mode connection — migrations and DDL only. */
    DIRECT_URL: z.string().url(),

    /**
     * S3. Citizen identity documents live here now, and the cadastre geojson
     * with them — two buckets with deliberately opposite access postures:
     * documents has "Block all public access" on and is read through presigned
     * URLs only, cadastre is public-read because a parcel outline is a map, not
     * a person. Nowhere else may name a bucket or a region in a literal —
     * every caller reads them from here through `ConfigService` — because a
     * hardcoded name that drifts from the configuration is how a scanned ID
     * card ends up in the world-readable bucket instead of the private one.
     *
     * Optional at this level so a developer machine and the test suite still
     * boot without AWS credentials — neither touches S3, and demanding keys
     * from a laptop that will never call the API is the kind of guard people
     * learn to route around. Production is a different claim, and it is made
     * below: region and both buckets are required there, and unlike the SMS
     * rule that used to sit at the bottom of this file, these *can* fail for
     * the right reason — the S3 path works, and it is about to be the only one.
     */
    AWS_REGION: z.string().min(1).optional(),
    /**
     * `min(16)` is a shape check, not a strength one: an AWS access key id is
     * 20 characters, so anything shorter is a truncated paste rather than a
     * credential — and a truncated paste is much better caught at boot than as
     * an AccessDenied on the first document an officer tries to open.
     */
    AWS_ACCESS_KEY_ID: z.string().min(16).optional(),
    AWS_SECRET_ACCESS_KEY: z.string().min(1).optional(),
    /**
     * Only present with *temporary* credentials — SSO, an assumed role, an STS
     * export — which always arrive as a triple. The server signs with a
     * long-lived IAM user today, so this is unset there and that is correct.
     *
     * Declared rather than ignored because the adapters pass it through when it
     * is set: carrying two thirds of a temporary credential produces requests
     * without `x-amz-security-token`, which S3 rejects as InvalidAccessKeyId —
     * an error naming the access key, which is the one part that was right.
     */
    AWS_SESSION_TOKEN: z.string().min(1).optional(),
    /** Private bucket: identity documents. Presigned reads only, never a public URL. */
    S3_DOCUMENTS_BUCKET: z.string().min(1).optional(),
    /** Public-read bucket: cadastre geojson. Nothing that identifies a person goes here. */
    S3_CADASTRE_BUCKET: z.string().min(1).optional(),

    /**
     * Transactional mail — one message exists, the staff password reset.
     *
     * All optional, and unset is a supported state: the municipality has no
     * domain yet, and every provider wants one verified before it will deliver.
     * Until these are set, `sendStaffPasswordResetEmail` **refuses** rather than
     * falling back — an administrator sets the password directly instead. The
     * fallback that used to sit there went through Supabase Auth, whose token
     * check accepts any access token the project ever issued, and that was only
     * safe while local password writes were mirrored into it. They are not any
     * more, so the fallback would have been a standing way to rewrite a staff
     * password with a credential the app can no longer revoke.
     *
     * No production requirement, which is the §8.7 rule rather than a quote of
     * it: refusing the boot would take the whole register offline over a
     * feature that has a working manual substitute.
     */
    SMTP_HOST: z.string().min(1).optional(),
    /** 587, the submission port (STARTTLS); 465 is implicit TLS. */
    SMTP_PORT: z.coerce.number().int().positive().max(65535).default(587),
    SMTP_USER: z.string().min(1).optional(),
    SMTP_PASSWORD: z.string().min(1).optional(),
    /** RFC 5322 from-address, e.g. `بلدية البازورية <noreply@example.lb>`. */
    MAIL_FROM: z.string().min(1).optional(),
    /**
     * How long a password-reset link works. Short on purpose: it is a
     * bearer credential sitting in a mailbox, and the only thing standing
     * between it and a staff account is that it expires.
     */
    PASSWORD_RESET_TTL: z.string().default('30m'),

    /**
     * One secret for both citizen and staff tokens — v2 unified the two auth
     * systems precisely so there is one verification path to get right.
     *
     * It also keys the staff refresh tokens: the hash each one is stored under
     * and its per-account cookie name are both derived from it. Rotating it
     * therefore ends every session, «تذكّرني» included — which is what
     * rotating a leaked secret is supposed to do.
     */
    JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
    /**
     * Shortened from 12h once `tokenVersion` made a session revocable.
     *
     * The two settings trade against each other: while nothing could revoke a
     * token, its lifetime *was* the security boundary, and 12h was already
     * generous for a credential that opens every citizen record in the
     * municipality. Now that a dismissal or a demotion takes effect within
     * seconds, expiry is about limiting a stolen token rather than about
     * revocation — and 8h is a municipal working day, so a clerk still signs in
     * once each morning.
     *
     * It is the **session's** cap, not any token's lifetime: stamped once at
     * sign-in onto the refresh-token family (`staff_refresh_tokens.expiresAt`,
     * identical on every row) and into each access token as
     * `sessionExpiresAt`. No refresh moves it, so a session ends at the same
     * wall-clock moment it would have before refresh tokens existed.
     */
    JWT_STAFF_TTL: z.string().default('8h'),
    /**
     * How long one staff **access token** is accepted before the portal
     * refreshes it.
     *
     * Not the same thing as `JWT_STAFF_TTL`, which is the *session's* cap —
     * the wall-clock moment a clerk signs in again, unchanged at 8h. This is
     * the interval in between: the portal refreshes whenever a request meets an
     * expired token and replays the request, so the officer never sees the
     * hard 401 mid-form that the single-token design produced at hour eight.
     *
     * Since refresh tokens (tenant migration 0059) this **is** a security
     * bound. A refresh needs the httpOnly refresh cookie as well as the tab's
     * token, and an access token is never accepted as the renewal credential,
     * so a stolen access token is useful until its own `exp` and no longer —
     * less if the session is signed out first, because the guard checks `sid`
     * within `SessionRevocationService`'s cache window. The earlier exchange
     * accepted an expired token up to the session cap, which is why this
     * comment used to say the opposite. Shortening it shortens that window, at
     * the price of one more refresh per interval for every signed-in clerk.
     * 15 minutes since 2026-10-04 (was 30).
     */
    JWT_STAFF_IDLE_TTL: z.string().default('15m'),
    /**
     * The session cap used instead of JWT_STAFF_TTL when a staff member checks
     * "تذكّرني على هذا الجهاز". The refresh cookie is then persistent, expiring
     * at this cap, and the portal keeps the access token in `localStorage`;
     * without it the cookie ends with the browser and the token with the tab.
     *
     * One week since 2026-10-04 (it shipped at 30 days). A 30-day token that
     * could not be revoked meant a dismissed staff member kept access for a
     * month. It is revocable now, so the remaining exposure is a device left
     * signed in — which is what the week, the `sessionStorage` default and
     * this being an explicit opt-in address.
     *
     * A week is also what Safari allows anyway: WebKit caps a cookie set by a
     * server response at 7 days when that server's IP address does not match
     * the site's own — see docs/deploy-vercel.md §8.
     */
    JWT_STAFF_REMEMBER_TTL: z.string().default('7d'),
    JWT_CITIZEN_TTL: z.string().default('7d'),

    /**
     * Day3ati — the partner API this backend calls to manage a municipality's
     * News. Server-side only: the secret is never sent to the browser, never
     * logged, never committed (`.env` is git-ignored), and nothing in
     * `apps/frontend` reads these.
     *
     * **All four or none.** A group rather than four required variables, for
     * the §8.7 reason spelt out on `SENTRY_DSN`: production does not hold
     * Day3ati credentials yet (the integration runs against staging), so
     * demanding them everywhere would make the next push to `main` refuse to
     * boot the register over a feature that is not switched on. Unset means the
     * integration is off. Set *some* of them and boot fails naming every one
     * that is missing — see the superRefine below — because a half-configured
     * client is the kind of fault that otherwise surfaces as a 401 on the first
     * News request. Production values are swapped in by setting these four; no
     * code reads a URL or a client id from anywhere else.
     *
     * A blank value (`DAY3ATI_CLIENT_ID=` in a dotenv file) counts as unset, not
     * as an empty credential.
     */
    DAY3ATI_API_BASE_URL: optionalWhenBlank(z.string().url()),
    DAY3ATI_TOKEN_URL: optionalWhenBlank(z.string().url()),
    DAY3ATI_CLIENT_ID: optionalWhenBlank(z.string().min(1)),
    DAY3ATI_CLIENT_SECRET: optionalWhenBlank(z.string().min(1)),

    /**
     * The System Admin console's operator realm (docs/platform-admin-plan.md §4). Both secrets or
     * neither, as the Day3ati group: unset, the realm is off and every `/platform` route answers as a
     * route that does not exist, so a developer's machine and CI need neither. **Required in
     * production** (plan §11.5, the superRefine below): a box that lost them would otherwise start with
     * the console quietly gone, and the deploy's candidate check turns the refusal into a failed deploy
     * rather than an outage. Set by a person in the server's `.env`, never in code or the repository.
     *
     * `PLATFORM_JWT_SECRET` signs the operator's tokens and must differ from `JWT_SECRET` (the superRefine
     * below): one secret for both realms would make each realm's tokens one signature away from the
     * other's. `PLATFORM_TOTP_KEY` (32 random bytes, base64) encrypts the operator's TOTP secret at rest.
     */
    PLATFORM_JWT_SECRET: optionalWhenBlank(z.string().min(32, 'PLATFORM_JWT_SECRET must be at least 32 characters')),
    PLATFORM_TOTP_KEY: optionalWhenBlank(
      z.string().refine(isAes256KeyBase64, 'PLATFORM_TOTP_KEY must be 32 random bytes, base64'),
    ),
    /** The operator's access token. Short: the console holds it in memory and refreshes. */
    PLATFORM_JWT_TTL: z.string().regex(DURATION, 'PLATFORM_JWT_TTL is a number and s, m, h or d').default('10m'),
    /** A console left untouched this long is signed out: its last refresh token is refused. */
    PLATFORM_SESSION_IDLE_TTL: z
      .string()
      .regex(DURATION, 'PLATFORM_SESSION_IDLE_TTL is a number and s, m, h or d')
      .default('15m'),
    /** The session's cap, from sign-in, however often it is refreshed. No «تذكّرني». */
    PLATFORM_SESSION_TTL: z.string().regex(DURATION, 'PLATFORM_SESSION_TTL is a number and s, m, h or d').default('8h'),

    SMS_PROVIDER_API_KEY: z.string().optional(),
    /** Second delivery route. See the OTP fallback requirement below. */
    SMS_PROVIDER_FALLBACK_API_KEY: z.string().optional(),

    /**
     * Citizen one-time-password verification.
     *
     * Off means a phone number alone signs someone in. That is a development
     * convenience while no SMS provider is wired up — it is refused in
     * production below, because the records behind this login include national
     * ID numbers, home addresses and refugee status.
     *
     * Anything unrecognised parses as *enabled*: a typo in an environment
     * variable must not silently unlock the citizen portal.
     */
    OTP_ENABLED: z
      .string()
      .default('true')
      .transform((value) => !['false', '0', 'no', 'off'].includes(value.trim().toLowerCase())),

    /**
     * Optional: the dashboard cache runs in read-through mode when unset (every
     * read falls straight to Postgres), so a dev environment without Redis
     * still works — it just does not get the cached fast path.
     */
    REDIS_URL: z.string().url().optional(),
    DASHBOARD_CACHE_TTL_SECONDS: z.coerce.number().int().positive().default(60),
    /**
     * Tenant registry rows change only at onboarding time, but resolving one is
     * on the hot path of every tenant-scoped request (TenantMiddleware runs it
     * first) — so this is cached far longer than the dashboard data.
     */
    TENANT_CACHE_TTL_SECONDS: z.coerce.number().int().positive().default(300),
    /**
     * Short on purpose: the audit trail is appended to on nearly every action in
     * the system (every login included), so this exists to absorb repeated reads
     * of the same page within a few seconds — not to survive writes without
     * looking stale, which a historical log tolerates fine.
     */
    AUDIT_CACHE_TTL_SECONDS: z.coerce.number().int().positive().default(20),
    /**
     * «مراجعة الجودة» — the eight data-quality scans, the per-officer roll-up
     * built on them, and the review queue.
     *
     * Far longer than the audit trail's because the cost is the other way
     * round: one open of that screen reads every active citizen and compares
     * them pairwise inside each name block, then reads every building to
     * measure distances between them. The staleness this buys back is bounded
     * by invalidation, not by the clock — `DataQualityService` and
     * `RecordReviewService` clear it on every write that can change an answer
     * (a decision, a correcting edit, a new filing, a dismissal), so this is
     * the backstop for a write some *other* process made.
     *
     * `nonnegative` rather than `positive`: zero is the documented way to turn
     * caching off for a municipality that would rather pay the scan every time,
     * and both services branch on it because `EX 0` is an error in Redis.
     */
    QUALITY_CACHE_TTL_SECONDS: z.coerce.number().int().nonnegative().default(180),

    /**
     * Bearer token Prometheus presents on `GET /metrics`. Unset means the
     * route answers 404. `MetricsController` explains why this cannot be left
     * to nginx. Long enough that it has to be generated rather than chosen:
     * `openssl rand -hex 32`.
     */
    METRICS_TOKEN: z.string().min(32).optional(),

    /**
     * Whether this process runs the `@Cron` schedule in memory.
     *
     * Until this existed the answer was inferred from `process.env.VERCEL`,
     * which made "who owns the schedule" a side effect of which platform
     * happened to inject a variable — invisible on any host that does not, and
     * unanswerable from the repository. It is now stated.
     *
     * Leaving it unset runs the schedule, so nothing stops running when the
     * Vercel runtime goes (DEAD-09). `isSchedulerEnabled` above is the one
     * place that reads it; the entry here exists so a misspelt value fails the
     * boot with every other environment problem rather than on its own.
     */
    SCHEDULER_ENABLED: z
      .string()
      .optional()
      .refine(
        (value) =>
          value === undefined ||
          value.trim() === '' ||
          TRUE_WORDS.has(value.trim().toLowerCase()) ||
          FALSE_WORDS.has(value.trim().toLowerCase()),
        {
          message: `must be one of ${[...TRUE_WORDS, ...FALSE_WORDS].join(', ')}`,
        },
      ),

    /**
     * Pinned to `UTC` in every deployment artefact, and asserted here.
     *
     * Billing period keys are built with `getUTCFullYear` / `getUTCMonth`
     * (`periodKeyFor`), while `@Cron` fires on the process's clock. Those two
     * agree only when the process is in UTC — on Asia/Beirut the 02:00 run on
     * the 1st of a month is still 23:00 on the last day of the previous month
     * in UTC, so it computes the *previous* period's key. The jobs also name
     * `timeZone: 'UTC'` on the decorator, which makes the *schedule* correct
     * whatever `TZ` says — but every other date the process builds still moves
     * with `TZ`, so it is pinned as well.
     *
     * Not enforced here on purpose: refusing to boot on a non-UTC `TZ` would
     * take a running deployment down over a variable this repository cannot
     * see being set. `main.ts` logs a warning instead, which is visible without
     * being an outage.
     */
    TZ: z.string().optional(),

    /**
     * pm2's number for this process of a multi-instance app, from 0. Set by
     * pm2, never by hand; read by `main.ts` to warn that `/metrics` counts one
     * process only.
     */
    NODE_APP_INSTANCE: z.string().optional(),

    /**
     * Absolute URLs this service hands to third parties (the Whish callback and
     * the browser return URL, `FeesController.whishCheckout`). Built from
     * configuration and never from the request: a caller-supplied return URL is
     * an open redirect, and a caller-supplied callback URL would let anyone aim
     * the provider's "payment succeeded" message at a server they control.
     * Localhost defaults are fine on a developer's machine and useless in a
     * deployment, where the API and the portal are on separate origins. The
     * API's default is this process's own port, filled in after the object is
     * parsed (the `transform` at the end), so it is read with `getOrThrow`
     * like every default (audit SEC-12: `APP_CONFIG` read both from
     * `process.env` at import).
     */
    PUBLIC_API_URL: z.string().url().optional(),
    PUBLIC_PORTAL_URL: z.string().url().default('http://localhost:3000'),

    /**
     * The portal's origins, comma-separated. Credentialed: the staff refresh
     * cookie crosses from the portal to the API (`bootstrap.ts`). In production
     * each must be an https origin, checked below.
     */
    CORS_ORIGINS: z
      .string()
      .default('http://localhost:3000')
      .transform((value) => value.split(',').map((origin) => origin.trim()).filter(Boolean)),

    /**
     * Whish Money (`WhishGatewayService`). Declared so a value set in the `.env`
     * file reaches the gateway in a deployed build: `validate` copies into
     * `process.env` only the keys this schema returns (security gap closed by
     * task S18, 2026-11-16). Setting them does not open online payment: the
     * gateway stays closed until `postCheckout` is written
     * (`WHISH_PROVIDER_WIRED`, open-decisions §21).
     *
     * No pair rule or URL check yet, for the reason the SMS keys below have
     * none: a boot refusal over a route that cannot carry a payment enforces
     * nothing but an outage (§8.7). Add both in the change that writes
     * `postCheckout`: the URL with the key, the webhook secret with them.
     */
    WHISH_API_URL: z.string().min(1).optional(),
    WHISH_API_KEY: z.string().min(1).optional(),
    WHISH_WEBHOOK_SECRET: z.string().min(1).optional(),

    /**
     * Error reporting. Declared here so the variable is documented and
     * typo-checked with the rest, though `config/sentry.ts` reads
     * `process.env` directly — the SDK has to start before `ConfigService`
     * exists, or it misses every boot failure.
     *
     * **Optional in production, deliberately.** Not demanding it here is the
     * §8.7 lesson applied rather than quoted: that incident was an env guard
     * that could only ever produce a boot failure, never a working path, and
     * `SENTRY_DSN` is the same shape of temptation. A municipality's API
     * refusing to start because an observability vendor's DSN is absent would
     * make the register less available in exchange for nothing — the API runs
     * fine without it, it just runs unobserved. What catches an unset DSN is
     * the boot log line in `main.ts`, which says which of the two states it is
     * in on every start.
     *
     * Not `.url()`: a DSN is URL-shaped but it is the SDK's to parse, and a
     * schema that rejects a valid DSN format we did not anticipate would fail
     * the boot for the exact reason above.
     */
    SENTRY_DSN: z.string().min(1).optional(),
    /**
     * Overrides the `NODE_ENV`-derived environment tag. Worth setting on
     * Vercel, where preview and production deployments both run with
     * `NODE_ENV=production` and would otherwise be one indistinguishable
     * stream — the §8.5 failure mode, in the issue tracker instead of the
     * database.
     */
    SENTRY_ENVIRONMENT: z.string().min(1).optional(),
  })
  .superRefine((env, ctx) => {
    /**
     * Deliberately above the production early-return: a half-set credential
     * pair is wrong in every environment.
     *
     * With only one of the two, the AWS SDK does not fail. It falls through to
     * the default credential provider chain — an instance role, a shared
     * profile, whatever the host happens to carry — and signs as some other
     * identity entirely. The typo then arrives as an AccessDenied against an
     * account nobody meant to use, or, if that identity does have access, as a
     * write into a bucket nobody meant to touch. Neither reads as "a variable
     * is missing", which is what it actually is, and boot is the one cheap
     * moment to say so.
     *
     * Both unset is fine and stays fine: that is the developer machine, and it
     * is the case the checks below let through.
     */
    const hasAccessKeyId = env.AWS_ACCESS_KEY_ID !== undefined;
    const hasSecretAccessKey = env.AWS_SECRET_ACCESS_KEY !== undefined;

    if (hasAccessKeyId !== hasSecretAccessKey) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [hasAccessKeyId ? 'AWS_SECRET_ACCESS_KEY' : 'AWS_ACCESS_KEY_ID'],
        message:
          'AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY must be set together — with only one of them the SDK falls back to the default credential chain and signs as a different identity instead of failing',
      });
    }

    /**
     * The two buckets are two buckets for one reason: the documents bucket has
     * "block all public access" on, and the cadastre bucket is world-readable.
     * That split is enforced nowhere in the code — it is two strings in a file.
     *
     * Naming the same bucket twice is a copy-paste away and breaks nothing
     * visible: both adapters construct, every upload succeeds, presigning a
     * public object still returns a working URL, and no test or log notices.
     * What changes is that scans of national ID cards start landing in a bucket
     * anyone with the key can read. Checked in every environment, because a
     * developer pointed at the wrong pair is the same mistake.
     */
    if (
      env.S3_DOCUMENTS_BUCKET &&
      env.S3_CADASTRE_BUCKET &&
      env.S3_DOCUMENTS_BUCKET === env.S3_CADASTRE_BUCKET
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['S3_DOCUMENTS_BUCKET'],
        message:
          'S3_DOCUMENTS_BUCKET and S3_CADASTRE_BUCKET must name different buckets — the cadastre bucket is public-read, so pointing both at it publishes every citizen identity document',
      });
    }

    /**
     * `SMTP_HOST` without `MAIL_FROM` (or the reverse) reads as "configured" to
     * anyone looking at the file and as "not configured" to `SmtpEmailSender`,
     * so password reset keeps refusing and the operator who just set one of
     * them has no way to see why. Refused the way the AWS credential pair
     * above is, and for the same reason.
     */
    if (Boolean(env.SMTP_HOST) !== Boolean(env.MAIL_FROM)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [env.SMTP_HOST ? 'MAIL_FROM' : 'SMTP_HOST'],
        message:
          'SMTP_HOST and MAIL_FROM must be set together — with only one of them the mail sender stays disabled and every password reset email is refused',
      });
    }

    /**
     * Day3ati is all four variables or none. Above the production early-return,
     * like the pairs before it: a half-set group is wrong in every environment,
     * and the person who set one of them wants to hear about the other three
     * now, not as a 401 from the token endpoint. Each missing variable gets its
     * own issue so one failed boot lists all of them.
     */
    const day3atiSet = DAY3ATI_VARIABLES.filter((name) => env[name] !== undefined);
    if (day3atiSet.length > 0 && day3atiSet.length < DAY3ATI_VARIABLES.length) {
      for (const name of DAY3ATI_VARIABLES) {
        if (env[name] !== undefined) continue;
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: [name],
          message: `${name} is required because ${day3atiSet.join(', ')} ${
            day3atiSet.length === 1 ? 'is' : 'are'
          } set — the Day3ati variables are configured together or not at all`,
        });
      }
    }

    /** The platform realm's two secrets: both or neither, and its signing secret never the staff one. */
    const platformSet = PLATFORM_SECRETS.filter((name) => env[name] !== undefined);
    if (platformSet.length === 1) {
      for (const name of PLATFORM_SECRETS) {
        if (env[name] !== undefined) continue;
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: [name],
          message: `${name} is required because ${platformSet[0]} is set — the platform realm's secrets are configured together or not at all`,
        });
      }
    }
    if (env.PLATFORM_JWT_SECRET !== undefined && env.PLATFORM_JWT_SECRET === env.JWT_SECRET) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['PLATFORM_JWT_SECRET'],
        message: 'PLATFORM_JWT_SECRET must differ from JWT_SECRET',
      });
    }

    if (env.NODE_ENV !== 'production') return;

    /**
     * The operator realm is part of a production API (plan §11.5). Both are named when
     * neither is set; one set alone is already refused above, by name.
     */
    if (platformSet.length === 0) {
      for (const name of PLATFORM_SECRETS) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: [name],
          message: `${name} is required in production — the System Admin console's operator realm signs and encrypts with it (docs/platform-admin-plan.md §11.5)`,
        });
      }
    }

    /**
     * The one guardrail on the flag above. Citizen records hold identity
     * document numbers, home coordinates and residency status; without OTP the
     * only thing standing between those and anyone at all is knowing a phone
     * number, which is not a secret. A deploy that reaches production with this
     * off is a mistake, and boot is the last place it can still be caught.
     */
    if (!env.OTP_ENABLED) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['OTP_ENABLED'],
        message:
          'OTP cannot be disabled in production — a phone number alone would open a citizen record',
      });
    }

    /**
     * S3 in production. Three separate issues rather than one combined
     * message, each with its own `path`, for the reason `validateEnv` exists at
     * all: a deploy that learns about one missing variable per restart spends
     * three deploys finding out what it needed.
     *
     * The credentials themselves are not demanded here — an EC2 instance role
     * supplies them without either variable being set, and refusing to boot in
     * that case would be a guard enforcing a spelling rather than an outcome.
     * What is demanded is the configuration that has no fallback: the SDK
     * cannot invent a region, and it certainly cannot invent a bucket name.
     */
    if (!env.AWS_REGION) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['AWS_REGION'],
        message:
          'AWS_REGION is required in production — the S3 client has no region to sign against, so every document read and every cadastre fetch fails at the first request',
      });
    }

    if (!env.S3_DOCUMENTS_BUCKET) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['S3_DOCUMENTS_BUCKET'],
        message:
          "S3_DOCUMENTS_BUCKET is required in production — without it the backend cannot store or retrieve a citizen's identity documents at all",
      });
    }

    if (!env.S3_CADASTRE_BUCKET) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['S3_CADASTRE_BUCKET'],
        message:
          'S3_CADASTRE_BUCKET is required in production — the parcel layer has nowhere to load its geojson from, so every map renders without a single boundary',
      });
    }

    /**
     * The portal's origins, credentialed (the staff refresh cookie), as https
     * origins: scheme, host and port, as a browser sends them. An http origin
     * hands a session cookie's requests to anyone on the network path, and an
     * entry with a path, a trailing slash or a wildcard never matches an
     * `Origin` header, so a portal listed that way is silently cut off. The
     * default (`http://localhost:3000`) is refused here too: in production the
     * variable must be set.
     */
    const notHttpsOrigins = env.CORS_ORIGINS.filter((origin) => !isHttpsOrigin(origin));
    if (env.CORS_ORIGINS.length === 0 || notHttpsOrigins.length > 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['CORS_ORIGINS'],
        message: `CORS_ORIGINS must list the portal's https origins in production (scheme, host and port, no path or wildcard)${
          notHttpsOrigins.length > 0 ? ` — refused: ${notHttpsOrigins.join(', ')}` : ''
        }`,
      });
    }

    /**
     * SMS_PROVIDER_API_KEY and SMS_PROVIDER_FALLBACK_API_KEY used to be demanded
     * here. They are not any more, and the reason is worth writing down so the
     * check is restored for the right reason rather than reflexively.
     *
     * The original rule — two routes required, because Lebanese SMS delivery
     * fails often enough that one provider makes the login page a coin flip —
     * is still the right rule. What it was not is *true*. No provider has been
     * chosen (docs/open-decisions.md #2), and `SmsProviderService.deliver()`
     * throws unconditionally: with both keys set, an OTP is no more deliverable
     * than with neither. The check demanded credentials for a route that cannot
     * carry a message, so all it actually enforced was that production refused
     * to boot — which is not the property anyone wanted from it.
     *
     * What that leaves, deliberately, is a system that fails closed: OTP is
     * still mandatory in production (above), so a citizen sign-in attempt errors
     * instead of succeeding without verification. Citizen login does not work in
     * production until a provider exists. Staff login is unaffected — it is
     * password + TOTP and never touches this path.
     *
     * Restore both checks in the same change that implements `deliver()`. At
     * that point the keys mean something, and a deploy without them is once
     * again a mistake worth refusing to start over.
     */
  })
  // The API's own address defaults to this process's port, which only the parsed object knows.
  .transform((env) => ({
    ...env,
    PUBLIC_API_URL: env.PUBLIC_API_URL ?? `http://localhost:${env.PORT}/${APP_CONFIG.apiPrefix}`,
  }));

export type Env = z.infer<typeof envSchema>;

/** An `https://host[:port]` origin exactly as a browser sends it. */
function isHttpsOrigin(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.origin === value;
  } catch {
    return false;
  }
}

/**
 * Parses the environment or throws with every problem listed at once —
 * a boot that fails on one missing variable at a time wastes a deploy each.
 */
export function validateEnv(raw: Record<string, unknown>): Env {
  const result = envSchema.safeParse(raw);

  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `  ${issue.path.join('.')}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${details}`);
  }

  return result.data;
}
