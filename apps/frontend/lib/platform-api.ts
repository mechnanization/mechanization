import type {
  CreatePlatformTenantInput,
  DeactivatePlatformTenantInput,
  PlatformTenantListItem,
  PlatformTenantListQuery,
  PlatformTenantView,
  ReactivatePlatformTenantInput,
  RetryPlatformProvisioningInput,
  UpdatePlatformTenantInput,
} from '@mechanization/shared-schemas';
import { platformFetch } from './platform-api-client';

/**
 * The console's calls (docs/platform-admin-plan.md §8.3), every one through `platformFetch`: the
 * operator's own session, `/platform/…`, never a municipality's. A municipality is addressed by its registry
 * id. Every write carries the `expectedUpdatedAt` of the copy the screen holds, so two operators never
 * overwrite each other unseen (`PLATFORM_TENANT_CHANGED_SINCE_LOADED`).
 *
 * The types are the shared contract's; nothing here is proposed.
 */

export interface PlatformTenantPage {
  items: PlatformTenantListItem[];
  total: number;
}

/** Only what is set goes on the query string: an absent filter is the server's default. */
export function tenantListPath(query: Partial<PlatformTenantListQuery>): string {
  const params = new URLSearchParams();
  if (query.search) params.set('search', query.search);
  if (query.status) params.set('status', query.status);
  if (query.limit !== undefined) params.set('limit', String(query.limit));
  if (query.offset !== undefined) params.set('offset', String(query.offset));
  const text = params.toString();
  return `/tenants${text ? `?${text}` : ''}`;
}

export const listPlatformTenants = (query: Partial<PlatformTenantListQuery>, signal?: AbortSignal) =>
  platformFetch<PlatformTenantPage>(tenantListPath(query), { signal });

const tenantPath = (tenantId: string) => `/tenants/${encodeURIComponent(tenantId)}`;

export const getPlatformTenant = (tenantId: string, signal?: AbortSignal) =>
  platformFetch<PlatformTenantView>(tenantPath(tenantId), { signal });

export const createPlatformTenant = (body: CreatePlatformTenantInput) =>
  platformFetch<PlatformTenantView>('/tenants', { method: 'POST', body: JSON.stringify(body) });

export const updatePlatformTenant = (tenantId: string, body: UpdatePlatformTenantInput) =>
  platformFetch<PlatformTenantView>(tenantPath(tenantId), { method: 'PATCH', body: JSON.stringify(body) });

export const deactivatePlatformTenant = (tenantId: string, body: DeactivatePlatformTenantInput) =>
  platformFetch<PlatformTenantView>(`${tenantPath(tenantId)}/deactivate`, { method: 'POST', body: JSON.stringify(body) });

export const reactivatePlatformTenant = (tenantId: string, body: ReactivatePlatformTenantInput) =>
  platformFetch<PlatformTenantView>(`${tenantPath(tenantId)}/reactivate`, { method: 'POST', body: JSON.stringify(body) });

export const retryPlatformProvisioning = (tenantId: string, body: RetryPlatformProvisioningInput) =>
  platformFetch<PlatformTenantView>(`${tenantPath(tenantId)}/provisioning/retry`, { method: 'POST', body: JSON.stringify(body) });
