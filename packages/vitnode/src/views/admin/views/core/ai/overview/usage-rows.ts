import React from "react";
import { useTranslations } from "use-intl";

import {
  translateAiActionText,
  type AiActionTranslate,
} from "@/lib/ai/action-text";

import type {
  AdminAiOverview,
  AiUsageEntity,
  AiUsageTotals,
} from "../ai-query";

import {
  AI_METRIC_SPEC,
  metricValue,
  type AiOverviewMetric,
} from "./overview-metrics";

export type UsageGroup = "action" | "model";
export type RankedMetric = "spend" | "runs" | "tokens";
export const USAGE_COLORS = [
  "var(--chart-1)",
  "var(--chart-2)",
  "var(--chart-4)",
  "var(--chart-3)",
  "var(--chart-5)",
];
export interface UsageRow extends AiUsageEntity {
  title: string | null;
}

export const hasNoPrice = (totals: AiUsageTotals) =>
  totals.operations > 0 && totals.knownOperations === 0;

// Ratios without a denominator and costs without a price have no value to compare.
export const comparableValue = (
  metric: AiOverviewMetric,
  totals: AiUsageTotals,
) => {
  if (!totals.operations && AI_METRIC_SPEC[metric].ratio) return null;
  if ((metric === "spend" || metric === "per_run") && hasNoPrice(totals))
    return null;
  return metricValue(metric, totals);
};

export const useUsageRows = ({
  data,
  group,
  describeAction,
  describeModel,
}: {
  data: AdminAiOverview;
  group: UsageGroup;
  describeAction: (key: string) => string | null;
  describeModel: (key: string) => string | null;
}): UsageRow[] => {
  const t = useTranslations() as unknown as AiActionTranslate;
  const entities = group === "model" ? data.byModel : data.byAction;
  return React.useMemo(
    () =>
      entities
        .filter(r => r.current.operations || r.previous.operations)
        .map(row => {
          if (group === "model")
            return { ...row, title: describeModel(row.key) };
          const title = describeAction(row.key);
          return {
            ...row,
            title: title ? translateAiActionText(t, title) : null,
          };
        }),
    [entities, group, describeAction, describeModel, t],
  );
};
