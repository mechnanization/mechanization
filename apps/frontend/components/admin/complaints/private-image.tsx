'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { heldLink, type HeldLink } from '@/lib/complaints';
import { thumbnailSrc } from '@/lib/news-media';
import { cn } from '@/lib/utils';

/**
 * A picture behind one of Day3ati's private links, which expire and are written
 * anew on every read. The link on screen is kept while it is young (`heldLink`),
 * so a page that reads again does not load every picture again; one that stops
 * loading takes the newest, and if that fails too the page is told, to read the
 * report again. Never stored: only on screen.
 *
 * Drawn only from the media host the page's policy lets images in from
 * (`thumbnailSrc`); anything else, and a missing link, shows `fallback`.
 */
export function PrivateImage({
  src,
  alt,
  fallback,
  className,
  onExpired,
}: {
  src: string | null;
  alt: string;
  fallback: ReactNode;
  className?: string;
  /** The newest link failed too: read the report again for a fresh one. */
  onExpired?: () => void;
}) {
  const latest = thumbnailSrc(src);
  const [held, setHeld] = useState<HeldLink | null>(() => heldLink(null, latest));
  /** The link that failed to load, so it is not asked for twice. */
  const [failed, setFailed] = useState<string | null>(null);

  useEffect(() => {
    setHeld((current) => heldLink(current, latest));
  }, [latest]);

  const url = held?.url ?? null;
  if (!url || url === failed) return <>{fallback}</>;

  return (
    // A private, short-lived link from another origin: Next's image optimiser would fetch and cache it.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={url}
      alt={alt}
      loading="lazy"
      className={cn('object-cover', className)}
      onError={() => {
        if (latest && latest !== url) {
          setHeld({ url: latest, takenAt: Date.now() });
          return;
        }
        setFailed(url);
        onExpired?.();
      }}
    />
  );
}
