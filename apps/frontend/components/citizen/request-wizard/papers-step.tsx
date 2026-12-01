'use client';

import type { useTranslations } from 'next-intl';
import { FileText, X } from 'lucide-react';
import {
  getLabels,
  REQUEST_ATTACHMENT_TYPE,
  REQUEST_ATTACHMENTS_MAX,
  type RequestAttachmentType,
} from '@mechanization/shared-schemas';
import { REQUEST_ATTACHMENT_ACCEPT, REQUEST_ATTACHMENT_MAX_MB } from '@/lib/request-attachments';
import { cn } from '@/lib/utils';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { FileInput } from '@/components/ui/file-input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

/** A paper picked in the wizard, sent once the request exists. */
export interface Paper {
  key: string;
  file: File;
  type: RequestAttachmentType;
}

/** A file's size in whole kilobytes, at least one. */
function kilobytes(file: File): number {
  return Math.max(1, Math.round(file.size / 1024));
}

/** A picked paper: its name and size, and the control that takes it out again. */
function PaperRow({
  paper,
  removeLabel,
  sizeLabel,
  onRemove,
  bare = false,
}: {
  paper: Paper;
  removeLabel: string;
  sizeLabel: string;
  onRemove: (key: string) => void;
  /** Inside a bordered row already. */
  bare?: boolean;
}): React.JSX.Element {
  return (
    <div className={cn('flex items-center gap-3', !bare && 'rounded-lg border p-3')}>
      <FileText className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      <span className="min-w-0 flex-1">
        <bdi className="block truncate text-sm font-medium">{paper.file.name}</bdi>
        <span className="block text-xs text-muted-foreground">{sizeLabel}</span>
      </span>
      <Button type="button" variant="ghost" size="icon" aria-label={removeLabel} onClick={() => onRemove(paper.key)}>
        <X className="size-4" aria-hidden />
      </Button>
    </div>
  );
}

/** «الورقة» — the wizard's third step: the identity copy (required) and any other papers. */
export function PapersStep({
  t,
  locale,
  identity,
  papers,
  preparing,
  paperError,
  onAddPapers,
  onRemovePaper,
  onChangePaperType,
}: {
  t: ReturnType<typeof useTranslations<'citizenRequests.wizard'>>;
  locale: string;
  identity: Paper | undefined;
  papers: Paper[];
  preparing: boolean;
  paperError: string | null;
  onAddPapers: (files: File[], type?: RequestAttachmentType) => void;
  onRemovePaper: (key: string) => void;
  onChangePaperType: (key: string, type: RequestAttachmentType) => void;
}): React.JSX.Element {
  const labels = getLabels(locale);
  const others = papers.filter((paper) => paper.type !== 'IDENTITY');
  return (
    <div className="space-y-5">
      <section className="space-y-2" aria-labelledby="identity-heading">
        <h3 id="identity-heading" className="text-sm font-medium">
          {t('identityTitle')} <span className="text-destructive">*</span>
        </h3>
        <p className="text-sm text-muted-foreground">{t('identityHint')}</p>
        {identity ? (
          <PaperRow
            paper={identity}
            removeLabel={t('remove', { name: identity.file.name })}
            sizeLabel={t('size', { kb: kilobytes(identity.file) })}
            onRemove={onRemovePaper}
          />
        ) : (
          <FileInput
            id="request-identity"
            accept={REQUEST_ATTACHMENT_ACCEPT}
            disabled={preparing}
            onSelect={(files) => onAddPapers(files.slice(0, 1), 'IDENTITY')}
            label={preparing ? t('preparing') : t('pickIdentity')}
            hint={t('fileHint', { max: REQUEST_ATTACHMENT_MAX_MB })}
          />
        )}
      </section>

      <section className="space-y-2" aria-labelledby="other-heading">
        <h3 id="other-heading" className="text-sm font-medium">
          {t('otherTitle')} <span className="text-xs font-normal text-muted-foreground">{t('optional')}</span>
        </h3>
        <p className="text-sm text-muted-foreground">{t('otherHint')}</p>
        {others.length > 0 ? (
          <ul className="space-y-2">
            {others.map((paper) => (
              <li key={paper.key} className="space-y-2 rounded-lg border p-3">
                <PaperRow
                  paper={paper}
                  removeLabel={t('remove', { name: paper.file.name })}
                  sizeLabel={t('size', { kb: kilobytes(paper.file) })}
                  onRemove={onRemovePaper}
                  bare
                />
                <Select
                  value={paper.type}
                  onValueChange={(value) => onChangePaperType(paper.key, value as RequestAttachmentType)}
                >
                  <SelectTrigger aria-label={t('paperType', { name: paper.file.name })}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {REQUEST_ATTACHMENT_TYPE.filter((value) => value !== 'IDENTITY').map((value) => (
                      <SelectItem key={value} value={value}>
                        {labels.requestAttachmentType[value]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </li>
            ))}
          </ul>
        ) : null}
        {papers.length < REQUEST_ATTACHMENTS_MAX ? (
          <FileInput
            id="request-other"
            accept={REQUEST_ATTACHMENT_ACCEPT}
            multiple
            disabled={preparing}
            onSelect={(files) => onAddPapers(files)}
            label={preparing ? t('preparing') : t('pickOther')}
            hint={t('fileHint', { max: REQUEST_ATTACHMENT_MAX_MB })}
          />
        ) : null}
      </section>

      {paperError ? (
        <Alert variant="destructive" live="alert">
          {paperError}
        </Alert>
      ) : null}
    </div>
  );
}
