import { COMPLAINT_FIELD_ERROR_CODES, type ComplaintFieldError, type ErrorCode } from '@mechanization/shared-schemas';
import {
  ConflictError,
  DomainError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from '../../domain/errors/domain-error';
import { Day3atiApiError } from '../../domain/interfaces/day3ati-integration.interface';
import { Day3atiAuthError } from '../../domain/interfaces/day3ati-tokens.interface';
import type { Day3atiProblem } from './day3ati-problem';

/**
 * What Day3ati refuses with, as the refusals a Complaints screen can explain.
 *
 * | Day3ati | Ours |
 * |---|---|
 * | `auth.forbidden`, or any other 403 | `COMPLAINTS_FORBIDDEN` (the role may not do this) |
 * | `village.not_member`, `oauth.invalid_grant` | `COMPLAINTS_NOT_A_MEMBER` (no account there, or removed) |
 * | `village.module_disabled` | `COMPLAINTS_MODULE_DISABLED` |
 * | `integration.village_not_allowed`, no village for the municipality | `COMPLAINTS_VILLAGE_NOT_LINKED` |
 * | a code that belongs to one field (`COMPLAINT_FIELD_ERROR_CODES`) | `COMPLAINTS_INVALID_INPUT` under that field |
 * | a code that refuses one act (`complaints.same_status`, …) | its own `COMPLAINTS_*` code |
 * | 400 and 422, with their per-field `errors` | `COMPLAINTS_INVALID_INPUT` |
 * | 404 | `COMPLAINTS_NOT_FOUND` |
 * | 5xx, 408, 429, no answer, an unreadable answer, a token we cannot get | `COMPLAINTS_UNAVAILABLE` |
 * | any other refusal | `COMPLAINTS_REQUEST_REFUSED` |
 */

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

export const complaintsUnavailable = (message: string): DomainError =>
  new ConflictError({ code: 'COMPLAINTS_UNAVAILABLE', message });

export const complaintsVillageNotLinked = (message: string): DomainError =>
  new ConflictError({ code: 'COMPLAINTS_VILLAGE_NOT_LINKED', message });

/** The refusal for an answer Day3ati sent to a village call. */
export function complaintsErrorFromAnswer(status: number, problem: Day3atiProblem): DomainError {
  const code = problem.code;

  if (code && Object.hasOwn(COMPLAINT_FIELD_ERROR_CODES, code)) {
    const fieldCode = code as keyof typeof COMPLAINT_FIELD_ERROR_CODES;
    const field: ComplaintFieldError = {
      path: COMPLAINT_FIELD_ERROR_CODES[fieldCode],
      message: problem.title ?? fieldCode,
      code: fieldCode,
    };
    return new ValidationError({
      code: 'COMPLAINTS_INVALID_INPUT',
      message: `Day3ati refused a field (${fieldCode})`,
      details: [field],
    });
  }

  const actCode = code ? actCodeOf(code) : undefined;
  if (actCode) {
    return new ConflictError({
      code: actCode,
      message: `Day3ati refused the act (${code})`,
      details: { status, partnerCode: code },
    });
  }

  switch (code) {
    case 'auth.forbidden':
      return new ForbiddenError({ code: 'COMPLAINTS_FORBIDDEN', message: 'Day3ati refused the role (auth.forbidden)' });
    case 'village.not_member':
      return new ForbiddenError({ code: 'COMPLAINTS_NOT_A_MEMBER', message: 'The user is not a member of the village' });
    case 'village.module_disabled':
      return new ConflictError({ code: 'COMPLAINTS_MODULE_DISABLED', message: 'The Complaints module is off for the village' });
    case 'integration.village_not_allowed':
      return complaintsVillageNotLinked('This client may not use the village (integration.village_not_allowed)');
    default:
      break;
  }

  if (status === 403) return new ForbiddenError({ code: 'COMPLAINTS_FORBIDDEN', message: 'Day3ati answered 403' });
  if (status === 404) return new NotFoundError({ code: 'COMPLAINTS_NOT_FOUND', message: 'Day3ati answered 404' });
  if (status === 400 || status === 422) {
    return new ValidationError({
      code: 'COMPLAINTS_INVALID_INPUT',
      message: `Day3ati refused the input (${code ?? status})`,
      details: problem.fields,
    });
  }
  if (status >= 500 || status === 408 || status === 429 || status === 401) {
    // A 401 here is one that survived a fresh token: not the user's to fix.
    return complaintsUnavailable(`Day3ati answered ${status}${code ? ` (${code})` : ''}`);
  }
  return new ConflictError({
    code: 'COMPLAINTS_REQUEST_REFUSED',
    message: `Day3ati refused the request (${code ?? status})`,
    params: { code: code ?? String(status) },
    details: { status, ...(code ? { partnerCode: code } : {}) },
  });
}

/** The refusal for a failure that is not an answer: a token we could not get, a call that could not be made. */
export function complaintsErrorFromFailure(error: unknown): DomainError {
  if (error instanceof DomainError) return error;

  if (error instanceof Day3atiAuthError || error instanceof Day3atiApiError) {
    if (error.code === 'oauth.invalid_grant') {
      return new ForbiddenError({
        code: 'COMPLAINTS_NOT_A_MEMBER',
        message: 'The user has no Day3ati account (oauth.invalid_grant)',
      });
    }
    return complaintsUnavailable(`Day3ati could not be reached (${error.code})`);
  }
  return complaintsUnavailable('Day3ati could not be reached');
}
