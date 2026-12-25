import type {
  AnalyticsPolarity,
  AnalyticsReason,
  AnalyticsUnit,
  AnalyticsValue,
} from "@vitnode/api/lib/analytics/contract";

import { shownSeconds } from "./duration";

export type AnalyticsTone = "bad" | "good" | "neutral";

export type AnalyticsChange =
  | {
      /** `current - previous` in the metric's unit; percentage points for a ratio. */
      difference: number;
      kind: "change";
      /** Relative change, or `null` for ratios and a zero baseline. */
      ratio: null | number;
      tone: AnalyticsTone;
    }
  | { kind: "new" | "none" | "off" }
  | { kind: "unknown"; reason: AnalyticsReason | null };

/** A ratio is shown to a tenth of a percent. */
const RATIO_STEPS = 1000;

/** The value as it is written, so the difference beside it always adds up. */
const shownValue = (unit: AnalyticsUnit, value: number): number =>
  unit === "seconds"
    ? shownSeconds(value)
    : unit === "ratio"
      ? Math.round(value * RATIO_STEPS)
      : value;

/**
 * How a value moved against the period before. A count that grew from zero is
 * `new`: there is no percentage of nothing. Ratios move in percentage points,
 * so a zero baseline is an ordinary change for them.
 */
export const compareAnalyticsValues = ({
  current,
  polarity,
  previous,
  unit,
}: {
  current: AnalyticsValue;
  polarity: AnalyticsPolarity;
  previous: AnalyticsValue | null | undefined;
  unit: AnalyticsUnit;
}): AnalyticsChange => {
  if (!previous) return { kind: "off" };
  if (current.value === null || previous.value === null) {
    return { kind: "unknown", reason: previous.reason ?? current.reason };
  }
  const from = shownValue(unit, previous.value);
  const moved = shownValue(unit, current.value) - from;
  if (moved === 0) return { kind: "none" };
  const difference = unit === "ratio" ? moved / RATIO_STEPS : moved;
  if (unit === "count" && previous.value === 0) return { kind: "new" };

  return {
    difference,
    kind: "change",
    ratio: unit === "ratio" || from === 0 ? null : difference / from,
    tone:
      polarity === "neutral"
        ? "neutral"
        : difference > 0 === (polarity === "up")
          ? "good"
          : "bad",
  };
};
