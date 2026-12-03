import { type Day3atiRoleOption, type Day3atiRolesAnswer } from '@mechanization/shared-schemas';
import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  DAY3ATI_INTEGRATION,
  Day3atiApiError,
  type Day3atiIntegration,
} from '../../../domain/interfaces/day3ati-integration.interface';
import { APP_CONFIG } from '../../common/app.config';
import { ConflictError } from '../../common/exceptions';

interface CachedRoles {
  roles: Day3atiRoleOption[];
  until: number;
}

/**
 * The roles Day3ati lets this client give a staff account in a municipality's
 * village (`GET /api/v1/integration/tenants/{tenant}/roles`): what the staff
 * form offers, and what a chosen role is checked against before it is stored.
 *
 * - **Kept a few minutes per municipality** (`APP_CONFIG.cache.day3atiRolesTtlSeconds`),
 *   in this process's memory, as Day3ati's guide asks. Concurrent callers share
 *   one read. A failed read is never kept, and no old list is served in its
 *   place: a role Day3ati withdrew is not offered from a stale copy.
 * - **Never a guess.** `list` says why there are no roles (`NOT_CONFIGURED`,
 *   `NOT_LINKED`, `UNAVAILABLE`) so the form can say it; `resolve` refuses a
 *   key with a coded error rather than storing a role Day3ati would refuse.
 */
@Injectable()
export class Day3atiRolesService {
  private readonly logger = new Logger(Day3atiRolesService.name);
  private readonly cache = new Map<string, CachedRoles>();
  private readonly reading = new Map<string, Promise<Day3atiRoleOption[]>>();

  constructor(@Inject(DAY3ATI_INTEGRATION) private readonly integration: Day3atiIntegration) {}

  /** The roles to offer, and why there are none when there are none. Never throws for Day3ati's sake. */
  async list(tenantSlug: string, now: number = Date.now()): Promise<Day3atiRolesAnswer> {
    if (!this.integration.isConfigured) return { status: 'NOT_CONFIGURED', roles: [] };
    try {
      return { status: 'READY', roles: await this.roles(tenantSlug, now) };
    } catch (error) {
      if (error instanceof Day3atiApiError && error.isTenantNotMapped) return { status: 'NOT_LINKED', roles: [] };
      // The code only: the answer may carry a URL, and a refusal's body nothing a screen needs.
      this.logger.warn(`Day3ati role list unavailable for ${tenantSlug} (${codeOf(error)})`);
      return { status: 'UNAVAILABLE', roles: [] };
    }
  }

  /**
   * The role `key` names, as Day3ati lists it now, for storing on an account.
   * Refuses a key Day3ati does not list here (`STAFF_DAY3ATI_ROLE_NOT_OFFERED`), a
   * municipality Day3ati is not connected for (`STAFF_DAY3ATI_NOT_CONNECTED`), and a
   * list that cannot be read (`STAFF_DAY3ATI_ROLES_UNAVAILABLE`).
   */
  async resolve(tenantSlug: string, key: string, now: number = Date.now()): Promise<Day3atiRoleOption> {
    const answer = await this.list(tenantSlug, now);
    if (answer.status === 'NOT_CONFIGURED' || answer.status === 'NOT_LINKED') {
      throw new ConflictError({
        code: 'STAFF_DAY3ATI_NOT_CONNECTED',
        message: 'Day3ati is not connected for this municipality',
        params: { reason: answer.status },
      });
    }
    if (answer.status === 'UNAVAILABLE') {
      throw new ConflictError({ code: 'STAFF_DAY3ATI_ROLES_UNAVAILABLE', message: 'Day3ati roles could not be read' });
    }
    const role = answer.roles.find((option) => option.key === key);
    if (!role) {
      throw new ConflictError({
        code: 'STAFF_DAY3ATI_ROLE_NOT_OFFERED',
        message: 'Day3ati does not offer this role for this municipality',
        params: { role: key },
      });
    }
    return role;
  }

  /** The role as Day3ati lists it now, or null (not listed, or the list cannot be read). For the sync's refresh. */
  async find(tenantSlug: string, key: string, now: number = Date.now()): Promise<Day3atiRoleOption | null> {
    const answer = await this.list(tenantSlug, now);
    return answer.roles.find((option) => option.key === key) ?? null;
  }

  /** Drops the kept list, so the next read asks Day3ati: «مزامنة» asks afresh. */
  forget(tenantSlug: string): void {
    this.cache.delete(tenantSlug);
  }

  private async roles(tenantSlug: string, now: number): Promise<Day3atiRoleOption[]> {
    const kept = this.cache.get(tenantSlug);
    if (kept && kept.until > now) return kept.roles;

    let read = this.reading.get(tenantSlug);
    if (!read) {
      read = this.integration.listRoles(tenantSlug).then(
        (roles) => {
          this.cache.set(tenantSlug, { roles, until: Date.now() + APP_CONFIG.cache.day3atiRolesTtlSeconds * 1000 });
          return roles;
        },
        (error: unknown) => {
          this.cache.delete(tenantSlug);
          throw error;
        },
      );
      this.reading.set(tenantSlug, read);
      const clear = () => {
        if (this.reading.get(tenantSlug) === read) this.reading.delete(tenantSlug);
      };
      read.then(clear, clear);
    }
    return read;
  }
}

function codeOf(error: unknown): string {
  return error instanceof Day3atiApiError ? error.code : error instanceof Error ? error.name : 'unknown error';
}
