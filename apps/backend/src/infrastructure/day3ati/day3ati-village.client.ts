import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { DomainError } from '../../domain/errors/domain-error';
import type { Day3atiLanguage } from '../../domain/interfaces/day3ati-integration.interface';
import type { Day3atiVillages } from '../../domain/interfaces/day3ati-news.interface';
import type { Day3atiTokens } from '../../domain/interfaces/day3ati-tokens.interface';
import {
  nextCursorOf,
  type Day3atiVillageCall,
  type Day3atiVillageCalls,
} from '../../domain/interfaces/day3ati-village-calls.interface';
import { DAY3ATI_REQUEST_TIMEOUT_MS } from './day3ati-integration.client';
import { readProblem, type Day3atiProblem } from './day3ati-problem';
import { isDay3atiTenantSlug, isDay3atiUserId } from './day3ati-token.service';

/** `allPages` stops here unless the caller says otherwise. */
const DAY3ATI_DEFAULT_MAX_PAGES = 50;

/** Each segment of a path: what an id or a word is made of, and never empty or a `..`. */
const PATH = /^(?:\/(?!\.\.?(?:\/|$))[A-Za-z0-9._~-]+)+$/;

/** The languages Day3ati speaks; Arabic is the one it requires, so it is the one we fall back to. */
const LANGUAGES: readonly Day3atiLanguage[] = ['ar', 'en', 'fr'];

/** How one feature words what goes wrong, as its own coded domain errors. */
export interface Day3atiVillageErrors {
  /** No answer, an unreadable one, or the integration off. */
  unavailable(message: string): DomainError;
  /** Day3ati has no village for the municipality. */
  villageNotLinked(message: string): DomainError;
  /** Day3ati answered with a refusal. */
  fromAnswer(status: number, problem: Day3atiProblem): DomainError;
  /** A failure that is not an answer: a token we could not get, a call that could not be made. */
  fromFailure(error: unknown): DomainError;
}

/**
 * The calls every screen of a Day3ati feature makes, as the signed-in user.
 *
 * Every call carries the user's staff token (`Authorization: Bearer`), their
 * municipality's village (`X-Village-Id`, from Day3ati's own list) and the
 * language, both as `?lang=` and as `Accept-Language`.
 *
 * - A **401** drops that user's cached token and the call is made once more
 *   with a fresh one; a second 401 is Day3ati's problem, not the user's.
 * - A refusal is turned into a coded domain error by the feature's
 *   `Day3atiVillageErrors`; a call that fails to be made at all is its
 *   «unavailable». Nothing here throws a raw `fetch` error, a token or a URL
 *   into a log or a response.
 * - A path or a user id that is not in the form Day3ati accepts is a bug in
 *   the caller, not a refusal: it throws a `TypeError` before anything is sent.
 */
export abstract class Day3atiVillageClient implements Day3atiVillageCalls {
  private readonly logger: Logger;

  protected constructor(
    private readonly config: ConfigService,
    private readonly tokens: Day3atiTokens,
    private readonly villages: Day3atiVillages,
    private readonly errors: Day3atiVillageErrors,
    /** The feature as a log line names it («News», «Complaints»). */
    private readonly feature: string,
  ) {
    this.logger = new Logger(`Day3ati${feature}Client`);
  }

  get isConfigured(): boolean {
    return this.tokens.isConfigured;
  }

  async request<T = unknown>(call: Day3atiVillageCall): Promise<T | undefined> {
    this.assertWellFormed(call);

    const baseUrl = this.config.get<string>('DAY3ATI_API_BASE_URL');
    if (!this.isConfigured || !baseUrl) {
      throw this.errors.unavailable(`Day3ati is not configured, so ${this.feature} cannot be reached`);
    }

    const language = LANGUAGES.includes(call.language as Day3atiLanguage) ? (call.language as Day3atiLanguage) : 'ar';

    let villageId: string;
    try {
      const village = await this.villages.villageOf(call.tenantSlug);
      if (!village) throw this.errors.villageNotLinked('Day3ati has no village for this municipality');
      villageId = village.villageId;
    } catch (error) {
      throw this.errors.fromFailure(error);
    }

    const url = `${baseUrl.replace(/\/+$/, '')}${call.path}?${queryOf(call, language)}`;

    let response = await this.send(call, url, villageId, language);
    if (response.status === 401) {
      this.tokens.forgetStaffToken(call.tenantSlug, call.userId);
      response = await this.send(call, url, villageId, language);
    }

    if (!response.ok) {
      const status = response.status;
      let body: unknown;
      try {
        body = await response.json();
      } catch {
        // Not JSON (a proxy's error page): the status alone is what we know.
      }
      const error = this.errors.fromAnswer(status, readProblem(body));
      if (status >= 500) this.logger.error(`Day3ati answered ${status} to a ${this.feature} ${call.method} (${error.code})`);
      throw error;
    }

    if (response.status === 204) return undefined;
    const text = await response.text();
    if (text === '') return undefined;
    try {
      return JSON.parse(text) as T;
    } catch {
      this.logger.error(`Day3ati answered a ${this.feature} call with something that is not JSON`);
      throw this.errors.unavailable('Day3ati answered with something that is not JSON');
    }
  }

  fileUrl(link: unknown): string | null {
    if (typeof link !== 'string') return null;
    if (/^https?:\/\//i.test(link)) return link;
    const baseUrl = this.config.get<string>('DAY3ATI_API_BASE_URL');
    // Joined as the calls are, so a path can never move the link to another host.
    return link.startsWith('/') && baseUrl ? `${baseUrl.replace(/\/+$/, '')}${link}` : null;
  }

  async allPages<T>(
    call: Omit<Day3atiVillageCall, 'method' | 'body'>,
    itemsOf: (page: unknown) => readonly T[],
    options: { maxPages?: number } = {},
  ): Promise<T[]> {
    const maxPages = options.maxPages ?? DAY3ATI_DEFAULT_MAX_PAGES;
    const items: T[] = [];
    const seen = new Set<string>();
    let cursor: string | undefined;

    for (let pages = 0; pages < maxPages; pages++) {
      const page = await this.request({ ...call, method: 'GET', query: { ...call.query, cursor } });
      items.push(...itemsOf(page));

      cursor = nextCursorOf(page);
      if (cursor === undefined) return items;

      if (seen.has(cursor)) {
        this.logger.error('Day3ati repeated a page cursor; the list was not read to its end');
        throw this.errors.unavailable('Day3ati repeated a page cursor');
      }
      seen.add(cursor);
    }

    this.logger.error(`A Day3ati list is longer than ${maxPages} pages; it was not read to its end`);
    throw this.errors.unavailable('A Day3ati list is longer than the page limit');
  }

  private async send(call: Day3atiVillageCall, url: string, villageId: string, language: Day3atiLanguage): Promise<Response> {
    let token: string;
    try {
      token = await this.tokens.staffToken(call.tenantSlug, call.userId);
    } catch (error) {
      throw this.errors.fromFailure(error);
    }

    const hasBody = call.body !== undefined && call.form === undefined;
    try {
      return await fetch(url, {
        method: call.method,
        headers: {
          authorization: `Bearer ${token}`,
          'x-village-id': villageId,
          'accept-language': language,
          accept: 'application/json',
          ...(hasBody ? { 'content-type': 'application/json' } : {}),
        },
        ...(hasBody ? { body: JSON.stringify(call.body) } : {}),
        // A form is sent whole and re-sent whole when a 401 asks for a fresh token: a `FormData` can go twice.
        ...(call.form ? { body: call.form } : {}),
        signal: AbortSignal.timeout(call.timeoutMs ?? DAY3ATI_REQUEST_TIMEOUT_MS),
      });
    } catch {
      // The cause can carry the URL and the user's id; say only what an operator can act on.
      this.logger.error(`Day3ati did not answer a ${this.feature} ${call.method} (network error or timeout)`);
      throw this.errors.unavailable('Day3ati did not answer');
    }
  }

  private assertWellFormed(call: Day3atiVillageCall): void {
    if (!isDay3atiTenantSlug(call.tenantSlug) || !isDay3atiUserId(call.userId)) {
      throw new TypeError(`A ${this.feature} call needs a tenant slug and a user id in the form Day3ati accepts`);
    }
    if (!PATH.test(call.path)) {
      throw new TypeError(
        `A ${this.feature} call path must be segments of letters, digits and . _ ~ - after a "/", with no ".." and no query`,
      );
    }
  }
}

/** The query string: the caller's values, then `lang`, which is the call's own and cannot be overridden. */
function queryOf(call: Day3atiVillageCall, language: Day3atiLanguage): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(call.query ?? {})) {
    if (key === 'lang' || value === undefined || value === null) continue;
    query.set(key, String(value));
  }
  query.set('lang', language);
  return query.toString();
}
