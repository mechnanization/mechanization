import type { EventEmitter2 } from '@nestjs/event-emitter';
import type { StaffActor } from '../../common/actor';
import { EVENTS, publish } from '../../common/events';

/** The officer asking: their municipality, and the account Day3ati knows them by (our staff id). */
export interface ComplaintsActor extends StaffActor {
  tenantSlug: string;
}

/** What a Complaints change is filed under in the audit trail. */
export type ComplaintsEntity =
  | 'ComplaintCategory'
  | 'ComplaintStatus'
  | 'ComplaintTeam'
  | 'ComplaintSettings'
  | 'ComplaintReport';

/**
 * Records that a change to Complaints was accepted by Day3ati
 * (`complaints.changed`, the audit listener's event). Called after Day3ati
 * answered, so a refused change leaves no row. `after` holds ids, stages and
 * switches, never a title, a reply, a name or any text a person wrote: a report
 * is a resident's, and its words stay on Day3ati.
 */
export function emitComplaintsChanged(
  events: EventEmitter2,
  who: ComplaintsActor,
  change: { action: string; entityType: ComplaintsEntity; entityId: string; after?: Record<string, unknown> },
): void {
  publish(events, EVENTS.COMPLAINTS_CHANGED, {
    tenantSlug: who.tenantSlug,
    ...change,
    actorId: who.id,
    actorRole: who.role,
  });
}
