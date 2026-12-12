import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { NEWEST_FILING_FIRST } from './newest-filing';

/**
 * Every read of "a citizen's newest filing" breaks a tie on `submittedAt` by
 * the larger id, as «دمج ملفين» does (`newestOf`), so billing, the edit form and
 * the merge agree on which filing is current (BF-86, D3-669).
 *
 * Two forms are held:
 *  - a Prisma `orderBy` writes `NEWEST_FILING_FIRST`, never `{ submittedAt: 'desc' }` alone;
 *  - raw SQL follows `"submittedAt" DESC` with an id key (`, r.id DESC`, or `, id` for a page's own order).
 */
const SRC = join(__dirname, '..', '..');
const HOME = join(__dirname, 'newest-filing.ts');

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) return entry === 'generated' ? [] : sourceFiles(full);
    return full.endsWith('.ts') && !full.endsWith('.spec.ts') && !full.endsWith('.testing.ts') ? [full] : [];
  });
}

const shown = (file: string, line: number) => `${relative(SRC, file).split(sep).join('/')}:${line}`;

function matches(pattern: RegExp, skip: (file: string) => boolean = () => false): string[] {
  return sourceFiles(SRC)
    .filter((file) => !skip(file))
    .flatMap((file) =>
      readFileSync(file, 'utf8')
        .split('\n')
        .flatMap((text, index) => (pattern.test(text) ? [shown(file, index + 1)] : [])),
    );
}

const PRISMA_ALONE = /submittedAt:\s*'desc'/;
const SQL_WITHOUT_ID = /"submittedAt"\s+DESC(?!\s*,\s*(?:\w+\.)?"?id"?\b)/i;

describe('the newest filing is read with its tie-break (BF-86)', () => {
  it('orders by submittedAt, then id, both descending, as newestOf does', () => {
    expect(NEWEST_FILING_FIRST).toEqual([{ submittedAt: 'desc' }, { id: 'desc' }]);
  });

  it('reads real source: the readers use the constant and the SQL carries the id key', () => {
    expect(matches(/NEWEST_FILING_FIRST/, (file) => file === HOME).length).toBeGreaterThanOrEqual(10);
    expect(matches(/"submittedAt"\s+DESC,\s*r\.id DESC/i).length).toBeGreaterThanOrEqual(5);
  });

  it('no Prisma orderBy reads submittedAt alone', () => {
    expect(matches(PRISMA_ALONE, (file) => file === HOME)).toEqual([]);
  });

  it('no raw SQL orders by submittedAt DESC without an id key', () => {
    expect(matches(SQL_WITHOUT_ID)).toEqual([]);
  });

  it('the patterns catch what they are meant to', () => {
    expect(PRISMA_ALONE.test("orderBy: { submittedAt: 'desc' },")).toBe(true);
    expect(SQL_WITHOUT_ID.test('ORDER BY r."submittedAt" DESC LIMIT 1')).toBe(true);
    expect(SQL_WITHOUT_ID.test('ORDER BY r."citizenId", r."submittedAt" DESC')).toBe(true);
    expect(SQL_WITHOUT_ID.test('ORDER BY r."submittedAt" DESC, r.id DESC LIMIT 1')).toBe(false);
    expect(SQL_WITHOUT_ID.test('ORDER BY "submittedAt" DESC, id')).toBe(false);
    expect(SQL_WITHOUT_ID.test('ORDER BY r."submittedAt" DESC, r.identity DESC')).toBe(true);
  });
});
