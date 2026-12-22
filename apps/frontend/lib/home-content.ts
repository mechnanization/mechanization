'use client';

import {
  DAY3ATI_STAFF_ROLES,
  HOME_CONTENT_FIELD_PROBLEMS,
  NEWS_LANGUAGE,
  USEFUL_NUMBER_ORDER_MAX,
  type HomeContentAvailability,
  type HomeContentFieldError,
  type HomeContentFieldProblem,
  type HomeNoticeView,
  type HomeText,
  type NewsLanguage,
} from '@mechanization/shared-schemas';
import {
  ApiRequestError,
  getHomeContent,
  getHomeContentAvailability,
  type HomeContentList,
  type HomeContentLists,
} from './api-client';
import { municipalDayTime, pickedInstant } from './news';
import { hasRole } from './staff-roles';
import { useStaffQuery } from './use-staff-query';

/*
 * «واجهة التطبيق»: what the municipality writes on the Home screen of Day3ati's
 * residents' app. Day3ati keeps it all; our API calls it as the signed-in user.
 * The pure rules come first, tested in `home-content.test.ts`, then the reads.
 */

/** Who is asking, and from where: what every panel and form of the screen is given. */
export interface HomeContentSession {
  tenant: string;
  /** `/{tenant}/{locale}/{adminPath}`. */
  base: string;
  token: string;
  locale: 'ar' | 'en';
}

/* ── Texts and times in a form ── */

export type TextDraft = Record<NewsLanguage, string>;

export const textDraft = (text?: HomeText | null): TextDraft => ({
  ar: text?.ar ?? '',
  en: text?.en ?? '',
  fr: text?.fr ?? '',
});

export const isBlank = (text: TextDraft): boolean => NEWS_LANGUAGE.every((language) => text[language].trim() === '');

/** A day and a time on the municipality's clock, as `DayTimeFields` holds them. */
export interface DayTime {
  day: string;
  time: string;
}

const sameDayTime = (a: DayTime, b: DayTime): boolean => a.day === b.day && a.time === b.time;

/**
 * The UTC instant a form sends for a day and a time; `null` while either is missing.
 * One left as it was goes back exactly as Day3ati gave it: the form shows no
 * seconds, and an edit elsewhere must not move it.
 */
export function formInstant(picked: DayTime, original?: string): string | null {
  if (original && sameDayTime(picked, municipalDayTime(original))) return original;
  return pickedInstant(picked.day, picked.time)?.toISOString() ?? null;
}

/* ── What a list says ── */

/**
 * Why a notice is or is not on the app. Day3ati shows one notice at a time, the
 * latest to start, so one inside its window that is not shown has been replaced.
 */
export function noticeState(
  notice: Pick<HomeNoticeView, 'isShownNow' | 'startsAt' | 'endsAt'>,
  now: number = Date.now(),
): 'shown' | 'upcoming' | 'ended' | 'replaced' {
  if (notice.isShownNow) return 'shown';
  if (now < Date.parse(notice.startsAt)) return 'upcoming';
  return now >= Date.parse(notice.endsAt) ? 'ended' : 'replaced';
}

/**
 * When the next notice starts or ends, after `now`: Day3ati's `isShownNow` is true of the moment it was read, so
 * the list is read again then. `null` when nothing is still to come.
 */
export function nextNoticeChange(
  notices: ReadonlyArray<Pick<HomeNoticeView, 'startsAt' | 'endsAt'>>,
  now: number = Date.now(),
): number | null {
  const later = notices.flatMap((notice) => [Date.parse(notice.startsAt), Date.parse(notice.endsAt)]).filter((at) => at > now);
  return later.length > 0 ? Math.min(...later) : null;
}

/** An answer's share of the votes, a whole percentage; 0 while nobody has voted. */
export const voteShare = (votes: number, total: number): number => (total > 0 ? Math.round((votes / total) * 100) : 0);

/** The order a new useful number starts with: after the last one, with room to put another between, and never past Day3ati's limit. */
export const nextSortOrder = (numbers: ReadonlyArray<{ sortOrder: number }>): number =>
  Math.min(USEFUL_NUMBER_ORDER_MAX, Math.max(0, ...numbers.map((number) => number.sortOrder)) + 10);

/* ── Field problems ── */

/** Why a field is refused; each is worded in `homeContent.problems`. */
export type FieldProblem = HomeContentFieldProblem | 'invalid';
/** By path: `title.ar`, `options.1.en`, `endsAt`. Day3ati names no language, so its own come as `title`. */
export type FieldProblems = Record<string, FieldProblem>;

/** The schema's issues, one problem per field. */
export function schemaProblems(
  issues: ReadonlyArray<{ code?: string; path: readonly PropertyKey[]; params?: { problem?: FieldProblem } }>,
): FieldProblems {
  const problems: FieldProblems = {};
  for (const issue of issues) {
    const problem: FieldProblem =
      issue.code === 'custom'
        ? (issue.params?.problem ?? 'endBeforeStart')
        : issue.code === 'too_big'
          ? 'tooLong'
          : issue.code === 'invalid_format'
            ? 'invalidNumber'
            : 'required';
    problems[issue.path.join('.')] ??= problem;
  }
  return problems;
}

/** The fields Day3ati refused, by its code: its sentences are English whatever language is asked for. */
export function refusedProblems(caught: unknown): FieldProblems {
  const details = caught instanceof ApiRequestError ? caught.payload.details : undefined;
  if (!Array.isArray(details)) return {};
  const known: Record<string, FieldProblem> = HOME_CONTENT_FIELD_PROBLEMS;
  const problems: FieldProblems = {};
  for (const { path, code } of details as HomeContentFieldError[]) problems[path] ??= known[code ?? ''] ?? 'invalid';
  return problems;
}

/** The problems no field of the form shows: `fields` are the paths it draws one under, a language's included. */
export const unplacedProblems = (problems: FieldProblems, fields: readonly string[]): FieldProblem[] => [
  ...new Set(
    Object.entries(problems)
      .filter(([path]) => !fields.includes(path.replace(/\.(ar|en|fr)$/, '')))
      .map(([, problem]) => problem),
  ),
];

/** The language a refused form should open on: the first with a problem of its own; `null` to stay. */
export const languageToFix = (problems: FieldProblems): NewsLanguage | null =>
  NEWS_LANGUAGE.find((language) => Object.keys(problems).some((path) => path.endsWith(`.${language}`))) ?? null;

/* ── Reads ── */

export const homeContentKeys = {
  availability: (tenant: string) => ['home-content-availability', tenant] as const,
  list: (tenant: string, list: HomeContentList) => ['home-content', tenant, list] as const,
};

/**
 * Whether the screens are offered to the signed-in account, read once per session.
 * The menu shows the row only on a yes: «not known yet» is not one (as for News).
 */
export function useHomeContentAvailability(
  tenant: string,
  base: string,
  token: string | null,
  role: string | undefined,
  errorMessage = '',
) {
  return useStaffQuery<HomeContentAvailability>({
    queryKey: homeContentKeys.availability(tenant),
    queryFn: (accessToken, signal) => getHomeContentAvailability(tenant, accessToken, signal),
    tenant,
    base,
    // «مشاهد فقط» never asks, and is never answered with a refusal.
    token: role !== undefined && hasRole(DAY3ATI_STAFF_ROLES, role) ? token : null,
    reference: true,
    errorMessage,
  });
}

/** One of the three lists, every item. Not a reference list: votes arrive and notices end while it is open. */
export function useHomeContent<L extends HomeContentList>(session: HomeContentSession, list: L, errorMessage: string) {
  const { tenant, base, token, locale } = session;
  return useStaffQuery<Array<HomeContentLists[L]['view']>>({
    queryKey: homeContentKeys.list(tenant, list),
    queryFn: (accessToken, signal) => getHomeContent(tenant, accessToken, locale, list, signal),
    tenant,
    base,
    token,
    errorMessage,
  });
}
