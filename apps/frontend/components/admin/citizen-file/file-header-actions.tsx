'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { Building2, MapPin, MessageCircle, Pencil } from 'lucide-react';
import type { CitizenProfile } from '@/lib/api-client';
import { mapHref, type findLocatedProperty } from '@/lib/map-link';
import { useFeatureShown } from '@/lib/tenant-features';
import { buttonVariants } from '@/components/ui/button';
import { MergeWithAnotherButton, type useCitizenMerges } from '@/components/admin/citizen-merges';

/**
 * The citizen file's header actions: «تعديل البيانات» first, the way to the file's properties, then the three icons
 * (WhatsApp, «دمج مع ملف آخر», the map). Moved out of the page unchanged (PAGE-08); the merge's answer is the page's,
 * which reads the file again.
 */
export function FileHeaderActions({
  citizen,
  base,
  tenant,
  token,
  locale,
  canEdit,
  canMerge,
  merges,
  waHref,
  locatedProperty,
  onMerged,
}: {
  citizen: CitizenProfile;
  base: string;
  tenant: string;
  token: string | null;
  locale: string;
  canEdit: boolean;
  canMerge: boolean;
  merges: ReturnType<typeof useCitizenMerges>['merges'];
  waHref: string | null;
  locatedProperty: ReturnType<typeof findLocatedProperty>;
  onMerged: React.ComponentProps<typeof MergeWithAnotherButton>['onMerged'];
}): React.JSX.Element {
  const t = useTranslations('citizenFile');
  // D3-201: the way to the map is Cadastre's.
  const cadastreShown = useFeatureShown('cadastre');
  return (
    <div className="flex flex-wrap items-center gap-2">
      {/* A file folded into another is edited on the file that stays. */}
      {canEdit && !merges?.into ? (
        <Link href={`${base}/citizens/${citizen.id}/edit`} className={buttonVariants()}>
          <Pencil className="size-4" aria-hidden />
          {t('page.editDetails')}
        </Link>
      ) : null}

      {/* What this person owns and lives in — its own page since it left this one. */}
      <Link
        href={`${base}/citizens/${citizen.id}/properties`}
        className={buttonVariants({ variant: 'outline' })}
      >
        <Building2 className="size-4" aria-hidden />
        {t('page.properties')}
      </Link>

      {/*
        One button carries a word, the rest carry an icon.

        All three used to be full-width labelled buttons, one of them
        emerald, so the header offered three things of equal apparent
        weight and spent two accent colours doing it. «تعديل البيانات» is
        the one an officer came here to press; sending a رقم مرجعي over
        واتساب and jumping to the map are things they occasionally reach
        for. Demoting those two to icons says which is which without
        removing either, and the name each one has kept in `title` is also
        read out by a screen reader through `sr-only`.
      */}
      {waHref ? (
        <a
          href={waHref}
          target="_blank"
          rel="noopener noreferrer"
          className={buttonVariants({ variant: 'outline', size: 'icon' })}
          title={
            t('page.sendReferenceTitle')
          }
        >
          <MessageCircle className="size-4" aria-hidden />
          <span className="sr-only">
            {t('page.sendViaWhatsapp')}
          </span>
        </a>
      ) : null}

      {/*
        «دمج مع ملف آخر» — an icon beside the map, not a word beside
        «تعديل البيانات»: it is the rare administrator's action, and the
        dialog behind it says everything before anything happens. Not on
        a file already folded away, nor a deactivated one.
      */}
      {canMerge && token && citizen.isActive && !merges?.into ? (
        <MergeWithAnotherButton
          citizenId={citizen.id}
          tenant={tenant}
          token={token}
          locale={locale}
          onMerged={onMerged}
        />
      ) : null}

      {cadastreShown ? (
        <Link
          href={locatedProperty ? mapHref(base, locatedProperty) : `${base}/map`}
          className={buttonVariants({ variant: 'outline', size: 'icon' })}
          title={
            locatedProperty
              ? t('page.viewMap')
              : t('page.noLocation')
          }
        >
          <MapPin className="size-4" aria-hidden />
          <span className="sr-only">
            {t('page.viewMapLabel')}
          </span>
        </Link>
      ) : null}
    </div>
  );
}
