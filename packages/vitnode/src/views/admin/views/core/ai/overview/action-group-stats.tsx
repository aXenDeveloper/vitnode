import { useTranslations } from "use-intl";

import { SlidingNumber } from "@/components/ui/sliding-number";

import type { AiUsageTotals } from "../ai-query";

import { useOverviewFormat } from "./overview-format";
import {
  AI_METRIC_SPEC,
  AI_OVERVIEW_METRICS,
  metricValue,
} from "./overview-metrics";

/** The six usage metrics of one action. Without `totals` it never ran. */
export const ActionGroupStats = ({ totals }: { totals?: AiUsageTotals }) => {
  const t = useTranslations("admin.ai");
  const fmt = useOverviewFormat();
  const missing = totals ? totals.operations - totals.knownOperations : 0;
  return (
    <div className="@container/stats flex min-w-0 flex-col gap-2">
      <dl className="grid grid-cols-2 gap-3 @sm/stats:grid-cols-3 @3xl/stats:grid-cols-6">
        {AI_OVERVIEW_METRICS.map(key => {
          const spec = AI_METRIC_SPEC[key];
          const value = totals ? metricValue(key, totals) : 0;
          const unknown =
            (key === "spend" || key === "per_run") &&
            missing > 0 &&
            !totals?.knownOperations;
          return (
            <div key={key} className="min-w-0">
              <dt className="text-muted-foreground text-xs">
                {t(`overview.metrics.${key}`)}
              </dt>
              <dd className="text-base font-semibold wrap-anywhere tabular-nums">
                {unknown ? (
                  t("cost.unknown")
                ) : !totals?.operations && spec.ratio ? (
                  "—"
                ) : (
                  <SlidingNumber
                    value={value}
                    formatter={fmt.numberFormat(spec.format, value)}
                  />
                )}
              </dd>
            </div>
          );
        })}
      </dl>
      {missing > 0 ? (
        <span className="text-warn text-sm">
          {t("overview.groups.unpriced")} · <SlidingNumber value={missing} />
        </span>
      ) : null}
    </div>
  );
};
