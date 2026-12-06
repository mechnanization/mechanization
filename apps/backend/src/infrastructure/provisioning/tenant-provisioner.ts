import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Client } from 'pg';
import type { ProvisioningBounds, TenantProvisioner } from '../../domain/interfaces/platform-tenant.interface';
import { migrateTenantSchema } from '../prisma/tenant-migrator';

/**
 * The DDL half of provisioning (docs/platform-admin-plan.md §7): the schema and its
 * tenant migrations, moved out of `provision-tenant.ts` so the job and the CLI run
 * the same steps. Every step is idempotent (`migrateTenantSchema`), so a run cut
 * short is completed by the next.
 *
 * DDL goes over `DIRECT_URL`, a session-mode connection: schema and type creation
 * through a transaction pooler is unreliable. The same connection holds
 * `pg_try_advisory_lock` for the run's whole length, so two runs of one slug never
 * interleave, whatever the claim's timeout says; the lock goes with the connection
 * if the process dies.
 */
@Injectable()
export class PgTenantProvisioner implements TenantProvisioner {
  constructor(private readonly config: ConfigService) {}

  async withProvisioningLock<T>(
    slug: string,
    bounds: ProvisioningBounds,
    work: (migrate: (schemaName: string) => Promise<{ applied: number; skipped: number }>) => Promise<T>,
  ): Promise<{ ran: true; value: T } | { ran: false }> {
    const ddl = new Client({ connectionString: this.config.getOrThrow<string>('DIRECT_URL') });
    await ddl.connect();
    const key = `platform:provision:${slug}`;
    let locked = false;
    try {
      const { rows } = await ddl.query<{ locked: boolean }>('SELECT pg_try_advisory_lock(hashtext($1)) AS locked', [key]);
      locked = rows[0]?.locked === true;
      if (!locked) return { ran: false };

      // Bounded, as `migrate-all-tenants.ts` bounds its loop: a lock it cannot get fails the run, never stalls it.
      await ddl.query("SELECT set_config('lock_timeout', $1, false), set_config('statement_timeout', $2, false)", [
        bounds.lockTimeout,
        bounds.statementTimeout,
      ]);

      const value = await work(async (schemaName) => {
        const { applied, skipped } = await migrateTenantSchema(ddl, schemaName);
        return { applied: applied.length, skipped: skipped.length };
      });
      return { ran: true, value };
    } finally {
      if (locked) await ddl.query('SELECT pg_advisory_unlock(hashtext($1))', [key]).catch(() => undefined);
      await ddl.end().catch(() => undefined);
    }
  }
}
