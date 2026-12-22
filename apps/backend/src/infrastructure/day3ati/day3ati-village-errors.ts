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
import type { Day3atiVillageErrors } from './day3ati-village.client';

/** How the codes of a Day3ati feature start in `ERROR_CODES`: each has the same nine families. */
type FeaturePrefix = 'NEWS' | 'COMPLAINTS' | 'HOME_CONTENT';

/**
 * What Day3ati refuses with, as the refusals one feature's screens can explain.
 *
 * Day3ati answers with ProblemDetails: a stable `code`, and for a form the
 * `errors` of each field. `own` words the feature's own codes first; the rest is
 * the same for every feature:
 *
 * | Day3ati | Ours (`<PREFIX>_…`) |
 * |---|---|
 * | `auth.forbidden`, or any other 403 | `FORBIDDEN` (the role may not do this) |
 * | `village.not_member`, `oauth.invalid_grant` | `NOT_A_MEMBER` (no account there, or removed) |
 * | `village.module_disabled` | `MODULE_DISABLED` |
 * | `integration.village_not_allowed`, no village for the municipality | `VILLAGE_NOT_LINKED` |
 * | 400 and 422, with their per-field `errors` | `INVALID_INPUT` |
 * | 404 | `NOT_FOUND` |
 * | 5xx, 408, 429, no answer, an unreadable answer, a token we cannot get | `UNAVAILABLE` |
 * | any other refusal | `REQUEST_REFUSED` |
 *
 * Nothing of the answer's own text is passed on but the per-field messages.
 */
export function villageErrors(
  prefix: FeaturePrefix,
  own: (status: number, problem: Day3atiProblem) => DomainError | undefined,
): Day3atiVillageErrors {
  const unavailable = (message: string): DomainError => new ConflictError({ code: `${prefix}_UNAVAILABLE`, message });
  const villageNotLinked = (message: string): DomainError =>
    new ConflictError({ code: `${prefix}_VILLAGE_NOT_LINKED`, message });
  const forbidden = (message: string): DomainError => new ForbiddenError({ code: `${prefix}_FORBIDDEN`, message });
  const notAMember = (message: string): DomainError => new ForbiddenError({ code: `${prefix}_NOT_A_MEMBER`, message });

  return {
    unavailable,
    villageNotLinked,

    fromAnswer(status, problem) {
      const refusal = own(status, problem);
      if (refusal) return refusal;

      const { code } = problem;
      switch (code) {
        case 'auth.forbidden':
          return forbidden('Day3ati refused the role (auth.forbidden)');
        case 'village.not_member':
          return notAMember('The user is not a member of the village');
        case 'village.module_disabled':
          return new ConflictError({ code: `${prefix}_MODULE_DISABLED`, message: 'The module is off for the village' });
        case 'integration.village_not_allowed':
          return villageNotLinked('This client may not use the village (integration.village_not_allowed)');
        default:
          break;
      }

      if (status === 403) return forbidden('Day3ati answered 403');
      if (status === 404) return new NotFoundError({ code: `${prefix}_NOT_FOUND`, message: 'Day3ati answered 404' });
      if (status === 400 || status === 422) {
        return new ValidationError({
          code: `${prefix}_INVALID_INPUT`,
          message: `Day3ati refused the input (${code ?? status})`,
          details: problem.fields,
        });
      }
      if (status >= 500 || status === 408 || status === 429 || status === 401) {
        // A 401 here is one that survived a fresh token: not the user's to fix.
        return unavailable(`Day3ati answered ${status}${code ? ` (${code})` : ''}`);
      }
      return new ConflictError({
        code: `${prefix}_REQUEST_REFUSED`,
        message: `Day3ati refused the request (${code ?? status})`,
        params: { code: code ?? String(status) },
        details: { status, ...(code ? { partnerCode: code } : {}) },
      });
    },

    fromFailure(error) {
      if (error instanceof DomainError) return error;
      if (error instanceof Day3atiAuthError || error instanceof Day3atiApiError) {
        return error.code === 'oauth.invalid_grant'
          ? notAMember('The user has no Day3ati account (oauth.invalid_grant)')
          : unavailable(`Day3ati could not be reached (${error.code})`);
      }
      return unavailable('Day3ati could not be reached');
    },
  };
}

/**
 * The refusal for a code that belongs to one field of a form (a key already
 * taken), shown under it whatever status it came with: the screen words the
 * code, and the partner's title is the fallback. `undefined` for any other code.
 */
export function fieldRefusal(
  prefix: FeaturePrefix,
  fieldOfCode: Readonly<Record<string, string>>,
  { code, title }: Day3atiProblem,
): DomainError | undefined {
  if (!code || !Object.hasOwn(fieldOfCode, code)) return undefined;
  return new ValidationError({
    code: `${prefix}_INVALID_INPUT`,
    message: `Day3ati refused a field (${code})`,
    details: [{ path: fieldOfCode[code], message: title ?? code, code }],
  });
}
