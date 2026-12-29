import type React from "react";

import {
  ArrowDownIcon,
  ArrowUpIcon,
  ListDashesIcon,
  MinusIcon,
} from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import { useTranslations } from "use-intl";

import { Card, CardContent, CardHeader, CardTitle } from "./card";
import { FEEDBACK_TONE_TEXT } from "./feedback-tone";

/** One metric and its change over the reporting period. */
export interface MetricChange {
  /** Describe the trend in words. The arrow is decorative. */
  change: React.ReactNode;
  /** Defaults to up for good, down for bad and flat for neutral. */
  direction?: "down" | "flat" | "up";
  /** Unique metric name, also used to identify the row across updates. */
  label: string;
  /** Whether the outcome is favorable, independent of the arrow direction. */
  tone: "bad" | "good" | "neutral";
}

/** Content and layout of a short dashboard recap. */
export interface ChangeSummaryProps {
  /** Metrics in display order. */
  changes: readonly MetricChange[];
  /** Extra classes for the outer card. */
  className?: string;
  /** Decorative heading icon. Pass null to omit it. */
  icon?: React.ReactNode;
  /** Comparison window displayed beside the heading. */
  period?: string;
  /** Localized heading. Defaults to “What’s changed”. */
  title?: string;
}

const trends = {
  good: {
    icon: ArrowUpIcon,
    color: cn("bg-success-soft", FEEDBACK_TONE_TEXT.success),
  },
  bad: {
    icon: ArrowDownIcon,
    color: cn("bg-destructive-soft", FEEDBACK_TONE_TEXT.destructive),
  },
  neutral: { icon: MinusIcon, color: "bg-muted text-muted-foreground" },
};

const directions = { up: ArrowUpIcon, down: ArrowDownIcon, flat: MinusIcon };

/**
 * Pairs each metric with a short explanation of what changed.
 * @example
 * <ChangeSummary period="This week" changes={[
 *   { label: "Open reports", change: "Down from 12 to 5", tone: "good", direction: "down" },
 * ]} />
 */
export const ChangeSummary = ({
  changes,
  className,
  title,
  period,
  icon = <ListDashesIcon />,
}: ChangeSummaryProps) => {
  const t = useTranslations("core.global.card");
  return (
    <Card className={className}>
      <CardHeader className="flex flex-wrap items-center justify-between py-2.5">
        <CardTitle className="text-primary dark:text-foreground flex min-w-0 items-center gap-1.5">
          {icon != null && (
            <span aria-hidden="true" className="shrink-0 [&>svg]:size-4">
              {icon}
            </span>
          )}
          {title ?? t("changed")}
        </CardTitle>
        {period && (
          <span className="text-muted-foreground text-xs">{period}</span>
        )}
      </CardHeader>
      <CardContent className="@container/summary p-0">
        <dl className="divide-border divide-y">
          {changes.map(({ label, change, tone, direction }) => {
            const Arrow = direction ? directions[direction] : trends[tone].icon;

            return (
              <div
                className="grid grid-cols-1 items-center gap-x-3 gap-y-1 px-(--card-spacing) py-3 leading-relaxed @sm/summary:grid-cols-[2fr_3fr]"
                key={label}
              >
                <dt className="font-medium">{label}</dt>
                <dd className="text-muted-foreground flex min-w-0 items-start gap-2 tabular-nums">
                  <span
                    className={cn(
                      "grid size-5 shrink-0 place-items-center rounded-sm",
                      trends[tone].color,
                    )}
                  >
                    <Arrow aria-hidden="true" className="size-3.5" />
                  </span>
                  <span className="min-w-0">{change}</span>
                </dd>
              </div>
            );
          })}
        </dl>
      </CardContent>
    </Card>
  );
};
