import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import { getLabels } from '@mechanization/shared-schemas';
import { BuildingCensusSummary, type BuildingCensusFacts } from '@/components/admin/building-census-summary';
import ar from '../messages/ar.json';
import en from '../messages/en.json';

/*
  PAGE-09 (cleanup sprint, 2026-12-01), part 3: the net under `BuildingCensusSummary` (the matrix's and «فحص الملف»'s
  building summary), written before its words moved to messages. It renders the summary on the server in both
  languages for three buildings that reach every branch — in use with every row filled and parts listed; under
  construction, partitioned with no parts yet, not placed; partitioned «no», one basement — and pins each row's exact
  words, the order they come in, and the cases that say nothing.
*/
const FULL: BuildingCensusFacts = {
  structureType: 'RESIDENTIAL_BUILDING',
  lifecycleStatus: 'IN_USE',
  floorsCount: 4,
  basementsCount: 2,
  unitsTotal: 8,
  unitsSurveyed: 8,
  postedNumber: '17',
  parcelNumber: '411',
  sharedParcelNumbers: ['412', '413'],
  isPartitioned: true,
  partitionNumbers: ['1', '2'],
  zoneCode: 'SEC-E',
  zoneName: 'East',
  located: true,
};
const BUILDING: BuildingCensusFacts = {
  ...FULL,
  lifecycleStatus: 'UNDER_CONSTRUCTION',
  basementsCount: 0,
  unitsSurveyed: 3,
  postedNumber: null,
  sharedParcelNumbers: [],
  partitionNumbers: [],
  zoneCode: null,
  located: false,
};
const PLAIN: BuildingCensusFacts = { ...FULL, basementsCount: 1, isPartitioned: false, partitionNumbers: null, zoneName: null };

function rows(locale: 'ar' | 'en', building: BuildingCensusFacts, extra: { code?: string; damageLevel?: string; omitParcel?: boolean } = {}): string[] {
  const html = renderToStaticMarkup(
    createElement(NextIntlClientProvider, {
      locale,
      timeZone: 'Asia/Beirut',
      messages: (locale === 'en' ? en : ar) as never,
      children: createElement(BuildingCensusSummary, { building, locale, ...extra }),
    }),
  );
  // Each row as «label: value», in order: a `SummaryRow` is a <dt> then a <dd>.
  return [...html.matchAll(/<dt[^>]*>([\s\S]*?)<\/dt>\s*<dd[^>]*>([\s\S]*?)<\/dd>/g)].map(
    (match) => `${match[1].replace(/<[^>]+>/g, '').trim()}: ${match[2].replace(/<[^>]+>/g, '').trim()}`,
  );
}

describe('BuildingCensusSummary (the net)', () => {
  it('every row of a full building, in Arabic', () => {
    const labels = getLabels('ar');
    expect(rows('ar', FULL, { code: 'A1-411-H', damageLevel: 'RESTRICTED_USE' })).toEqual([
      'رمز المبنى: A1-411-H',
      `نوع المنشأة: ${labels.structureType.RESIDENTIAL_BUILDING}`,
      'الطوابق: 4 طابق · B1–B2',
      'الوحدات: 8 من 8 وحدة ممسوحة',
      `مستوى الضرر: ${labels.damageLevel.RESTRICTED_USE}`,
      'الرقم المكتوب: 17',
      'رقم العقار: 411',
      'عقارات مشتركة: 412، 413',
      'الفرز: مفروزة — الأقسام 1، 2',
      'القطاع: SEC-E · East',
      'الموقع: محدَّد الموقع',
    ]);
  });

  it('every row of a full building, in English', () => {
    const labels = getLabels('en');
    expect(rows('en', FULL, { code: 'A1-411-H', damageLevel: 'RESTRICTED_USE' })).toEqual([
      'Building code: A1-411-H',
      `Structure Type: ${labels.structureType.RESIDENTIAL_BUILDING}`,
      'Floors: 4 floors · B1–B2',
      'Units: 8 of 8 units surveyed',
      `Damage level: ${labels.damageLevel.RESTRICTED_USE}`,
      'Posted number: 17',
      'Parcel Number: 411',
      'Shared parcels: 412, 413',
      'Partition: Partitioned — parts 1, 2',
      'Sector: SEC-E · East',
      'Location: Located',
    ]);
  });

  it.each([
    ['ar', ['الحالة الإنشائية', 'الطوابق: 4 طابق', 'الوحدات: 8 وحدة مسجَّلة — غير محتسبة ضمن أعمال المسح', 'رقم العقار: 411', 'الفرز: مفروزة', 'القطاع: East', 'الموقع: غير محدَّد على الخريطة']],
    ['en', ['Construction Status', 'Floors: 4 floors', 'Units: 8 units recorded — not counted as survey work', 'Parcel Number: 411', 'Partition: Partitioned', 'Sector: East', 'Location: Not on the map']],
  ] as const)('a building nobody can be inside yet, partitioned with no parts, not placed (%s)', (locale, expected) => {
    const lines = rows(locale, BUILDING);
    const labels = getLabels(locale);
    expect(lines).toEqual([
      `${(locale === 'en' ? 'Structure Type' : 'نوع المنشأة')}: ${labels.structureType.RESIDENTIAL_BUILDING}`,
      `${expected[0]}: ${labels.buildingLifecycle.UNDER_CONSTRUCTION}`,
      ...expected.slice(1),
    ]);
  });

  it.each([
    ['ar', ['الطوابق: 4 طابق · B1', 'الفرز: غير مفروزة']],
    ['en', ['Floors: 4 floors · B1', 'Partition: Not partitioned']],
  ] as const)('one basement, «not partitioned», no sector, and the parcel left out on request (%s)', (locale, expected) => {
    const lines = rows(locale, PLAIN, { omitParcel: true });
    for (const line of expected) expect(lines).toContain(line);
    expect(lines.some((line) => line.startsWith(locale === 'en' ? 'Parcel Number' : 'رقم العقار'))).toBe(false);
    expect(lines.some((line) => line.startsWith(locale === 'en' ? 'Sector' : 'القطاع'))).toBe(false);
  });
});
