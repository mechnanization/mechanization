import { ERROR_CODES, HOME_CONTENT_FIELD_PROBLEMS } from '@mechanization/shared-schemas';
import { homeContentErrors } from './day3ati-home-content-errors';
import { readProblem } from './day3ati-problem';

/** The bodies are the ones Day3ati's staging answered on 2026-12-21. */
describe('Home content refusals', () => {
  it('keeps the reason of a refused field: its sentence is English whatever language was asked for', () => {
    const error = homeContentErrors.fromAnswer(
      400,
      readProblem({
        title: 'Enter digits only, with an optional leading + (3 to 20 characters).',
        status: 400,
        errors: { number: ['Enter digits only, with an optional leading + (3 to 20 characters).'] },
        code: 'community.invalid_phone_number',
      }),
    );
    expect(error.code).toBe('HOME_CONTENT_INVALID_INPUT');
    expect(error.details).toEqual([
      {
        path: 'number',
        message: 'Enter digits only, with an optional leading + (3 to 20 characters).',
        code: 'community.invalid_phone_number',
      },
    ]);
    expect(HOME_CONTENT_FIELD_PROBLEMS['community.invalid_phone_number']).toBe('invalidNumber');
  });

  it.each([
    [409, 'community.poll_has_votes', 'HOME_CONTENT_POLL_HAS_VOTES', 'CONFLICT'],
    [404, 'community.notice_not_found', 'HOME_CONTENT_NOT_FOUND', 'NOT_FOUND'],
    [403, 'auth.forbidden', 'HOME_CONTENT_FORBIDDEN', 'FORBIDDEN'],
    [403, 'village.not_member', 'HOME_CONTENT_NOT_A_MEMBER', 'FORBIDDEN'],
    [403, 'village.module_disabled', 'HOME_CONTENT_MODULE_DISABLED', 'CONFLICT'],
    [403, 'integration.village_not_allowed', 'HOME_CONTENT_VILLAGE_NOT_LINKED', 'CONFLICT'],
    [503, undefined, 'HOME_CONTENT_UNAVAILABLE', 'CONFLICT'],
    [409, 'community.something_new', 'HOME_CONTENT_REQUEST_REFUSED', 'CONFLICT'],
  ])('%i %s becomes %s', (status, code, expected, kind) => {
    const error = homeContentErrors.fromAnswer(status, { code, fields: [] });
    expect(error).toMatchObject({ code: expected, kind });
    expect(ERROR_CODES).toContain(expected);
  });
});
