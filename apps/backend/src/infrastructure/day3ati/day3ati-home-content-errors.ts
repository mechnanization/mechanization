import { ConflictError, ValidationError } from '../../domain/errors/domain-error';
import { villageErrors } from './day3ati-village-errors';

/**
 * What Day3ati refuses a Home content call with, as the `HOME_CONTENT_*` codes
 * the frontend words: the shared families (`day3ati-village-errors.ts`), after two
 * of its own — a poll's answers changed once someone has voted, and a refused
 * field, which keeps Day3ati's reason (`community.invalid_phone_number`) because
 * its sentence is English whatever language was asked for.
 */
export const homeContentErrors = villageErrors('HOME_CONTENT', (_status, { code, fields }) => {
  if (code === 'community.poll_has_votes') {
    return new ConflictError({ code: 'HOME_CONTENT_POLL_HAS_VOTES', message: 'The poll has votes; its answers are fixed' });
  }
  if (code && fields.length > 0) {
    return new ValidationError({
      code: 'HOME_CONTENT_INVALID_INPUT',
      message: `Day3ati refused a field (${code})`,
      details: fields.map((field) => ({ ...field, code })),
    });
  }
  return undefined;
});
