'use client';

import { useEffect, useState } from 'react';
import { Loader2, Locate, LocateFixed, LocateOff } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { LOCATION_DOT_CSS } from './location-dot';
import type { LiveLocationControl } from './use-live-location';

/** That the note was read. It says nothing about where anybody was. */
const NOTE_READ_KEY = 'map:location-note-read';

function noteRead(): boolean {
  try {
    return window.localStorage.getItem(NOTE_READ_KEY) === '1';
  } catch {
    return false;
  }
}

/**
 * The «موقعي» button, in the corner a thumb reaches, with what it has to say beside it.
 *
 * What it says is in order of use: a problem first, then — the first time only — who can see the dot. That
 * note is a promise the code keeps (`lib/live-location.ts`); change one only with the other.
 *
 * `right-*` and not `end-*`: the map's corners are physical, as its other panels are (the basemap switcher,
 * the scale, the sector legend), in both languages. The row is reversed in RTL for the same reason, so the
 * words are always to the button's left, inside the map and never wider than it.
 */
export function LocateButton({
  status,
  following,
  toggle,
  className,
}: Pick<LiveLocationControl, 'status' | 'following' | 'toggle'> & { className?: string }): React.JSX.Element {
  const t = useTranslations('mapScreen.location');
  const [showNote, setShowNote] = useState(false);

  const on = status !== 'off' && status !== 'denied' && status !== 'unsupported';
  useEffect(() => {
    if (on) setShowNote(!noteRead());
  }, [on]);

  const dismiss = () => {
    setShowNote(false);
    try {
      window.localStorage.setItem(NOTE_READ_KEY, '1');
    } catch {
      // It is shown again next time, which is no harm.
    }
  };

  const problem = status === 'stale' || status === 'noSignal' || status === 'denied' || status === 'unsupported' ? t(status) : null;
  const note = on && showNote ? t('privacy') : null;
  const label = status === 'locating' ? t('locating') : !on ? t('start') : following || status === 'noSignal' ? t('stop') : t('recentre');
  const Icon = status === 'locating' ? Loader2 : status === 'denied' || status === 'unsupported' ? LocateOff : on && following ? LocateFixed : Locate;

  return (
    <div
      className={cn(
        'pointer-events-none absolute inset-x-2 z-20 flex items-end justify-end gap-2 rtl:flex-row-reverse',
        className,
      )}
    >
      <style>{LOCATION_DOT_CSS}</style>
      {/* Always in the page: a live region added together with its words is not announced (A11Y-5). */}
      <div
        role="status"
        className={cn(
          'pointer-events-auto min-w-0 max-w-[17rem] space-y-2 rounded-xl border border-border/80 bg-card/95 p-3 text-sm leading-relaxed text-foreground shadow-lg backdrop-blur-md',
          !problem && !note && 'sr-only',
        )}
      >
        {problem ? <p>{problem}</p> : null}
        {note ? (
          <>
            <p>{note}</p>
            <Button variant="outline" size="sm" onClick={dismiss}>
              {t('dismiss')}
            </Button>
          </>
        ) : null}
        {status === 'locating' && !note ? <p>{t('locating')}</p> : null}
      </div>
      <Button
        variant="outline"
        size="icon"
        aria-label={label}
        aria-pressed={on}
        title={label}
        onClick={toggle}
        className={cn(
          'pointer-events-auto shrink-0 rounded-full border-border/80 bg-card/95 shadow-lg backdrop-blur-md hover:bg-card',
          on && following ? 'text-primary hover:text-primary' : 'text-foreground hover:text-foreground',
        )}
      >
        <Icon className={cn('size-5', status === 'locating' && 'animate-spin motion-reduce:animate-none')} aria-hidden />
      </Button>
    </div>
  );
}
