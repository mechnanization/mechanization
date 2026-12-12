import { readFileSync, readdirSync } from 'node:fs';
import { join, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
  «موقعك يظهر لك وحدك على هذا الجهاز. لا يُحفظ ولا يُرسل إلى البلدية» is printed on the map, so it has to stay
  true after the people who wrote it have moved on. The position is readable in one file, and the files it
  passes through have no way to send or keep it.
*/
const FRONTEND = join(__dirname, '..');
const read = (path: string) => readFileSync(join(FRONTEND, path), 'utf8');
const code = (path: string) => read(path).replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/[^\n]*/g, '$1');

function sources(dir: string): string[] {
  return readdirSync(join(FRONTEND, dir), { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : sources(path);
    return /\.(tsx?|jsx?|mjs)$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

const SENSOR = /\bgeolocation\b|GeolocateControl|deviceorientation|devicemotion|DeviceOrientationEvent|DeviceMotionEvent/;
const SENSOR_FILE = 'lib/live-location.ts';

/** Every file a reading passes through, and all each may import. */
const PATH_OF_A_READING: Record<string, string[]> = {
  [SENSOR_FILE]: ['./live-location-math'],
  'lib/live-location-math.ts': [],
  'components/admin/map/location-dot.ts': ['mapbox-gl', '@/lib/live-location', '@/lib/live-location-math', './map-palette'],
  'components/admin/map/use-live-location.ts': ['react', 'mapbox-gl', '@/lib/live-location', '@/lib/live-location-math', './location-dot'],
};

const WAYS_OUT =
  /\bfetch\b|XMLHttpRequest|sendBeacon|WebSocket|EventSource|BroadcastChannel|postMessage|localStorage|sessionStorage|indexedDB|\bcookie\b|\bcaches\b|\bconsole\b|[Ss]entry|\bhistory\b|searchParams|pushState|replaceState/;

describe('nobody else can see where the reader is', () => {
  it('one file in the app reads the position or the compass', () => {
    const readers = ['app', 'components', 'lib', 'i18n', 'public']
      .flatMap(sources)
      .filter((path) => SENSOR.test(code(path)))
      .map((path) => path.split(sep).join('/'));
    expect(readers).toEqual([SENSOR_FILE]);
  });

  it.each(Object.entries(PATH_OF_A_READING))('%s has no way to send or keep one', (path, allowed) => {
    const source = code(path);
    const imports = [...source.matchAll(/(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)].map((match) => match[1]);
    expect([...new Set(imports)].sort()).toEqual([...allowed].sort());
    expect(source.match(WAYS_OUT)).toBeNull();
  });

  it('the hook hands the screen a status, never a position', () => {
    expect(code('components/admin/map/use-live-location.ts')).toMatch(/return \{ status, following, toggle, release, stop, activeRef \};/);
  });

  it('where the reader stands is never taken for the entrance pin: only their tap or drag sets it', () => {
    const source = code('components/admin/parcel-pin-picker.tsx');
    expect(source.match(/onPickRef\.current\([^)]*\)/g)).toEqual(['onPickRef.current(point)', 'onPickRef.current(candidate)']);
    expect(source.match(/useLiveLocation\([^;]*;/)?.[0]).toBe('useLiveLocation(() => mapRef.current);');
  });

  it('the map does not write its view down while the dot is on', () => {
    const source = code('components/admin/fullscreen-map.tsx');
    expect(source.match(/rememberViewport\(map, tenant\)/g)).toHaveLength(1);
    expect(source).toMatch(/if \(!locationActiveRef\.current\) rememberViewport\(map, tenant\);/);
  });

  it('our own pages may ask for the position, and no other origin', () => {
    const policy = /value: '(camera=[^']+)'/.exec(read('next.config.mjs'))?.[1];
    expect(policy?.split(', ')).toContain('geolocation=(self)');
    expect(policy?.split(', ').filter((rule) => !rule.endsWith('=()'))).toEqual(['geolocation=(self)']);
  });
});
