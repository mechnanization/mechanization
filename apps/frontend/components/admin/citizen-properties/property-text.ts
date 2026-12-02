/** The words a property card and its unit rows share (PAGE-08). */
import type { useTranslations } from 'next-intl';
import { getLabels, OWNER_BILLED_WHILE_ABSENT } from '@mechanization/shared-schemas';

export type Labels = ReturnType<typeof getLabels>;

/** The page's translator, handed to the plain functions below. */
export type CitizenPropertiesT = ReturnType<typeof useTranslations<'citizenProperties'>>;

/** A label from one of the enum maps, or the raw value where the map has none. */
export function labelOf(map: Record<string, string>, key: string | null | undefined): string | null {
  if (!key) return null;
  return map[key] ?? key;
}

/** m² in either locale — «م²» on an English page is a language leak (TXT-2). */
export function areaUnit(t: CitizenPropertiesT): string {
  return t('text.squareMetres');
}

/**
 * Why a home nobody lives in is still charged to its owner — the sentence the
 * citizen file used to carry on every seasonal flat. A building is presumed
 * occupied until a تصريح بالشغور is filed (هيئة التشريع والاستشارات 725/2003)
 * and the fee is owed on actual occupancy (Law 60/1988, Art. 11).
 */
export function ownerBilledHint(status: string | null | undefined, t: CitizenPropertiesT): string | null {
  if (!(OWNER_BILLED_WHILE_ABSENT as readonly string[]).includes(status ?? '')) return null;
  return t('text.ownerBilledWhileAbsent');
}

/** A card's floor as it is spoken: «0» is the ground floor. */
export function floorText(floor: string, t: CitizenPropertiesT): string {
  if (floor.trim() === '0') return t('text.ground');
  return floor;
}
