import { useLocale, useTranslations } from 'next-intl';
import { FORMAT_LOCALE } from '@/lib/api-errors';
import { Badge } from '@/components/ui/badge';

/**
 * «على بُعد ٤ م» beside a structure already on the parcel.
 *
 * Two honest states: measured, and so close (the list holds no other), or not
 * measurable — which says what would make it measurable, because the one fix
 * available to the officer is dropping their own pin.
 */
export function DistanceBadge({
  metres,
  hasPin,
}: {
  metres: number | null;
  hasPin: boolean;
}) {
  const t = useTranslations('buildingEditor.distance');
  const locale = useLocale();
  if (metres == null) {
    return (
      <Badge variant="soft-muted" className="text-xs">
        {hasPin ? t('unknown') : t('dropPin')}
      </Badge>
    );
  }
  // Latin digits in Arabic too (TYP-4): plain 'ar' printed «٤» beside the Latin figures around it.
  const formatted = metres.toLocaleString(FORMAT_LOCALE[locale === 'en' ? 'en' : 'ar']);
  return (
    <Badge variant="soft-destructive" className="text-xs font-semibold">
      {t('awayNear', { metres: formatted })}
    </Badge>
  );
}
