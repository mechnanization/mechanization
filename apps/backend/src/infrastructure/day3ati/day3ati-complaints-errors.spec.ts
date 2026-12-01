import { ERROR_CODES } from '@mechanization/shared-schemas';
import { Day3atiApiError } from '../../domain/interfaces/day3ati-integration.interface';
import { Day3atiAuthError } from '../../domain/interfaces/day3ati-tokens.interface';
import { complaintsErrorFromAnswer, complaintsErrorFromFailure } from './day3ati-complaints-errors';

const answer = (status: number, code?: string, fields: Array<{ path: string; message: string }> = []) =>
  complaintsErrorFromAnswer(status, { code, title: 'Partner title', fields });

describe('complaints refusals', () => {
  it.each([
    [409, 'complaints.order_mismatch', 'COMPLAINTS_ORDER_MISMATCH'],
    [409, 'complaints.status_replacement_required', 'COMPLAINTS_STATUS_REPLACEMENT_REFUSED'],
    [400, 'complaints.status_replacement_stage', 'COMPLAINTS_STATUS_REPLACEMENT_REFUSED'],
    [409, 'complaints.status_initial_stage', 'COMPLAINTS_STATUS_INITIAL_REFUSED'],
    [409, 'complaints.status_last_resolved', 'COMPLAINTS_STATUS_LAST_RESOLVED'],
    [400, 'complaints.member_not_staff', 'COMPLAINTS_MEMBER_NOT_STAFF'],
    [409, 'complaints.team_inactive', 'COMPLAINTS_TEAM_INACTIVE'],
    [409, 'complaints.same_status', 'COMPLAINTS_SAME_STATUS'],
    [409, 'complaints.status_unavailable', 'COMPLAINTS_STATUS_UNAVAILABLE'],
    [400, 'complaints.assignee_needs_team', 'COMPLAINTS_ASSIGNEE_NEEDS_TEAM'],
    [400, 'complaints.assignee_not_in_team', 'COMPLAINTS_ASSIGNEE_NOT_IN_TEAM'],
    [409, 'complaints.report_merged', 'COMPLAINTS_REPORT_MERGED'],
    [404, 'complaints.merge_target_not_found', 'COMPLAINTS_MERGE_TARGET_NOT_FOUND'],
  ])('words %i %s as its own %s', (status, partnerCode, ours) => {
    const error = answer(status, partnerCode);
    expect(error.code).toBe(ours);
    expect(error.details).toEqual({ status, partnerCode });
    expect(ERROR_CODES).toContain(ours);
  });

  it.each([
    ['complaints.category_key_taken', 'key'],
    ['complaints.invalid_key', 'key'],
    ['complaints.invalid_icon', 'icon'],
    ['complaints.name_required', 'nameAr'],
    ['complaints.unsupported_photo', 'photo'],
    ['complaints.photo_too_large', 'photo'],
    ['complaints.too_many_photos', 'photo'],
    ['complaints.invalid_period', 'period'],
    ['complaints.invalid_settings', 'settings'],
  ])('puts %s under the «%s» field, whatever its status', (partnerCode, path) => {
    const error = answer(409, partnerCode);
    expect(error.code).toBe('COMPLAINTS_INVALID_INPUT');
    expect(error.details).toEqual([{ path, message: 'Partner title', code: partnerCode }]);
  });

  it.each([
    [403, 'auth.forbidden', 'COMPLAINTS_FORBIDDEN'],
    [403, undefined, 'COMPLAINTS_FORBIDDEN'],
    [403, 'village.not_member', 'COMPLAINTS_NOT_A_MEMBER'],
    [403, 'village.module_disabled', 'COMPLAINTS_MODULE_DISABLED'],
    [403, 'integration.village_not_allowed', 'COMPLAINTS_VILLAGE_NOT_LINKED'],
    [404, undefined, 'COMPLAINTS_NOT_FOUND'],
    [503, undefined, 'COMPLAINTS_UNAVAILABLE'],
    [429, undefined, 'COMPLAINTS_UNAVAILABLE'],
    [401, undefined, 'COMPLAINTS_UNAVAILABLE'],
  ])('words %i %s as %s', (status, partnerCode, ours) => {
    expect(answer(status, partnerCode).code).toBe(ours);
  });

  it('passes a form’s own messages on for a 400', () => {
    const fields = [{ path: 'nameAr', message: 'Too long' }];
    const error = answer(400, 'validation.failed', fields);
    expect(error.code).toBe('COMPLAINTS_INVALID_INPUT');
    expect(error.details).toEqual(fields);
  });

  it('keeps an unknown refusal’s code, so the screen can name it', () => {
    const error = answer(409, 'complaints.something_new');
    expect(error.code).toBe('COMPLAINTS_REQUEST_REFUSED');
    expect(error.details).toEqual({ status: 409, partnerCode: 'complaints.something_new' });
    expect(error.params).toEqual({ code: 'complaints.something_new' });
  });

  it('does not treat a prototype name as a code it knows', () => {
    expect(answer(409, 'constructor').code).toBe('COMPLAINTS_REQUEST_REFUSED');
  });

  it('says an account Day3ati does not know is not a member, and anything else unavailable', () => {
    expect(complaintsErrorFromFailure(new Day3atiAuthError('oauth.invalid_grant', 'no', 400)).code).toBe(
      'COMPLAINTS_NOT_A_MEMBER',
    );
    expect(complaintsErrorFromFailure(new Day3atiApiError('day3ati.unavailable', 'down')).code).toBe(
      'COMPLAINTS_UNAVAILABLE',
    );
    expect(complaintsErrorFromFailure(new TypeError('boom')).code).toBe('COMPLAINTS_UNAVAILABLE');
  });
});
