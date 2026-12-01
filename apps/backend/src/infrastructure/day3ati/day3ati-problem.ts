/**
 * What a refusal from Day3ati says: its ProblemDetails body, read for the stable
 * `code`, a one-line title and the per-field messages of a form. Nothing else of
 * an answer is passed on.
 */

/** The most field messages passed on, and the longest each may be: a form shows a few, not a page. */
const MAX_FIELD_MESSAGES = 20;
const MAX_FIELD_MESSAGE_LENGTH = 300;

export interface Day3atiProblem {
  /** The partner's stable code, when it sent a readable one. */
  code?: string;
  /** The partner's one-line title, cut short: the words for a refusal that names no field. */
  title?: string;
  /** One entry per message, the field named as the form names it. */
  fields: Array<{ path: string; message: string }>;
}

/**
 * The code and the per-field errors of a ProblemDetails body.
 *
 * ASP.NET names a field the way the model does (`Title`, `Items[0].Name`); the
 * form's fields are camel case, so the first letter of each part is lowered.
 */
export function readProblem(body: unknown): Day3atiProblem {
  const problem: Day3atiProblem = { fields: [] };
  if (typeof body !== 'object' || body === null) return problem;

  const { code, title, errors } = body as { code?: unknown; title?: unknown; errors?: unknown };
  if (typeof code === 'string' && /^[a-z0-9_.]{1,64}$/i.test(code)) problem.code = code;
  if (typeof title === 'string' && title !== '') problem.title = title.slice(0, MAX_FIELD_MESSAGE_LENGTH);

  if (typeof errors === 'object' && errors !== null && !Array.isArray(errors)) {
    for (const [field, messages] of Object.entries(errors)) {
      const list = Array.isArray(messages) ? messages : [messages];
      for (const message of list) {
        if (typeof message !== 'string' || message === '') continue;
        if (problem.fields.length >= MAX_FIELD_MESSAGES) return problem;
        problem.fields.push({
          path: field
            .split('.')
            .map((part) => part.charAt(0).toLowerCase() + part.slice(1))
            .join('.'),
          message: message.slice(0, MAX_FIELD_MESSAGE_LENGTH),
        });
      }
    }
  }
  return problem;
}
