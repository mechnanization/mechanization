'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import {
  Building,
} from 'lucide-react';
import {
  type CitizenProfileProperty,
  type CitizenProfileUnit,
} from '@/lib/api-client';
import { formatDate, formatDay, formatMonthList } from '@/lib/dates';
import { formatPhone } from '@/lib/phone';
import { SummaryRow } from '@/components/ui/summary-list';
import { OwnerBillingSummary } from '@/components/admin/owner-billing-panel';
import { ownerBillingApplies } from '@/lib/owner-billing';
import { type PropertyTone } from '@/components/admin/property-illustrations';
import {
  UNIT_ICON,
  UnitStatusLine,
} from '@/components/admin/property-card-frame';
import { cn } from '@/lib/utils';
import { areaUnit, floorText, labelOf, ownerBilledHint, type Labels } from '@/components/admin/citizen-properties/property-text';

/**
 * «معفاة من الرسوم» and «توزيع الرسم على المالكين» for a flat a card bills
 * through without a unit line (`heldUnits`) — the two rows `UnitRows` shows
 * for a line, by unit code when the card holds several.
 */
export function HeldUnitBilling({
  unit,
  labels,
  en,
  tone,
  showCode,
}: {
  unit: NonNullable<CitizenProfileProperty['heldUnits']>[number];
  labels: Labels;
  en: boolean;
  tone: PropertyTone;
  showCode: boolean;
}) {
  const tOwnerBilling = useTranslations('ownerBilling');
  const tFeeExemption = useTranslations('feeExemption');
  const suffix = showCode ? (
    <>
      {' · '}
      <bdi dir="ltr" className="font-mono">
        {unit.unitCode}
      </bdi>
    </>
  ) : null;
  return (
    <>
      {unit.feeExemption ? (
        <SummaryRow label={tFeeExemption('fileLabel')} className="text-success">
          {unit.feeExemptionValidUntil
            ? tFeeExemption('fileValueUntil', {
                reason: labels.feeExemptionReason[unit.feeExemption],
                date: formatDay(unit.feeExemptionValidUntil),
              })
            : tFeeExemption('fileValue', { reason: labels.feeExemptionReason[unit.feeExemption] })}
          {suffix}
        </SummaryRow>
      ) : null}
      {/* An exempt unit is billed to no owner: no part to show (`ownerBillingApplies`). */}
      {unit.ownerBilling && tone === 'owner' && ownerBillingApplies(unit) ? (
        <SummaryRow label={tOwnerBilling('fileLabel')}>
          <OwnerBillingSummary billing={unit.ownerBilling} locale={en ? 'en' : 'ar'} />
          {suffix}
        </SummaryRow>
      ) : null}
    </>
  );
}

/**
 * One unit: a door plate with its code and its type's icon, then every fact
 * about it on its own line. The census's status is read first, as billing
 * reads it; where the card says something else, both are shown, since that
 * disagreement is a vacancy to lift or a card to correct.
 */
export function UnitRows({
  unit,
  labels,
  en,
  tone,
  base,
  ended,
}: {
  unit: CitizenProfileUnit;
  labels: Labels;
  en: boolean;
  tone: PropertyTone;
  base: string;
  /**
   * The line, or its card, has ended. The flat's *current* status, vacancy,
   * owners and seasonal record describe whoever is there now — not this
   * person, who has left — so they are not shown under an ended line.
   */
  ended: boolean;
}) {
  const Icon = (unit.unitType && UNIT_ICON[unit.unitType]) || Building;
  const status = unit.censusUnitStatus ?? unit.unitStatus;
  const disagree = Boolean(unit.censusUnitStatus && unit.unitStatus && unit.censusUnitStatus !== unit.unitStatus);
  const owners = unit.owners ?? [];
  const tOwnerBilling = useTranslations('ownerBilling');
  const tFeeExemption = useTranslations('feeExemption');
  const t = useTranslations('citizenProperties');
  const tCommon = useTranslations('common');
  const seasonal = unit.unitStatus === 'SEASONAL' || unit.censusUnitStatus === 'SEASONAL';
  const billedHint = ownerBilledHint(status, t);

  return (
    <>
      <SummaryRow label={t('unit.unit')} className="font-mono">
        <bdi dir="ltr">{unit.unitCode ?? unit.unitPostedNumber ?? '—'}</bdi>
      </SummaryRow>
      <SummaryRow label={t('unit.unitType')}>
        <span className="inline-flex items-center gap-1.5">
          <Icon className={cn('size-4', tone === 'owner' ? 'text-success' : 'text-info')} aria-hidden />
          {labelOf(labels.unitType, unit.unitType) ?? (t('unit.unverified'))}
        </span>
      </SummaryRow>
      {unit.unitPostedNumber && unit.unitCode ? (
        <SummaryRow label={t('unit.postedNumber')} className="font-mono">
          <bdi dir="ltr">{unit.unitPostedNumber}</bdi>
        </SummaryRow>
      ) : null}
      {unit.floor ? <SummaryRow label={t('unit.floor')}>{floorText(unit.floor, t)}</SummaryRow> : null}
      {unit.side ? <SummaryRow label={t('unit.side')}>{unit.side}</SummaryRow> : null}
      <SummaryRow label={t('unit.area')} className="tabular-nums">
        {unit.unitArea ? (
          `${unit.unitArea} ${areaUnit(t)}`
        ) : (
          <span className="text-muted-foreground">{t('unit.notRecorded')}</span>
        )}
      </SummaryRow>
      {ended ? (
        unit.endedAt ? (
          <SummaryRow label={t('unit.endedOn')}>{formatDate(unit.endedAt)}</SummaryRow>
        ) : null
      ) : (
        <>
          {status ? (
            <SummaryRow label={disagree ? (t('unit.statusRegister')) : t('unit.status')}>
              <span className="flex flex-col items-end gap-0.5">
                <UnitStatusLine status={status} locale={en ? 'en' : 'ar'} />
                {billedHint ? <span className="text-xs text-muted-foreground">{billedHint}</span> : null}
              </span>
            </SummaryRow>
          ) : null}
          {disagree ? (
            <SummaryRow label={t('unit.statusCard')} className="text-warning">
              <UnitStatusLine status={unit.unitStatus} locale={en ? 'en' : 'ar'} />
            </SummaryRow>
          ) : null}
          {/*
            «تأكيد الشغور» — stated with what it rests on and when, never reduced
            to a word: the owner disputing a bill and the resident disputing
            its absence are both entitled to read which basis an officer had
            (Shura 518/2007 — a missing declaration does not make an occupied
            flat vacant, and a neighbour's word is not a تصريح).
          */}
          {unit.vacancy ? (
            <>
              {/* A field inspector's report is not a confirmation (D-5, D8c): never called «مؤكَّد». */}
              <SummaryRow label={unit.vacancy.awaitingConfirmation ? t('unit.reportedVacant') : t('unit.confirmedVacant')}>
                {formatDate(unit.vacancy.observedAt)}
              </SummaryRow>
              <SummaryRow label={t('unit.basis')}>
                {unit.vacancy.basis
                  ? labelOf(labels.vacancyBasis, unit.vacancy.basis)
                  : t('unit.basisNotRecorded')}
              </SummaryRow>
            </>
          ) : null}
          {owners.length > 0 ? (
            <SummaryRow label={owners.length > 1 ? (t('unit.coOwners')) : t('unit.owner')}>
              <OwnerList owners={owners} base={base} />
            </SummaryRow>
          ) : null}
          {/* «معفاة من الرسوم» (0077): nothing is charged on this unit, whoever holds it. */}
          {unit.feeExemption ? (
            <SummaryRow label={tFeeExemption('fileLabel')} className="text-success">
              {unit.feeExemptionValidUntil
            ? tFeeExemption('fileValueUntil', {
                reason: labels.feeExemptionReason[unit.feeExemption],
                date: formatDay(unit.feeExemptionValidUntil),
              })
            : tFeeExemption('fileValue', { reason: labels.feeExemptionReason[unit.feeExemption] })}
            </SummaryRow>
          ) : null}
          {/*
            «توزيع الرسم على المالكين» (0075): how this co-owned flat is billed,
            and this owner's part — while it is billed at all (`ownerBillingApplies`).
          */}
          {unit.ownerBilling && tone === 'owner' && ownerBillingApplies(unit) ? (
            <SummaryRow label={tOwnerBilling('fileLabel')}>
              <OwnerBillingSummary billing={unit.ownerBilling} locale={en ? 'en' : 'ar'} />
            </SummaryRow>
          ) : null}
          {/*
            «مسكن موسمي» — what the council's decision to shorten the fee would
            rest on: the months present, the last stay, and any declaration.
          */}
          {seasonal ? (
            <>
              <SummaryRow label={t('unit.present')}>
                {unit.presenceMonths?.length ? (
                  formatMonthList(unit.presenceMonths, en ? 'en' : 'ar')
                ) : (
                  <span className="text-muted-foreground">{t('unit.presenceNotRecorded')}</span>
                )}
              </SummaryRow>
              {unit.ownerLastStayAt ? (
                <SummaryRow label={t('unit.lastStay')}>{formatDate(unit.ownerLastStayAt)}</SummaryRow>
              ) : null}
              {unit.vacancyDeclaredAt ? (
                <SummaryRow label={t('unit.vacancyDeclared')}>{formatDate(unit.vacancyDeclaredAt)}</SummaryRow>
              ) : null}
            </>
          ) : null}
        </>
      )}
      {unit.sharedRights.length > 0 ? (
        <SummaryRow label={t('unit.sharedRights')}>{unit.sharedRights.join(tCommon('listSeparator'))}</SummaryRow>
      ) : null}
    </>
  );
}

/**
 * Owners as the register records them: a link to each file, the phone to call
 * — or, for an owner with none of their own, «لا يملك رقم هاتف» and the
 * relative's number, said as a relative's — and the shares out of 2400.
 */
export function OwnerList({
  owners,
  base,
}: {
  owners: ReadonlyArray<NonNullable<CitizenProfileUnit['owners']>[number]>;
  base: string;
}) {
  const t = useTranslations('citizens');
  return (
    <span className="flex flex-col items-end gap-0.5">
      {owners.map((person) => (
        <span key={person.citizenId ?? person.name} className="inline-flex flex-wrap items-baseline justify-end gap-x-1.5">
          {person.citizenId ? (
            <Link href={`${base}/citizens/${encodeURIComponent(person.citizenId)}`} className="text-primary hover:underline">
              {person.name}
            </Link>
          ) : (
            person.name
          )}
          {person.phone ? (
            <a
              href={`tel:${person.phone}`}
              dir="ltr"
              aria-label={t('call', { name: person.name })}
              className="text-xs tabular-nums text-primary hover:underline"
            >
              {formatPhone(person.phone)}
            </a>
          ) : person.contactPhone ? (
            <a href={`tel:${person.contactPhone}`} className="text-xs text-primary hover:underline">
              {t('contactPhone')} <bdi dir="ltr" className="tabular-nums">{formatPhone(person.contactPhone)}</bdi>
            </a>
          ) : person.hasNoPhone ? (
            <span className="text-xs text-muted-foreground">{t('noPhone')}</span>
          ) : null}
          {person.shares ? (
            <bdi dir="ltr" className="text-xs tabular-nums text-muted-foreground">
              ({person.shares}/2400)
            </bdi>
          ) : null}
        </span>
      ))}
    </span>
  );
}
