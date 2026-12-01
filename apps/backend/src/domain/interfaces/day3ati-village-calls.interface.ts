import type { Day3atiLanguage } from './day3ati-integration.interface';

/**
 * One call to Day3ati in a municipality's village, as the signed-in staff member:
 * what every News and Complaints screen sends.
 */
export interface Day3atiVillageCall {
  tenantSlug: string;
  /** The signed-in staff member (our user id, as provisioned in Day3ati). */
  userId: string;
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  /**
   * The path on Day3ati, starting with `/`. Letters, digits and `. _ ~ -` in
   * each segment: an id from a request goes through `encodeURIComponent`
   * before it is joined in, and a `..` or an empty segment is refused.
   */
  path: string;
  /** Query values; `undefined` and `null` are left out. `lang` is set by `language`, not here. */
  query?: Readonly<Record<string, string | number | boolean | null | undefined>>;
  /** A JSON body. Not with `form`. */
  body?: unknown;
  /**
   * A multipart form, for a file. Sent as it is, with its own boundary: the content type is not set.
   * Not with `body`.
   */
  form?: FormData;
  /** How long to wait for Day3ati's answer. A file takes longer than the default of ten seconds. */
  timeoutMs?: number;
  /** The language the answer is written in (ours is `ar` unless the screen says otherwise). */
  language?: Day3atiLanguage;
}

/**
 * The calls of one Day3ati feature (News, Complaints), as the signed-in user.
 *
 * It adds what every village call needs — the user's staff token, the
 * `X-Village-Id` of their municipality, and the language — and turns what
 * Day3ati refuses with into the feature's own coded domain errors, so a screen
 * shows «not allowed» and never a crash. Application code never sees a token, a
 * village id or a URL.
 */
export interface Day3atiVillageCalls {
  /** False when the four `DAY3ATI_*` settings are not all set: every call refuses as unavailable. */
  readonly isConfigured: boolean;

  /**
   * One call. Resolves to the parsed JSON, or `undefined` for an answer with no
   * body. Rejects with a coded `DomainError`.
   */
  request<T = unknown>(call: Day3atiVillageCall): Promise<T | undefined>;

  /**
   * A link Day3ati sent to one of its files, as a screen can load it: Day3ati
   * sends a path of its own (`/api/v1/files/private/…`), which is put on its
   * API's address; a web address is passed on; anything else is `null`.
   */
  fileUrl(link: unknown): string | null;

  /**
   * Every page of a list. Day3ati pages with a cursor: each answer may carry
   * `nextCursor`, which goes back as `?cursor=`, and an answer without one is
   * the last page. `itemsOf` picks the items out of one page's body.
   *
   * Stops, and refuses as unavailable, rather than loop for ever when Day3ati
   * repeats a cursor or the list is longer than `maxPages` (default 50). A
   * screen that shows one page at a time uses `request` and `nextCursorOf`.
   */
  allPages<T>(
    call: Omit<Day3atiVillageCall, 'method' | 'body'>,
    itemsOf: (page: unknown) => readonly T[],
    options?: { maxPages?: number },
  ): Promise<T[]>;
}

/** The cursor of the next page in one page's body, or `undefined` when it is the last page. */
export function nextCursorOf(page: unknown): string | undefined {
  if (typeof page !== 'object' || page === null) return undefined;
  const cursor = (page as { nextCursor?: unknown }).nextCursor;
  return typeof cursor === 'string' && cursor !== '' ? cursor : undefined;
}
