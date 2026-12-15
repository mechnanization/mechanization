'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { FileText } from 'lucide-react';
import {
  getLabels,
  REQUEST_ATTACHMENT_TYPE,
  REQUEST_ATTACHMENTS_MAX,
  REQUEST_STATUSES_TAKING_ATTACHMENTS,
  type RequestAttachmentType,
} from '@mechanization/shared-schemas';
import { Alert } from '@/components/ui/alert';
import { FileInput } from '@/components/ui/file-input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ApiRequestError, logApiError } from '@/lib/api-client';
import { formatDate } from '@/lib/dates';
import { compressPaper } from '@/lib/image-compression';
import { attachmentProblem, REQUEST_ATTACHMENT_ACCEPT, REQUEST_ATTACHMENT_MAX_MB } from '@/lib/request-attachments';
import { questionName } from '@/lib/request-form-display';
import { uploadMyRequestAttachment, type MyCitizenRequestView } from '@/lib/requests-api';

/**
 * The papers on the request, by type and date — never their content (D6) —
 * and, while the request is still being prepared or read, a way to add one:
 * the identity copy first when it is missing.
 */
export function MyRequestPapers({
  request,
  tenant,
  token,
  locale,
  onAdded,
  onSignedOut,
}: {
  request: MyCitizenRequestView;
  tenant: string;
  token: string;
  locale: string;
  onAdded: () => void;
  onSignedOut: (caught: unknown) => boolean;
}): React.JSX.Element {
  const t = useTranslations('citizenRequests.detail');
  const labels = getLabels(locale);
  // A target is `q:<key>` for a question of the form still holding no paper, `t:<TYPE>` for a kind of paper.
  const firstTarget = (): string =>
    request.needsIdentityCopy ? 't:IDENTITY' : request.missingPapers[0] ? `q:${request.missingPapers[0].fieldKey}` : 't:OTHER';
  const [target, setTarget] = useState<string>(firstTarget);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const open = (REQUEST_STATUSES_TAKING_ATTACHMENTS as readonly string[]).includes(request.status);
  const room = request.attachments.length < REQUEST_ATTACHMENTS_MAX;

  // The identity copy is what the fee waits for: once it is missing, it is the paper offered.
  useEffect(() => {
    if (request.needsIdentityCopy) setTarget('t:IDENTITY');
    else if (request.missingPapers[0]) setTarget(`q:${request.missingPapers[0].fieldKey}`);
  }, [request.needsIdentityCopy, request.missingPapers]);

  const add = async (files: File[]) => {
    const picked = files[0];
    if (!picked) return;
    setError(null);
    setUploading(true);
    try {
      const file = await compressPaper(picked);
      const problem = attachmentProblem(file);
      if (problem) {
        setError(t(`fileProblem.${problem}`, { name: picked.name, max: REQUEST_ATTACHMENT_MAX_MB }));
        return;
      }
      await uploadMyRequestAttachment(
        tenant,
        token,
        target.startsWith('q:')
          ? { id: request.id, fieldKey: target.slice(2), file, fileName: file.name }
          : { id: request.id, type: target.slice(2) as RequestAttachmentType, file, fileName: file.name },
      );
      onAdded();
    } catch (caught) {
      logApiError(caught);
      if (onSignedOut(caught)) return;
      setError(
        caught instanceof ApiRequestError && caught.status === 413
          ? t('fileProblem.TOO_LARGE', { name: picked.name, max: REQUEST_ATTACHMENT_MAX_MB })
          : caught instanceof Error && caught.message
            ? caught.message
            : t('uploadFailed'),
      );
    } finally {
      setUploading(false);
    }
  };

  return (
    <section className="space-y-3" aria-labelledby="my-request-papers">
      <h2 id="my-request-papers" className="text-lg font-semibold">
        {t('papers', { count: request.attachments.length })}
      </h2>
      {request.attachments.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('noPapers')}</p>
      ) : (
        <ul className="divide-y rounded-lg border">
          {request.attachments.map((paper) => (
            <li key={paper.id} className="flex items-center gap-3 px-3 py-2.5">
              <FileText className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              <span className="min-w-0 flex-1 text-sm font-medium">
                {paper.fieldLabelAr ? (locale === 'en' && paper.fieldLabelEn ? paper.fieldLabelEn : paper.fieldLabelAr) : labels.requestAttachmentType[paper.type]}
              </span>
              <span className="text-xs text-muted-foreground">{formatDate(paper.createdAt)}</span>
            </li>
          ))}
        </ul>
      )}
      {open && room ? (
        <div className="space-y-2 rounded-lg border border-dashed p-3">
          <Select value={target} onValueChange={setTarget}>
            <SelectTrigger aria-label={t('paperType')}>
              <SelectValue>
                {target.startsWith('q:')
                  ? questionName(request.missingPapers.find((paper) => `q:${paper.fieldKey}` === target), locale)
                  : labels.requestAttachmentType[target.slice(2) as RequestAttachmentType]}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {request.missingPapers.map((paper) => (
                <SelectItem key={`q:${paper.fieldKey}`} value={`q:${paper.fieldKey}`}>
                  {questionName(paper, locale)}
                </SelectItem>
              ))}
              {REQUEST_ATTACHMENT_TYPE.map((value) => (
                <SelectItem key={value} value={`t:${value}`}>
                  {labels.requestAttachmentType[value]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <FileInput
            id={`my-request-paper-${request.id}`}
            accept={REQUEST_ATTACHMENT_ACCEPT}
            disabled={uploading}
            onSelect={(files) => void add(files)}
            label={uploading ? t('uploading') : t('addPaper')}
            hint={t('fileHint', { max: REQUEST_ATTACHMENT_MAX_MB })}
          />
        </div>
      ) : null}
      {error ? (
        <Alert variant="destructive" live="alert">
          {error}
        </Alert>
      ) : null}
    </section>
  );
}
