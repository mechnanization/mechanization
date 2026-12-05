/**
 * The actions the console's registry writes to its log, as the services write them (`tenant.create`,
 * `tenant.features_change`, `subscription.payment_reverse` …): what the audit page's action filter offers. A new
 * action is a line here and its words in `platform.audit.actions`; until then the log still shows it, as its code
 * (`AuditAction`), so an action this list lacks is never a hidden one.
 */
export const KNOWN_AUDIT_ACTIONS = [
  'tenant.create',
  'tenant.update',
  'tenant.deactivate',
  'tenant.reactivate',
  'tenant.features_change',
  'tenant.provisioned',
  'tenant.provisioning_failed',
  'tenant.provisioning_retry',
  'subscription.plan_create',
  'subscription.payment_record',
  'subscription.payment_reverse',
  'auth.forbidden',
  'auth.unauthorized',
] as const;

export type KnownAuditAction = (typeof KNOWN_AUDIT_ACTIONS)[number];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * A municipality's id in the address: a real id or nothing. The staff portal's `param.id()` takes any id-shaped
 * word; this one is sent to the server, which refuses what is not a UUID, so the page never asks it to.
 */
export const uuidParam = {
  parse: (raw: string | null): string => {
    const value = (raw ?? '').trim().toLowerCase();
    return UUID.test(value) ? value : '';
  },
  serialize: (value: string): string | null => (value && UUID.test(value) ? value : null),
};

/** A `before` or `after` as the log shows it: indented JSON for an object, `null` for nothing. The registry's fields only. */
export function auditJson(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  return JSON.stringify(value, null, 2);
}

/** Whether a log row has anything to expand: a change records what it was and what it became. */
export const hasAuditDetails = (entry: { before: unknown; after: unknown }): boolean => auditJson(entry.before) !== null || auditJson(entry.after) !== null;
