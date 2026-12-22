'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { useQueryClient } from '@tanstack/react-query';
import { NEWS_LANGUAGE, type NewsLanguage } from '@mechanization/shared-schemas';
import { saveHomeContent, type HomeContentList, type HomeContentLists } from '@/lib/api-client';
import { useComplaintWrite } from '@/lib/complaints';
import {
  homeContentKeys,
  languageToFix,
  refusedProblems,
  unplacedProblems,
  schemaProblems,
  type FieldProblems,
  type HomeContentSession,
  type TextDraft,
} from '@/lib/home-content';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/components/ui/toast';

/** What the fields of a form are given: the language being written, and what is wrong with each. */
export interface ContentFormFields {
  language: NewsLanguage;
  busy: boolean;
  /** The refusal of a field by its path, in the page's words. */
  errorOf: (path: string) => string | undefined;
}

/** Each language in its own name, so a reader of any of them finds it. */
const LANGUAGES = [
  { value: 'ar', label: 'العربية' },
  { value: 'en', label: 'English' },
  { value: 'fr', label: 'Français' },
];

/**
 * The form of a notice, a number or a poll, in a dialog: one switch chooses the
 * language of every text in it, Arabic first, so three languages do not make
 * three times the fields.
 *
 * `input` is what the fields hold, as Day3ati takes it; the shared schema checks
 * it here and again on our API. From the first refused press a problem is said
 * under its field and goes as soon as it is fixed. A refused form opens on the
 * language that needs fixing, with the focus on the first field.
 */
export function ContentForm<L extends HomeContentList>({
  session,
  list,
  id,
  title,
  success,
  schema,
  fields,
  input,
  onClose,
  children,
}: {
  session: HomeContentSession;
  list: L;
  /** The item being edited; `null` adds one. */
  id: string | null;
  title: string;
  success: string;
  schema: {
    safeParse: (
      input: unknown,
    ) =>
      | { success: true; data: HomeContentLists[L]['input'] }
      | { success: false; error: { issues: Parameters<typeof schemaProblems>[0] } };
  };
  /** The paths whose problems the form shows under a field (`options`, for the answers as a whole, too). Any other is said in its alert. */
  fields: readonly string[];
  input: unknown;
  onClose: () => void;
  children: (fields: ContentFormFields) => ReactNode;
}): React.JSX.Element {
  const t = useTranslations('homeContent');
  const tCommon = useTranslations('common');
  const toast = useToast();
  const client = useQueryClient();
  const write = useComplaintWrite(t('failed'));
  const form = useRef<HTMLFormElement>(null);
  const [language, setLanguage] = useState<NewsLanguage>('ar');
  const [attempts, setAttempts] = useState(0);
  /** Day3ati's own refusal, and the input it was about: any change to that and it no longer applies. */
  const [refused, setRefused] = useState<{ problems: FieldProblems; about: string } | null>(null);

  const parsed = schema.safeParse(input);
  const sent = JSON.stringify(input);
  const problems: FieldProblems = {
    ...(refused?.about === sent ? refused.problems : {}),
    ...(attempts > 0 && !parsed.success ? schemaProblems(parsed.error.issues) : {}),
  };

  const refuse = (found: FieldProblems): void => {
    setLanguage((current) => languageToFix(found) ?? current);
    setAttempts((count) => count + 1);
  };
  // After the render that shows the problems, and once the fields can take the focus again.
  useEffect(() => {
    if (attempts > 0 && !write.busy) form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [attempts, write.busy]);

  const save = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    if (!parsed.success) {
      refuse(schemaProblems(parsed.error.issues));
      return;
    }
    const done = await write.run(
      async () => {
        await saveHomeContent(session.tenant, session.token, session.locale, list, id, parsed.data);
      },
      (caught) => {
        const found = refusedProblems(caught);
        if (Object.keys(found).length === 0) return false;
        setRefused({ problems: found, about: sent });
        refuse(found);
        return true;
      },
    );
    // Read again after a refusal too: the item may be gone, or have its first vote.
    void client.invalidateQueries({ queryKey: homeContentKeys.list(session.tenant, list) });
    if (done) {
      toast.success(success);
      onClose();
    }
  };

  const unplaced = unplacedProblems(problems, fields);
  const errorOf = (path: string): string | undefined => {
    const problem = problems[path];
    return problem ? t(`problems.${problem}`) : undefined;
  };

  return (
    <Dialog open onOpenChange={(open) => (open || write.busy ? undefined : onClose())}>
      <DialogContent className="max-w-lg" closeLabel={tCommon('close')}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{t('languageHint')}</DialogDescription>
        </DialogHeader>
        <form ref={form} noValidate className="space-y-4" onSubmit={save}>
          <SegmentedControl
            aria-label={t('language')}
            size="field"
            options={LANGUAGES}
            value={language}
            onChange={(value) => setLanguage(NEWS_LANGUAGE.find((known) => known === value) ?? 'ar')}
          />
          {children({ language, busy: write.busy, errorOf })}

          {unplaced.length > 0 ? (
            <Alert variant="destructive" live="alert" title={t('refusedTitle')}>
              {unplaced.map((problem) => t(`problems.${problem}`)).join(tCommon('listSeparator'))}
            </Alert>
          ) : null}
          {write.failure ? (
            <Alert variant="destructive" live="alert">
              {write.failure}
            </Alert>
          ) : null}

          <DialogFooter className="flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" onClick={onClose} disabled={write.busy} className="w-full sm:w-auto">
              {tCommon('cancel')}
            </Button>
            <Button type="submit" disabled={write.busy} className="w-full sm:w-auto">
              {write.busy ? tCommon('saving') : tCommon('save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** One text, in the language the form is on. While a translation is empty its place shows the Arabic to translate. */
export function LocalizedField({
  form,
  path,
  label,
  value,
  max,
  onChange,
  optional = false,
  multiline = false,
  disabled = false,
}: {
  form: ContentFormFields;
  /** Where it is in the input: `title`, `options.0`. */
  path: string;
  label: string;
  value: TextDraft;
  max: number;
  onChange: (value: TextDraft) => void;
  /** Its Arabic may be left out too. */
  optional?: boolean;
  multiline?: boolean;
  disabled?: boolean;
}): React.JSX.Element {
  const { language, busy, errorOf } = form;
  const error = errorOf(`${path}.${language}`) ?? errorOf(path);
  const id = `home-content-${path}`;
  const control = {
    id,
    lang: language,
    dir: language === 'ar' ? 'rtl' : 'ltr',
    value: value[language],
    maxLength: max,
    placeholder: language === 'ar' ? undefined : value.ar,
    disabled: busy || disabled,
    onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      onChange({ ...value, [language]: event.target.value }),
  };
  return (
    <Field htmlFor={id} label={label} error={error} required={language === 'ar' && !optional}>
      {multiline ? (
        <Textarea {...control} aria-invalid={error ? true : undefined} className="min-h-16" />
      ) : (
        <Input {...control} invalid={Boolean(error)} />
      )}
    </Field>
  );
}
