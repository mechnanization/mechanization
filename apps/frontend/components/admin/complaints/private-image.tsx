'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { shownLink, type ShownLink } from '@/lib/complaints';
import { thumbnailSrc } from '@/lib/news-media';
import { cn } from '@/lib/utils';

/**
 * A picture behind one of Day3ati's private links, which expire within minutes and
 * are written anew on every read. It loads from the newest link and keeps that one
 * only once loaded (`shownLink`), so a page that reads again does not load every
 * picture again and no old link is ever loaded later. One that fails takes the
 * newest, and if that fails too the page is told, to read the report again. Never
 * stored or cached: held in this component's state only.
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
  const [shown, setShown] = useState<ShownLink | null>(() => shownLink(null, latest));
  /** The link that failed to load, so it is not asked for twice. */
  const [failed, setFailed] = useState<string | null>(null);

  useEffect(() => {
    setShown((current) => shownLink(current, latest));
  }, [latest]);

  const url = shown?.url ?? null;
  if (!url || url === failed) return <>{fallback}</>;

  return (
    // A private, short-lived link from another origin: Next's image optimiser would fetch and cache it.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={url}
      alt={alt}
      loading="lazy"
      className={cn('object-cover', className)}
      onLoad={() => setShown((current) => (current?.url === url ? { url, loaded: true } : current))}
      onError={() => {
        if (latest && latest !== url) {
          setShown({ url: latest, loaded: false });
          return;
        }
        setFailed(url);
        onExpired?.();
      }}
    />
  );
}
