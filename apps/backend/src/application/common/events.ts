import { OnEvent, type EventEmitter2 } from '@nestjs/event-emitter';
import {
  DOMAIN_EVENTS,
  type RegistrationSubmitted,
  type UserLoggedIn,
} from '../../domain/entities/domain-events';

/**
 * Every event this API emits, by name, and what each one carries (audit ARCH-15).
 *
 * Emission is synchronous, with no wildcards (`EventEmitterModule.forRoot` in
 * `AppModule`): a listener runs inside the request's tenant scope, and a name
 * nobody listens to is dropped without a word. So nothing emits or listens by
 * a typed string. An emitter calls `publish(this.events, EVENTS.X, payload)`,
 * which checks the payload against `EventPayloads`; a listener is marked
 * `@OnAppEvent(EVENTS.X)`, which checks that its parameter accepts it.
 * `events.spec.ts` fails on a literal name at either end and on a name no
 * listener hears.
 *
 * A payload names people by id. An audit listener copies parts of it into a
 * row, so it MUST NOT carry a login credential or a رقم مرجعي in clear.
 */
export const EVENTS = {
  ARREARS_BILLS_RAISED: 'arrears.bills.raised',
  BUILDING_CHANGED: 'building.changed',
  CADASTRE_IMPORTED: 'cadastre.imported',
  CASE_CHANGED: 'case.changed',
  CITIZEN_CHANGED: 'citizen.changed',
  COMPLAINTS_CHANGED: 'complaints.changed',
  DAMAGE_RECORDED: 'damage.recorded',
  DOCUMENT_VIEWED: 'document.viewed',
  FEE_ISSUED: 'fee.issued',
  LATE_PENALTIES_CHANGED: 'fee.late-penalties.changed',
  NEWS_CHANGED: 'news.changed',
  PAYMENT_CANCELLED: 'payment.cancelled',
  PAYMENT_DECLARED: 'payment.declared',
  PAYMENT_REVERSED: 'payment.reversed',
  PAYMENT_REVIEWED: 'payment.reviewed',
  QUALITY_CHANGED: 'quality.changed',
  REGISTRATION_SUBMITTED: DOMAIN_EVENTS.REGISTRATION_SUBMITTED,
  REPORT_EXPORTED: 'report.exported',
  REQUEST_BILL_RAISED: 'request.bill.raised',
  STAFF_CHANGED: 'staff.changed',
  USER_LOGGED_IN: DOMAIN_EVENTS.USER_LOGGED_IN,
  ZONE_CHANGED: 'zone.changed',
} as const;

export type EventName = (typeof EVENTS)[keyof typeof EVENTS];

/** The `citizen.changed` event. */
export interface CitizenChange {
  tenantSlug?: string;
  citizenId: string;
  action: string;
  changed?: string[];
  before?: Record<string, unknown>;
  after?: Record<string, unknown>;
  actorId?: string;
  actorRole?: string;
  /** The row is already in the trail, written inside the change's transaction (Tier 1). */
  alreadyAudited?: boolean;
}

/** The `building.changed` event. */
export interface BuildingChange {
  tenantSlug?: string;
  action: string;
  buildingId: string;
  before?: Record<string, unknown>;
  after?: Record<string, unknown>;
  actorId: string;
  actorRole: string;
  /** As on `CitizenChange`. */
  alreadyAudited?: boolean;
}

/** The `case.changed` event: a field visit logged, edited, resolved or removed. */
export interface CaseChange {
  tenantSlug?: string;
  caseId: string;
  action: string;
  before?: Record<string, unknown>;
  after?: Record<string, unknown>;
  actorId: string;
  actorRole: string;
}

/**
 * The `damage.recorded` event: one reading, filed under the building it
 * belongs to — the unit's own building for a reading on one unit.
 */
export interface DamageRecorded {
  tenantSlug: string;
  assessmentId: string;
  buildingId: string;
  /** Null for a reading on the whole building. */
  unitId: string | null;
  /** The unit's code, which is how «فواتير تأثّرت بتصحيحات» finds its holders; null for the whole building. */
  unitCode: string | null;
  level: string;
  habitable: boolean | null;
  /** The planned «موعد إعادة الكشف», `YYYY-MM-DD`, or null. */
  reinspectAt: string | null;
  source: string;
  actorId: string;
  actorRole: string;
}

/** Every change to a staff account, its `action` saying which. */
export interface StaffChange {
  tenantSlug: string;
  staffId: string;
  action: string;
  email?: string;
  role?: string;
  /** The Day3ati role key as it now stands, when this change set it (0124); null when it removed it. */
  day3atiRole?: string | null;
  /** What a sync by hand with Day3ati did (`STAFF_DAY3ATI_SYNCED`): the outcome and Day3ati's code. */
  day3ati?: { outcome: string; code: string | null };
  /** Which fields moved, never their values. */
  changed?: string[];
  actorId: string;
  actorRole: string;
}

/** A change to News on Day3ati, after Day3ati accepted it. `after` holds ids and switches, never a name. */
export interface NewsChange {
  tenantSlug: string;
  action: string;
  entityType: string;
  entityId: string;
  after?: Record<string, unknown>;
  actorId: string;
  actorRole: string;
}

/** A change to Complaints on Day3ati, after Day3ati accepted it. `after` holds ids and switches, never any text. */
export interface ComplaintsChange {
  tenantSlug: string;
  action: string;
  entityType: string;
  entityId: string;
  after?: Record<string, unknown>;
  actorId: string;
  actorRole: string;
}

/** A sector redrawn, or its membership moved. */
export interface ZoneChange {
  tenantSlug: string;
  zoneId: string;
  action: string;
  before?: Record<string, unknown>;
  after?: Record<string, unknown>;
  actorId: string;
  actorRole: string;
}

/** A «مراجعة الجودة» act that is not about one citizen's file. */
export interface QualityChange {
  tenantSlug: string;
  action: string;
  entityType?: string;
  entityId?: string | null;
  before?: Record<string, unknown>;
  after?: Record<string, unknown>;
  actorId: string;
  actorRole: string;
}

/** A notice issued, a recurring period billed, or a one-off charge raised. */
export interface FeeIssued {
  tenantSlug: string;
  /** Null for a one-off charge, which has no notice. */
  noticeId: string | null;
  title: string;
  amount: number;
  basis?: string;
  targetType: string;
  /** «من يشمل الإشعار» (0100): the categories, statuses and kinds of file chosen, and the warnings confirmed. */
  scope?: unknown;
  /** The active notices the clerk was warned this one duplicates and issued beside (F11), by id. */
  duplicatesConfirmed?: readonly string[];
  issuedCount: number;
  unassessableCount?: number;
  exemptedUnitCount?: number;
  heldUnitCount?: number;
  uninhabitableUnitCount?: number;
  feeExemptUnitCount?: number;
  coOwnerPaidUnitCount?: number;
  /** Units another notice of the same fee type already charged this period (BF-29). */
  alreadyChargedUnitCount?: number;
  /** From the charges written (BF-12): how many, and how many units they charge (a co-owner's part is one charge). */
  chargeCount?: number;
  chargedUnitCount?: number;
  /** «نوع الرسم» (0127, BF-29); null for a notice with none. */
  feeTypeId?: string | null;
  /** Art. 109 on the bills issued (0134, BF-89): whether the penalty runs, and its rate, % a month. */
  lateFeeApplies?: boolean;
  latePenaltyPercent?: number;
  /** Null on a scheduled run, which no person caused. */
  actorId?: string | null;
  actorRole?: string | null;
  recurring?: boolean;
  periodKey?: string;
  /** A one-off charge writes its own Tier 1 row (`FEE_INDIVIDUAL_LEVIED`); the event is for the caches. */
  alreadyAudited?: boolean;
}

/** A bill cancelled («إلغاء الفاتورة»), or a notice's bills cancelled with it («إلغاء الإشعار»). */
type PaymentCancelled = {
  tenantSlug: string;
  actorId: string;
  actorRole: string;
} & ({ paymentId: string; citizenId: string | null } | { noticeId: string });

/** A citizen's report of a Whish payment, waiting for review. */
interface PaymentDeclared {
  tenantSlug: string;
  paymentId: string;
  citizenId: string;
  method: string;
}

/** A bill confirmed or refused: at the counter, by a reviewer, by a settlement, or by Whish. */
interface PaymentReviewed {
  tenantSlug: string;
  paymentId: string;
  citizenId: string | null;
  confirmed: boolean;
  /** Null for a Whish settlement, which no person caused. */
  actorId: string | null;
  actorRole: string;
  receiptNumber?: string;
}

/** «عكس الوصل»: one receipt reversed. It names the movement, not the bill. */
interface PaymentReversed {
  tenantSlug: string;
  transactionId: string;
  receiptNumber: string | null;
  amount: number;
  actorId: string;
  actorRole: string;
}

/** The parcel registry rebuilt from a cadastre file. */
export interface CadastreImported {
  tenantSlug: string;
  actorId: string;
  actorRole: string;
  parcelsImported: number;
  parcelsSkipped: number;
  linesImported: number;
}

/** A staff member opened a citizen's document. */
export interface DocumentViewed {
  tenantSlug: string;
  documentId: string;
  documentType: string;
  actorId: string;
  actorRole: string;
  actorEmail?: string;
}

/** The whole register exported to a file (`exportCsv` takes no filter). */
export interface ReportExported {
  tenantSlug: string;
  actorId: string;
  actorRole: string;
  actorEmail?: string;
  rowCount: number;
}

/** Old debts' bills raised: a batch approved, or one «للمطابقة» line linked. */
interface ArrearsBillsRaised {
  tenantSlug: string;
  batchId: string;
  billId?: string;
}

/**
 * A night's art. 109 penalties written (BF-42): raised, grown, or lowered by a receipt dated earlier. Bills'
 * amounts moved and some may have settled, so what is owed moved. Counts only.
 */
interface LatePenaltiesChanged {
  tenantSlug: string;
  penaltiesRaised: number;
  penaltiesGrown: number;
  penaltiesLowered: number;
  billsChanged: number;
  billsSettled: number;
}

/** A municipal request's fee raised as a bill. */
interface RequestBillRaised {
  tenantSlug: string;
  requestId: string;
}

export interface EventPayloads {
  [EVENTS.ARREARS_BILLS_RAISED]: ArrearsBillsRaised;
  [EVENTS.BUILDING_CHANGED]: BuildingChange;
  [EVENTS.CADASTRE_IMPORTED]: CadastreImported;
  [EVENTS.CASE_CHANGED]: CaseChange;
  [EVENTS.CITIZEN_CHANGED]: CitizenChange;
  [EVENTS.DAMAGE_RECORDED]: DamageRecorded;
  [EVENTS.DOCUMENT_VIEWED]: DocumentViewed;
  [EVENTS.FEE_ISSUED]: FeeIssued;
  [EVENTS.LATE_PENALTIES_CHANGED]: LatePenaltiesChanged;
  [EVENTS.COMPLAINTS_CHANGED]: ComplaintsChange;
  [EVENTS.NEWS_CHANGED]: NewsChange;
  [EVENTS.PAYMENT_CANCELLED]: PaymentCancelled;
  [EVENTS.PAYMENT_DECLARED]: PaymentDeclared;
  [EVENTS.PAYMENT_REVERSED]: PaymentReversed;
  [EVENTS.PAYMENT_REVIEWED]: PaymentReviewed;
  [EVENTS.QUALITY_CHANGED]: QualityChange;
  [EVENTS.REGISTRATION_SUBMITTED]: RegistrationSubmitted & { tenantSlug: string };
  [EVENTS.REPORT_EXPORTED]: ReportExported;
  [EVENTS.REQUEST_BILL_RAISED]: RequestBillRaised;
  [EVENTS.STAFF_CHANGED]: StaffChange;
  [EVENTS.USER_LOGGED_IN]: UserLoggedIn;
  [EVENTS.ZONE_CHANGED]: ZoneChange;
}

/** One event as a value: its name and its payload, paired, for a list emitted after a commit. */
export type AppEvent<K extends EventName = EventName> = {
  [N in K]: { channel: N; payload: EventPayloads[N] };
}[K];

/** A change that is written to the trail inside its transaction (`AuditService.recordChangeInTransaction`). */
export type AuditedChange = AppEvent<typeof EVENTS.CITIZEN_CHANGED | typeof EVENTS.BUILDING_CHANGED>;

/** The same change marked `alreadyAudited`, to emit after the commit for the caches. */
export function markedAudited(change: AuditedChange): AuditedChange {
  return change.channel === EVENTS.CITIZEN_CHANGED
    ? { channel: change.channel, payload: { ...change.payload, alreadyAudited: true } }
    : { channel: change.channel, payload: { ...change.payload, alreadyAudited: true } };
}

/** The part of `EventEmitter2` an emitter uses, so a spec can hand in `{ emit: jest.fn() }`. */
export type EventBus = Pick<EventEmitter2, 'emit'>;

/** Emits one event, its payload checked against its name. */
export function publish<K extends EventName>(bus: EventBus, name: K, payload: EventPayloads[K]): void {
  bus.emit(name, payload);
}

/** Emits each event of a list, in order. */
export function publishAll(bus: EventBus, events: Iterable<AppEvent>): void {
  for (const event of events) bus.emit(event.channel, event.payload);
}

/**
 * `@OnEvent` for one of `EVENTS`, refusing to compile on a method whose
 * parameter does not accept that event's payload. Stack one per event a
 * method hears.
 */
export function OnAppEvent<K extends EventName>(name: K, options?: Parameters<typeof OnEvent>[1]) {
  return <T extends (payload: EventPayloads[K]) => unknown>(
    target: object,
    key: string | symbol,
    descriptor: TypedPropertyDescriptor<T>,
  ): void => {
    OnEvent(name, options)(target, key, descriptor);
  };
}
