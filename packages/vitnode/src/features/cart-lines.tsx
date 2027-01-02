import type { CartLine, ColumnSpec } from "@vitnode/api/features/columns";

import { sum } from "@vitnode/api/features/columns";
import React from "react";
import { useLocale, useTranslations } from "use-intl";

import { SlidingNumber } from "@/components/ui/sliding-number";

/** How the visitor's language writes a price of this column. */
export const moneyFormat = (
  locale: string,
  { currency, decimals = 2 }: ColumnSpec = { kind: "number" },
): Intl.NumberFormat =>
  new Intl.NumberFormat(locale, {
    maximumFractionDigits: decimals,
    minimumFractionDigits: decimals,
    ...(currency === undefined ? {} : { currency, style: "currency" }),
  });

/** A price in the currency of the products, `price` being their column for it. */
export const Money = ({
  amount,
  price,
}: {
  amount: number;
  price: ColumnSpec | undefined;
}) => {
  const locale = useLocale();
  const formatter = React.useMemo(
    () => moneyFormat(locale, price),
    [locale, price],
  );

  return <SlidingNumber formatter={formatter} value={amount} />;
};

/** What was ordered, with the prices of then. */
export const CartLines = ({
  hasTotal,
  lines,
  price,
}: {
  hasTotal: boolean;
  lines: readonly CartLine[];
  price: ColumnSpec | undefined;
}) => {
  const t = useTranslations("core.features.cart");

  return (
    <ul className="divide-y text-sm">
      {lines.map(line => (
        <li
          className="flex items-baseline justify-between gap-3 py-1.5"
          key={line.id}
        >
          <span className="min-w-0 wrap-break-word">
            <span className="text-muted-foreground tabular-nums">
              {line.quantity} ×
            </span>{" "}
            {line.name}
          </span>
          {line.price !== null && (
            <span className="tabular-nums">
              <Money amount={line.price * line.quantity} price={price} />
            </span>
          )}
        </li>
      ))}
      {hasTotal && (
        <li className="flex justify-between gap-3 py-1.5 font-semibold">
          <span>{t("total")}</span>
          <span className="tabular-nums">
            <Money amount={sum(lines)} price={price} />
          </span>
        </li>
      )}
    </ul>
  );
};
