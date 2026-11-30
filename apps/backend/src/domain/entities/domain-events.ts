/**
 * The events an aggregate records, by name, with what each carries.
 *
 * The application's event module (`application/common/events.ts`) takes these
 * names into its own list, so a name an entity records and the name a listener
 * hears are one constant. They live here because the domain may import nothing
 * outside it.
 */
export const DOMAIN_EVENTS = {
  REGISTRATION_SUBMITTED: 'registration.submitted',
  USER_LOGGED_IN: 'user.logged-in',
} as const;

/** A registration filed: who filed it and how many properties it carries. */
export interface RegistrationSubmitted {
  registrationId: string;
  citizenId: string;
  referenceNumber: string;
  propertyCount: number;
}

/** A sign-in, staff or citizen. */
export interface UserLoggedIn {
  userId: string;
  kind: string;
  role?: string;
  email?: string;
  tenantSlug: string;
  ip?: string;
  userAgent?: string;
}

export interface DomainEventPayloads {
  [DOMAIN_EVENTS.REGISTRATION_SUBMITTED]: RegistrationSubmitted;
  [DOMAIN_EVENTS.USER_LOGGED_IN]: UserLoggedIn;
}

export type DomainEventName = keyof DomainEventPayloads;

/**
 * A domain event recorded by an aggregate. Plain data — the application layer
 * hands these to @nestjs/event-emitter, but the domain itself has no idea a
 * framework event bus exists.
 */
export type DomainEvent<K extends DomainEventName = DomainEventName> = {
  [N in K]: { readonly name: N; readonly occurredAt: Date; readonly payload: DomainEventPayloads[N] };
}[K];
