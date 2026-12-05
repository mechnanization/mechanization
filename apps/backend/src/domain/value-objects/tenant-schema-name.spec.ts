import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { RESERVED_TENANT_SLUGS as SHARED_RESERVED_TENANT_SLUGS } from '@mechanization/shared-schemas';
import {
  RESERVED_TENANT_SLUGS,
  TENANT_SCHEMA_NAME_PATTERN,
  TENANT_SLUG_MAX_LENGTH,
  TENANT_SLUG_MIN_LENGTH,
  TENANT_SLUG_PATTERN,
  isReservedTenantSlug,
  isTenantSchemaName,
  isTenantSlug,
  tenantSchemaNameFor,
} from './tenant-schema-name';
import { TenantSlug } from './tenant-slug.vo';

/**
 * The tenant schema name is the isolation boundary, interpolated wherever it
 * is used. One rule (DRY-10); these pin what it admits, and that the plain-node
 * copy the database tools import has not drifted from it.
 */
describe('tenant schema names', () => {
  it('admits exactly the names TenantSlug generates', () => {
    for (const slug of ['albazourieh', 'deir-el-qamar', 'maarakeh', 'a1']) {
      expect(isTenantSlug(slug)).toBe(true);
      expect(tenantSchemaNameFor(slug)).toBe(TenantSlug.parse(slug).schemaName);
      expect(isTenantSchemaName(TenantSlug.parse(slug).schemaName)).toBe(true);
    }
  });

  it.each([
    'public',
    '',
    'tenant_',
    'tenant_a',
    'tenant_UPPER',
    'tenant_with-hyphen',
    'tenant__double',
    'tenant_trailing_',
    '_tenant_x',
    'tenant_' + 'x'.repeat(51),
    'tenant_a; DROP SCHEMA public CASCADE',
    '../../etc',
  ])('refuses %s', (name) => {
    expect(isTenantSchemaName(name)).toBe(false);
  });

  it('is the rule scripts/db/tenant-schema-name.mjs repeats for the database tools', () => {
    const copy = readFileSync(join(__dirname, '../../../../../scripts/db/tenant-schema-name.mjs'), 'utf8');
    const constant = (name: string) => {
      const match = new RegExp(`export const ${name} = (.+);`).exec(copy);
      if (!match) throw new Error(`${name} is missing from scripts/db/tenant-schema-name.mjs`);
      return match[1];
    };

    expect(constant('TENANT_SLUG_PATTERN')).toBe(String(TENANT_SLUG_PATTERN));
    expect(constant('TENANT_SCHEMA_NAME_PATTERN')).toBe(String(TENANT_SCHEMA_NAME_PATTERN));
    expect(constant('TENANT_SLUG_MIN_LENGTH')).toBe(String(TENANT_SLUG_MIN_LENGTH));
    expect(constant('TENANT_SLUG_MAX_LENGTH')).toBe(String(TENANT_SLUG_MAX_LENGTH));
  });

  /**
   * The slugs the portal serves as its own paths (the System Admin console, decided
   * 2026-12-04). Three copies, one list: the domain's, the plain-node tools' and the
   * one the console and the portal read from shared-schemas.
   */
  describe('reserved slugs', () => {
    it('are the same three lists: domain, scripts/db and shared-schemas', () => {
      const copy = readFileSync(join(__dirname, '../../../../../scripts/db/tenant-schema-name.mjs'), 'utf8');
      const line = /export const RESERVED_TENANT_SLUGS = (.+);/.exec(copy);
      if (!line) throw new Error('RESERVED_TENANT_SLUGS is missing from scripts/db/tenant-schema-name.mjs');
      const inScripts = JSON.parse(line[1]!.replace(/'/g, '"')) as string[];

      expect([...RESERVED_TENANT_SLUGS].sort()).toEqual([...SHARED_RESERVED_TENANT_SLUGS].sort());
      expect([...inScripts].sort()).toEqual([...RESERVED_TENANT_SLUGS].sort());
      expect([...RESERVED_TENANT_SLUGS].sort()).toEqual(['api', 'platform']);
    });

    it.each(['platform', 'api', ' Platform ', 'API'])('reserves %s', (slug) => {
      expect(isReservedTenantSlug(slug)).toBe(true);
    });

    it.each(['albazourieh', 'platform-two', 'my-api', 'apis'])('leaves %s to a municipality', (slug) => {
      expect(isReservedTenantSlug(slug)).toBe(false);
    });

    // A municipality already holding one of these must keep resolving: only creation refuses it.
    it.each(['platform', 'api'])('is still a valid slug and schema name for an existing %s', (slug) => {
      expect(isTenantSlug(slug)).toBe(true);
      expect(TenantSlug.parse(slug).schemaName).toBe(`tenant_${slug}`);
    });

    // Creation is where they are refused: the console's create and the provisioning CLI both go through parseNew.
    it.each(['platform', ' API '])('refuses %s for a new municipality', (slug) => {
      expect(() => TenantSlug.parseNew(slug)).toThrow(expect.objectContaining({ code: 'TENANT_SLUG_RESERVED' }));
    });

    it("checks a new slug's shape first, and lets an ordinary one through", () => {
      expect(() => TenantSlug.parseNew('a')).toThrow(expect.objectContaining({ code: 'TENANT_SLUG_LENGTH' }));
      expect(TenantSlug.parseNew(' My-Api ').value).toBe('my-api');
    });
  });
});
