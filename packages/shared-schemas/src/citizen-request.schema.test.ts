import { describe, expect, it } from 'vitest';
import { canCancelRequest, canRejectRequest, REQUEST_STATUS, type RequestStatus } from './index';

/*
  When a request may be cancelled (D10) and rejected (D5): one rule for the
  server and both screens (D3-710).
*/

type Rule = { unbilled: boolean; billed: boolean };

/** Every status is named, so a new one does not compile until its answer is decided. */
const CANCEL: Record<RequestStatus, Rule> = {
  AWAITING_PAYMENT: { unbilled: true, billed: false },
  IN_REVIEW: { unbilled: true, billed: false },
  READY_FOR_PICKUP: { unbilled: false, billed: false },
  COMPLETED: { unbilled: false, billed: false },
  REJECTED: { unbilled: false, billed: false },
  CANCELLED: { unbilled: false, billed: false },
};
const REJECT: Record<RequestStatus, Rule> = {
  ...CANCEL,
  IN_REVIEW: { unbilled: true, billed: true },
};

describe.each(REQUEST_STATUS)('a request %s', (status) => {
  it('is cancelled only before the office decides, and never on a bill', () => {
    expect({ unbilled: canCancelRequest(status, false), billed: canCancelRequest(status, true) }).toEqual(CANCEL[status]);
  });

  it('is rejected only before the office decides, and not while its bill awaits payment', () => {
    expect({ unbilled: canRejectRequest(status, false), billed: canRejectRequest(status, true) }).toEqual(REJECT[status]);
  });
});
