"use client";

import { useLocale, useTranslations } from "next-intl";
import { getLabels, type BillChargeLine } from "@mechanization/shared-schemas";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Money } from "@/components/ui/money";

/**
 * A bill's lines (0129, BF-14): one row per charge — where it falls (the unit and
 * its رقم العقار, or a person-level charge's units), its period, the holder's part
 * when it is shared, a chip for any kind but the period's own fee, and its amount
 * with what it still owes. The answer to «على شو هالفاتورة؟» once a bill groups
 * several units or years.
 *
 * Renders nothing for a bill with no charges (one raised before 0129, an «ARR-»
 * bill, a request's fee), which `assessment` and `ArrearsBillMark` explain, so a
 * list can mount it on every row. Used by the staff screens and the portal alike,
 * so it reads the locale itself. It names nobody: a charge's liable person is the
 * bill's own citizen.
 *
 * `action` draws something at the end of a line — the counter page's «شطب» of one
 * charge (BF-79), a late penalty's among them (BF-44) — or null for a line that takes
 * none. The portal passes none, and `explainPenalty` instead.
 */
export function BillChargeLines({
  charges,
  className,
  action,
  explainPenalty = false,
}: {
  charges: readonly BillChargeLine[] | null | undefined;
  className?: string;
  action?: (charge: BillChargeLine) => React.ReactNode;
  /** The portal: one sentence under the lines citing the law behind a late penalty (BF-44). */
  explainPenalty?: boolean;
}): React.JSX.Element | null {
  const t = useTranslations("billCharges");
  const tCommon = useTranslations("common");
  const locale = useLocale();
  if (!charges || charges.length === 0) return null;
  const labels = getLabels(locale);
  const separator = tCommon("listSeparator");

  return (
    <ul aria-label={t("listLabel")} className={cn("space-y-1", className)}>
      {charges.map((charge) => {
        const where = chargePlace(charge, t, separator);
        const partShared = charge.part.denominator > 1;
        const partlyPaid = charge.status === "OPEN" && charge.paid > 0;
        return (
          <li
            key={charge.chargeId}
            className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 text-xs text-muted-foreground"
          >
            <span className="inline-flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
              {charge.kind !== "PERIODIC" ? (
                <Badge variant={charge.kind === "LATE_PENALTY" || charge.kind === "FINE" ? "soft-destructive" : "soft-info"}>
                  {labels.feeChargeKind[charge.kind]}
                </Badge>
              ) : null}
              {where ? <span className="break-words">{where}</span> : null}
              <span>
                {t("period")}{" "}
                <bdi dir="ltr" className="tabular-nums">
                  {charge.periodKey}
                </bdi>
              </span>
              {partShared ? (
                <span>
                  {t("part")}{" "}
                  <bdi dir="ltr" className="tabular-nums">
                    {charge.part.numerator}/{charge.part.denominator}
                  </bdi>
                </span>
              ) : null}
            </span>
            <span className="inline-flex flex-wrap items-baseline gap-x-2">
              <Money amount={charge.amount} exact className="text-foreground" />
              {partlyPaid ? (
                <span>
                  {t("remaining")} <Money amount={charge.owed} exact />
                </span>
              ) : charge.status !== "OPEN" ? (
                <span className={charge.status === "PAID" ? "text-success" : undefined}>
                  {labels.feeChargeStatus[charge.status]}
                </span>
              ) : null}
              {action ? action(charge) : null}
            </span>
            {charge.penalty ? <PenaltyReading penalty={charge.penalty} /> : null}
          </li>
        );
      })}
      {explainPenalty && charges.some((charge) => charge.penalty) ? (
        <li className="text-xs text-muted-foreground">
          {t("penaltyLaw", { rate: charges.find((charge) => charge.penalty)!.penalty!.ratePercent })}
        </li>
      ) : null}
    </ul>
  );
}

/** Under a late penalty: its months and rate, the last day without one, and whether it still grows (art. 109, BF-44). */
function PenaltyReading({ penalty }: { penalty: NonNullable<BillChargeLine["penalty"]> }): React.JSX.Element {
  const t = useTranslations("billCharges");
  return (
    <span className="basis-full space-x-2 text-xs text-muted-foreground rtl:space-x-reverse">
      <span>{t("penaltyReading", { months: penalty.months, rate: penalty.ratePercent })}</span>
      <span>
        {t("penaltyDeadline")}{" "}
        <bdi dir="ltr" className="whitespace-nowrap tabular-nums">
          {penalty.deadline}
        </bdi>
      </span>
      <span className={penalty.frozen ? "text-success" : "text-destructive"}>
        {penalty.frozen ? t("penaltyFrozen") : t("penaltyGrowing")}
      </span>
    </span>
  );
}

type ChargeWords = ReturnType<typeof useTranslations<"billCharges">>;

/** «وحدة B1-3 · عقار 1234», or a person-level charge's units; null when the charge names no place. */
function chargePlace(charge: BillChargeLine, t: ChargeWords, separator: string): React.ReactNode {
  if (charge.unitCode || charge.propertyNumber) {
    return unitPlace(charge.unitCode, charge.propertyNumber, t);
  }
  if (charge.units.length === 0) return null;
  return (
    <>
      {t("units", { count: charge.units.length })}
      {": "}
      {charge.units.map((unit, index) => (
        <span key={`${unit.propertyNumber ?? ""}:${unit.unitCode ?? ""}:${index}`}>
          {index > 0 ? separator : null}
          {unitPlace(unit.unitCode, unit.propertyNumber, t)}
        </span>
      ))}
    </>
  );
}

/** Where one charge falls — its unit, or a person-level charge's units — in the words of a bill's lines; null when it names none. */
export function ChargePlace({ charge }: { charge: BillChargeLine }): React.JSX.Element | null {
  const t = useTranslations("billCharges");
  const tCommon = useTranslations("common");
  const where = chargePlace(charge, t, tCommon("listSeparator"));
  return where ? <span className="break-words">{where}</span> : null;
}

/** «وحدة B1-3 · عقار 1234» for one charge's unit, in the words of a bill's lines. */
export function ChargeUnitPlace({
  unitCode,
  propertyNumber,
}: {
  unitCode: string | null;
  propertyNumber: string | null;
}): React.JSX.Element | null {
  const t = useTranslations("billCharges");
  if (!unitCode && !propertyNumber) return null;
  return <span className="break-words">{unitPlace(unitCode, propertyNumber, t)}</span>;
}

function unitPlace(unitCode: string | null, propertyNumber: string | null, t: ChargeWords): React.ReactNode {
  return (
    <>
      {unitCode ? (
        <>
          {t("unit")}{" "}
          <bdi dir="ltr" className="font-mono">
            {unitCode}
          </bdi>
        </>
      ) : null}
      {unitCode && propertyNumber ? " · " : null}
      {propertyNumber ? (
        <>
          {t("property")}{" "}
          <bdi dir="ltr" className="tabular-nums">
            {propertyNumber}
          </bdi>
        </>
      ) : null}
    </>
  );
}
