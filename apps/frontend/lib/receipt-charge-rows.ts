import { createTranslator } from 'next-intl';
import { ar as arLabels, type BillChargeLine } from '@mechanization/shared-schemas';
import arMessages from '../messages/ar.json';
import { FORMAT_LOCALE } from './api-errors';

/*
  «تفصيل الفاتورة» on a printed receipt (BF-14): the bill's charges, one row each. The receipt is the
  municipality's own Arabic document whatever language the screen is in, so its words are read from
  `messages/ar.json` (`billCharges`, the screens' own words) and the shared Arabic labels, through a
  translator pinned to Arabic — the pattern of `audit-describe.ts`. A plain module, so it is tested without a
  render.
*/
const t = createTranslator({
  locale: FORMAT_LOCALE.ar,
  messages: { billCharges: arMessages.billCharges, common: { listSeparator: arMessages.common.listSeparator } },
});

/** The words the receipt's block prints around its rows. */
export const RECEIPT_CHARGE_WORDS = {
  title: t('billCharges.receiptTitle'),
  unit: t('billCharges.unit'),
  property: t('billCharges.property'),
  period: t('billCharges.period'),
  part: t('billCharges.part'),
  remaining: t('billCharges.remaining'),
  separator: t('common.listSeparator'),
  units: (count: number) => t('billCharges.units', { count }),
  /** «تأخير شهران بنسبة 2% عن كل شهر · ما زالت تزداد» under a late penalty. */
  penalty: (penalty: NonNullable<BillChargeLine['penalty']>) =>
    `${t('billCharges.penaltyReading', { months: penalty.months, rate: penalty.ratePercent })} · ${
      penalty.frozen ? t('billCharges.penaltyFrozen') : t('billCharges.penaltyGrowing')
    }`,
};

/** Where a charge falls: a unit and its رقم العقار. */
export interface ReceiptChargePlace {
  unitCode: string | null;
  propertyNumber: string | null;
}

export interface ReceiptChargeRow {
  key: string;
  /** «رسم تكميلي», «غرامة تأخير»…; null for the period's own fee, which needs no word. */
  kind: string | null;
  /** The unit the charge falls on; null for a person-level charge (see `units`). */
  place: ReceiptChargePlace | null;
  /** A person-level charge's units (a FLAT fee borne for them); empty otherwise. */
  units: ReceiptChargePlace[];
  period: string;
  /** «2/3» when the holder pays a part of the unit; null when they bear it whole. */
  part: string | null;
  amount: number;
  /** What is left on it after a part payment; null when nothing was paid or it is settled. */
  remaining: number | null;
  /** «مسدَّد», «مشطوب», «ملغى» once the charge is not owed; null while it is. */
  status: string | null;
  /** On a late penalty: its months, rate and whether it still grows; null on any other line. */
  penaltyNote: string | null;
}

/**
 * One row per charge, in the order the bill holds them. A bill with no charges (raised before 0129, an
 * «ARR-» bill, a request's fee) has none: the receipt's own fields say what it is for.
 */
export function receiptChargeRows(charges: readonly BillChargeLine[] | null | undefined): ReceiptChargeRow[] {
  return (charges ?? []).map((charge) => ({
    key: charge.chargeId,
    kind: charge.kind === 'PERIODIC' ? null : arLabels.feeChargeKind[charge.kind],
    place:
      charge.unitCode || charge.propertyNumber ? { unitCode: charge.unitCode, propertyNumber: charge.propertyNumber } : null,
    units:
      charge.unitCode || charge.propertyNumber
        ? []
        : charge.units.map((unit) => ({ unitCode: unit.unitCode, propertyNumber: unit.propertyNumber })),
    period: charge.periodKey,
    part: charge.part.denominator > 1 ? `${charge.part.numerator}/${charge.part.denominator}` : null,
    amount: charge.amount,
    remaining: charge.status === 'OPEN' && charge.paid > 0 ? charge.owed : null,
    status: charge.status === 'OPEN' ? null : arLabels.feeChargeStatus[charge.status],
    penaltyNote: charge.penalty ? RECEIPT_CHARGE_WORDS.penalty(charge.penalty) : null,
  }));
}
