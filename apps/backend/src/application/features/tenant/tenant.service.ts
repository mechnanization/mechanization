import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PORTAL_FEATURE_KEYS } from '@mechanization/shared-schemas';
import { Tenant, TenantProps } from '../../../domain/entities/tenant.entity';
import { NotFoundError } from '../../../domain/errors/domain-error';
import { TENANT_REPOSITORY } from '../../../domain/interfaces/base-repository.interface';
import { TenantRepository } from '../../../domain/interfaces/tenant-repository.interface';
import { CacheEntryOptions, RedisCacheService } from '../../../infrastructure/cache/redis-cache.service';
import { isTransientConnectionError } from '../../../infrastructure/prisma/with-connection-retry';
import { APP_CONFIG } from '../../common/app.config';

/**
 * A municipality's entry lives at most this long in a process's own memory, on
 * the way in (`set`) and on a refill from Redis (`get`) alike: see
 * `CacheEntryOptions.localMaxSeconds` and `APP_CONFIG.cache.tenantLocalMaxSeconds`.
 */
const TENANT_ENTRY: CacheEntryOptions = { localMaxSeconds: APP_CONFIG.cache.tenantLocalMaxSeconds };

/** The cache key of one municipality, by its slug as the URL spells it. */
function resolveKey(slug: string): string {
  return `tenant:resolve:${slug.toLowerCase()}`;
}

export interface PublicTenantConfig {
  slug: string;
  name: string;
  nameAr: string;
  enabledPropertyTypes: string[];
  requiredDocuments: string[];
  branding: { logoUrl?: string; primaryColor?: string; accentColor?: string };
  supportPhone?: string;
  /**
   * The features that change what the citizen portal shows, and only those (`PORTAL_FEATURE_KEYS`): this
   * answer is unauthenticated, and the whole set would tell anyone what a municipality has switched off
   * (docs/platform-admin-plan.md §5.5).
   */
  portalFeatures: string[];
}

@Injectable()
export class TenantService {
  private readonly logger = new Logger(TenantService.name);

  /**
   * The last record successfully read for each slug, held for the life of the
   * process. A handful of municipalities, a few hundred bytes each.
   */
  private readonly lastKnownGood = new Map<string, TenantProps>();

  constructor(
    @Inject(TENANT_REPOSITORY) private readonly tenants: TenantRepository,
    private readonly cache: RedisCacheService,
    private readonly config: ConfigService,
  ) {}

  /**
   * Resolves a slug to a municipality and refuses anything not fit to serve —
   * inactive, or registered but never provisioned.
   *
   * Cached: `TenantMiddleware` calls this on every tenant-scoped request,
   * before anything else runs, against a table that only changes at
   * onboarding time — so an uncached lookup here taxes every single request
   * with a round trip to the registry (the `public` schema) for data that is,
   * for practical purposes, static. `RedisCacheService` degrades to a no-op
   * when `REDIS_URL` is unset, so this is additive, same as the dashboard
   * cache. A newly onboarded tenant is never stale — a not-found slug is
   * never cached, so the first request after provisioning is always a live
   * lookup.
   *
   * How long a change takes to be seen. Redis keeps an entry for
   * `TENANT_CACHE_TTL_SECONDS`; a process keeps it in its own memory for at
   * most `APP_CONFIG.cache.tenantLocalMaxSeconds` (`TENANT_ENTRY`), because
   * nothing clears that memory in another process. So a change followed by
   * `evict` is seen by every process within those few seconds, with Redis or
   * without; a change made behind the API's back (SQL by hand) waits for the
   * Redis entry to expire, or, with no Redis, for those few seconds.
   */
  async resolve(slug: string): Promise<Tenant> {
    const normalizedSlug = slug.toLowerCase();
    const key = resolveKey(normalizedSlug);

    const found = await this.cache.get<TenantProps>(key, TENANT_ENTRY);
    /*
      An entry cached before the features existed has none: read as "everything off" it would hide every
      feature of the municipality until it expired. It is a miss, and the registry is read again.
    */
    const cached = found && Array.isArray(found.features) ? found : null;
    let tenant: Tenant;

    if (cached) {
      /*
       * Remembered from a cache hit too, not only from a registry read. A
       * process whose requests all hit the cache would otherwise keep, as its
       * fallback, whatever it last read from the registry itself — possibly a
       * municipality since deactivated, which an outage would then bring back.
       */
      this.lastKnownGood.set(normalizedSlug, cached);
      tenant = this.rehydrate(cached);
    } else {
      try {
        tenant = await this.fetchAndCache(normalizedSlug, key);
      } catch (error) {
        /*
         * Last known good, when the registry is unreachable.
         *
         * This lookup gates every request, so a database blip that lands in the
         * moment after the Redis entry expires takes the entire portal down —
         * not one screen, every screen, for a row that changes when a
         * municipality is onboarded and essentially never again. That is what
         * happened: a P1001 in the middleware, 500 on citizens, on fees, on
         * everything.
         *
         * Serving a remembered copy through the outage is plainly better than
         * refusing to serve anything. Only for a *connection* failure — a
         * genuinely missing or renamed slug still throws, since answering that
         * from memory would keep a decommissioned municipality alive.
         */
        const remembered = this.lastKnownGood.get(normalizedSlug);
        if (!remembered || !isTransientConnectionError(error)) throw error;

        this.logger.warn(
          `Registry unreachable for '${normalizedSlug}'; serving the last known good record.`,
        );
        tenant = this.rehydrate(remembered);
      }
    }

    tenant.assertServable();
    tenant.assertSchemaNameConsistent();
    return tenant;
  }

  private rehydrate(props: TenantProps): Tenant {
    // JSON round-tripped through Redis, so provisionedAt comes back as a
    // string rather than a Date.
    return Tenant.rehydrate({
      ...props,
      provisionedAt: props.provisionedAt ? new Date(props.provisionedAt) : null,
    });
  }

  private async fetchAndCache(slug: string, key: string): Promise<Tenant> {
    const tenant = await this.tenants.findBySlug(slug);
    if (!tenant) {
      throw new NotFoundError({
        code: 'TENANT_NOT_FOUND',
        message: 'Tenant was not found',
      });
    }

    const ttl = this.config.getOrThrow<number>('TENANT_CACHE_TTL_SECONDS');
    await this.cache.set(key, tenant.toProps(), ttl, TENANT_ENTRY);
    // Kept without expiry, in this process only. It is the fallback for an
    // unreachable registry, so a TTL on it would remove the safety net at
    // exactly the moment the Redis entry expired too — which is the scenario.
    this.lastKnownGood.set(slug, tenant.toProps());
    return tenant;
  }

  /**
   * Drops a municipality's cached entry, here and in Redis, so the next request
   * on any process reads the registry: call it after committing a change to the
   * municipality's row. Other processes see the change within
   * `APP_CONFIG.cache.tenantLocalMaxSeconds`, the most they keep the entry in
   * their own memory. `lastKnownGood` is left alone: it is replaced by the next
   * successful read, and emptying it would only remove the outage fallback.
   */
  async evict(slug: string): Promise<void> {
    await this.cache.delete(resolveKey(slug));
  }

  /**
   * What the public wizard is allowed to know. Deliberately excludes
   * `adminPathSegment` and `schemaName`: this endpoint is unauthenticated, and
   * handing out the admin URL would remove what little the obscure path buys.
   */
  async getPublicConfig(slug: string): Promise<PublicTenantConfig> {
    const tenant = await this.resolve(slug);
    const config = tenant.config;

    return {
      slug: tenant.slug,
      name: tenant.name,
      nameAr: tenant.nameAr,
      enabledPropertyTypes: config.enabledPropertyTypes ?? ['BUILDING', 'HOUSE', 'LAND', 'TENT'],
      requiredDocuments: config.requiredDocuments ?? ['IDENTITY'],
      branding: config.branding ?? {},
      supportPhone: config.supportPhone,
      portalFeatures: PORTAL_FEATURE_KEYS.filter((key) => tenant.hasFeature(key)),
    };
  }

  /**
   * Staff-only: the admin path so the dashboard can build links, and every feature the platform has
   * switched on, which the navigation hides its rows by (plan §5.5).
   */
  async getAdminConfig(slug: string): Promise<PublicTenantConfig & { adminPathSegment: string; features: string[] }> {
    const tenant = await this.resolve(slug);
    const publicConfig = await this.getPublicConfig(slug);
    return { ...publicConfig, adminPathSegment: tenant.adminPathSegment, features: [...tenant.features] };
  }
}
