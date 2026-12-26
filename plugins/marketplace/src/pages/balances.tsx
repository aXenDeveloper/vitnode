import { ChartBarIcon, CoinsIcon, WalletIcon } from "@phosphor-icons/react/ssr";
import { SlidingNumber } from "@vitnode/core/components/ui/sliding-number";
import { useMemo } from "react";
import { useLocale } from "use-intl";

import type { Finance } from "./financial-data";

import { small, useText } from "./shared";
export const MoneyTotal = ({
  amount,
  currency,
}: {
  amount: number;
  currency: string;
}) => {
  const locale = useLocale();
  const formatter = useMemo(
    () => new Intl.NumberFormat(locale, { style: "currency", currency }),
    [locale, currency],
  );
  return <SlidingNumber formatter={formatter} value={amount / 100} />;
};

export const Balances = ({ balances }: { balances: Finance["balances"] }) => {
  const t = useText();
  return balances.map(b => {
    return (
      <dl
        key={b.currency}
        className="bg-card text-card-foreground grid min-w-0 divide-y rounded-xl border shadow-xs md:grid-cols-3 md:divide-x md:divide-y-0"
      >
        {(
          [
            ["gross", ChartBarIcon],
            ["fees", CoinsIcon],
            ["available", WalletIcon],
          ] as const
        ).map(([field, Icon]) => (
          <div
            className="flex min-w-0 flex-wrap items-center justify-between gap-2 p-4 md:flex-col md:items-start md:p-5"
            key={field}
          >
            <dt className={small + " flex items-center gap-2"}>
              <Icon aria-hidden className="size-5" weight="duotone" />
              {t(field)}
            </dt>
            <dd className="text-xl font-semibold tracking-tight tabular-nums lg:text-2xl">
              <MoneyTotal amount={b[field]} currency={b.currency} />
            </dd>
          </div>
        ))}
      </dl>
    );
  });
};
