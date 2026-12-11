import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiRequestError, createCase, logUnitVisit } from '@/lib/api-client';
import { CENSUS_KEY_SCOPES, outcomeToast, replayWords, sendWithRetryKey } from '@/lib/census-retry-keys';
import { heldInDoubt, heldKey, keyIsSpent } from '@/lib/request-id';
import { logVisitWithFollowUp } from '@/components/admin/building-unit-forms';
import ar from '../messages/ar.json';
import en from '../messages/en.json';

/*
  SUBMIT-09 (cleanup sprint, 2026-12-01), the frontend half of SUBMIT-08: the case, visit and damage forms send a
  retry key (`clientRequestId`, 0117), so a press repeated after a lost answer is answered with the first record
  instead of writing a second. The server is stood in for by one that keeps its rows by key, as `CasesService`,
  `UnitVisitsService` and `DamageService` do: the same act under a key is replayed, another act is refused.
*/
vi.mock('@/lib/api-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api-client')>()),
  logUnitVisit: vi.fn(),
  createCase: vi.fn(),
}));

const FRONTEND = join(__dirname, '..');
const read = (path: string): string => readFileSync(join(FRONTEND, path), 'utf8');

const lost = () => new ApiRequestError(0, { code: 'NETWORK_ERROR', message: 'offline' });
const refused = (status: number, code: string) => new ApiRequestError(status, { code, message: code });

/** A server that keeps one row per key: the same act replays, another act under the key is refused. */
function keyedServer(reusedCode: string) {
  const rows = new Map<string, string>();
  let loseNextAnswer = false;
  return {
    rows,
    loseNextAnswer: () => {
      loseNextAnswer = true;
    },
    async write(key: string, act: string): Promise<{ id: string; replayed: boolean }> {
      const earlier = rows.get(key);
      if (earlier !== undefined) {
        if (earlier !== act) throw refused(409, reusedCode);
        return { id: key, replayed: true };
      }
      rows.set(key, act);
      if (loseNextAnswer) {
        loseNextAnswer = false;
        throw lost();
      }
      return { id: key, replayed: false };
    },
  };
}

let tenantCounter = 0;
/** A fresh tenant per test: the held keys are module state and live for the tab. */
const freshTenant = () => `t-submit-09-${(tenantCounter += 1)}`;

describe('one press, one row (SUBMIT-09)', () => {
  it('a form pressed twice with the first answer lost writes one row, and says the second was a replay', async () => {
    const tenant = freshTenant();
    const server = keyedServer('CASE_REQUEST_KEY_REUSED');
    const scope = CENSUS_KEY_SCOPES.unitCase('u1');

    server.loseNextAnswer();
    await expect(sendWithRetryKey(tenant, scope, (key) => server.write(key, 'locked gate'))).rejects.toThrow();
    expect(heldInDoubt(tenant, scope)).toBe(true);

    const second = await sendWithRetryKey(tenant, scope, (key) => server.write(key, 'locked gate'));
    expect(second.replayed).toBe(true);
    expect(server.rows.size).toBe(1);
  });

  it('spends the key once the act is confirmed, so the next act on the same form is a new row', async () => {
    const tenant = freshTenant();
    const server = keyedServer('VISIT_REQUEST_KEY_REUSED');
    const scope = CENSUS_KEY_SCOPES.visit('u1');
    await sendWithRetryKey(tenant, scope, (key) => server.write(key, 'nobody home'));
    const next = await sendWithRetryKey(tenant, scope, (key) => server.write(key, 'nobody home'));
    expect(next.replayed).toBe(false);
    expect(server.rows.size).toBe(2);
  });

  it('keeps the key across a refusal that wrote nothing, without calling it in doubt', async () => {
    const tenant = freshTenant();
    const scope = CENSUS_KEY_SCOPES.damage({ buildingId: 'b1' });
    const first = heldKey(tenant, scope);
    await expect(
      sendWithRetryKey(tenant, scope, async () => {
        throw refused(400, 'VALIDATION_FAILED');
      }),
    ).rejects.toThrow();
    expect(heldKey(tenant, scope)).toBe(first);
    expect(heldInDoubt(tenant, scope)).toBe(false);
  });

  it('spends the key when the server says it already recorded another act, so saving again is a new one', async () => {
    const tenant = freshTenant();
    const server = keyedServer('DAMAGE_REQUEST_KEY_REUSED');
    const scope = CENSUS_KEY_SCOPES.damage({ unitId: 'u1' });

    server.loseNextAnswer();
    await expect(sendWithRetryKey(tenant, scope, (key) => server.write(key, 'MINOR'))).rejects.toThrow();
    // The officer changed the reading after the answer was lost: the key's first act stands, this one is refused.
    await expect(sendWithRetryKey(tenant, scope, (key) => server.write(key, 'SEVERE'))).rejects.toMatchObject({
      code: 'DAMAGE_REQUEST_KEY_REUSED',
    });
    const again = await sendWithRetryKey(tenant, scope, (key) => server.write(key, 'SEVERE'));
    expect(again.replayed).toBe(false);
    expect(server.rows.size).toBe(2);
  });

  it.each(['CASE_REQUEST_KEY_REUSED', 'VISIT_REQUEST_KEY_REUSED', 'DAMAGE_REQUEST_KEY_REUSED'])(
    'reads %s as an act already recorded',
    (code) => {
      expect(keyIsSpent(refused(409, code))).toBe(true);
    },
  );
});

describe('one scope per form and target', () => {
  it('gives each form and each unit or building its own key', () => {
    const scopes = [
      CENSUS_KEY_SCOPES.newCase,
      CENSUS_KEY_SCOPES.unitCase('u1'),
      CENSUS_KEY_SCOPES.unitCase('u2'),
      CENSUS_KEY_SCOPES.followUpCase('u1'),
      CENSUS_KEY_SCOPES.visit('u1'),
      CENSUS_KEY_SCOPES.damage({ unitId: 'u1' }),
      CENSUS_KEY_SCOPES.damage({ buildingId: 'u1' }),
    ];
    expect(new Set(scopes).size).toBe(scopes.length);
  });
});

describe('a visit and its follow-up (logVisitWithFollowUp)', () => {
  const target = { unitId: 'u-visit', buildingId: 'b1', parcelNumber: '101', buildingName: null };
  // «لم يُجب أحد» with a return date opens a «تعذّر الوصول» follow-up (`FOLLOW_UP_CASE`).
  const values = { outcome: 'VISITED_NO_ANSWER', visitedAt: '', notes: 'gate locked', revisitAt: '2026-12-10' } as never;

  beforeEach(() => {
    vi.mocked(logUnitVisit).mockReset();
    vi.mocked(createCase).mockReset();
  });

  it('retries a lost visit under the same key, and reports the replay as a warning', async () => {
    const tenant = freshTenant();
    vi.mocked(logUnitVisit).mockRejectedValueOnce(lost());
    await expect(logVisitWithFollowUp(tenant, 'tok', target, values, true)).rejects.toThrow();

    vi.mocked(logUnitVisit).mockResolvedValueOnce({ visit: {} as never, visitCount: 2, replayed: true });
    vi.mocked(createCase).mockResolvedValueOnce({ replayed: false } as never);
    const outcome = await logVisitWithFollowUp(tenant, 'tok', target, values, true);

    const [first, second] = vi.mocked(logUnitVisit).mock.calls.map((call) => call[2].clientRequestId);
    expect(first).toBeTruthy();
    expect(second).toBe(first);
    expect(outcomeToast(outcome)).toEqual({
      tone: 'warning',
      message: expect.stringContaining('This visit was already logged'),
    });
  });

  it('opens the follow-up under a key of its own, never the visit’s', async () => {
    const tenant = freshTenant();
    vi.mocked(logUnitVisit).mockResolvedValueOnce({ visit: {} as never, visitCount: 1, replayed: false });
    vi.mocked(createCase).mockResolvedValueOnce({ replayed: false } as never);
    const outcome = await logVisitWithFollowUp(tenant, 'tok', target, values, true);

    const visitKey = vi.mocked(logUnitVisit).mock.calls[0]![2].clientRequestId;
    const caseKey = vi.mocked(createCase).mock.calls[0]![2].clientRequestId;
    expect(caseKey).toBeTruthy();
    expect(caseKey).not.toBe(visitKey);
    expect(outcomeToast(outcome).tone).toBe('success');
  });
});

describe('the words for a replay', () => {
  it('say the record was already there, in both languages, with Latin digits', () => {
    expect(replayWords('en')('visitLogged', { count: 3 })).toContain('3 attempts on this unit');
    expect(replayWords('ar')('visitLogged', { count: 3 })).toContain('3 محاولة');
    expect(replayWords('en')('caseOpened')).toBe(en.censusReplay.caseOpened);
    expect(replayWords('ar')('damageRecorded')).toBe(ar.censusReplay.damageRecorded);
  });
});

describe('every census form sends its key (the sources)', () => {
  it.each([
    ['components/admin/case-editor.tsx', ['CENSUS_KEY_SCOPES.newCase'], 1],
    ['components/admin/building-unit-forms.tsx', ['CENSUS_KEY_SCOPES.visit(', 'CENSUS_KEY_SCOPES.followUpCase('], 2],
    ['components/admin/building-unit-matrix-drawer.tsx', ['CENSUS_KEY_SCOPES.unitCase(', 'CENSUS_KEY_SCOPES.damage('], 3],
    // The full-page matrix, in two files since FX-18: the unit panel writes a case and a unit's reading, the view the whole building's. Three in all.
    ['components/admin/units/unit-action-panel.tsx', ['CENSUS_KEY_SCOPES.unitCase(', 'CENSUS_KEY_SCOPES.damage('], 2],
    ['components/admin/building-unit-matrix-view.tsx', ['CENSUS_KEY_SCOPES.damage('], 1],
  ] as const)('%s', (file, scopes, writes) => {
    const source = read(file);
    for (const scope of scopes) expect(source, scope).toContain(scope);
    // Every create of a case, visit or reading goes through the key, and passes it on.
    const calls = source.match(/\b(createCase|logUnitVisit|recordDamage)\(tenant, token,/g) ?? [];
    expect(calls).toHaveLength(writes);
    expect((source.match(/sendWithRetryKey\(/g) ?? []).length).toBe(writes);
    expect((source.match(/clientRequestId(,| \})/g) ?? []).length).toBeGreaterThanOrEqual(writes);
  });

  it('lets one write at a time through the unit writes’ run (the full-page matrix’s, FX-31), the ref set before the busy state', () => {
    const source = read('components/admin/units/use-unit-writes.ts');
    expect(source).toMatch(/if \(!token \|\| runRef\.current\) return;\s*\n\s*runRef\.current = true;\s*\n\s*setBusy\(true\);/);
    expect(source).toMatch(/setBusy\(false\);\s*\n\s*runRef\.current = false;/);
  });

  it('shows a replay as a warning in both matrices, never the fresh-success toast', () => {
    for (const file of ['components/admin/building-unit-matrix-drawer.tsx', 'components/admin/units/use-unit-writes.ts']) {
      expect(read(file), file).toMatch(/if \(tone === 'warning'\) toast\.warning\(message\);\s*else toast\.success\(message\);/);
    }
    expect(read('components/admin/case-editor.tsx')).toMatch(/if \(opened\.replayed\) toast\.warning\(replayWords\(locale\)\('caseOpened'\)\);/);
  });
});
