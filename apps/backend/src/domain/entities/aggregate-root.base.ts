import type { DomainEvent, DomainEventName, DomainEventPayloads } from './domain-events';

/**
 * Aggregates record events instead of publishing them, so a rule change and its
 * audit trail are decided in the same place. The application service drains them
 * after the write succeeds — nothing is announced that did not persist.
 *
 * `K` is the events this aggregate may record (`domain-events.ts`), so its
 * drain is typed to them.
 */
export abstract class AggregateRoot<K extends DomainEventName = DomainEventName> {
  private readonly _events: DomainEvent<K>[] = [];

  protected record<N extends K>(name: N, payload: DomainEventPayloads[N]): void {
    this._events.push({ name, occurredAt: new Date(), payload } as DomainEvent<K>);
  }

  /** Returns the pending events and clears them, so a re-drain publishes nothing. */
  pullEvents(): DomainEvent<K>[] {
    return this._events.splice(0, this._events.length);
  }

  get hasPendingEvents(): boolean {
    return this._events.length > 0;
  }
}
