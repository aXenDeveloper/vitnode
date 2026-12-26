import type { AnalyticsUnit } from "@vitnode/api/lib/analytics/contract";

import { SlidingNumber } from "@/components/ui/sliding-number";

import { useAnalyticsFormat } from "./format";

/** A number that rolls when its report changes. A duration has words, so it can't. */
export const AnalyticsNumber = ({
  unit,
  value,
}: {
  unit: AnalyticsUnit;
  value: number;
}) => {
  const format = useAnalyticsFormat();

  return unit === "seconds" ? (
    format.duration(value)
  ) : (
    <SlidingNumber
      // Copying a table takes the hidden plain number, not digit by digit.
      className="h-lh [&>[aria-hidden]]:select-none"
      formatter={format.numberFormat(unit, value)}
      value={value}
    />
  );
};
