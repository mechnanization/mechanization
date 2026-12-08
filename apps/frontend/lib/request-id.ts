import { ApiRequestError } from './api-client';

/** A fresh retry key: one per act a form is about to record — a payment, a voucher, a handover. */
export function newRequestId(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (c) =>
        (Number(c) ^ (Math.random() * 16) >> (Number(c) / 4)).toString(16),
      );
}

/**
 * The keys held for acts not yet confirmed, by `${tenant}:${scope}`.
 *
 * Module state, not component state, on purpose: a key held by a form dies
 * with the form, and a form unmounts for reasons that have nothing to do with
 * the act — a dialog closed, a background re-read that failed and swapped the
 * page for an error panel, a navigation and back. The next attempt then
 * carried a new key and recorded the act a second time (reproduced on the
 * handover and the expense form). Held here, a key outlives every unmount for
 * the life of the tab, and is dropped only when the server confirms its act.
 * A reload starts empty, which is the one loss the server cannot tell apart
 * from a new act.
 */
const held = new Map<string, string>();

/**
 * The scopes a key is held under. One scope is one act a screen can be about
 * to record; screens that record the same act share it — the counter settle
 * page and the citizen cash page both settle one bill (`settle:<paymentId>`).
 * «تسديد الفواتير المحددة» holds one per set of bills, the ids sorted
 * (`bulk-settle:<id>,<id>,…`, `bulkKeyScope` in `lib/bulk-settle.ts`).
 * A new building holds one per parcel (`building:<رقم العقار>`, the building
 * editor): its key is the building's id, and the server refuses an id it
 * already knows on another parcel.
 */
export type KeyScope =
  /** Old debts: «تصدير قالب», one export of a DRAFT batch (0108, docs/old-debts-plan.md). */
  | 'arrears:export'
  /** Old debts: one line entered by hand. */
  | 'arrears:line'
  | `building:${string}`
  | `bulk-settle:${string}`
  /**
   * The census writes that carry a key since SUBMIT-08/09 (0117): a case (`case:new`, `case:unit:<id>`,
   * `case:follow-up:<id>`), a visit (`visit:<unitId>`) and a damage reading (`damage:unit:<id>`,
   * `damage:building:<id>`). `CENSUS_KEY_SCOPES` in `lib/census-retry-keys.ts` builds them.
   */
  | `case:${string}`
  | `visit:${string}`
  | `damage:${string}`
  | `commission:${string}`
  /**
   * Credits on a file (0131, BF-74): `credit:apply:<billId>`, one use of a person's credits on one bill, and
   * `credit:refund:<creditId>`, the manager's voucher paying one credit out.
   */
  | `credit:${string}`
  | `custody:${string}`
  | 'expense:pay'
  /** «تكليف مالي», a one-off charge raised on one citizen (0102). */
  | 'charge:new'
  | 'fee-notice:new'
  /** «غرامة مخالفة», a violation fine recorded (0130, BF-41). */
  | 'violation-fine:new'
  | 'expense:request'
  | 'income:new'
  /** A municipal request filed at the counter. */
  | 'request:new'
  /**
   * A municipal request filed by a citizen through the portal, one scope per citizen: a
   * shared phone signs one citizen out and another in on the same tab, and the next one
   * must not inherit a key the last one left in doubt.
   */
  | `request:mine:${string}`
  | `salary:${string}`
  | `settle:${string}`
  | 'transfer:new'
  /**
   * The System Admin console's subscription writes (D3-200), one scope per act and municipality: a plan version
   * (`platform-plan:<tenantId>`), a payment (`platform-payment:<tenantId>`) and the reversal of one entry
   * (`platform-reverse:<entryId>`). They are held under the tenant name `platform`, never a municipality's.
   */
  | `platform-plan:${string}`
  | `platform-payment:${string}`
  | `platform-reverse:${string}`;

/** The key held for this act, minted the first time it is asked for. */
export function heldKey(tenant: string, scope: KeyScope): string {
  const slot = `${tenant}:${scope}`;
  let key = held.get(slot);
  if (!key) {
    key = newRequestId();
    held.set(slot, key);
  }
  return key;
}

/**
 * Drops the key once the server has confirmed its act — a 2xx, or a refusal
 * `keyIsSpent` names — so the next act in this scope gets a new one. The
 * in-doubt mark goes with it (`markInDoubt`).
 */
export function spendKey(tenant: string, scope: KeyScope): void {
  const slot = `${tenant}:${scope}`;
  held.delete(slot);
  inDoubt.delete(slot);
}

/**
 * The held keys whose last attempt ended in doubt (`outcomeInDoubt`): the act
 * may have been recorded, and only a retry with the key can say.
 *
 * Module state for the reason the keys are: a dialog closed and opened again
 * must still know. Why a screen needs it at all: after a lost answer it
 * re-reads the balance, and that balance may already carry the act. A check
 * made before the request («الرصيد لا يكفي», «أعلى من السقف») then refuses the
 * very retry that would have been answered from the key, and its way out
 * (another wallet, a request instead) is a new act under a new key. While a
 * key is held in doubt such a check is a warning, never a refusal: the server
 * answers a replay before it judges the balance or the ceiling.
 *
 * Cleared only by `spendKey`. A later refusal under the same key does not
 * clear it: the attempt that was lost may still be committing on the server.
 */
const inDoubt = new Set<string>();

/** Marks this scope's held key as in doubt; a scope with no held key is left alone. */
export function markInDoubt(tenant: string, scope: KeyScope): void {
  const slot = `${tenant}:${scope}`;
  if (held.has(slot)) inDoubt.add(slot);
}

/** Whether this scope holds a key whose last attempt ended in doubt (`markInDoubt`). */
export function heldInDoubt(tenant: string, scope: KeyScope): boolean {
  return inDoubt.has(`${tenant}:${scope}`);
}

/**
 * The refusals that say the act an earlier attempt carried this key for was
 * recorded:
 *
 * - `TREASURY_REQUEST_KEY_REUSED`: recorded, with other details than this
 *   attempt's (the form was edited after an answer was lost, or a custody
 *   wallet has moved since the earlier handover);
 * - `EXPENSE_ALREADY_VOID`, `INCOME_ALREADY_VOID`, `TRANSFER_ALREADY_VOID`:
 *   recorded, and cancelled since;
 * - `TRANSACTION_ALREADY_REVERSED`: a counter payment recorded, and reversed
 *   since;
 * - `PAYMENT_IDEMPOTENCY_KEY_REUSED`: a counter payment recorded, with other
 *   details — the same bill by another method, collector, reference or sum
 *   (finance audit B6: an edit after a lost answer), or another bill;
 * - `BULK_SETTLE_REQUEST_REUSED`: a settlement of several bills recorded,
 *   with other details — from the dialog, the same bills by another method
 *   (its «BRC-» number in `params.number`);
 * - `FEE_NOTICE_REQUEST_REUSED`: a notice issued, with other details (the
 *   wizard was edited after an answer was lost).
 * - `CASE_REQUEST_KEY_REUSED`, `VISIT_REQUEST_KEY_REUSED`,
 *   `DAMAGE_REQUEST_KEY_REUSED`: a case, a visit or a damage reading recorded
 *   under the key, with other details (SUBMIT-08/09).
 */
const ACT_RECORDED = new Set<string>([
  'TREASURY_REQUEST_KEY_REUSED',
  'EXPENSE_ALREADY_VOID',
  'INCOME_ALREADY_VOID',
  'TRANSFER_ALREADY_VOID',
  'TRANSACTION_ALREADY_REVERSED',
  'PAYMENT_IDEMPOTENCY_KEY_REUSED',
  'BULK_SETTLE_REQUEST_REUSED',
  'CREDIT_REQUEST_REUSED',
  'FEE_NOTICE_REQUEST_REUSED',
  'FEE_CHARGE_REQUEST_REUSED',
  'VIOLATION_FINE_REQUEST_REUSED',
  'REQUEST_KEY_REUSED',
  // The console's: an earlier attempt of the same form was recorded with other details.
  'PLATFORM_REQUEST_KEY_REUSED',
  'CASE_REQUEST_KEY_REUSED',
  'VISIT_REQUEST_KEY_REUSED',
  'DAMAGE_REQUEST_KEY_REUSED',
]);

/**
 * Whether a failed attempt spent its retry key: the server says the act the
 * key names already exists, so the next press is a new act and needs a new key.
 *
 * The rule for a key that moves money (STA-4), whole. A key belongs to one act:
 * it is minted when a screen first asks for it (`heldKey`), and it is kept
 * across every failure, every edit and every unmount. A refusal proves only that *this*
 * attempt wrote nothing, never that an earlier attempt with the key did not —
 * so a 400, 401, 403, 408, 409 or 429, a dropped connection (status 0) and a
 * 5xx all keep it. Keeping a key the server never recorded costs nothing; the
 * server reads it as new. And an edit made after an answer was lost is caught
 * by the server, which binds a key to its act (`TREASURY_REQUEST_KEY_REUSED`),
 * instead of being recorded a second time.
 *
 * A key is spent (`spendKey`) only when the server confirms its act exists: a
 * 2xx, after which the form locks, or one of the refusals in `ACT_RECORDED`.
 * This answers for the failures, which is where the question is open.
 */
export function keyIsSpent(caught: unknown): boolean {
  return caught instanceof ApiRequestError && ACT_RECORDED.has(caught.code);
}

/**
 * Whether a failure leaves the figures on screen in doubt: no answer at all
 * (status 0) or a server error (5xx), either of which may follow a write that
 * committed, a timeout (408), which a proxy answers while the API may still
 * commit, and a throttle (429), which comes from pressing again after one of
 * those. A screen that prefills a figure from a read — the custody dialog
 * prefills what the collector holds — re-reads after one, so a second look
 * does not start from a balance the lost attempt may have changed.
 *
 * Anything thrown that is not an API answer (a `TypeError` from the network
 * layer) is in doubt too: nothing says it did not reach the server.
 */
export function outcomeInDoubt(caught: unknown): boolean {
  if (!(caught instanceof ApiRequestError)) return true;
  const { status } = caught;
  return status === 0 || status === 408 || status === 429 || status >= 500;
}
