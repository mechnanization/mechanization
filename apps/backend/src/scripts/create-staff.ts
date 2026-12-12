/**
 * Creates one staff account in a provisioned municipality, and enrols its
 * second factor.
 *
 *   pnpm staff:create --slug ashrafieh --email admin@ashrafieh.gov.lb \
 *     --password '<strong-password>' --first-name مدير --last-name النظام
 *
 *   pnpm staff:create --slug ashrafieh --email admin@ashrafieh.gov.lb --reset-totp
 *
 * This exists because `IdentityService.loginStaff` no longer provisions a
 * profile on the fly. It used to: a login against a municipality the account
 * had no row in created one, taking the role from Supabase `user_metadata` and
 * defaulting it to SUPER_ADMIN — which made every account in the shared
 * Supabase project an administrator of every municipality it had not yet
 * visited. Removing that left `tenant:provision` with no way to produce the
 * first account, and this is that way: an explicit, deliberate act, the same
 * shape as provisioning itself.
 *
 * A new account is then sent to Day3ati as the dashboard's would be
 * (`provisionOnDay3ati`), in the role the staff form would suggest for it
 * (`suggestedDay3atiRole`: `news_editor` for an administrator or administrative
 * officer) or the one `--day3ati-role <key>` names, when Day3ati lists it here;
 * `--day3ati-role none` gives it none. This writes the row itself, so no `staff.changed`
 * reaches `Day3atiStaffSyncService`; before this, a municipality's first
 * administrator was never sent and News refused them (`oauth.invalid_grant`).
 *
 * A SUPER_ADMIN cannot sign in without a confirmed authenticator, so the secret
 * is issued here and printed once. `--reset-totp` reissues it for an account
 * whose secret never reached its owner — the only recovery path for a role that
 * cannot log in to re-enrol itself.
 */
import * as bcrypt from 'bcrypt';
import { STAFF_ROLE, suggestedDay3atiRole, type StaffRole } from '@mechanization/shared-schemas';
import { authenticator } from 'otplib';
import { PrismaClient as RegistryPrismaClient } from '../generated/registry-client';
import { PrismaClient as TenantPrismaClient } from '../generated/tenant-client';
import { TenantSlug } from '../domain/value-objects/tenant-slug.vo';
import { backfillDay3atiStaff, Day3atiNotConfiguredError } from './day3ati-backfill-staff';

/** Every staff role, from the one shared list — a role added there can be created here. */
type Role = StaffRole;
const ROLES: readonly Role[] = STAFF_ROLE;

interface Args {
  slug: string;
  email: string;
  password?: string;
  firstName?: string;
  lastName?: string;
  role: Role;
  resetTotp: boolean;
  /** The Day3ati role to give a new account: a key, or null for none. */
  day3atiRole: string | null;
}

function parseArgs(argv: string[]): Args {
  const get = (flag: string): string | undefined => {
    const index = argv.indexOf(flag);
    return index >= 0 ? argv[index + 1] : undefined;
  };

  const slug = get('--slug');
  const email = get('--email');
  const resetTotp = argv.includes('--reset-totp');
  const role = (get('--role') ?? 'SUPER_ADMIN') as Role;

  if (!slug || !email) {
    throw new Error(
      'Usage: staff:create --slug <slug> --email <email> ' +
        '[--password <password> --first-name <name> --last-name <name>] ' +
        `[--role ${ROLES.join('|')}] [--day3ati-role <key>|none] [--reset-totp]`,
    );
  }
  if (!ROLES.includes(role)) {
    throw new Error(`--role must be one of ${ROLES.join(', ')}`);
  }
  // Absent: what the staff form would suggest for the role. `none`: no Day3ati account.
  const day3atiFlag = get('--day3ati-role')?.trim();
  const day3atiRole = day3atiFlag === undefined ? suggestedDay3atiRole(role) : day3atiFlag === 'none' ? null : day3atiFlag;
  if (day3atiRole && role === 'VIEWER') {
    throw new Error('--day3ati-role: «مشاهد فقط» holds no Day3ati role');
  }
  // Everything but a reset is a creation, and a creation needs all of it.
  if (!resetTotp && (!get('--password') || !get('--first-name') || !get('--last-name'))) {
    throw new Error('--password, --first-name and --last-name are required when creating');
  }

  return {
    slug,
    email: email.trim().toLowerCase(),
    password: get('--password'),
    firstName: get('--first-name'),
    lastName: get('--last-name'),
    role,
    resetTotp,
    day3atiRole,
  };
}

/**
 * DDL-free, but still the direct connection: this runs from an operator's
 * terminal rather than the API, so there is no pooled client to reuse and no
 * reason to take a slot in the pooler the running app depends on.
 */
function tenantClient(schemaName: string): TenantPrismaClient {
  const url = new URL(process.env.DIRECT_URL ?? process.env.DATABASE_URL!);
  url.searchParams.set('schema', schemaName);
  return new TenantPrismaClient({ datasources: { db: { url: url.toString() } } });
}


export async function createStaff(args: Args): Promise<void> {
  const slug = TenantSlug.parse(args.slug);
  const registry = new RegistryPrismaClient();

  try {
    const tenant = await registry.tenant.findUnique({ where: { slug: slug.value } });
    if (!tenant) {
      throw new Error(`No municipality '${slug.value}' — run tenant:provision first`);
    }
    if (!tenant.provisionedAt) {
      throw new Error(`'${slug.value}' is registered but not provisioned — re-run tenant:provision`);
    }

    const db = tenantClient(tenant.schemaName);

    try {
      const existing = await db.user.findFirst({
        where: { email: args.email, kind: 'STAFF' },
        select: { id: true, role: true },
      });

      if (args.resetTotp) {
        if (!existing) throw new Error(`No staff account '${args.email}' in '${slug.value}'`);

        const secret = authenticator.generateSecret();
        await db.user.update({
          where: { id: existing.id },
          data: {
            totpSecret: secret,
            totpConfirmedAt: new Date(),
            /*
              A new secret starts clean, as `disableTotp` leaves an account: no step
              burned under the old one, no wrong codes counted, and no lockout (0101).
              An admin who locked themselves out is the usual reason for a reset, and
              kept, the lock refused every code of the new secret until it ran out.
            */
            lastTotpStep: null,
            totpFailedAttempts: 0,
            totpLockedUntil: null,
          },
        });

        report(args.email, secret, slug.value, existing.role as Role);
        return;
      }

      if (existing) {
        throw new Error(
          `'${args.email}' already holds an account in '${slug.value}' — use --reset-totp to reissue its second factor`,
        );
      }

      /**
       * The authenticator secret is issued at creation for SUPER_ADMIN, because
       * that role is refused a session until enrolment is confirmed and the
       * enrolment endpoint is itself behind a session. Other roles enrol
       * themselves later, from inside the dashboard.
       */
      const secret = args.role === 'SUPER_ADMIN' ? authenticator.generateSecret() : null;
      const passwordHash = await bcrypt.hash(args.password!, 12);

      const created = await db.user.create({
        select: { id: true },
        data: {
          kind: 'STAFF',
          tenantSlug: slug.value,
          email: args.email,
          passwordHash,
          role: args.role,
          firstName: args.firstName!,
          lastName: args.lastName!,
          ...(secret ? { totpSecret: secret, totpConfirmedAt: new Date() } : {}),
        },
      });

      report(args.email, secret, slug.value, args.role);
      console.log(`  sign in at: /${slug.value}/ar/${tenant.adminPathSegment}`);
      await provisionOnDay3ati(slug.value, created.id, args.day3atiRole);
    } finally {
      await db.$disconnect();
    }
  } finally {
    await registry.$disconnect();
  }
}

/**
 * Sends the new account to Day3ati by the sync's own rules (a role that has no
 * Day3ati account is not sent). Never undoes the account: a Day3ati that is not
 * set up, down or refusing is reported with the command that puts it right.
 */
async function provisionOnDay3ati(slug: string, staffId: string, role: string | null): Promise<void> {
  const retry = `pnpm --filter @mechanization/backend day3ati:backfill-staff --slug ${slug} --apply`;
  if (!role) {
    console.log('\n  Day3ati: no role given, so no account there (choose one in the staff form)');
    return;
  }
  try {
    console.log('\n  Day3ati:');
    if (!(await backfillDay3atiStaff({ slug, apply: true, staffIds: [staffId], giveRole: role }))) {
      console.warn(`  ! Day3ati did not take the account. Once it does, run: ${retry}`);
    }
  } catch (error) {
    if (error instanceof Day3atiNotConfiguredError) {
      console.log('  not set up here (no DAY3ATI_* settings): the account was not sent');
      return;
    }
    console.warn(`  ! could not reach Day3ati (${error instanceof Error ? error.name : 'unknown error'}). Run: ${retry}`);
  }
}

/** Printed once. Nothing reads the secret back out of the database afterwards. */
function report(email: string, secret: string | null, slug: string, role: Role): void {
  console.log(`\n✓ ${role} '${email}' ready in '${slug}'`);
  if (!secret) {
    console.log('  no authenticator issued — this role enrols itself from the dashboard');
    return;
  }
  console.log(`  authenticator secret: ${secret}`);
  console.log(`  otpauth URI: ${authenticator.keyuri(email, `Baladiya ${slug}`, secret)}`);
  console.log('\n  Hand this to its owner over a channel you trust, then delete it.');
  console.log('  It is not recoverable — reissue with --reset-totp if it is lost.');
}

if (require.main === module) {
  createStaff(parseArgs(process.argv.slice(2))).catch((error: unknown) => {
    console.error(`\n✗ ${error instanceof Error ? error.message : error}`);
    process.exit(1);
  });
}
