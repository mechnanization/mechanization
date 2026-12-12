'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  FileQuestion,
  Search,
  Sparkles,
} from 'lucide-react';
import { getLabels, isFlaggablePath } from '@mechanization/shared-schemas';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';
import { askableFields, type AskableField, type CitizenFormValues } from './citizen-form';

interface FlaggableFieldItem {
  path: string;
  label: string;
  sectionId: 'personal' | 'contact' | 'properties';
  sectionTitle: string;
  propertyIndex?: number;
}

/**
 * The fields this dialog may offer, in the order the form asks them.
 *
 * Read straight off `askableFields` — the form's own list — rather than
 * rebuilt here. The two used to be separate copies of the same branch rules,
 * and a dialog that offered a field the form no longer asked about produced
 * the worst kind of bug: the officer ticked it, confirmed, and the form's
 * prune quietly dropped it, so the count they had just set was not the count
 * they got back. Whatever the form is asking is exactly what can be flagged.
 *
 * `isFlaggablePath` still filters, because the form asks about the name and
 * the schema will never accept a flag on it.
 */
function getFlaggableFields(values: CitizenFormValues, locale: string): FlaggableFieldItem[] {
  const labels = getLabels(locale);

  const sectionTitle = (entry: AskableField): string => {
    if (entry.section === 'personal') {
      return locale === 'en' ? 'Personal Information' : 'البيانات الشخصية';
    }
    if (entry.section === 'contact') {
      return locale === 'en' ? 'Contact & Household' : 'التواصل والأسرة';
    }
    const card = (entry.propertyIndex ?? 0) + 1;
    return locale === 'en' ? `Property ${card}` : `العقار ${card}`;
  };

  return askableFields(values)
    .filter((entry) => isFlaggablePath(entry.path))
    .map((entry) => ({
      path: entry.path,
      label:
        entry.unitIndex !== undefined
          ? `${labels.citizenField[entry.field] ?? entry.field} — ${locale === 'en' ? 'unit' : 'الوحدة'} ${entry.unitIndex + 1}`
          : (labels.citizenField[entry.field] ?? entry.field),
      sectionId: entry.section,
      sectionTitle: sectionTitle(entry),
      propertyIndex: entry.propertyIndex,
    }));
}

export function UnverifiedFieldsDialog({
  open,
  onOpenChange,
  values,
  onSaveFlags,
  onClearFlag,
  onGoToField,
  onFocusField,
  locale = 'ar',
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  values: CitizenFormValues;
  onSaveFlags: (newFlags: Map<string, string>) => void;
  onClearFlag: (path: string) => void;
  onGoToField: (path: string) => void;
  onFocusField: (path: string) => boolean;
  locale?: string;
}) {
  const tCommon = useTranslations('common');
  const t = useTranslations('citizenForm.unverifiedReview');
  const [draftFlags, setDraftFlags] = useState<Map<string, string>>(new Map());
  const [searchTerm, setSearchTerm] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);
  const [visibleBounds, setVisibleBounds] = useState<{ top: number; maxHeight: number }>();
  const wasOpen = useRef(false);
  const opener = useRef<HTMLElement | null>(null);
  const jumpPath = useRef<string | null>(null);
  const search = useRef<HTMLInputElement | null>(null);

  // The review updates immediately. Only opening the dialog resets the picker draft.
  useEffect(() => {
    if (open && !wasOpen.current) {
      setDraftFlags(new Map(values.flags));
      setSearchTerm('');
      setValidationError(null);
    }
    wasOpen.current = open;
  }, [open, values.flags]);

  useEffect(() => {
    function fitAboveKeyboard() {
      const viewport = window.visualViewport;
      if (!viewport) return;
      // Mobile browsers can shrink only the visual viewport when the keyboard opens.
      setVisibleBounds(viewport.scale === 1 && viewport.height < window.innerHeight
        ? { top: viewport.offsetTop + viewport.height / 2, maxHeight: Math.max(0, viewport.height - 24) }
        : undefined);
    }

    const viewport = window.visualViewport;
    if (!open || !viewport) return;
    fitAboveKeyboard();
    viewport.addEventListener('resize', fitAboveKeyboard);
    viewport.addEventListener('scroll', fitAboveKeyboard);
    return () => {
      viewport.removeEventListener('resize', fitAboveKeyboard);
      viewport.removeEventListener('scroll', fitAboveKeyboard);
    };
  }, [open]);

  const allFlaggableFields = useMemo(
    () => getFlaggableFields(values, locale),
    [values, locale],
  );

  const term = searchTerm.trim().toLowerCase();
  const flaggedFields = allFlaggableFields.filter((field) => {
    const reason = values.flags.get(field.path);
    return reason !== undefined && (
      matchesSearch(field, term) || (reason.trim() || t('noReason')).toLowerCase().includes(term)
    );
  });

  // Group by section title
  const groupedFields = useMemo(() => {
    const groups: { title: string; items: FlaggableFieldItem[] }[] = [];
    const map = new Map<string, FlaggableFieldItem[]>();

    allFlaggableFields.filter((field) => matchesSearch(field, term)).forEach((field) => {
      const list = map.get(field.sectionTitle) ?? [];
      list.push(field);
      map.set(field.sectionTitle, list);
    });

    map.forEach((items, title) => {
      groups.push({ title, items });
    });

    return groups;
  }, [allFlaggableFields, term]);

  function clearFlag(path: string) {
    onClearFlag(path);
    setDraftFlags((current) => {
      const next = new Map(current);
      next.delete(path);
      return next;
    });
    setValidationError(null);
    search.current?.focus({ preventScroll: true });
  }

  function jumpToField(path: string) {
    jumpPath.current = path;
    onGoToField(path);
    onOpenChange(false);
  }

  const toggleField = (path: string) => {
    setDraftFlags((prev) => {
      const next = new Map(prev);
      if (next.has(path)) {
        next.delete(path);
      } else {
        next.set(path, '');
      }
      return next;
    });
    setValidationError(null);
  };

  const setReason = (path: string, reason: string) => {
    setDraftFlags((prev) => {
      const next = new Map(prev);
      next.set(path, reason);
      return next;
    });
    setValidationError(null);
  };

  const applyAbsentParentsPreset = () => {
    const askablePathSet = new Set(allFlaggableFields.map((f) => f.path));
    const next = new Map(draftFlags);

    // Specific, contextual reasons per field — NEVER flag identityDocNumber, civilRecordNumber, or gender!
    const candidateFields: Array<{ path: string; empty: boolean; reason: string }> = [
      /*
        اسم الأم is exactly the fact children in the house may not be able to
        give, which is why the preset covers it: the alternative to a flag here
        is a clerk writing down a guess at the one field that exists to tell two
        namesakes apart.
      */
      {
        path: 'personal.motherName',
        empty: !values.personal.motherName,
        reason:
          locale === 'en'
            ? "Mother's name unconfirmed — parents absent during field survey"
            : 'اسم الأم غير مؤكد — الأهل غير متواجدين أثناء المسح',
      },
      {
        path: 'personal.residentStatus',
        empty: !values.personal.residentStatus,
        reason:
          locale === 'en'
            ? 'Residency status unconfirmed — parents absent'
            : 'صفة الإقامة غير مؤكدة — الأهل غير متواجدين',
      },
      {
        path: 'contact.maritalStatus',
        empty: !values.contact.maritalStatus,
        reason:
          locale === 'en'
            ? 'Marital status unconfirmed — parents absent'
            : 'الحالة الاجتماعية غير مؤكدة — الأهل غير متواجدين',
      },
    ];

    values.properties.forEach((prop, idx) => {
      candidateFields.push({
        path: `properties.${idx}.propertyNumber`,
        empty: !prop.propertyNumber,
        reason:
          locale === 'en'
            ? 'Deed/parcel number unavailable with children — parents absent'
            : 'سند الملكية أو رقم العقار غير متوفر لدى الأبناء — الأهل غير متواجدين',
      });

      if (prop.occupancyType === 'TENANT') {
        candidateFields.push(
          {
            path: `properties.${idx}.landlordName`,
            empty: !prop.landlordName,
            reason:
              locale === 'en'
                ? 'Landlord name unconfirmed by children'
                : 'اسم المالك غير مؤكد لدى الأبناء',
          },
          {
            path: `properties.${idx}.landlordPhone`,
            empty: !prop.landlordPhone,
            reason:
              locale === 'en'
                ? 'Landlord contact info held by absent parents'
                : 'رقم هاتف المالك مع الأهل الغائبين',
          },
        );
      }
    });

    for (const item of candidateFields) {
      // Must be currently askable in this form's branch and currently empty
      if (askablePathSet.has(item.path) && item.empty) {
        if (!next.has(item.path)) {
          next.set(item.path, item.reason);
        }
      }
    }

    setDraftFlags(next);
    setValidationError(null);
  };

  const handleConfirm = () => {
    // Validate that every checked field has a non-empty reason (at least 4 chars)
    for (const [path, reason] of draftFlags) {
      if (!reason || reason.trim().length < 4) {
        const field = allFlaggableFields.find((f) => f.path === path);
        setValidationError(
          locale === 'en'
            ? `Please provide a valid reason (min 4 characters) for: ${field?.label ?? path}`
            : `يرجى كتابة سبب صحيح (٤ أحرف على الأقل) للحقل: ${field?.label ?? path}`,
        );
        return;
      }
    }

    onSaveFlags(draftFlags);
    onOpenChange(false);
  };

  const activeCount = draftFlags.size;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        closeLabel={tCommon('close')}
        className={cn(
          'flex max-h-[85dvh] max-w-2xl flex-col gap-0 p-0 sm:p-0',
          visibleBounds ? 'overflow-y-auto' : 'overflow-hidden',
        )}
        style={visibleBounds}
        onOpenAutoFocus={() => {
          opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          const path = jumpPath.current;
          jumpPath.current = null;
          if (!path || !onFocusField(path)) opener.current?.focus({ preventScroll: true });
          opener.current = null;
        }}
      >
        <DialogHeader className="shrink-0 border-b border-border/80 p-4 sm:p-5">
          <div className="pe-10">
            <div className="flex items-center gap-2.5">
              <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-warning/15 text-warning ring-1 ring-warning/30" aria-hidden>
                <FileQuestion className="size-5" />
              </div>
              <div>
                <DialogTitle className="text-base sm:text-lg font-bold">
                  {t('title')}
                </DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground">
                  {t('description')}
                </DialogDescription>
              </div>
            </div>
          </div>

          <div className="relative">
            <Search className="absolute start-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground pointer-events-none" aria-hidden />
            <Input
              ref={search}
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder={t('searchPlaceholder')}
              aria-label={t('searchLabel')}
              className="ps-9 text-base sm:text-xs coarse:h-12"
            />
          </div>
        </DialogHeader>

        <div className={cn(
          'space-y-5 p-4 sm:p-5',
          // Keep one scroll area under the keypad so the footer leaves room for the fields.
          visibleBounds ? 'shrink-0' : 'min-h-0 flex-1 overflow-y-auto',
        )}>
          {validationError ? (
            <Alert variant="destructive" live="alert">
              {validationError}
            </Alert>
          ) : null}

          <section className="space-y-2">
            <h3 className="text-sm font-semibold tabular-nums" aria-live="polite">
              {t('flaggedCount', { count: values.flags.size })}
            </h3>
            {flaggedFields.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                {t(values.flags.size ? 'noFlaggedMatches' : 'noFlags')}
              </p>
            ) : (
              <ul className="divide-y divide-border rounded-lg border border-border">
                {flaggedFields.map((field) => (
                  <li key={field.path} className="flex flex-col gap-2 p-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0 space-y-1 break-words">
                      <p className="text-sm font-medium">{field.label}</p>
                      <p className="text-xs text-muted-foreground">{field.sectionTitle}</p>
                      <p className="whitespace-pre-wrap text-sm text-muted-foreground" dir="auto">
                        {values.flags.get(field.path)?.trim() || t('noReason')}
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-wrap items-center gap-1">
                      <Button type="button" variant="outline" size="sm" onClick={() => jumpToField(field.path)}>
                        {t('goToField')}
                      </Button>
                      <Button type="button" variant="ghost" size="sm" className="coarse:min-w-touch" onClick={() => clearFlag(field.path)}>
                        {t('undoFlag')}
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold">{t('flagAnother')}</h3>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={applyAbsentParentsPreset}
              className="shrink-0 gap-1.5 border-warning/40 bg-warning/10 text-xs text-warning hover:bg-warning/20 hover:text-warning"
              title={
                locale === 'en'
                  ? 'Auto-flag all empty fields with "Parents absent / kids interview" reason'
                  : 'تحديد جميع الخانات الفارغة تلقائياً بسبب غياب الأهل'
              }
            >
              <Sparkles className="size-3.5" aria-hidden />
              <span>{locale === 'en' ? 'Absent Parents Preset' : 'نموذج غياب الأهل'}</span>
            </Button>
          </div>
          {groupedFields.length === 0 ? (
            <p className="py-8 text-center text-xs text-muted-foreground">
              {locale === 'en' ? 'No fields match your search.' : 'لا توجد حقول مطابقة للبحث.'}
            </p>
          ) : (
            groupedFields.map((group) => (
              <div key={group.title} className="space-y-2.5">
                <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                  {group.title}
                </h4>

                <div className="space-y-2 rounded-lg border border-border/80 bg-card p-3">
                  {group.items.map((field) => {
                    const isChecked = draftFlags.has(field.path);
                    const reasonValue = draftFlags.get(field.path) ?? '';

                    return (
                      <div
                        key={field.path}
                        className={cn(
                          'rounded-md border p-3 transition-colors',
                          isChecked
                            ? 'border-warning/50 bg-warning/5'
                            : 'border-transparent hover:bg-muted/40',
                        )}
                      >
                        <div className="flex items-center justify-between gap-3">
                          <label
                            htmlFor={`chk-${field.path}`}
                            className="flex cursor-pointer items-center gap-2.5 text-xs font-medium text-foreground select-none"
                          >
                            <Checkbox
                              id={`chk-${field.path}`}
                              checked={isChecked}
                              onCheckedChange={() => toggleField(field.path)}
                            />
                            <span>{field.label}</span>
                          </label>

                          {isChecked ? (
                            <span className="text-xs font-semibold text-warning">
                              {locale === 'en' ? 'Unverified' : 'غير مؤكَّد'}
                            </span>
                          ) : null}
                        </div>

                        {isChecked ? (
                          <div className="mt-2.5 ps-6 space-y-1">
                            <Label
                              htmlFor={`reason-${field.path}`}
                              className="text-xs font-medium text-warning"
                            >
                              {locale === 'en'
                                ? 'Why is this information unavailable? (required)'
                                : 'سبب عدم توفّر هذه المعلومة (إلزامي)'}
                            </Label>
                            <Input
                              id={`reason-${field.path}`}
                              value={reasonValue}
                              onChange={(e) => setReason(field.path, e.target.value)}
                              placeholder={
                                locale === 'en'
                                  ? 'e.g. Title deed with relative in another town'
                                  : 'مثال: سند الملكية غير متوفر حالياً'
                              }
                              className="text-base sm:text-xs coarse:h-12 border-warning/40 focus-visible:ring-warning/40 bg-background"
                            />
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>

        <DialogFooter className="flex shrink-0 flex-row flex-wrap items-center justify-between gap-2 border-t border-border/80 bg-muted/20 p-4 sm:justify-between">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => onOpenChange(false)}
            className="text-xs coarse:min-w-touch"
          >
            {locale === 'en' ? 'Cancel' : 'إلغاء'}
          </Button>

          <div className="flex items-center gap-2">
            {activeCount > 0 ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setDraftFlags(new Map())}
                className="text-xs text-muted-foreground"
              >
                {locale === 'en' ? 'Clear All' : 'إلغاء تحديد الكل'}
              </Button>
            ) : null}

            <Button type="button" size="sm" onClick={handleConfirm} className="gap-1.5 text-xs">
              <Check className="size-3.5" />
              {locale === 'en' ? 'Confirm & Apply' : 'تأكيد وتطبيق'}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function matchesSearch(field: FlaggableFieldItem, term: string): boolean {
  return field.label.toLowerCase().includes(term) || field.sectionTitle.toLowerCase().includes(term);
}
