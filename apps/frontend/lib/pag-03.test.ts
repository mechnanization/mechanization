import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiFetch } from '@/lib/api/core';
import { getCaseRegisterSummary, getCases } from '@/lib/api/cases';

/*
  PAG-03 (cleanup sprint, 2026-12-01): «الحالات» reads one page, narrowed on the server, and the register's
  counts apart. These are the requests the page's choices become: a queue as its types, comma-separated; a
  sector, a building code and a search as their own parameters; the page as `limit` and `offset`. A filter
  left empty is not sent, so the other callers' requests are what they were.
*/
vi.mock('@/lib/api/core', () => ({ apiFetch: vi.fn(async () => ({ items: [], total: 0 })) }));

const sentPath = () => vi.mocked(apiFetch).mock.calls[0]![1] as string;
const sentQuery = () => new URLSearchParams(sentPath().split('?')[1]);

beforeEach(() => vi.mocked(apiFetch).mockClear());

describe('getCases (PAG-03)', () => {
  it('sends a queue as its types, the narrowing, and the page', async () => {
    await getCases('t1', 'tok', {
      caseTypes: ['UNIT_UNREACHABLE', 'VACANT_UNCONFIRMED'],
      zoneId: 'a1111111-1111-4111-8111-111111111111',
      buildingCode: 'X-101',
      search: 'souk',
      propertyNumber: '205',
      from: '2026-11-01T00:00:00.000Z',
      limit: 10,
      offset: 20,
    });
    const query = sentQuery();
    expect(sentPath().startsWith('/cases?')).toBe(true);
    expect(query.get('caseTypes')).toBe('UNIT_UNREACHABLE,VACANT_UNCONFIRMED');
    expect(query.get('zoneId')).toBe('a1111111-1111-4111-8111-111111111111');
    expect(query.get('buildingCode')).toBe('X-101');
    expect(query.get('search')).toBe('souk');
    expect(query.get('propertyNumber')).toBe('205');
    expect(query.get('from')).toBe('2026-11-01T00:00:00.000Z');
    expect(query.get('limit')).toBe('10');
    expect(query.get('offset')).toBe('20');
  });

  it('sends nothing it was not given, the page included, so the server’s default page applies', async () => {
    await getCases('t1', 'tok', { caseTypes: [], search: '' });
    expect([...sentQuery().keys()]).toEqual([]);
  });

  it('keeps the offset when it is the first page', async () => {
    await getCases('t1', 'tok', { limit: 25, offset: 0 });
    expect(sentQuery().get('offset')).toBe('0');
  });
});

describe('getCaseRegisterSummary (PAG-03)', () => {
  it('reads the register’s counts from their own route, with the token and the signal', async () => {
    const signal = new AbortController().signal;
    await getCaseRegisterSummary('t1', 'tok', signal);
    expect(apiFetch).toHaveBeenCalledWith('t1', '/cases/summary', { token: 'tok', signal });
  });
});
