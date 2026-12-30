import { CompactBreakdown } from "@vitnode/core/components/ui/compact-breakdown";
import { useState } from "react";

const currency = new Intl.NumberFormat("en-US", {
  currency: "USD",
  maximumFractionDigits: 0,
  style: "currency",
});

const periods = [
  {
    id: "week",
    label: "7d",
    delta: -3.4,
    values: [4320, 3720, 1680, 2190, 930],
  },
  {
    id: "month",
    label: "30d",
    delta: 8.1,
    values: [16900, 18400, 7300, 9800, 5200],
  },
  {
    id: "quarter",
    label: "90d",
    delta: 12.6,
    values: [46400, 43900, 28700, 24200, 18200],
  },
];

const channels = ["Direct", "Organic search", "Referrals", "Social", "Email"];

const CompactBreakdownExample = () => {
  const [period, setPeriod] = useState("month");
  const current = periods.find(option => option.id === period) ?? periods[0];

  return (
    <CompactBreakdown
      className="not-prose"
      delta={current.delta}
      formatter={currency}
      items={channels.map((label, index) => ({
        label,
        value: current.values[index],
      }))}
      largestLabel="Top channel"
      onPeriodChange={setPeriod}
      period={period}
      periods={periods}
      title="Revenue by channel"
      totalLabel="Total revenue"
    />
  );
};

export default CompactBreakdownExample;
