'use client';

import { useTranslations } from 'next-intl';
import {
  Calendar,
  Droplet,
  FileDigit,
  Flag,
  Globe,
  Hash,
  Home,
  IdCard,
  MessageCircle,
  Phone,
  Signpost,
  User,
} from 'lucide-react';
import { getLabels } from '@mechanization/shared-schemas';
import type {
  CitizenProfile,
} from '@/lib/api-client';
import { formatDate } from '@/lib/dates';

import {
  NotAsked,
  type CitizenFileT,
  PhoneLink,
  WhatsAppPhoneLink,
  legacyDocumentHint,
  type FactItem,
} from '@/components/admin/citizen-file/facts';

/** The facts the file's cards read, for the record it shows. Moved out of the page unchanged (PAGE-08). */
export function citizenFacts({
  citizen,
  labels,
  isNonResident,
  nonPerson,
  tKind,
  canSendReference,
  waMessage,
  t,
}: {
  citizen: CitizenProfile;
  labels: ReturnType<typeof getLabels>;
  isNonResident: boolean;
  nonPerson: CitizenProfile['residence'] | null;
  tKind: ReturnType<typeof useTranslations<'citizenKind'>>;
  canSendReference: boolean;
  waMessage: string;
  t: CitizenFileT;
}): { identityFacts: FactItem[]; contactFacts: FactItem[]; registrationFacts: FactItem[] } {
  /*
    The identity facts, built once and read by the rail below.

    Assembled here rather than inline in the JSX because the rail renders them
    in one place now instead of three, and a fact list interleaved with layout
    is a fact list nobody can see the shape of.
  */
  const identityFacts: FactItem[] = isNonResident
    ? [
        { icon: User, label: t('facts.name'), value: citizen.fullName },
        /*
          Where they live, in the identity block rather than under «التواصل» —
          on this kind of record it is not a way to reach them, it is the fact
          that defines the record. Law 60/1988 Art. 14 wants the occupancy
          notice to name the occupant *and where they live*, and this is that.
          An estate or an institution lives nowhere.
        */
        ...(nonPerson
          ? []
          : [
              {
                icon: Home,
                label: t('facts.lives'),
                value: citizen.residencePlace ?? undefined,
              },
              {
                icon: Globe,
                label: t('facts.livesAbroad'),
                value:
                  typeof citizen.livesAbroad === 'boolean' ? (
                    t(citizen.livesAbroad ? 'facts.yes' : 'facts.no')
                  ) : (
                    <NotAsked />
                  ),
              },
            ]),
      ]
    : [
        { icon: User, label: t('facts.name'), value: citizen.fullName },
        /*
          Beside the name, because it is part of how this person is named — and
          because it is the only thing on this card that separates them from a
          namesake now that no identity document is asked.

          Rendered as «لم يُسأل» rather than dropped when null, which is what a
          household filed before migration 0044 holds. A row that vanishes is
          indistinguishable from a field this page forgot; the visible «لم
          يُسأل» is the difference between "we did not ask" and "she has no
          name", and it is the prompt to ask next time the door opens.
        */
        {
          icon: User,
          label: t('facts.motherName'),
          value: citizen.motherName ?? <NotAsked />,
        },
        {
          icon: User,
          label: t('facts.gender'),
          value: labels.gender[citizen.gender as never] ?? citizen.gender,
        },
        {
          icon: Droplet,
          label: t('facts.bloodType'),
          value: citizen.bloodType
            ? (labels.bloodType?.[citizen.bloodType as never] ?? citizen.bloodType)
            : undefined,
        },
        { icon: Flag, label: t('facts.nationality'), value: citizen.nationality },
        {
          icon: Home,
          label: t('facts.residencyStatus'),
          value: labels.residentStatus[citizen.residentStatus as never] ?? citizen.residentStatus,
        },
        {
          icon: IdCard,
          label: t('facts.idDocumentType'),
          value: labels.identityDocType[citizen.identityDocType as never] ?? citizen.identityDocType,
          hint: legacyDocumentHint(citizen, t),
        },
        {
          icon: FileDigit,
          label: t('facts.documentNumber'),
          value: citizen.identityDocNumber,
          ltr: true,
          hint: legacyDocumentHint(citizen, t),
        },
        citizen.isLebanese
          ? {
              icon: FileDigit,
              label: t('facts.civilRecordNo'),
              value: citizen.civilRecordNumber,
              ltr: true,
            }
          : {
              icon: FileDigit,
              label: t('facts.residencyPermitNo'),
              value: citizen.residencyNumber,
              ltr: true,
            },
      ];

  const contactFacts: FactItem[] = [
    {
      icon: Phone,
      label: t('facts.phone'),
      /*
        «لا يملك رقم هاتف» is an answer, not a gap: said in place of the number,
        so the row does not vanish as if nobody had asked.
      */
      value: citizen.phone ? (
        <PhoneLink phone={citizen.phone} />
      ) : citizen.hasNoPhone ? (
        <span className="text-muted-foreground">{labels.citizenField.hasNoPhone}</span>
      ) : null,
    },
    {
      icon: MessageCircle,
      label: t('facts.whatsapp'),
      value: citizen.whatsapp ? (
        <WhatsAppPhoneLink phone={citizen.whatsapp} message={canSendReference ? waMessage : undefined} />
      ) : null,
    },
    // A relative's number, labelled as a relative's — never read as the citizen's own.
    ...(!isNonResident && citizen.contactPhone
      ? [
          {
            icon: Phone,
            label: labels.citizenField.contactPhone,
            value: <PhoneLink phone={citizen.contactPhone} />,
          },
        ]
      : []),
    // Who holds the keys here, for an owner who is not here — or who speaks for the heirs, or the body.
    ...(isNonResident
      ? [
          {
            icon: User,
            label:
              nonPerson === 'ESTATE'
                ? tKind('estateRepresentative')
                : nonPerson === 'INSTITUTION'
                  ? tKind('institutionRepresentative')
                  : t('facts.localContact'),
            value: citizen.localContactName ?? undefined,
          },
          {
            icon: Phone,
            label: nonPerson ? tKind('representativePhone') : t('facts.localContactPhone'),
            value: citizen.localContactPhone ? (
              <PhoneLink phone={citizen.localContactPhone} />
            ) : null,
          },
        ]
      : []),
  ];

  const registrationFacts: FactItem[] = [
    {
      icon: Hash,
      label: t('facts.referenceNumber'),
      value: citizen.referenceNumber,
      ltr: true,
    },
    /*
      نوع الملف, stated rather than left to be inferred from the badge beside
      the name. It decides which fields this record is ever asked for, so a
      reviewer wondering why there is no blood type should find the answer
      written down, not have to know it.
    */
    {
      icon: Signpost,
      label: t('facts.recordType'),
      value:
        labels.citizenResidence[
          (citizen.residence ?? 'RESIDENT') as keyof typeof labels.citizenResidence
        ],
    },
    {
      icon: Calendar,
      label: t('facts.firstRegistered'),
      value: formatDate(citizen.registeredAt),
    },
  ];

  return { identityFacts, contactFacts, registrationFacts };
}
