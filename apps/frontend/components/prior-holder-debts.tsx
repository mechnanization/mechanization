"use client";

import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { ExternalLink } from "lucide-react";
import { getLabels, type PriorHolderDebt } from "@mechanization/shared-schemas";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Money } from "@/components/ui/money";
import { ChargeUnitPlace } from "@/components/bill-charge-lines";

/**
 * «ديون على الوحدة من مالك سابق» (D15, BF-14, plan §3.1): the open charges on a flat
 * this person owns now, owed by somebody who no longer holds it — a seller whose
 * buyer skipped «براءة ذمة», a tenant who left owing. Never this person's debt and
 * never in their totals; listed because the flat cannot be cleared until they are
 * paid, and anyone may pay them at the office (BF-13).
 *
 * The list only: the staff file and «ملفّي» each frame it with their own heading and
 * words. Who owes each line is drawn only when the read carries it (`liable`) — the
 * staff file's does, the portal's never does (O2). `billHref` links a line to its
 * bill for a screen that may open it.
 */
export function PriorHolderDebtList({
  debts,
  billHref,
  className,
}: {
  debts: readonly PriorHolderDebt[];
  billHref?: (debt: PriorHolderDebt) => string | null;
  className?: string;
}): React.JSX.Element | null {
  const t = useTranslations("priorHolderDebts");
  const locale = useLocale();
  if (debts.length === 0) return null;
  const labels = getLabels(locale);
  const currencies = new Set(debts.map((debt) => debt.currency));
  const [onlyCurrency] = currencies;
  const total = currencies.size === 1 ? debts.reduce((sum, debt) => sum + debt.owed, 0) : null;

  return (
    <div className={cn("divide-y", className)}>
      <ul className="divide-y">
        {debts.map((debt) => {
          const href = billHref?.(debt) ?? null;
          return (
            <li
              key={debt.chargeId}
              className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
            >
              <div className="min-w-0 space-y-1">
                <p className="break-words text-sm font-medium">{debt.title}</p>
                <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
                  {debt.kind !== "PERIODIC" ? (
                    <Badge variant={debt.kind === "LATE_PENALTY" || debt.kind === "FINE" ? "soft-destructive" : "soft-info"}>
                      {labels.feeChargeKind[debt.kind]}
                    </Badge>
                  ) : null}
                  <ChargeUnitPlace unitCode={debt.unitCode} propertyNumber={debt.propertyNumber} />
                  <span>
                    {t("period")}{" "}
                    <bdi dir="ltr" className="tabular-nums">
                      {debt.periodKey}
                    </bdi>
                  </span>
                  {debt.invoiceNumber ? (
                    <bdi dir="ltr" className="font-mono">
                      {debt.invoiceNumber}
                    </bdi>
                  ) : null}
                </p>
                {debt.liable ? (
                  <p className="text-xs text-muted-foreground">{t("owedBy", { name: debt.liable.name })}</p>
                ) : null}
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-2">
                <Money amount={debt.owed} currency={debt.currency} exact className="text-sm font-semibold" />
                {href ? (
                  <Link href={href} className={buttonVariants({ size: "sm", variant: "outline" })}>
                    <ExternalLink className="size-4" aria-hidden />
                    {t("openBill")}
                  </Link>
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>
      {total !== null && debts.length > 1 ? (
        <p className="flex items-center justify-between gap-3 py-3 text-sm font-semibold">
          <span>{t("total")}</span>
          <Money amount={total} currency={onlyCurrency} exact />
        </p>
      ) : null}
    </div>
  );
}
