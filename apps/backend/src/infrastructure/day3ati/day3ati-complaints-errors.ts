import { COMPLAINT_FIELD_ERROR_CODES, type ErrorCode } from '@mechanization/shared-schemas';
import { ConflictError } from '../../domain/errors/domain-error';
import { fieldRefusal, villageErrors } from './day3ati-village-errors';

/** The refusals of one act that the screens word, by Day3ati's own code. */
const ACT_CODES: Readonly<Record<string, ErrorCode>> = {
  'complaints.order_mismatch': 'COMPLAINTS_ORDER_MISMATCH',
  'complaints.status_last_resolved': 'COMPLAINTS_STATUS_LAST_RESOLVED',
  'complaints.member_not_staff': 'COMPLAINTS_MEMBER_NOT_STAFF',
  'complaints.team_inactive': 'COMPLAINTS_TEAM_INACTIVE',
  'complaints.same_status': 'COMPLAINTS_SAME_STATUS',
  'complaints.status_unavailable': 'COMPLAINTS_STATUS_UNAVAILABLE',
  'complaints.assignee_needs_team': 'COMPLAINTS_ASSIGNEE_NEEDS_TEAM',
  'complaints.assignee_not_in_team': 'COMPLAINTS_ASSIGNEE_NOT_IN_TEAM',
  'complaints.report_merged': 'COMPLAINTS_REPORT_MERGED',
  'complaints.merge_target_not_found': 'COMPLAINTS_MERGE_TARGET_NOT_FOUND',
};

/** The families Day3ati names with a suffix of its own (`complaints.status_replacement_*`). */
const ACT_PREFIXES: ReadonlyArray<readonly [string, ErrorCode]> = [
  ['complaints.status_replacement_', 'COMPLAINTS_STATUS_REPLACEMENT_REFUSED'],
  ['complaints.status_initial_', 'COMPLAINTS_STATUS_INITIAL_REFUSED'],
];

function actCodeOf(code: string): ErrorCode | undefined {
  return Object.hasOwn(ACT_CODES, code) ? ACT_CODES[code] : ACT_PREFIXES.find(([prefix]) => code.startsWith(prefix))?.[1];
}

/**
 * What Day3ati refuses a Complaints call with, as the `COMPLAINTS_*` codes the
 * frontend words: the shared families (`day3ati-village-errors.ts`), after
 * Complaints' own two — a code that belongs to one field
 * (`COMPLAINT_FIELD_ERROR_CODES`), and a code that refuses one act
 * (`complaints.same_status`, …).
 */
export const complaintsErrors = villageErrors('COMPLAINTS', (status, problem) => {
  const { code } = problem;
  const actCode = code ? actCodeOf(code) : undefined;
  return actCode
    ? new ConflictError({
        code: actCode,
        message: `Day3ati refused the act (${code})`,
        details: { status, partnerCode: code },
      })
    : fieldRefusal('COMPLAINTS', COMPLAINT_FIELD_ERROR_CODES, problem);
});
