'use client';

import { Loader2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';

/**
 * The one loading screen of the fullscreen map, in the page's language.
 *
 * The map is reached through three waits in a row: the session being read, the
 * map's code (Mapbox) arriving, and the map drawing its first view. Each had a
 * screen of its own — nothing, then «Loading map…» in English on every page,
 * then «جارٍ تحضير الخريطة…» in Arabic on every page — so an officer watched two
 * different spinners in two languages before a map. All three draw this one,
 * identically placed, so the hand-over from one wait to the next cannot be seen.
 *
 * `hidden` fades it out over the drawn map (the last wait) rather than removing
 * it, so the first frame is never a flash of an empty basemap.
 */
export function MapLoadingCover({ hidden = false }: { hidden?: boolean }): React.JSX.Element {
  const t = useTranslations('mapScreen');

  return (
    <div
      role={hidden ? undefined : 'status'}
      aria-hidden={hidden || undefined}
      className={cn(
        'absolute inset-0 z-30 flex flex-col items-center justify-center gap-3 bg-background',
        'transition-opacity duration-500 motion-reduce:transition-none',
        hidden ? 'pointer-events-none opacity-0' : 'opacity-100',
      )}
    >
      <Loader2 className="size-7 animate-spin text-muted-foreground motion-reduce:animate-none" aria-hidden />
      <p className="text-sm text-muted-foreground">{t('loading')}</p>
    </div>
  );
}
