'use client';

import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Building2, Clock, MapPin, Phone, Trash2, UploadCloud } from 'lucide-react';
import { ApiRequestError, logApiError, updateMunicipalitySettings } from '@/lib/api-client';
import type { MunicipalitySettings } from '@/lib/api-client';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { FileInput } from '@/components/ui/file-input';

import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/components/ui/toast';
import {
  AlignedFieldGrid,
  SectionSaveRow,
  SettingsCard,
  FieldGroup,
  SettingsField,
} from './settings-ui';
import { SettingsReadNotice, useMunicipalitySettings } from './use-municipality-settings';

/**
 * The profile fields, all of which `PATCH /fees/settings` now accepts.
 *
 * Strings throughout, including where the stored value is nullable: `''` is
 * what an emptied input holds, and the server reads it as "clear this". A
 * `null` in state would mean a controlled input turning uncontrolled the
 * moment a clerk deletes the last character of a phone number.
 */
interface Profile {
  contactPhone: string;
  whatsappNumber: string;
  cashOfficeHours: string;
  cashOfficeAddress: string;
  nameAr: string;
  nameEn: string;
  contactEmail: string;
  website: string;
  governorate: string;
  district: string;
  town: string;
  /** تاريخ ورقم قرار المجلس البلدي, if the council has issued one (§7 Q1). */
  councilDecisionRef: string;
  /** A data: URI. See the note on `readLogo` for why it is not a URL. */
  logoDataUri: string;
}

const EMPTY: Profile = {
  contactPhone: '',
  whatsappNumber: '',
  cashOfficeHours: '',
  cashOfficeAddress: '',
  nameAr: '',
  nameEn: '',
  contactEmail: '',
  website: '',
  governorate: '',
  district: '',
  town: '',
  councilDecisionRef: '',
  logoDataUri: '',
};

/** 500 KB. A municipal crest is a few tens of KB; past this it is a photograph. */
const MAX_LOGO_BYTES = 500 * 1024;

function toProfile(settings: MunicipalitySettings): Profile {
  return {
    contactPhone: settings.contactPhone ?? '',
    whatsappNumber: settings.whatsappNumber ?? '',
    cashOfficeHours: settings.cashOfficeHours ?? '',
    cashOfficeAddress: settings.cashOfficeAddress ?? '',
    nameAr: settings.nameAr ?? '',
    nameEn: settings.nameEn ?? '',
    contactEmail: settings.contactEmail ?? '',
    website: settings.website ?? '',
    governorate: settings.governorate ?? '',
    district: settings.district ?? '',
    town: settings.town ?? '',
    councilDecisionRef: settings.councilDecisionRef ?? '',
    logoDataUri: settings.logoDataUri ?? '',
  };
}

/**
 * الملف الشخصي للبلدية — who this municipality is, as the portal states it.
 *
 * All of it now saves to `PATCH /fees/settings`. Identity, region and the crest
 * were kept in the browser until migration 0015 gave them columns; they were
 * the wrong thing to hold locally, since the whole point of a municipality's
 * name and logo is that every clerk and every printed document agrees on them.
 *
 * The section sends only the twelve keys it owns. The endpoint writes only what
 * it is sent, so saving here cannot clear the exchange rate or the numbering
 * prefixes belonging to sections this form never rendered.
 */
export function ProfileSection({
  tenant,
  token,
  base,
}: {
  tenant: string;
  token: string;
  base: string;
}) {
  const toast = useToast();
  const t = useTranslations('settings.profile');
  const tCommon = useTranslations('settings.common');
  const logoInputId = useId();
  /*
    PAGE-15 (2026-12-01): read through `useMunicipalitySettings` (it was an effect) and seeded once, so a re-read
    never overwrites what is being typed; the words are `settings.profile`.
  */
  const settings = useMunicipalitySettings({ tenant, base, token, includeLogo: true });
  const read = settings.view.state === 'ready' ? settings.view.data : undefined;

  const [saved, setSaved] = useState<Profile | null>(null);
  const [draft, setDraft] = useState<Profile>(EMPTY);
  const [saving, setSaving] = useState(false);
  // SUBMIT-04: `saving` is React state, set asynchronously, so a double-click can pass
  // its stale read. The ref is checked and set first, and released when the write settles.
  const savingRef = useRef(false);
  /** A failed *save*. The read says its own failure (`SettingsReadNotice`). */
  const [error, setError] = useState<string | null>(null);

  // Seeded from the first answer only: a later re-read must not replace what is being typed.
  useEffect(() => {
    if (read && saved === null) {
      const next = toProfile(read);
      setSaved(next);
      setDraft(next);
    }
  }, [read, saved]);

  const dirty = useMemo(
    () => saved !== null && JSON.stringify(draft) !== JSON.stringify(saved),
    [draft, saved],
  );

  const save = useCallback(async () => {
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    try {
      const result = await updateMunicipalitySettings(tenant, token, draft);
      settings.written(result);
      const next = toProfile(result);
      // Re-seeded from the response, not from the draft: the server trims and
      // normalises, so echoing the draft back would leave the form looking
      // clean while holding a value the database does not have.
      setSaved(next);
      setDraft(next);
      toast.success(tCommon('saved'));
      setError(null);
    } catch (caught) {
      logApiError(caught);
      const message =
        caught instanceof ApiRequestError ? caught.message : tCommon('saveError');
      setError(message);
      toast.error(message);
    } finally {
      setSaving(false);
      savingRef.current = false;
    }
  }, [tenant, token, draft, toast, tCommon, settings]);

  const discard = useCallback(() => {
    if (saved) setDraft(saved);
  }, [saved]);

  /**
   * Reads the chosen file into a data: URI.
   *
   * There is no upload endpoint and no object store configured for this app, so
   * a URL would have nowhere to point. Inlining keeps the preview honest — what
   * is shown is what is stored — at the cost of a size ceiling, which a crest
   * comfortably fits under and a photograph does not, which is the right way
   * round.
   */
  const readLogo = useCallback(
    (file: File) => {
      if (!file.type.startsWith('image/')) {
        toast.error(t('logoWrongType'));
        return;
      }
      if (file.size > MAX_LOGO_BYTES) {
        toast.error(t('logoTooLarge'), { description: t('logoConstraints') });
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          setDraft({ ...draft, logoDataUri: reader.result });
        }
      };
      reader.readAsDataURL(file);
    },
    [draft, toast, t],
  );

  if (settings.view.state === 'failed') {
    return <SettingsReadNotice settings={settings} />;
  }
  if (saved === null) {
    return <Skeleton className="h-[40rem] rounded-lg" />;
  }

  return (
    <div className="space-y-4">
      <SettingsReadNotice settings={settings} />
      {error ? (
        <Alert variant="destructive" live="alert">
          {error}
        </Alert>
      ) : null}

      {/*
        One card, one save — Solar's shape. The five cards this replaces all
        wrote the same payload through the same button, which meant a save row
        under «دوام المكتب» was also committing the municipality's name four
        cards above it. The grouping survives as labelled sub-blocks, which cost
        a rule and a caption rather than a card, header and shadow each.
      */}
      <SettingsCard
        icon={Building2}
        title={t('title')}
        hint={t('description')}
      >
        <div className="space-y-5">
          <FieldGroup icon={Building2} title={t('identityHeading')}>
            <AlignedFieldGrid>
              <SettingsField
                label={t('nameAr')}
                htmlFor="name-ar"
              >
                <Input
                  id="name-ar"
                  dir="rtl"
                  value={draft.nameAr}
                  onChange={(e) => setDraft({ ...draft, nameAr: e.target.value })}
                />
              </SettingsField>
              <SettingsField
                label={t('nameEn')}
                htmlFor="name-en"
              >
                <Input
                  id="name-en"
                  dir="ltr"
                  className="text-start"
                  value={draft.nameEn}
                  onChange={(e) => setDraft({ ...draft, nameEn: e.target.value })}
                />
              </SettingsField>
            </AlignedFieldGrid>
          </FieldGroup>

          <FieldGroup icon={Phone} title={t('contactHeading')}>
            <AlignedFieldGrid>
              <SettingsField
                label={t('phone')}
                htmlFor="phone"
              >
                <Input
                  id="phone"
                  type="tel"
                  inputMode="tel"
                  dir="ltr"
                  className="text-start"
                  value={draft.contactPhone}
                  onChange={(e) => setDraft({ ...draft, contactPhone: e.target.value })}
                />
              </SettingsField>
              <SettingsField
                label={t('whatsapp')}
                htmlFor="whatsapp"
              >
                <Input
                  id="whatsapp"
                  type="tel"
                  inputMode="tel"
                  dir="ltr"
                  className="text-start"
                  value={draft.whatsappNumber}
                  onChange={(e) => setDraft({ ...draft, whatsappNumber: e.target.value })}
                />
              </SettingsField>
              <SettingsField label={t('email')} htmlFor="email">
                <Input
                  id="email"
                  type="email"
                  dir="ltr"
                  className="text-start"
                  placeholder="info@municipality.gov.lb"
                  value={draft.contactEmail}
                  onChange={(e) => setDraft({ ...draft, contactEmail: e.target.value })}
                />
              </SettingsField>
              <SettingsField label={t('website')} htmlFor="website">
                <Input
                  id="website"
                  type="url"
                  dir="ltr"
                  className="text-start"
                  placeholder="https://"
                  value={draft.website}
                  onChange={(e) => setDraft({ ...draft, website: e.target.value })}
                />
              </SettingsField>
            </AlignedFieldGrid>
          </FieldGroup>

          <FieldGroup icon={MapPin} title={t('regionHeading')}>
            <AlignedFieldGrid>
              <SettingsField label={t('governorate')} htmlFor="governorate">
                <Input
                  id="governorate"
                  value={draft.governorate}
                  onChange={(e) => setDraft({ ...draft, governorate: e.target.value })}
                />
              </SettingsField>
              <SettingsField label={t('district')} htmlFor="district">
                <Input
                  id="district"
                  value={draft.district}
                  onChange={(e) => setDraft({ ...draft, district: e.target.value })}
                />
              </SettingsField>
              <SettingsField label={t('town')} htmlFor="town">
                <Input
                  id="town"
                  value={draft.town}
                  onChange={(e) => setDraft({ ...draft, town: e.target.value })}
                />
              </SettingsField>
            </AlignedFieldGrid>

            {/*
              Under the administrative location because that is what it is: the
              authority the municipality's own numbering rests on. Optional, and
              §7 Q1 is why — internal cadastral indexing is already within
              municipal executive competence, so the codes are valid without a
              decree. Where a council has passed one, a notice that cites it
              carries more weight.
            */}
            <AlignedFieldGrid>
              <SettingsField
                label={t('councilDecisionRef')}
                htmlFor="council-decision-ref"
              >
                <Input
                  id="council-decision-ref"
                  placeholder={t('councilDecisionPlaceholder')}
                  value={draft.councilDecisionRef}
                  onChange={(e) => setDraft({ ...draft, councilDecisionRef: e.target.value })}
                />
              </SettingsField>
            </AlignedFieldGrid>
          </FieldGroup>

          <FieldGroup icon={Clock} title={t('officeHeading')}>
            <AlignedFieldGrid>
              <SettingsField label={t('officeHours')} htmlFor="office-hours">
                <Input
                  id="office-hours"
                  placeholder={t('officeHoursPlaceholder')}
                  value={draft.cashOfficeHours}
                  onChange={(e) => setDraft({ ...draft, cashOfficeHours: e.target.value })}
                />
              </SettingsField>
              <SettingsField label={t('officeAddress')} htmlFor="office-address">
                <Input
                  id="office-address"
                  placeholder={t('officeAddressPlaceholder')}
                  value={draft.cashOfficeAddress}
                  onChange={(e) => setDraft({ ...draft, cashOfficeAddress: e.target.value })}
                />
              </SettingsField>
            </AlignedFieldGrid>
          </FieldGroup>

          {/*
            Solar's logo block: a bordered sub-panel with its own caption and
            constraint note, a drop target while empty and a preview row once
            set. The drop target is the part worth copying — an administrator
            with the file already in a folder should not have to go through a
            file dialog to get it here.
          */}
          <div className="space-y-3 rounded-xl border bg-muted/10 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <UploadCloud className="size-4 text-primary" aria-hidden />
                {t('logoHeading')}
              </div>
              <span className="text-xs text-muted-foreground">
                {t('logoConstraints')}
              </span>
            </div>

            {draft.logoDataUri ? (
              <div className="flex flex-col items-start gap-4 rounded-xl border bg-card p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-4">
                  {/*
                    A white plate behind the crest regardless of theme: a
                    municipal seal is drawn for paper, and a dark-mode card
                    turns a black-on-transparent PNG into an invisible square.
                  */}
                  <div className="flex h-16 w-24 shrink-0 items-center justify-center overflow-hidden rounded-lg border bg-white p-2">
                    {/*
                      A plain <img>: the source is a data: URI the administrator
                      just chose, so there is nothing for next/image to fetch,
                      resize or cache, and it would need a host allow-listed for
                      a URL that has no host.
                    */}
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={draft.logoDataUri}
                      alt={t('logoAlt')}
                      className="size-full object-contain"
                    />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">
                      {draft.nameAr || t('logoAlt')}
                    </p>
                    <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                      {t('logoHint')}
                    </p>
                  </div>
                </div>
                <div className="flex w-full items-center justify-end gap-2 sm:w-auto">
                  <Button
                    variant="outline"
                    size="sm"
                    className="border-destructive/30 text-destructive hover:bg-destructive/10 hover:text-destructive"
                    onClick={() => setDraft({ ...draft, logoDataUri: '' })}
                  >
                    <Trash2 className="size-4" aria-hidden />
                    {t('logoRemove')}
                  </Button>
                </div>
              </div>
            ) : null}

            <FileInput
              id={logoInputId}
              accept="image/png,image/jpeg,image/svg+xml"
              onSelect={(files) => {
                const file = files[0];
                if (file) readLogo(file);
              }}
              label={`${draft.logoDataUri ? t('logoReplace') : t('logoUpload')} ${t('logoDropHint')}`}
              hint={t('logoConstraints')}
            />
          </div>
        </div>

        <SectionSaveRow
          dirty={dirty}
          saving={saving}
          onSave={() => void save()}
          onDiscard={discard}
        />
      </SettingsCard>
    </div>
  );
}

