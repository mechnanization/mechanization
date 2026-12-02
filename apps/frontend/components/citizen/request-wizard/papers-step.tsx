'use client';

import type { Dispatch, SetStateAction } from 'react';
import type { useTranslations } from 'next-intl';
import { FileText, X } from 'lucide-react';
import {
  getLabels,
  REQUEST_ATTACHMENT_TYPE,
  REQUEST_ATTACHMENTS_MAX,
  type OfferedRequestForm,
  type RequestAttachmentType,
} from '@mechanization/shared-schemas';
import { paperFields } from '@/lib/request-form-fill';
import { REQUEST_ATTACHMENT_ACCEPT, REQUEST_ATTACHMENT_MAX_MB } from '@/lib/request-attachments';
import { cn } from '@/lib/utils';
import { PaperFields, type QueuedFormPaper } from '@/components/request-forms/form-renderer';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { FileInput } from '@/components/ui/file-input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

/** A paper picked in the wizard, sent once the request exists. */
export interface Paper {
  key: string;
  file: File;
  type: RequestAttachmentType;
  /** The file question of a form it answers, when it answers one: the question then decides its kind. */
  fieldKey?: string;
}

/** «المستندات» — the wizard's papers step: a form's own file questions, the identity copy and any other papers. */
export function PapersStep({
  t,
  locale,
  chosenForm,
  papers,
  setPapers,
  identity,
  ownIdentity,
  preparing,
  paperError,
  showIssues,
  missingFilePapers,
  addPapers,
  removePaper,
}: {
  t: ReturnType<typeof useTranslations<'citizenRequests.wizard'>>;
  locale: string;
  chosenForm: OfferedRequestForm | null;
  papers: Paper[];
  setPapers: Dispatch<SetStateAction<Paper[]>>;
  identity: Paper | undefined;
  ownIdentity: boolean;
  preparing: boolean;
  paperError: string | null;
  showIssues: boolean;
  missingFilePapers: { key: string }[];
  addPapers: (files: File[], type?: RequestAttachmentType, fieldKey?: string) => Promise<void>;
  removePaper: (key: string) => void;
}): React.JSX.Element {
  const labels = getLabels(locale);
  return (
    <div className="space-y-5">
      {chosenForm && paperFields(chosenForm).length > 0 ? (
        <PaperFields
          fields={paperFields(chosenForm)}
          papers={papers.filter((paper): paper is Paper & { fieldKey: string } => paper.fieldKey !== undefined) as QueuedFormPaper[]}
          issues={showIssues ? Object.fromEntries(missingFilePapers.map((field) => [field.key, true])) : {}}
          locale={locale}
          preparing={preparing}
          idPrefix="request-paper"
          onPick={(field, files) => void addPapers(files, undefined, field.key)}
          onRemove={removePaper}
        />
      ) : null}

      {ownIdentity ? null : (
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
              onRemove={removePaper}
            />
          ) : (
            <FileInput
              id="request-identity"
              accept={REQUEST_ATTACHMENT_ACCEPT}
              disabled={preparing}
              onSelect={(files) => void addPapers(files.slice(0, 1), 'IDENTITY')}
              label={preparing ? t('preparing') : t('pickIdentity')}
              hint={t('fileHint', { max: REQUEST_ATTACHMENT_MAX_MB })}
            />
          )}
        </section>
      )}

      <section className="space-y-2" aria-labelledby="other-heading">
        <h3 id="other-heading" className="text-sm font-medium">
          {t('otherTitle')} <span className="text-xs font-normal text-muted-foreground">{t('optional')}</span>
        </h3>
        <p className="text-sm text-muted-foreground">{t('otherHint')}</p>
        {papers.filter((paper) => paper.type !== 'IDENTITY' && !paper.fieldKey).length > 0 ? (
          <ul className="space-y-2">
            {papers
              .filter((paper) => paper.type !== 'IDENTITY' && !paper.fieldKey)
              .map((paper) => (
                <li key={paper.key} className="space-y-2 rounded-lg border p-3">
                  <PaperRow
                    paper={paper}
                    removeLabel={t('remove', { name: paper.file.name })}
                    sizeLabel={t('size', { kb: kilobytes(paper.file) })}
                    onRemove={removePaper}
                    bare
                  />
                  <Select
                    value={paper.type}
                    onValueChange={(value) =>
                      setPapers((current) =>
                        current.map((entry) =>
                          entry.key === paper.key ? { ...entry, type: value as RequestAttachmentType } : entry,
                        ),
                      )
                    }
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
            onSelect={(files) => void addPapers(files)}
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
