import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  FEATURE_KEYS,
  SUBSCRIPTION_CURRENCIES,
  SUBSCRIPTION_CYCLE,
  SUBSCRIPTION_ENTRY_KIND,
  SUBSCRIPTION_PAYMENT_METHOD,
  SUBSCRIPTION_PAYMENT_MODEL,
  TENANT_PROVISIONING_STATUS,
  TIER_KEYS,
} from '@mechanization/shared-schemas';
import {
  SubscriptionCycle,
  SubscriptionEntryKind,
  SubscriptionPaymentModel,
  TenantProvisioningStatus,
} from '../../generated/registry-client';

/**
 * The System Admin console's vocabulary lives twice: in shared-schemas, which the
 * API and the portal both read, and in the registry, which the migration and the
 * generated Prisma client define. Nothing compares the tenant enums either
 * (packages/shared-schemas/CLAUDE.md), and a mismatch there compiles and fails at
 * run time. These specs fail when one side of the registry's moves alone, in the
 * four places the console's values cross: the Postgres enums, the feature keys the
 * backfill writes, and the shapes the CHECKs hold.
 */

const MIGRATIONS = join(__dirname, 'registry', 'migrations');

function registrySql(): Array<{ folder: string; sql: string }> {
  return readdirSync(MIGRATIONS, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => ({ folder: entry.name, sql: readFileSync(join(MIGRATIONS, entry.name, 'migration.sql'), 'utf8') }));
}

/** The pattern a named CHECK holds, as the migration writes it. */
function checkPattern(constraint: string): RegExp {
  for (const { sql } of registrySql()) {
    const hit = new RegExp(`"${constraint}" CHECK \\(.*? ~ '([^']+)'\\)`).exec(sql);
    if (hit) return new RegExp(hit[1]!);
  }
  throw new Error(`CHECK ${constraint} is in no registry migration`);
}

describe('the registry enums and shared-schemas', () => {
  it.each([
    ['TenantProvisioningStatus', TENANT_PROVISIONING_STATUS, TenantProvisioningStatus],
    ['SubscriptionPaymentModel', SUBSCRIPTION_PAYMENT_MODEL, SubscriptionPaymentModel],
    ['SubscriptionCycle', SUBSCRIPTION_CYCLE, SubscriptionCycle],
    ['SubscriptionEntryKind', SUBSCRIPTION_ENTRY_KIND, SubscriptionEntryKind],
  ] as const)('%s lists the same values on both sides', (_name, shared, generated) => {
    expect([...shared].sort()).toEqual(Object.values(generated).sort());
  });
});

describe('the feature keys the registry backfills', () => {
  /** Every key a registry migration inserts into `tenant_features`, by migration. */
  function backfilled(): Map<string, string[]> {
    const byMigration = new Map<string, string[]>();
    for (const { folder, sql } of registrySql()) {
      const insert = /INSERT INTO "tenant_features"[\s\S]*?CROSS JOIN \(VALUES([\s\S]*?)\) AS k\("key"\)/.exec(sql);
      if (insert) byMigration.set(folder, [...insert[1]!.matchAll(/\('([^']+)'\)/g)].map((hit) => hit[1]!));
    }
    return byMigration;
  }

  it('are all features of the catalogue: a backfilled key nobody can switch is a typo', () => {
    const found = backfilled();
    expect([...found.keys()]).toContain('0002_platform_admin');
    for (const [folder, keys] of found) {
      for (const key of keys) {
        expect({ folder, key, known: (FEATURE_KEYS as readonly string[]).includes(key) }).toEqual({ folder, key, known: true });
      }
    }
  });

  /**
   * A feature added after 0002 needs its own registry migration giving every existing
   * municipality a row, or it stays off for all of them: a missing row means off. If one
   * is meant to start dark, change this on purpose and say why.
   */
  it('cover every feature of the catalogue today', () => {
    const all = new Set([...backfilled().values()].flat());
    expect([...all].sort()).toEqual([...FEATURE_KEYS].sort());
  });
});

describe('the shapes the registry CHECKs hold', () => {
  it('accept every feature key (tenant_features_key_format)', () => {
    for (const key of FEATURE_KEYS) expect(key).toMatch(checkPattern('tenant_features_key_format'));
  });

  it('accept every tier key (tenants_tier_format)', () => {
    for (const key of TIER_KEYS) expect(key).toMatch(checkPattern('tenants_tier_format'));
  });

  it('accept every payment method (tenant_subscription_payments_method_format)', () => {
    for (const method of SUBSCRIPTION_PAYMENT_METHOD) {
      expect(method).toMatch(checkPattern('tenant_subscription_payments_method_format'));
    }
  });

  it('accept every offered currency (the ISO shape of both currency CHECKs)', () => {
    for (const currency of SUBSCRIPTION_CURRENCIES) {
      expect(currency).toMatch(checkPattern('tenant_subscription_plans_currency_format'));
      expect(currency).toMatch(checkPattern('tenant_subscription_payments_currency_format'));
    }
  });

  it('refuse what the shape is there to refuse, so the patterns above are not read as empty', () => {
    expect('Fees').not.toMatch(checkPattern('tenant_features_key_format'));
    expect('usd').not.toMatch(checkPattern('tenant_subscription_plans_currency_format'));
  });
});
