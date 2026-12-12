import { useCallback, useMemo, useRef, useState } from 'react';
import type { useTranslations } from 'next-intl';
import { Building2, IdCard, UsersRound } from 'lucide-react';
import { scrollElementToTop } from '@/lib/scroll-to-top';

/**
 * The wizard's three pages.
 *
 * The id is also the error-key prefix (`personal.firstName`,
 * `properties.0.neighborhood`), which is what lets the step bar mark a page as
 * holding a problem without a second mapping. Their titles, icons and numbers
 * are `sections` inside the component, where the locale is known.
 */
export type SectionId = 'personal' | 'contact' | 'properties';

/**
 * Tracks the current page, the step bar and «السابق» / «التالي».
 * `handleSubmit` uses `setStep` to show the first page with a validation error.
 */
export function useCitizenFormWizard({
  locale,
  nonPerson,
  isNonResident,
  tKind,
  sectionInvalid,
}: {
  locale: string;
  nonPerson: 'ESTATE' | 'INSTITUTION' | null;
  isNonResident: boolean;
  tKind: ReturnType<typeof useTranslations<'citizenKind'>>;
  sectionInvalid: (prefix: string) => boolean;
}) {
  const sections = useMemo(
    () => [
      {
        id: 'personal' as const,
        step: '1',
        icon: IdCard,
        title: nonPerson
          ? tKind(nonPerson === 'ESTATE' ? 'sectionPersonalEstate' : 'sectionPersonalInstitution')
          : isNonResident
            ? locale === 'en'
              ? 'Basic details'
              : 'البيانات الأساسية'
            : locale === 'en'
              ? 'Personal Info'
              : 'البيانات الشخصية',
      },
      {
        id: 'contact' as const,
        step: '2',
        icon: UsersRound,
        title: nonPerson
          ? tKind(nonPerson === 'ESTATE' ? 'sectionContactEstate' : 'sectionContactInstitution')
          : isNonResident
            ? locale === 'en'
              ? 'Contact'
              : 'التواصل'
            : locale === 'en'
              ? 'Contact & Family'
              : 'التواصل والأسرة',
      },
      {
        id: 'properties' as const,
        step: '3',
        icon: Building2,
        title: locale === 'en' ? 'Properties' : 'العقارات',
      },
    ],
    [locale, isNonResident, nonPerson, tKind],
  );

  const [step, setStep] = useState<SectionId>('personal');
  const [reviewTarget, setReviewTarget] = useState<{ path: string }>();

  /** The form's outermost element — what a step change scrolls back to.
   *  `window.scrollTo` was used here and did nothing: inside the admin
   *  shell the scroller is an inner `<main>`, not the document. */
  const formRootRef = useRef<HTMLDivElement | null>(null);

  const stepIndex = useMemo(
    () => sections.findIndex((s) => s.id === step),
    [sections, step],
  );

  const goToStep = useCallback((id: SectionId) => {
    setReviewTarget(undefined);
    setStep(id);
    scrollElementToTop(formRootRef.current);
  }, []);

  function goToField(path: string) {
    const section = sections.find(({ id }) => path.startsWith(`${id}.`));
    if (!section) return;
    setStep(section.id);
    setReviewTarget({ path });
  }

  // Run after the dialog releases its focus trap and the destination is visible.
  function focusField(path: string): boolean {
    const root = formRootRef.current;
    if (!root) return false;
    // The household-size input writes both counts. Older flags can still name the derived count.
    const targetPath = path === 'contact.totalRegisteredMembers' ? 'contact.actualHouseholdMembers' : path;
    const field = Array.from(root.querySelectorAll<HTMLElement>('[data-field-path]')).find(
      (element) => element.dataset.fieldPath === targetPath && !element.closest('.hidden, [hidden]'),
    );

    const control = field?.querySelector<HTMLElement>(
      'input:not([type="hidden"]):not(:disabled), textarea:not(:disabled), select:not(:disabled)',
    ) ?? field?.querySelector<HTMLElement>(
      '[role="combobox"]:not(:disabled), [role="radio"]:not(:disabled), button:not(:disabled)',
    );
    if (!control) {
      // A stored flag can outlive its input, for example a property's old neighborhood field.
      const stepButton = root.querySelector<HTMLElement>('[aria-current="step"]');
      stepButton?.focus({ preventScroll: true });
      return document.activeElement === stepButton;
    }
    control.focus({ preventScroll: true });
    control.scrollIntoView({ block: 'start', inline: 'nearest', behavior: 'instant' });
    return document.activeElement === control;
  }

  const goToNextStep = useCallback(() => {
    const next = sections[stepIndex + 1];
    if (next) goToStep(next.id);
  }, [stepIndex, sections, goToStep]);

  const goToPrevStep = useCallback(() => {
    const previous = sections[stepIndex - 1];
    if (previous) goToStep(previous.id);
  }, [stepIndex, sections, goToStep]);

  const wizardSteps = useMemo(
    () => sections.map((section) => ({
      id: section.id,
      icon: section.icon,
      title: section.title,
      invalid: sectionInvalid(section.id),
      go: () => goToStep(section.id),
    })),
    [sections, sectionInvalid, goToStep],
  );

  return {
    sections,
    step,
    setStep,
    formRootRef,
    reviewTarget,
    goToField,
    focusField,
    goToNextStep,
    goToPrevStep,
    wizardSteps,
    wizardIndex: stepIndex,
    isLastStep: stepIndex === sections.length - 1,
  };
}
