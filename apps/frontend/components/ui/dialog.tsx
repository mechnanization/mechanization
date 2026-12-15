'use client';

import * as React from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';

const Dialog = DialogPrimitive.Root;
const DialogTrigger = DialogPrimitive.Trigger;
const DialogPortal = DialogPrimitive.Portal;
const DialogClose = DialogPrimitive.Close;

const DialogOverlay = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Overlay>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Overlay>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Overlay
    ref={ref}
    className={cn(
      'fixed inset-0 z-50 bg-black/80 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0',
      className,
    )}
    {...props}
  />
));
DialogOverlay.displayName = DialogPrimitive.Overlay.displayName;

interface DialogContentProps
  extends React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content> {
  /** Accessible label for the built-in close button; Arabic by default, like the kit's other labels (KIT-6) — pass the page's own. */
  closeLabel?: string;
  /**
   * Fills the screen, edge to edge: the pin map on a phone (FX-14).
   *
   * A form-sized panel is the wrong shape for something that is used with a
   * thumb and wants every pixel it can get. The content becomes a flex column
   * with no padding of its own, so the caller lays out a header, a body that
   * takes the rest, and a bar in the thumb zone. `dvh`, not `vh`, for the
   * collapsing address bar.
   */
  fullScreen?: boolean;
}

/**
 * Notes what had the focus as the content mounts, before anything inside takes it (an `autoFocus` field included).
 * Radix returns focus to a `DialogTrigger`; a dialog opened by state has none, and the keyboard lost its place.
 */
function RememberOpener({ into }: { into: React.MutableRefObject<HTMLElement | null> }): null {
  React.useState(() => {
    into.current = typeof document === 'undefined' ? null : (document.activeElement as HTMLElement | null);
  });
  return null;
}

const DialogContent = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Content>,
  DialogContentProps
>(({ className, children, closeLabel = 'إغلاق', fullScreen = false, onCloseAutoFocus, ...props }, ref) => {
  const opener = React.useRef<HTMLElement | null>(null);
  return (
    <DialogPortal>
      <DialogOverlay />
      <DialogPrimitive.Content
        ref={ref}
        className={cn(
          'fixed left-1/2 top-1/2 z-50 grid -translate-x-1/2 -translate-y-1/2 gap-4 border bg-card shadow-lg duration-200 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95',
          /*
           * Fits the phone it opens on.
           *
           * This was `w-full max-w-lg p-6` with no height bound, which on a
           * 360px screen meant a panel wider than the viewport — the 24px
           * padding pushed its content edge past the screen — and, for anything
           * taller than the screen (the citizen form, the fee issuance steps), a
           * bottom half including the Save button that simply could not be
           * reached: the overlay stops the page behind it from scrolling and the
           * panel itself had no scroll of its own.
           *
           * `dvh` rather than `vh` so the bound survives a mobile browser's
           * collapsing address bar; with `vh` the footer sits under the chrome
           * until the first scroll.
           */
          'max-h-[calc(100dvh-2rem)] w-[calc(100vw-1.5rem)] max-w-lg overflow-y-auto rounded-xl p-4 sm:w-full sm:p-6',
          fullScreen &&
            'left-0 top-0 flex h-dvh max-h-none w-screen max-w-none translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden rounded-none border-0 p-0 sm:w-screen sm:p-0',
          className,
        )}
        {...props}
        onCloseAutoFocus={(event) => {
          onCloseAutoFocus?.(event);
          const from = opener.current;
          if (event.defaultPrevented || !from?.isConnected || from === document.body) return;
          event.preventDefault();
          from.focus();
        }}
      >
        <RememberOpener into={opener} />
        {children}
        <DialogPrimitive.Close
          /*
           * The X draws at 16px, which is the right visual weight in a corner
           * and half the tap target a thumb needs. Rather than grow the icon,
           * `::before` extends the hit area 16px past every edge on a coarse
           * pointer — 48px of button around an unchanged 16px glyph, with no
           * layout shift and nothing overlapping the title beside it. Same
           * technique as `Checkbox`, for the same reason.
           */
          className="absolute end-4 top-4 rounded-sm opacity-70 ring-offset-background transition-opacity hover:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none coarse:before:absolute coarse:before:-inset-4 coarse:before:content-['']"
          aria-label={closeLabel}
        >
          <X className="h-4 w-4" />
        </DialogPrimitive.Close>
      </DialogPrimitive.Content>
    </DialogPortal>
  );
});
DialogContent.displayName = DialogPrimitive.Content.displayName;

const DialogHeader = ({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>): React.JSX.Element => (
  <div
    /*
     * `pe-*` keeps a title clear of the close button (UX-24). The X sits
     * `end-4` and draws 16px wide, so it covers the band 16–32px from the
     * panel's edge; the panel's own padding is 16px on a phone and 24px from
     * `sm`, which leaves a full-width title running under it on a phone and 8px
     * short of it above. The extra end padding takes the header's text to 8px
     * past the X in both cases, logically, so it follows the page's direction.
     */
    className={cn('flex flex-col space-y-1.5 text-start pe-6 sm:pe-4', className)}
    {...props}
  />
);
DialogHeader.displayName = 'DialogHeader';

const DialogFooter = ({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>): React.JSX.Element => (
  <div
    className={cn(
      'flex flex-col-reverse sm:flex-row sm:justify-end sm:gap-2',
      className,
    )}
    {...props}
  />
);
DialogFooter.displayName = 'DialogFooter';

const DialogTitle = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Title>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Title>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Title
    ref={ref}
    className={cn('text-lg font-semibold leading-snug tracking-tight', className)}
    {...props}
  />
));
DialogTitle.displayName = DialogPrimitive.Title.displayName;

const DialogDescription = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Description>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Description>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Description
    ref={ref}
    className={cn('text-sm text-muted-foreground', className)}
    {...props}
  />
));
DialogDescription.displayName = DialogPrimitive.Description.displayName;

export {
  Dialog,
  DialogTrigger,
  DialogPortal,
  DialogClose,
  DialogOverlay,
  DialogContent,
  DialogHeader,
  DialogFooter,
  DialogTitle,
  DialogDescription,
};
