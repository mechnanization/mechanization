'use client';

import { useEffect, type ReactNode, type RefObject } from 'react';
import { useTranslations } from 'next-intl';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

/**
 * The entrance pin on a phone: the map takes the whole screen (FX-14).
 *
 * The inline map keeps Mapbox's cooperative gestures so the page can scroll past
 * it, which is exactly what makes it a poor place to aim a pin with one hand.
 * Here the map is the screen, one finger pans, a tap drops the pin, and the bar
 * that closes it sits where the thumb already is, clear of the home indicator.
 *
 * A Dialog rather than a new overlay (PRIM-17): Escape, the focus trap and the
 * scroll lock come with it. Two things it does not give: focus goes back to the
 * button that opened it (named here, since the button is not a Dialog trigger),
 * and the back gesture closes it instead of leaving the page.
 */
export function PinOverlay({
  open,
  onOpenChange,
  returnFocusRef,
  pinned,
  pinError,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The button that opened the overlay; focus returns to it on close. */
  returnFocusRef: RefObject<HTMLButtonElement | null>;
  pinned: boolean;
  pinError: string | null;
  /** The picker. Mounted only while the overlay is open, so its map exists only then. */
  children: ReactNode;
}): React.JSX.Element {
  const t = useTranslations('buildingEditor.map');

  /*
    The back gesture closes the overlay.

    One history entry is pushed while it is open, and a pop of that entry is a
    close. Pushed on the next tick rather than in the effect body so that React's
    development double-run (mount, clean up, mount) pushes once instead of
    pushing, going back and racing the second push. Closed by the bar or
    Escape, the entry is still ours and is popped here, so the Back button never
    has a dead step to land on.
  */
  useEffect(() => {
    if (!open) return;
    let pushed = false;
    let popped = false;
    const timer = setTimeout(() => {
      window.history.pushState({ pinOverlay: true }, '');
      pushed = true;
    }, 0);
    const onPop = () => {
      popped = true;
      onOpenChange(false);
    };
    window.addEventListener('popstate', onPop);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('popstate', onPop);
      if (pushed && !popped && (window.history.state as { pinOverlay?: boolean } | null)?.pinOverlay) {
        window.history.back();
      }
    };
  }, [open, onOpenChange]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        fullScreen
        closeLabel={t('closeMap')}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          returnFocusRef.current?.focus();
        }}
      >
        <DialogHeader className="shrink-0 border-b px-4 py-3 pe-14 sm:pe-14">
          <DialogTitle className="text-base">{t('title')}</DialogTitle>
          <DialogDescription>{t('overlayHint')}</DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1">{children}</div>

        {pinError ? (
          <Alert variant="destructive" live="alert" className="mx-3 mt-2 shrink-0">
            {pinError}
          </Alert>
        ) : null}

        <div className="shrink-0 border-t bg-card p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <Button type="button" className="h-12 w-full" onClick={() => onOpenChange(false)}>
            {pinned ? t('doneWithPin') : t('done')}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
