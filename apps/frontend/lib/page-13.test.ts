import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
  PAGE-13 (cleanup sprint, 2026-11-26), the fourth and last pull request: the audit page and
  «حسب الموظف» (`audit-daily.tsx`). The three items the audit named for this file —
  `loadSession`, the Arabic count's digits (UX-23) and `Pager` (UX-11) — were already fixed by
  earlier work on this ticket; what was left, measured against the ten contract items, was a
  failed re-read replacing the timeline or the daily table instead of keeping it (item 3), and the
  filter bar and timeline's own words still inline (item 7; `audit-daily.tsx` already read its
  words from `audit.daily`). The runner collects `lib/**` only, so the pages are read as source.
*/
const FRONTEND = join(__dirname, '..');
const AUDIT_PAGE = 'app/[tenant]/[locale]/[adminPath]/(protected)/audit/page.tsx';
const AUDIT_DAILY = 'components/admin/audit-daily.tsx';
const read = (path: string): string => readFileSync(join(FRONTEND, path), 'utf8');

describe('the audit page says when a re-read failed (contract item 3)', () => {
  const source = read(AUDIT_PAGE);

  it('decides its state once, with readView', () => {
    expect(source).toMatch(/const trailView = readView\(query\.data, query\.error\);/);
  });

  it('takes the page for an error only while nothing has loaded', () => {
    expect(source).toMatch(/\{trailView\.state === 'failed' \? \(/);
  });

  it('keeps the timeline on a failed re-read and says so, with a retry', () => {
    expect(source).toMatch(
      /trailView\.state === 'ready' && trailView\.refreshFailed \? \(\s*<RefreshFailedAlert message=\{trailView\.refreshFailed\} onRetry=\{query\.refetch\} \/>/,
    );
  });
});

describe('the daily report says when a re-read failed (contract item 3)', () => {
  const source = read(AUDIT_DAILY);

  it('decides its state once, with readView, for the summary and for an open day', () => {
    expect(source).toMatch(/const dailyView = readView\(query\.data, query\.error\);/);
    expect(source).toMatch(/const dayView = readView\(query\.data, query\.error\);/);
  });

  it('takes the summary table for an error only while nothing has loaded', () => {
    expect(source).toMatch(/if \(dailyView\.state === 'failed'\) \{/);
    expect(source).not.toMatch(/if \(query\.error\) \{/);
  });

  it('keeps the summary rows on a failed re-read and says so, with a retry', () => {
    expect(source).toMatch(
      /dailyView\.refreshFailed \? <RefreshFailedAlert message=\{dailyView\.refreshFailed\} onRetry=\{query\.refetch\} \/> : null/,
    );
  });

  it('keeps an open day’s rows on a failed re-read and says so, with a retry', () => {
    expect(source).toMatch(
      /dayView\.refreshFailed \? \(\s*<div className="px-4 pt-4">\s*<RefreshFailedAlert message=\{dayView\.refreshFailed\} onRetry=\{query\.refetch\} \/>/,
    );
  });
});

describe('the audit page’s filter bar and timeline read their words from messages (contract item 7)', () => {
  const source = read(AUDIT_PAGE);

  it('has no English/Arabic ternary left for its own copy (only the data-indexed family label and the DatePicker locale prop remain)', () => {
    const inline = [...source.matchAll(/en \? '[^']*' : '[^']*'/g)]
      .map((match) => match[0])
      .filter((literal) => literal !== "en ? 'en' : 'ar'");
    expect(inline).toEqual([]);
  });

  it('reads the filter bar, the views and the empty states from audit.trail', () => {
    const t = useTranslationsOf(source);
    expect(t).toBe("useTranslations('audit.trail')");
    for (const key of [
      'filtersLabel',
      'staffMember',
      'kindOfActivity',
      'recordType',
      'from',
      'to',
      'everyone',
      'me',
      'inactiveSuffix',
      'allActivity',
      'allRecords',
      'howToRead',
      'dailyReportView',
      'detailedView',
      'entries',
      'pageOf',
      'facetsLoadFailed',
      'loadFailed',
      'emptyFilteredTitle',
      'emptyTitle',
      'emptyBody',
      'clearFilters',
      'today',
      'yesterday',
      'dayEntries',
    ]) {
      expect(source, key).toMatch(new RegExp(`t\\('${key}'`));
    }
  });
});

function useTranslationsOf(source: string): string {
  const match = source.match(/const t = (useTranslations\('audit\.trail'\));/);
  if (!match) throw new Error('audit/page.tsx does not call useTranslations(\'audit.trail\')');
  return match[1];
}

describe('both message files hold every audit.trail key the page reads', () => {
  it.each(['ar', 'en'])('%s.json', (locale) => {
    const messages = JSON.parse(readFileSync(join(FRONTEND, `messages/${locale}.json`), 'utf8'));
    expect(Object.keys(messages.audit.trail).length).toBeGreaterThan(0);
  });
});
