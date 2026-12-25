import type {
  AnalyticsPolarity,
  AnalyticsUnit,
  AnalyticsValue,
} from "@vitnode/api/lib/analytics/contract";

import {
  ArrowDownRightIcon,
  ArrowUpRightIcon,
} from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import { useTranslations } from "use-intl";

import { compareAnalyticsValues } from "./compare";
import { useAnalyticsText } from "./format";

/**
 * How a table cell moved, with what it moved from: next to "1", a fall of 100%
 * is not alarming. Without a color, so a long table stays calm; a table read
 * for what needs attention can have the bad moves named with `marksWorse`.
 */
export const AnalyticsRowChange = ({
  current,
  marksWorse = false,
  polarity,
  previous,
  unit,
}: {
  current: AnalyticsValue;
  marksWorse?: boolean;
  polarity: AnalyticsPolarity;
  previous: AnalyticsValue | null;
  unit: AnalyticsUnit;
}) => {
  const t = useTranslations("admin.analytics.change");
  const text = useAnalyticsText();
  const change = compareAnalyticsValues({ current, polarity, previous, unit });
  const isWorse =
    change.kind === "change"
      ? change.tone === "bad"
      : change.kind === "new" && polarity === "down";
  // Nothing before and nothing now is not worth a line.
  if (
    change.kind === "off" ||
    current.value === null ||
    (current.value === 0 && previous?.value === 0)
  ) {
    return null;
  }

  return (
    <span className="text-muted-foreground text-xs whitespace-nowrap tabular-nums max-sm:whitespace-normal">
      {change.kind === "change" && previous ? (
        t("from", {
          change: text.changeShort(change, unit, previous),
          previous: text.value(unit, previous),
        })
      ) : change.kind === "unknown" ? (
        <>
          <span aria-hidden="true">—</span>
          <span className="sr-only">{t("unknown")}</span>
        </>
      ) : (
        text.change(change, unit)
      )}
      {marksWorse && isWorse ? (
        <>
          {" · "}
          <span className="text-foreground font-medium">{t("bad")}</span>
        </>
      ) : null}
    </span>
  );
};

/**
 * How a value moved. "Worse" is always written out, not left to the color;
 * "better" only where the good direction is down, and for a screen reader.
 */
export const AnalyticsDelta = ({
  className,
  current,
  polarity,
  previous,
  unit,
}: {
  className?: string;
  current: AnalyticsValue;
  polarity: AnalyticsPolarity;
  previous: AnalyticsValue | null;
  unit: AnalyticsUnit;
}) => {
  const t = useTranslations("admin.analytics.change");
  const text = useAnalyticsText();
  const change = compareAnalyticsValues({ current, polarity, previous, unit });

  if (change.kind === "off") return null;

  if (change.kind === "unknown") {
    return (
      <span className={cn("text-muted-foreground text-xs", className)}>
        <span aria-hidden="true">—</span>
        <span className="sr-only">{t("unknown")}</span>
      </span>
    );
  }

  if (change.kind !== "change") {
    return (
      <span
        className={cn(
          "text-xs font-medium",
          change.kind === "new" ? "text-foreground" : "text-muted-foreground",
          className,
        )}
      >
        {t(change.kind)}
      </span>
    );
  }

  const isUp = change.difference > 0;
  const Icon = isUp ? ArrowUpRightIcon : ArrowDownRightIcon;

  return (
    <span
      className={cn(
        "inline-flex items-start gap-1 text-xs font-medium text-pretty tabular-nums",
        change.tone === "good" && "text-success",
        change.tone === "bad" && "text-destructive",
        change.tone === "neutral" && "text-foreground",
        className,
      )}
    >
      <Icon aria-hidden className="mt-px size-3.5 shrink-0" />
      <span className="min-w-0 wrap-normal">
        {text.change(change, unit)}
        {change.tone === "neutral" ? null : (
          <span
            className={
              change.tone === "bad" || polarity === "down"
                ? undefined
                : "sr-only"
            }
          >
            {" "}
            {t(change.tone)}
          </span>
        )}
      </span>
    </span>
  );
};
