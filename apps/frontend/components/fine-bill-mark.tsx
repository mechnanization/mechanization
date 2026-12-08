"use client";

import { useLocale, useTranslations } from "next-intl";
import { violationTypeName, type BillFineView } from "@mechanization/shared-schemas";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";

/**
 * What marks a bill as a violation fine wherever a bill is shown (0130, BF-41; docs/billing-charges-plan.md §7): the
 * «غرامة مخالفة» chip, the type of the violation and the number of the report or decision it rests on, the «FIN-» number
 * and the property it is tied to. It renders nothing for a bill that is not a fine, so a list can mount it on every
 * row, as `ArrearsBillMark` is. Used by the staff screens and the portal alike, so it reads the locale itself.
 */
export function FineBillMark({
  fine,
  invoiceNumber,
  className,
}: {
  fine: BillFineView | null | undefined;
  /** The bill's own number: the fine's «FIN-…», shown as a code when the screen does not show it elsewhere. */
  invoiceNumber?: string | null;
  className?: string;
}): React.JSX.Element | null {
  const t = useTranslations("fineBill");
  const locale = useLocale();
  if (!fine) return null;

  const property = [fine.unitCode, fine.propertyNumber ? t("parcel", { number: fine.propertyNumber }) : null]
    .filter(Boolean)
    .join(" · ");

  return (
    <span className={cn("inline-flex flex-wrap items-center gap-x-2 gap-y-1", className)}>
      <Badge variant="soft-warning">{t("tag")}</Badge>
      <span className="text-xs text-muted-foreground">
        {t("summary", {
          type: violationTypeName({ nameAr: fine.typeNameAr, nameEn: fine.typeNameEn }, locale),
          reference: fine.referenceNumber,
        })}
      </span>
      {property ? <span className="text-xs text-muted-foreground">{property}</span> : null}
      {invoiceNumber ? (
        <bdi dir="ltr" className="font-mono text-xs text-muted-foreground">
          {invoiceNumber}
        </bdi>
      ) : null}
    </span>
  );
}
