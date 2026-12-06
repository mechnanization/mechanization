/**
 * Provisions one municipality: registry row → Postgres schema → migrations.
 *
 *   pnpm tenant:provision --slug ashrafieh --name "Ashrafieh" --name-ar "الأشرفية" --prefix ASH
 *
 * Onboarding being an explicit, auditable command rather than an implicit
 * side-effect of inserting a row is deliberate. Someone should have to decide,
 * on purpose, that a new municipality's citizen data store now exists.
 *
 * A thin wrapper (docs/platform-admin-plan.md §9.4, decision P3): the steps are
 * `TenantProvisioningService`'s, the one path the System Admin console's job runs
 * too. A new municipality is registered here with every feature on, as every
 * municipality was before the console (the console's create chooses them), and
 * with an audit row naming no operator. Its slug may not be a reserved one
 * (`TenantSlug.parseNew`).
 *
 * Safe to re-run: the registry row is found again (its names updated), and the
 * schema is brought up to every tenant migration, so a half-finished provision is
 * fixed by running it again.
 */
import type { ConfigService } from '@nestjs/config';
import { FEATURE_KEYS } from '@mechanization/shared-schemas';
import { TenantSlug } from '../domain/value-objects/tenant-slug.vo';
import type { PlatformTenantRow } from '../domain/interfaces/platform-tenant.interface';
import { featureRows, planEdit, referencePrefixFrom } from '../application/features/platform/platform-tenant.plan';
import { TenantProvisioningService } from '../application/features/platform/tenant-provisioning.service';
import type { TenantService } from '../application/features/tenant/tenant.service';
import { PgTenantProvisioner } from '../infrastructure/provisioning/tenant-provisioner';
import { RegistryPrismaService } from '../infrastructure/prisma/registry-prisma.service';
import { PrismaPlatformTenantRepository } from '../infrastructure/repositories/platform-tenant.repository';

interface Args {
  slug: string;
  name: string;
  nameAr: string;
  prefix?: string;
}

/** All four flags are required — a municipality cannot be half-named. */
function parseArgs(argv: string[]): Args {
  const get = (flag: string): string | undefined => {
    const index = argv.indexOf(flag);
    return index >= 0 ? argv[index + 1] : undefined;
  };

  const slug = get('--slug');
  const name = get('--name');
  const nameAr = get('--name-ar');

  if (!slug || !name || !nameAr) {
    throw new Error(
      'Usage: tenant:provision --slug <slug> --name <name> --name-ar <arabic name> [--prefix ABC]',
    );
  }

  return { slug, name, nameAr, prefix: get('--prefix') };
}

/** The script's environment as `ConfigService` reads it: DDL over the direct connection, as before. */
function scriptConfig(): ConfigService {
  return {
    getOrThrow: (name: string) => {
      const value = name === 'DIRECT_URL' ? (process.env.DIRECT_URL ?? process.env.DATABASE_URL) : process.env[name];
      if (!value) throw new Error(`${name} is not set`);
      return value;
    },
  } as unknown as ConfigService;
}

/** Registry row, Postgres schema, then migrations. Safe to re-run. */
export async function provisionTenant(args: Args): Promise<void> {
  // The registry client is made first, as before: Prisma reads `.env` without overriding what the environment
  // already holds, which is how `scripts/db/provision.mjs` points this at a named target.
  const registry = new RegistryPrismaService();
  const tenants = new PrismaPlatformTenantRepository(registry);
  /*
    The API's processes keep their own cache, and this script has none of theirs to
    clear: a municipality is servable once `provisionedAt` is set, which a request
    that met it unprovisioned reads again within the API's cache lifetime.
  */
  const noCache = { evict: async () => undefined } as unknown as TenantService;
  const provisioning = new TenantProvisioningService(tenants, new PgTenantProvisioner(scriptConfig()), noCache);

  try {
    const existing = await tenants.findBySlug(TenantSlug.parse(args.slug).value);
    const tenant = existing ? await rename(tenants, existing, args) : await register(tenants, args);

    console.log(`Provisioning '${tenant.slug}' → schema '${tenant.schemaName}'`);
    const result = await provisioning.run(tenant, { force: true });
    if (result === 'BUSY') throw new Error(`Another provisioning of '${tenant.slug}' is running`);

    const after = await tenants.findById(tenant.id);
    if (result !== 'READY') {
      // Only `provisionedAt` makes a municipality servable, so a failed run leaves it unreachable, not half-built.
      throw new Error(`'${tenant.slug}' was not provisioned: ${after?.provisioningError ?? result}`);
    }
    const { adminPathSegment } = await registry.tenant.findUniqueOrThrow({ where: { id: tenant.id }, select: { adminPathSegment: true } });
    console.log(`\n✓ '${tenant.slug}' ready`);
    console.log(`  admin path: /${tenant.slug}/ar/${adminPathSegment}`);
    console.log(`  reference prefix: ${after?.referencePrefix}`);
  } finally {
    await registry.$disconnect();
  }
}

/** A new municipality: PENDING, every feature on, audited with no operator. */
async function register(tenants: PrismaPlatformTenantRepository, args: Args): Promise<PlatformTenantRow> {
  const slug = TenantSlug.parseNew(args.slug);
  const referencePrefix = referencePrefixFrom(args.name, args.prefix);
  const result = await tenants.create(
    {
      slug: slug.value,
      name: args.name,
      nameAr: args.nameAr,
      schemaName: slug.schemaName,
      referencePrefix,
      tier: null,
      features: featureRows(FEATURE_KEYS),
      operatorId: null,
    },
    {
      operatorId: null,
      action: 'tenant.create',
      before: null,
      after: { slug: slug.value, name: args.name, nameAr: args.nameAr, referencePrefix, tier: null, features: [...FEATURE_KEYS] },
    },
  );
  return result.created ? result.row : result.existing;
}

/** An existing municipality: its names updated as before, its schema name checked against its slug. */
async function rename(tenants: PrismaPlatformTenantRepository, existing: PlatformTenantRow, args: Args): Promise<PlatformTenantRow> {
  const expected = TenantSlug.parse(existing.slug).schemaName;
  if (existing.schemaName !== expected) {
    // Rewriting this would orphan every row already written under the old name.
    throw new Error(`Tenant '${existing.slug}' is already registered against schema '${existing.schemaName}'`);
  }
  return tenants.change(existing.id, null, (row) =>
    planEdit(row, { expectedUpdatedAt: row.updatedAt.toISOString(), name: args.name, nameAr: args.nameAr }, false, { operatorId: null }),
  );
}

if (require.main === module) {
  provisionTenant(parseArgs(process.argv.slice(2))).catch((error: unknown) => {
    console.error(`\n✗ Provisioning failed: ${error instanceof Error ? error.message : error}`);
    process.exit(1);
  });
}
