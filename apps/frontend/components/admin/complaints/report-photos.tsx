'use client';

import { useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { ImageIcon, ImageOff, Loader2 } from 'lucide-react';
import {
  COMPLAINT_PHOTOS_MAX,
  COMPLAINT_PHOTO_ACCEPT,
  complaintPhotoProblem,
  type ComplaintPhotoView,
  type ComplaintReportDetail,
} from '@mechanization/shared-schemas';
import { uploadComplaintPhoto } from '@/lib/api-client';
import {
  complaintFieldErrors,
  mayAddResolutionPhoto,
  useApplyReport,
  useComplaintFieldWording,
  useComplaintWrite,
} from '@/lib/complaints';
import { openableUrl } from '@/lib/news-media';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { FileInput } from '@/components/ui/file-input';
import { useToast } from '@/components/ui/toast';
import { cn } from '@/lib/utils';
import { PrivateImage } from './private-image';

const STATUS_VARIANT = { processing: 'soft-info', ready: 'soft-success', failed: 'soft-destructive' } as const;

/**
 * One photo of a report: its thumbnail (the full picture opens in a new tab),
 * «قيد التجهيز» while Day3ati prepares it, and why when it could not.
 */
function Photo({
  photo,
  alt,
  className,
  onExpired,
}: {
  photo: ComplaintPhotoView;
  alt: string;
  className?: string;
  onExpired: () => void;
}) {
  const t = useTranslations('complaints.report.photos');
  const full = openableUrl(photo.url);
  const frame = (children: ReactNode) => (
    <span className={cn('flex items-center justify-center overflow-hidden rounded-lg border bg-muted', className)}>
      {children}
    </span>
  );

  if (photo.status !== 'ready') {
    const failed = photo.status === 'failed';
    return (
      <div className="space-y-1.5">
        {frame(
          failed ? (
            <ImageOff className="size-6 text-muted-foreground" aria-hidden />
          ) : (
            <Loader2 className="size-6 animate-spin text-muted-foreground" aria-hidden />
          ),
        )}
        <Badge variant={STATUS_VARIANT[photo.status]}>{t(`status.${photo.status}`)}</Badge>
        {failed ? <p className="text-xs text-muted-foreground">{t('failedHint', { code: photo.failureCode ?? '-' })}</p> : null}
      </div>
    );
  }

  const picture = frame(
    <PrivateImage
      src={photo.thumbnailUrl ?? photo.url}
      alt={alt}
      className="size-full"
      onExpired={onExpired}
      fallback={<ImageIcon className="size-6 text-muted-foreground" aria-hidden />}
    />,
  );
  if (!full) return picture;
  return (
    <a
      href={full}
      target="_blank"
      rel="noreferrer"
      aria-label={t('openFull', { name: alt })}
      className="block rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {picture}
    </a>
  );
}

/** The resident's own photo of the problem. */
export function ReportPhoto({ photo, onExpired }: { photo: ComplaintPhotoView; onExpired: () => void }) {
  const t = useTranslations('complaints.report.photos');
  return (
    <div className="max-w-md">
      <Photo photo={photo} alt={t('residentPhoto')} className="aspect-[4/3] w-full" onExpired={onExpired} />
    </div>
  );
}

/**
 * The «after» photos of the fix (D3-407), which the resident sees: up to five,
 * sent one at a time with how far each has got; JPEG, PNG, WebP or HEIC up to
 * 10 MB. The browser refuses what it can tell is wrong; the server reads the
 * bytes and Day3ati has the last word. A photo is prepared in the background (the
 * report is read again every few seconds); one that failed is sent again.
 */
export function ResolutionPhotos({
  tenant,
  token,
  locale,
  report,
  canAdd,
  onExpired,
}: {
  tenant: string;
  token: string;
  locale: string;
  report: ComplaintReportDetail;
  /** False for a report merged into another: it takes no more. */
  canAdd: boolean;
  onExpired: () => void;
}) {
  const t = useTranslations('complaints.report.photos');
  const toast = useToast();
  const apply = useApplyReport(tenant);
  const wording = useComplaintFieldWording();
  const write = useComplaintWrite(t('uploadFailed'));
  const [progress, setProgress] = useState<number | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const room = mayAddResolutionPhoto(report);

  const send = async (files: File[]): Promise<void> => {
    const file = files[0];
    if (!file) return;
    const wrong = complaintPhotoProblem(file);
    if (wrong) {
      setProblem(t(`problems.${wrong}`, { name: file.name }));
      return;
    }
    setProblem(null);
    const form = new FormData();
    form.set('photo', file);
    await write.run(
      async () => {
        setProgress(0);
        try {
          const next = await uploadComplaintPhoto(tenant, token, locale, report.id, form, {
            onProgress: (fraction) => setProgress(Math.round(fraction * 100)),
          });
          await apply(next);
          toast.success(t('uploaded'));
        } finally {
          setProgress(null);
        }
      },
      (caught) => {
        const field = complaintFieldErrors(caught, wording).photo;
        if (!field) return false;
        setProblem(field);
        return true;
      },
    );
  };

  return (
    <div className="space-y-3">
      {report.resolutionPhotos.length > 0 ? (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {report.resolutionPhotos.map((photo, index) => (
            <li key={photo.id}>
              <Photo
                photo={photo}
                alt={t('resolutionPhoto', { number: index + 1 })}
                className="aspect-square w-full"
                onExpired={onExpired}
              />
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">{t('none')}</p>
      )}

      {problem || write.failure ? (
        <Alert variant="destructive" live="alert">
          {problem ?? write.failure}
        </Alert>
      ) : null}

      {progress !== null ? (
        <div className="space-y-1">
          <div
            role="progressbar"
            aria-label={t('uploading')}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progress}
            className="h-2 overflow-hidden rounded-full bg-muted"
          >
            <div className="h-full bg-primary transition-[width]" style={{ width: `${progress}%` }} />
          </div>
          <p className="text-xs tabular-nums text-muted-foreground">{t('uploadingPercent', { percent: progress })}</p>
        </div>
      ) : null}

      {canAdd ? (
        room ? (
          <FileInput
            id={`complaint-photo-${report.id}`}
            accept={COMPLAINT_PHOTO_ACCEPT}
            disabled={write.busy}
            label={t('add')}
            hint={t('hint', { max: COMPLAINT_PHOTOS_MAX })}
            onSelect={(files) => void send(files)}
          />
        ) : (
          <p className="text-sm text-muted-foreground">{t('full', { max: COMPLAINT_PHOTOS_MAX })}</p>
        )
      ) : null}
    </div>
  );
}
