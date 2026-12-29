import type {
  AnalyticsKpi,
  AnalyticsMetricId,
} from "@vitnode/api/lib/analytics/contract";

import { countAnalyticsDays } from "@vitnode/api/lib/analytics/range";
import { cn } from "cn";
import { useTranslations } from "use-intl";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { SlidingNumber } from "@/components/ui/sliding-number";

import { AnalyticsDelta } from "./delta";
import { OVERDUE_BIN } from "./distribution-panel";
import { useAnalyticsFormat, useAnalyticsText } from "./format";
import { useAnalyticsReport } from "./report-context";

const AnalyticsKpiValue = ({
  className,
  kpi: { current, unit },
}: {
  className?: string;
  kpi: AnalyticsKpi;
}) => {
  const format = useAnalyticsFormat();
  const text = useAnalyticsText();

  return (
    <span
      className={cn(
        "font-semibold tracking-tight wrap-anywhere tabular-nums",
        unit === "seconds" ? "text-xl @2xl/report:text-2xl" : "text-2xl",
        className,
      )}
    >
      {current.value !== null && unit !== "seconds" ? (
        <SlidingNumber
          formatter={format.numberFormat(unit, current.value)}
          value={current.value}
        />
      ) : (
        // The caption below says why there is no value.
        <span aria-hidden={current.value === null}>
          {text.value(unit, current)}
        </span>
      )}
    </span>
  );
};

const RETENTION_DAYS: Partial<Record<AnalyticsMetricId, number>> = {
  retention_d1: 1,
  retention_d7: 7,
  retention_d30: 30,
};

/** What a value is out of, or why there is none. */
const useKpiCaption = () => {
  const t = useTranslations("admin.analytics.kpi");
  const format = useAnalyticsFormat();
  const text = useAnalyticsText();
  const { has } = useTranslations() as unknown as {
    has: (key: string) => boolean;
  };
  const { data, plugin, label } = useAnalyticsReport();

  return ({ current, id, unit }: AnalyticsKpi): string[] => {
    const day = !plugin && RETENTION_DAYS[id];
    if (current.value === null) {
      return [
        day && current.reason === "immature"
          ? t("not_reached", { day })
          : text.reason(current.reason),
      ];
    }
    if (plugin) {
      const { numerator, denominator } = current;
      if (!has(`${plugin.namespace}.captions.${id}`)) return [];
      return [
        label(`captions.${id}`, {
          count: denominator ?? 0,
          numerator: format.count(numerator ?? 0),
          denominator: format.count(denominator ?? 0),
          share: format.percent(
            denominator ? (numerator ?? 0) / denominator : 0,
          ),
        }),
      ];
    }
    if (id === "reports_backlog") {
      const overdue = data.distributions
        .flatMap(({ bins }) => bins)
        .find(bin => bin.id === OVERDUE_BIN)?.count;

      return [
        ...(overdue ? [t("overdue", { count: overdue })] : []),
        t("now_reports"),
      ];
    }
    const { denominator, numerator } = current;
    if (denominator === null) return [];
    if (unit === "seconds") return [t("reports", { count: denominator })];
    return numerator === null
      ? []
      : [
          t("ratio", {
            denominator: format.count(denominator),
            numerator: format.count(numerator),
          }),
        ];
  };
};

/** Counted once per member over the whole period, unlike the daily chart. */
const DISTINCT_METRICS: ReadonlySet<AnalyticsMetricId> = new Set([
  "active_members",
  "contributors",
]);

/**
 * A headline number, what it is out of, how it moved and what it moved from.
 * Daily to monthly active is one day against another, so it moves without a
 * verdict: a weekday next to a Sunday is neither better nor worse.
 */
export const AnalyticsKpiBody = ({ kpi }: { kpi: AnalyticsKpi }) => {
  const t = useTranslations("admin.analytics.kpi");
  const format = useAnalyticsFormat();
  const text = useAnalyticsText();
  const caption = useKpiCaption();
  const { data, plugin } = useAnalyticsReport();
  const days = countAnalyticsDays(data.range);
  const { current, id, previous, unit } = kpi;
  const isLastDay = !plugin && id === "dau_mau";
  const scope = isLastDay
    ? t("on_date", { date: format.day(data.range.end) })
    : !plugin && DISTINCT_METRICS.has(id)
      ? t("in_days", { days })
      : null;

  return (
    <>
      <span className="flex flex-wrap items-baseline gap-x-1.5">
        <AnalyticsKpiValue kpi={kpi} />
        {scope !== null && current.value !== null ? (
          <span className="text-muted-foreground text-xs">{scope}</span>
        ) : null}
      </span>
      {caption(kpi).map(line => (
        <span className="text-muted-foreground text-xs text-pretty" key={line}>
          {line}
        </span>
      ))}
      {current.value === null ? null : (
        <AnalyticsDelta
          {...kpi}
          polarity={isLastDay ? "neutral" : kpi.polarity}
        />
      )}
      {previous && previous.value !== null ? (
        <span className="text-muted-foreground text-xs text-pretty">
          {isLastDay && data.previousRange
            ? t("previous_last", {
                date: format.day(data.previousRange.end),
                value: text.value(unit, previous),
              })
            : t("previous", { days, value: text.value(unit, previous) })}
        </span>
      ) : null}
    </>
  );
};

/** The report's headline numbers. */
export const AnalyticsKpiCards = () => {
  const { data, label } = useAnalyticsReport();

  return (
    <ul
      className={cn(
        // An odd card out takes the whole row on a phone.
        "grid grid-cols-1 gap-3 @xs/report:grid-cols-2 @2xl/report:gap-4 @max-2xl/report:[&>li:last-child:nth-child(odd)]:col-span-full",
        data.kpis.length === 3
          ? "@2xl/report:grid-cols-3"
          : data.kpis.length === 5
            ? "@2xl/report:grid-cols-3 @5xl/report:grid-cols-5"
            : "@4xl/report:grid-cols-4",
      )}
    >
      {data.kpis.map(kpi => (
        <Card key={kpi.id} render={<li />} size="sm">
          <CardHeader>
            <CardTitle render={<h2 />}>{label(`metrics.${kpi.id}`)}</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-1">
            <AnalyticsKpiBody kpi={kpi} />
          </CardContent>
        </Card>
      ))}
    </ul>
  );
};
