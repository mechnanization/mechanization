/**
 * One-time (and safe to repeat) provisioning of a municipality's existing staff
 * on Day3ati, the partner API (News and Complaints).
 *
 *   pnpm --filter @mechanization/backend day3ati:backfill-staff --slug albazourieh
 *   pnpm --filter @mechanization/backend day3ati:backfill-staff --slug albazourieh --apply
 *
 * From now on `Day3atiStaffSyncService` creates, updates and removes a user's
 * Day3ati account as the user changes. It cannot know about the people who were
 * already here, and a change made while Day3ati was down is only retried on the
 * account's next change, so this walks every staff account of one municipality
 * and brings Day3ati to the state the sync rules describe (`planStaffSync`): an
 * active account given a Day3ati role in the staff form (`users.day3atiRole`,
 * 0124) has an account there in that role, whose Day3ati id is saved
 * (`users.day3atiUserId`, 0123) and whose permissions are refreshed from Day3ati's
 * role list; a deactivated one, and one still holding a Day3ati id with no role,
 * is removed; every other account is not sent at all.
 *
 * Without `--apply` it is a dry run: it reads our accounts, says what it would
 * send, and calls Day3ati for nothing. It prints counts and staff ids only,
 * never a name.
 *
 * Which database it reads and which Day3ati it calls are whatever
 * `apps/backend/.env` says, so it follows the same rule as every script here:
 * run it against staging only with a temporary env file and a tunnel
 * (docs/database-environments.md). `pnpm day3ati:backfill-staff` against the
 * local database sends the seeded staff to whatever `DAY3ATI_*` names.
 * Day3ati settings that are not all set are refused before anything is read
 * (`Day3atiNotConfiguredError`).
 *
 * `staff:create` runs the same walk, with `--apply`, for the one account it has
 * just made (`staffIds`), giving it its Day3ati role first (`giveRole`, when
 * Day3ati lists it): it writes the row itself, so no `staff.changed` reaches the
 * sync.
 */
import { ConfigService } from '@nestjs/config';
import { PrismaClient as RegistryPrismaClient } from '../generated/registry-client';
import { PrismaClient as TenantPrismaClient } from '../generated/tenant-client';
import { TenantSlug } from '../domain/value-objects/tenant-slug.vo';
import type { Day3atiRoleOption } from '@mechanization/shared-schemas';
import { applyStaffSync, planStaffSync, type StaffSyncPlan } from '../application/features/day3ati/staff-sync';
import { Day3atiIntegrationClient } from '../infrastructure/day3ati/day3ati-integration.client';
import { Day3atiTokenService } from '../infrastructure/day3ati/day3ati-token.service';

interface Args {
  slug: string;
  apply: boolean;
  /** Only these accounts (`staff:create`'s new one); every staff account when absent. */
  staffIds?: readonly string[];
  /**
   * With `staffIds`: the Day3ati role key to give those accounts that hold none yet, stored only when
   * Day3ati lists it for the municipality (`staff:create`'s new account).
   */
  giveRole?: string;
}

/** The four `DAY3ATI_*` settings are not all set: nothing was read or sent. */
export class Day3atiNotConfiguredError extends Error {
  constructor() {
    super('Day3ati is not configured: set DAY3ATI_API_BASE_URL, DAY3ATI_TOKEN_URL, DAY3ATI_CLIENT_ID and DAY3ATI_CLIENT_SECRET');
    this.name = 'Day3atiNotConfiguredError';
  }
}

function parseArgs(argv: string[]): Args {
  const index = argv.indexOf('--slug');
  const slug = index >= 0 ? argv[index + 1] : undefined;
  if (!slug) throw new Error('Usage: day3ati:backfill-staff --slug <slug> [--apply]');
  return { slug, apply: argv.includes('--apply') };
}

function tenantClient(schemaName: string): TenantPrismaClient {
  const url = new URL(process.env.DIRECT_URL ?? process.env.DATABASE_URL!);
  url.searchParams.set('schema', schemaName);
  return new TenantPrismaClient({ datasources: { db: { url: url.toString() } } });
}

/** Resolves to whether every account was brought in step (always true for a dry run). */
export async function backfillDay3atiStaff(args: Args): Promise<boolean> {
  // The settings come from the same env file the database url does (Node 24's own loader; no dotenv here).
  try {
    process.loadEnvFile('.env');
  } catch {
    // No file: the settings may already be in the environment.
  }

  const config = new ConfigService();
  const tokens = new Day3atiTokenService(config);
  const integration = new Day3atiIntegrationClient(config, tokens);
  if (!integration.isConfigured) throw new Day3atiNotConfiguredError();

  const slug = TenantSlug.parse(args.slug);
  const registry = new RegistryPrismaClient();

  try {
    const tenant = await registry.tenant.findUnique({ where: { slug: slug.value } });
    if (!tenant) throw new Error(`Unknown municipality '${slug.value}' — provision it first`);

    const db = tenantClient(tenant.schemaName);
    const mode = args.apply ? '' : '[dry run] ';

    try {
      // Deleted accounts were never sent and are not now; a deactivated one is, so a stale account is removed.
      const staff = await db.user.findMany({
        where: { kind: 'STAFF', deletedAt: null, ...(args.staffIds ? { id: { in: [...args.staffIds] } } : {}) },
        select: {
          id: true,
          role: true,
          isActive: true,
          firstName: true,
          lastName: true,
          day3atiRole: true,
          day3atiPermissions: true,
          day3atiUserId: true,
        },
        orderBy: { createdAt: 'asc' },
      });

      // What Day3ati lists each role as allowing now; a list that cannot be read leaves the stored permissions.
      let listed: Day3atiRoleOption[] | null = null;
      try {
        listed = await integration.listRoles(tenant.slug);
      } catch (error) {
        console.warn(`${mode}the role list could not be read (${error instanceof Error ? error.name : 'unknown error'})`);
      }

      if (args.giveRole && args.staffIds) {
        const given = listed?.find((role) => role.key === args.giveRole);
        if (!given) {
          console.warn(`${mode}Day3ati does not list the role '${args.giveRole}' here: none was given`);
        } else {
          for (const row of staff.filter((candidate) => candidate.day3atiRole === null)) {
            if (args.apply) {
              await db.user.updateMany({
                where: { id: row.id, kind: 'STAFF', day3atiRole: null },
                data: { day3atiRole: given.key, day3atiPermissions: given.permissions },
              });
            }
            row.day3atiRole = given.key;
            row.day3atiPermissions = given.permissions;
            console.log(`${mode}ROLE   ${row.id} (${given.key})`);
          }
        }
      }

      const counts = { upsert: 0, remove: 0, none: 0, failed: 0, tenantNotMapped: 0 };

      for (const row of staff) {
        // An account still holding a Day3ati id is planned as a change of its Day3ati role, so one that should
        // have none any more is removed; every other account as if it were new.
        const plan: StaffSyncPlan = planStaffSync({
          ...(row.day3atiUserId ? { action: 'STAFF_UPDATED', changed: ['day3atiRole'] } : { action: 'STAFF_CREATED' }),
          user: {
            role: row.role,
            isActive: row.isActive,
            fullName: `${row.firstName ?? ''} ${row.lastName ?? ''}`,
            day3atiRole: row.day3atiRole,
            day3atiPermissions: row.day3atiPermissions,
          },
        });
        counts[plan.kind] += 1;
        if (plan.kind === 'none') continue;

        const what = plan.kind === 'upsert' ? `${row.role}, ${plan.account.role}` : row.role;
        console.log(`${mode}${plan.kind === 'upsert' ? 'PUT   ' : 'DELETE'} ${row.id} (${what})`);
        if (!args.apply) continue;

        const result = await applyStaffSync(integration, tenant.slug, row.id, plan);
        if (result.outcome === 'failed') {
          counts.failed += 1;
          console.error(`  failed: ${result.code}`);
        } else if (result.outcome === 'tenant_not_mapped') {
          counts.tenantNotMapped += 1;
          console.error(`  Day3ati has no village for '${tenant.slug}' (integration.tenant_not_mapped): stopping.`);
          break;
        } else if (result.outcome === 'upserted' || result.outcome === 'removed') {
          // As the sync service keeps it: Day3ati's id (a PUT whose answer did not say keeps the one known),
          // dropped once the account has none there; and the role's permissions as Day3ati lists them now.
          const day3atiUserId = result.outcome === 'upserted' ? (result.day3atiUserId ?? row.day3atiUserId) : null;
          if (day3atiUserId !== row.day3atiUserId) {
            await db.user.updateMany({ where: { id: row.id, kind: 'STAFF' }, data: { day3atiUserId } });
          }
          const role = plan.kind === 'upsert' ? listed?.find((option) => option.key === plan.account.role) : undefined;
          if (role && !samePermissions(role.permissions, row.day3atiPermissions)) {
            await db.user.updateMany({
              where: { id: row.id, kind: 'STAFF', day3atiRole: role.key },
              data: { day3atiPermissions: role.permissions },
            });
          }
        }
      }

      console.log(
        `${mode}${staff.length} staff accounts read: ${counts.upsert} to create or update, ` +
          `${counts.remove} to remove, ${counts.none} not sent` +
          (args.apply ? `; ${counts.failed} failed` : ''),
      );
      return counts.failed === 0 && counts.tenantNotMapped === 0;
    } finally {
      await db.$disconnect();
    }
  } finally {
    await registry.$disconnect();
  }
}

function samePermissions(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((permission) => b.includes(permission));
}

if (require.main === module) {
  backfillDay3atiStaff(parseArgs(process.argv.slice(2)))
    .then((ok) => {
      process.exitCode = ok ? 0 : 1;
    })
    .catch((error: unknown) => {
      console.error(error instanceof Error ? error.message : error);
      process.exitCode = 1;
    });
}
