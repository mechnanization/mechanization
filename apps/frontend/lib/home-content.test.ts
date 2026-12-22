import { describe, expect, it } from 'vitest';
import { homeNoticeSchema, homePollSchema, usefulNumberSchema } from '@mechanization/shared-schemas';
import { ApiRequestError } from './api-client';
import {
  formInstant,
  languageToFix,
  nextNoticeChange,
  nextSortOrder,
  noticeState,
  refusedProblems,
  schemaProblems,
  textDraft,
  unplacedProblems,
  voteShare,
} from './home-content';

const issuesOf = (result: { success: boolean; error?: { issues: Parameters<typeof schemaProblems>[0] } }) =>
  schemaProblems(result.error?.issues ?? []);

describe('noticeState', () => {
  const notice = { isShownNow: false, startsAt: '2026-12-21T08:00:00Z', endsAt: '2026-12-21T10:00:00Z' };
  const at = (time: string) => Date.parse(`2026-12-21T${time}:00Z`);

  it('takes Day3ati’s word that it is shown', () => {
    expect(noticeState({ ...notice, isShownNow: true }, at('12:00'))).toBe('shown');
  });
  it('says why one is not shown', () => {
    expect(noticeState(notice, at('07:59'))).toBe('upcoming');
    expect(noticeState(notice, at('09:00'))).toBe('replaced');
    expect(noticeState(notice, at('10:00'))).toBe('ended');
  });
});

describe('formInstant', () => {
  it('reads the municipality’s clock, and sends UTC', () => {
    expect(formInstant({ day: '2026-12-01', time: '08:00' })).toBe('2026-12-01T06:00:00.000Z');
    // Summer time: three hours ahead.
    expect(formInstant({ day: '2026-07-01', time: '08:00' })).toBe('2026-07-01T05:00:00.000Z');
  });
  it('is null while a half is missing', () => {
    expect(formInstant({ day: '2026-12-01', time: '' })).toBeNull();
    expect(formInstant({ day: '', time: '08:00' })).toBeNull();
  });
  it('gives back an untouched time to the second, as it came', () => {
    const original = '2026-12-01T06:00:42.123+00:00';
    expect(formInstant({ day: '2026-12-01', time: '08:00' }, original)).toBe(original);
    expect(formInstant({ day: '2026-12-01', time: '08:01' }, original)).toBe('2026-12-01T06:01:00.000Z');
  });
});

describe('the figures', () => {
  it('shares votes in whole percentages, and divides nothing by nobody', () => {
    expect(voteShare(0, 0)).toBe(0);
    expect(voteShare(1, 3)).toBe(33);
    expect(voteShare(3, 3)).toBe(100);
  });
  it('puts a new number after the last', () => {
    expect(nextSortOrder([])).toBe(10);
    expect(nextSortOrder([{ sortOrder: 30 }, { sortOrder: 5 }])).toBe(40);
  });
  it('never suggests an order the schema refuses', () => {
    const top = { label: { ar: 'طوارئ', en: '', fr: '' }, number: '125', isActive: true };
    for (const last of [999_999, 2_147_483_640, 2_147_483_647]) {
      const sortOrder = nextSortOrder([{ sortOrder: last }]);
      expect(usefulNumberSchema.safeParse({ ...top, sortOrder }).success).toBe(true);
    }
  });
});

describe('nextNoticeChange', () => {
  const now = Date.parse('2026-12-21T09:00:00Z');

  it('is the soonest start or end still to come', () => {
    const notices = [
      { startsAt: '2026-12-21T08:00:00Z', endsAt: '2026-12-21T12:00:00Z' },
      { startsAt: '2026-12-21T10:00:00Z', endsAt: '2026-12-22T10:00:00Z' },
    ];
    expect(nextNoticeChange(notices, now)).toBe(Date.parse('2026-12-21T10:00:00Z'));
  });
  it('is nothing once every window has passed', () => {
    expect(nextNoticeChange([{ startsAt: '2026-12-20T08:00:00Z', endsAt: '2026-12-21T09:00:00Z' }], now)).toBeNull();
    expect(nextNoticeChange([], now)).toBeNull();
  });
});

describe('unplacedProblems', () => {
  it('keeps only what no field shows, a language counted as its field', () => {
    const problems = { 'title.en': 'tooLong', options: 'optionCount', isActive: 'required' } as const;
    expect(unplacedProblems(problems, ['title', 'options'])).toEqual(['required']);
    expect(unplacedProblems(problems, ['title', 'options', 'isActive'])).toEqual([]);
  });
});

/** Against the real schemas: the wording depends on the issue codes zod gives them. */
describe('schemaProblems', () => {
  const starts = '2026-12-21T08:00:00Z';

  it('words a notice’s problems, in the language they are in', () => {
    const empty = homeNoticeSchema.safeParse({
      kind: '',
      title: textDraft(),
      detail: { ar: '', en: 'x'.repeat(141), fr: '' },
      startsAt: starts,
      endsAt: null,
    });
    expect(issuesOf(empty)).toEqual({
      kind: 'required',
      'title.ar': 'required',
      'detail.ar': 'required',
      'detail.en': 'tooLong',
      endsAt: 'required',
    });
    const backwards = homeNoticeSchema.safeParse({
      kind: 'water',
      title: { ...textDraft(), ar: 'ن' },
      detail: null,
      startsAt: starts,
      endsAt: starts,
    });
    expect(issuesOf(backwards)).toEqual({ endsAt: 'endBeforeStart' });
  });

  it('words a number’s and a poll’s', () => {
    const label = { ...textDraft(), ar: 'ن' };
    expect(issuesOf(usefulNumberSchema.safeParse({ label, number: 'abc', sortOrder: null, isActive: true }))).toEqual({
      number: 'invalidNumber',
      sortOrder: 'required',
    });
    const poll = { question: label, options: [label, textDraft()], endsAt: starts };
    expect(issuesOf(homePollSchema.safeParse(poll))).toEqual({ 'options.1.ar': 'required' });
    const past = homePollSchema.refine(() => false, { path: ['endsAt'], params: { problem: 'endInPast' } });
    expect(issuesOf(past.safeParse({ ...poll, options: [label, label] }))).toEqual({ endsAt: 'endInPast' });
  });
});

describe('refusedProblems', () => {
  const refusal = (details: unknown) =>
    new ApiRequestError(409, { code: 'HOME_CONTENT_INVALID_INPUT', message: 'x', details } as never);

  it('words Day3ati’s refusals by code, never by its English sentence', () => {
    expect(
      refusedProblems(
        refusal([
          { path: 'number', message: 'Enter digits only', code: 'community.invalid_phone_number' },
          { path: 'title', message: 'Something new', code: 'community.something_new' },
        ]),
      ),
    ).toEqual({ number: 'invalidNumber', title: 'invalid' });
  });
  it('finds no field in any other failure', () => {
    expect(refusedProblems(refusal(undefined))).toEqual({});
    expect(refusedProblems(new Error('down'))).toEqual({});
  });
});

describe('languageToFix', () => {
  it('opens on the language with the problem, Arabic first, and stays when none has one', () => {
    expect(languageToFix({ 'detail.fr': 'tooLong', 'title.ar': 'required' })).toBe('ar');
    expect(languageToFix({ 'options.1.en': 'tooLong' })).toBe('en');
    expect(languageToFix({ endsAt: 'required', number: 'invalidNumber' })).toBeNull();
  });
});
