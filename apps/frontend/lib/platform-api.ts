import type {
  ApplyFeatureChangeInput,
  CreatePlatformTenantInput,
  DeactivatePlatformTenantInput,
  FeatureChangeInput,
  FeatureChangePreview,
  PlatformAuditEntryView,
  PlatformAuditQuery,
  PlatformFeaturesView,
  PlatformTenantListItem,
  PlatformTenantListQuery,
  PlatformTenantView,
  ReactivatePlatformTenantInput,
  RecordSubscriptionPaymentInput,
  RetryPlatformProvisioningInput,
  ReverseSubscriptionPaymentInput,
  SubscriptionLedgerEntryView,
  SubscriptionPlanVersionView,
  SubscriptionStatementView,
  CreateSubscriptionPlanInput,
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

// ─────────────────────────────  Features  ─────────────────────────────

export const getPlatformFeatures = (tenantId: string, signal?: AbortSignal) =>
  platformFetch<PlatformFeaturesView>(`${tenantPath(tenantId)}/features`, { signal });

/** What a change would leave and hide. Writes nothing. */
export const previewPlatformFeatureChange = (tenantId: string, body: FeatureChangeInput, signal?: AbortSignal) =>
  platformFetch<FeatureChangePreview>(`${tenantPath(tenantId)}/features/preview`, { method: 'POST', body: JSON.stringify(body), signal });

export const applyPlatformFeatureChange = (tenantId: string, body: ApplyFeatureChangeInput) =>
  platformFetch<PlatformFeaturesView>(`${tenantPath(tenantId)}/features`, { method: 'PUT', body: JSON.stringify(body) });

// ─────────────────────────────  Subscription  ─────────────────────────────

/** The statement is derived on every read; `asOf` (a day) defaults to today in Beirut on the server. */
export const getPlatformSubscription = (tenantId: string, asOf?: string, signal?: AbortSignal) =>
  platformFetch<SubscriptionStatementView>(`${tenantPath(tenantId)}/subscription${asOf ? `?asOf=${encodeURIComponent(asOf)}` : ''}`, { signal });

export const createPlatformPlan = (tenantId: string, body: CreateSubscriptionPlanInput) =>
  platformFetch<SubscriptionPlanVersionView>(`${tenantPath(tenantId)}/subscription/plans`, { method: 'POST', body: JSON.stringify(body) });

export const recordPlatformPayment = (tenantId: string, body: RecordSubscriptionPaymentInput) =>
  platformFetch<SubscriptionLedgerEntryView>(`${tenantPath(tenantId)}/subscription/payments`, { method: 'POST', body: JSON.stringify(body) });

/** A reversal of a payment, by the entry's id: nothing is ever edited or deleted. */
export const reversePlatformPayment = (tenantId: string, entryId: string, body: ReverseSubscriptionPaymentInput) =>
  platformFetch<SubscriptionLedgerEntryView>(`${tenantPath(tenantId)}/subscription/payments/${encodeURIComponent(entryId)}/reverse`, { method: 'POST', body: JSON.stringify(body) });

// ─────────────────────────────  The log  ─────────────────────────────

export interface PlatformAuditPage {
  items: PlatformAuditEntryView[];
  total: number;
}

/** Only what is set goes on the query string: an absent filter is the server's default. */
export function auditListPath(query: Partial<PlatformAuditQuery>): string {
  const params = new URLSearchParams();
  if (query.tenantId) params.set('tenantId', query.tenantId);
  if (query.operatorId) params.set('operatorId', query.operatorId);
  if (query.action) params.set('action', query.action);
  if (query.from) params.set('from', query.from);
  if (query.to) params.set('to', query.to);
  if (query.limit !== undefined) params.set('limit', String(query.limit));
  if (query.offset !== undefined) params.set('offset', String(query.offset));
  const text = params.toString();
  return `/audit${text ? `?${text}` : ''}`;
}

export const listPlatformAudit = (query: Partial<PlatformAuditQuery>, signal?: AbortSignal) =>
  platformFetch<PlatformAuditPage>(auditListPath(query), { signal });

export const retryPlatformProvisioning = (tenantId: string, body: RetryPlatformProvisioningInput) =>
  platformFetch<PlatformTenantView>(`${tenantPath(tenantId)}/provisioning/retry`, { method: 'POST', body: JSON.stringify(body) });
