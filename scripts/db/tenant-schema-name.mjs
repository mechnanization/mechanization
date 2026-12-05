/**
 * A municipality's slug and its Postgres schema, for the plain-node tools
 * (`provision.mjs`, `seed-fee-testing-citizens.mjs`).
 *
 * The rule's home is `apps/backend/src/domain/value-objects/tenant-schema-name.ts`
 * (DRY-10). This file repeats its patterns because these tools run with no
 * build and cannot import TypeScript; the backend spec
 * `tenant-schema-name.spec.ts` reads this file and fails if the two drift.
 */

export const TENANT_SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;
export const TENANT_SLUG_MIN_LENGTH = 2;
export const TENANT_SLUG_MAX_LENGTH = 50;

/**
 * Slugs no NEW municipality may take, because the portal serves them as paths of its
 * own: `platform` is the System Admin console and `api` is turned away as a first path
 * segment by `middleware.ts`. This is not part of what makes a slug valid
 * (`isTenantSlug` stays the shape alone): a municipality that already holds one of
 * them must keep resolving, so the check belongs to creation only. Three copies agree,
 * and `tenant-schema-name.spec.ts` fails if they drift: this one,
 * `scripts/db/tenant-schema-name.mjs`, and `RESERVED_TENANT_SLUGS` in shared-schemas.
 */
export const RESERVED_TENANT_SLUGS = ['platform', 'api'];

export function isReservedTenantSlug(slug) {
  return RESERVED_TENANT_SLUGS.includes(slug.trim().toLowerCase());
}
export const TENANT_SCHEMA_NAME_PATTERN = /^tenant_[a-z0-9]+(_[a-z0-9]+)*$/;
const TENANT_SCHEMA_PREFIX = 'tenant_';

export function isTenantSlug(slug) {
  return (
    slug.length >= TENANT_SLUG_MIN_LENGTH &&
    slug.length <= TENANT_SLUG_MAX_LENGTH &&
    TENANT_SLUG_PATTERN.test(slug)
  );
}

export function tenantSchemaNameFor(slug) {
  return `${TENANT_SCHEMA_PREFIX}${slug.replace(/-/g, '_')}`;
}

export function isTenantSchemaName(name) {
  if (!TENANT_SCHEMA_NAME_PATTERN.test(name)) return false;
  const suffix = name.length - TENANT_SCHEMA_PREFIX.length;
  return suffix >= TENANT_SLUG_MIN_LENGTH && suffix <= TENANT_SLUG_MAX_LENGTH;
}
