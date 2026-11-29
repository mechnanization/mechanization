import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { EVENTS, markedAudited, publish, publishAll } from './events';

/**
 * Every event goes through `events.ts` (audit ARCH-15).
 *
 * Emission has no wildcards and nothing complains about a name nobody hears,
 * so a misspelt name used to be dropped in silence. The names are constants
 * now, and these checks keep them so: no `.emit(` and no `@OnEvent(` outside
 * `events.ts` (both go through `publish` / `publishAll` / `@OnAppEvent`, which
 * type the payload), every name has a listener, and every name is emitted
 * somewhere.
 */
const BACKEND_ROOT = join(__dirname, '..', '..', '..');
const EVENTS_FILE = 'src/application/common/events.ts';

function sources(): Array<{ file: string; source: string }> {
  return execFileSync('git', ['ls-files', '-co', '--exclude-standard', 'src'], { cwd: BACKEND_ROOT, encoding: 'utf8' })
    .split('\n')
    .filter((f) => f.endsWith('.ts') && !f.endsWith('.spec.ts') && !f.includes('/generated/') && f !== EVENTS_FILE)
    .map((file) => ({ file, source: readFileSync(join(BACKEND_ROOT, file), 'utf8') }));
}

const lineOf = (source: string, index: number) => source.slice(0, index).split('\n').length;

/** Every place that calls `.emit(` or `@OnEvent(` directly, as `file:line`. */
function untypedSites(files: Array<{ file: string; source: string }>): string[] {
  const sites: string[] = [];
  for (const { file, source } of files) {
    for (const match of source.matchAll(/\.emit\(|@OnEvent\(/g)) sites.push(`${file}:${lineOf(source, match.index)}`);
  }
  return sites;
}

describe('events', () => {
  const files = sources();
  const keys = Object.keys(EVENTS) as Array<keyof typeof EVENTS>;

  it('are emitted and heard only through events.ts', () => {
    // Emit with `publish(this.events, EVENTS.X, payload)` or `publishAll`; listen with `@OnAppEvent(EVENTS.X)`.
    expect(untypedSites(files)).toEqual([]);
  });

  it('each have a listener', () => {
    const heard = new Set<string>();
    for (const { source } of files) {
      for (const match of source.matchAll(/@OnAppEvent\(EVENTS\.([A-Z_]+)\b/g)) heard.add(match[1]);
    }
    expect(keys.filter((key) => !heard.has(key))).toEqual([]);
  });

  it('each have an emitter', () => {
    // An emitter names the constant anywhere but in a listener's decorator: `publish(…, EVENTS.X`, a
    // `channel:` / `name:` of a list emitted later, or the domain's own `DOMAIN_EVENTS.X` it records.
    const emitted = new Set<string>();
    for (const { source } of files) {
      for (const match of source.matchAll(/(@OnAppEvent\()?\b(?:DOMAIN_)?EVENTS\.([A-Z_]+)\b/g)) {
        if (!match[1]) emitted.add(match[2]);
      }
    }
    expect(keys.filter((key) => !emitted.has(key))).toEqual([]);
  });

  it('counts a direct emit and a direct listener, so the first test can fail', () => {
    const probe = [{ file: 'probe.ts', source: "this.events.emit('citizen.changed', {});\n@OnEvent('citizen.changed')" }];
    expect(untypedSites(probe)).toEqual(['probe.ts:1', 'probe.ts:2']);
  });

  it('hands publish and publishAll to the bus as name and payload', () => {
    const emit = jest.fn();
    const payload = { tenantSlug: 's', requestId: 'r' };
    publish({ emit }, EVENTS.REQUEST_BILL_RAISED, payload);
    publishAll({ emit }, [{ channel: EVENTS.REQUEST_BILL_RAISED, payload }]);
    expect(emit.mock.calls).toEqual([
      ['request.bill.raised', payload],
      ['request.bill.raised', payload],
    ]);
  });

  it('marks a change as already audited without touching the original', () => {
    const change = {
      channel: EVENTS.CITIZEN_CHANGED,
      payload: { citizenId: 'c', action: 'CITIZEN_UPDATED' },
    } as const;
    expect(markedAudited(change)).toEqual({ channel: 'citizen.changed', payload: { ...change.payload, alreadyAudited: true } });
    expect(change.payload).not.toHaveProperty('alreadyAudited');
  });
});
