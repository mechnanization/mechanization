/**
 * The pieces every reader of a Day3ati answer uses (`news-views.ts`,
 * `complaints-views.ts`). A reader answers `null` for anything that is not what
 * the contract says, and the caller turns that into «unavailable»: a half-read
 * list shown as the whole one is worse than an error.
 */

export const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** A name or a text in the three languages: Arabic always, the others when written. */
export function localizedName(value: unknown): { ar: string; en: string | null; fr: string | null } | null {
  if (!isObject(value) || typeof value.ar !== 'string') return null;
  return {
    ar: value.ar,
    en: typeof value.en === 'string' ? value.en : null,
    fr: typeof value.fr === 'string' ? value.fr : null,
  };
}

/** Day3ati's int32 arrives as a number, or as a digit string (its schema allows both). */
export function wholeNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isInteger(value)) return value;
  if (typeof value === 'string' && /^-?\d+$/.test(value)) return Number(value);
  return null;
}

/** A date-time as Day3ati sends one, or `null` for none; `undefined` when it is neither (an unreadable answer). */
export function instant(value: unknown): string | null | undefined {
  if (value === null) return null;
  return typeof value === 'string' && !Number.isNaN(Date.parse(value)) ? value : undefined;
}

/** Every item read, or `null` when the answer is not a list or any item is not what the contract says. */
export function readAll<T>(raw: unknown, read: (item: unknown) => T | null): T[] | null {
  if (!Array.isArray(raw)) return null;
  const items: T[] = [];
  for (const entry of raw) {
    const item = read(entry);
    if (item === null) return null;
    items.push(item);
  }
  return items;
}
