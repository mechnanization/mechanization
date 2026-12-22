import { describe, expect, it } from 'vitest';
import { homeNoticeSchema, homePollSchema, usefulNumberSchema } from './home-content.schema';

const text = { ar: ' نص ', en: '', fr: null };

describe('homeNoticeSchema', () => {
  const notice = {
    kind: 'water',
    title: text,
    detail: null,
    startsAt: '2026-12-21T08:00:00Z',
    endsAt: '2026-12-21T10:00:00Z',
  };

  it('trims, and reads an empty translation as none', () => {
    expect(homeNoticeSchema.parse(notice).title).toEqual({ ar: 'نص', en: null, fr: null });
  });

  it('needs an end after the start, compared as instants', () => {
    for (const endsAt of ['2026-12-21T08:00:00Z', '2026-12-21T09:30:00+02:00']) {
      expect(homeNoticeSchema.safeParse({ ...notice, endsAt }).error?.issues[0]?.path).toEqual(['endsAt']);
    }
  });

  it('needs the Arabic of a detail written in another language', () => {
    const refused = homeNoticeSchema.safeParse({ ...notice, detail: { ar: '', en: 'Upper village', fr: null } });
    expect(refused.error?.issues[0]?.path).toEqual(['detail', 'ar']);
  });
});

describe('usefulNumberSchema', () => {
  const number = (value: string) => usefulNumberSchema.safeParse({ label: text, number: value, sortOrder: 0, isActive: true });

  it.each([
    ['125', '125'],
    ['٠٣/١٢٣٤٥٦', '03 123456'],
    ['+961 (70) 123-456', '+961 70 123 456'],
  ])('sends %s as Day3ati takes it', (typed, sent) => {
    expect(number(typed).data?.number).toBe(sent);
  });

  it.each(['', '12', 'abc', '*111#', '+', '123456789012345678901'])('refuses «%s»', (typed) => {
    expect(number(typed).success).toBe(false);
  });
});

describe('a useful number’s order', () => {
  const order = (sortOrder: number) =>
    usefulNumberSchema.safeParse({ label: text, number: '125', sortOrder, isActive: true }).success;

  it('takes what Day3ati keeps, an int32, negatives too', () => {
    expect([-2_147_483_648, -5, 0, 2_147_483_647].map(order)).toEqual([true, true, true, true]);
    expect([2_147_483_648, 1.5].map(order)).toEqual([false, false]);
  });
});

describe('homePollSchema', () => {
  it('has two to four answers', () => {
    const poll = (count: number) =>
      homePollSchema.safeParse({ question: text, endsAt: '2026-12-21T08:00:00Z', options: Array(count).fill(text) }).success;
    expect([1, 2, 4, 5].map(poll)).toEqual([false, true, true, false]);
  });
});
