import { ChartBarIcon } from "@phosphor-icons/react/ssr";
import { useTranslations } from "use-intl";

import { EmptyMessage } from "@/components/ui/empty";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

import { AiDelta } from "./chart-parts";
import { useOverviewFormat } from "./overview-format";
import {
  AI_METRIC_SPEC,
  type AiOverviewMetric,
  measureValue,
} from "./overview-metrics";
import {
  comparableValue,
  USAGE_COLORS,
  type UsageGroup,
  type UsageRow,
} from "./usage-rows";

export const AiOverviewBreakdown = ({
  group,
  onGroupChange,
  metric,
  rows,
  compareLabel,
}: {
  group: UsageGroup;
  onGroupChange: (next: UsageGroup) => void;
  metric: AiOverviewMetric;
  rows: UsageRow[];
  compareLabel: string;
}) => {
  const t = useTranslations("admin.ai");
  const fmt = useOverviewFormat();
  const spec = AI_METRIC_SPEC[metric];
  const entities = rows
    .map(row => ({
      ...row,
      value: comparableValue(metric, row.current),
      before: comparableValue(metric, row.previous),
    }))
    .toSorted(
      (a, b) =>
        (b.value ?? -1) - (a.value ?? -1) ||
        (b.before ?? -1) - (a.before ?? -1),
    );
  const peak =
    spec.format === "percent"
      ? 1
      : entities.reduce(
          (max, row) => Math.max(max, row.value ?? 0, row.before ?? 0),
          0,
        ) || 1;
  const format =
    spec.format === "usd"
      ? fmt.numberFormat("usd", 0.001).format
      : fmt.metric(spec.format);
  const display = (value: number | null, operations: number) =>
    value === null ? (operations ? t("cost.unknown") : "—") : format(value);
  const label = spec.ratio
    ? t(`overview.metrics.${metric}`)
    : t(`overview.measure.${spec.measure}`);
  return (
    <section
      className="flex min-w-0 flex-col gap-3 border-t pt-4"
      aria-labelledby="usage-sources"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h4 id="usage-sources" className="text-sm font-semibold text-balance">
            {t("overview.breakdown.title")}
          </h4>
          <span className="text-muted-foreground text-xs">{compareLabel}</span>
        </div>
        <Tabs
          value={group}
          onValueChange={(v: unknown) => {
            if (v === "action" || v === "model") onGroupChange(v);
          }}
        >
          <TabsList aria-label={t("overview.breakdown.split")}>
            <TabsTrigger value="action">
              {t("overview.breakdown.by_action")}
            </TabsTrigger>
            <TabsTrigger value="model">
              {t("overview.breakdown.by_model")}
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </div>
      {entities.length === 0 ? (
        <EmptyMessage
          illustration="chart"
          icon={<ChartBarIcon aria-hidden weight="duotone" />}
        >
          {t("overview.breakdown.empty")}
        </EmptyMessage>
      ) : (
        <Table className="table-fixed">
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className="ps-0 @3xl/usage:w-1/3">
                {t(`overview.breakdown.${group}`)}
              </TableHead>
              <TableHead className="hidden @3xl/usage:table-cell">
                <span className="inline-flex items-center gap-1.5 whitespace-normal">
                  <span aria-hidden className="bg-foreground/70 h-2 w-0.5" />
                  {t("overview.breakdown.tick")}
                </span>
              </TableHead>
              <TableHead className="w-28 pe-0 text-end whitespace-normal @3xl/usage:pe-3">
                {label}
              </TableHead>
              <TableHead className="hidden w-28 text-end whitespace-normal @3xl/usage:table-cell">
                {t("overview.usage.previous")}
              </TableHead>
              <TableHead className="hidden w-28 pe-0 text-end @3xl/usage:table-cell">
                {t("overview.usage.change")}
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {entities.map((row, i) => {
              const delta =
                row.value !== null && row.before !== null ? (
                  <AiDelta
                    current={row.value}
                    previous={row.before}
                    tone={spec.tone}
                  />
                ) : (
                  <span className="text-muted-foreground text-xs">—</span>
                );
              const previous = display(row.before, row.previous.operations);
              const meter = (
                <span
                  aria-hidden
                  className="bg-muted relative flex h-2 w-full items-center rounded-full"
                >
                  {row.value !== null && row.value > 0 ? (
                    <span
                      className="h-full min-w-px rounded-full transition-[width] duration-200 motion-reduce:transition-none"
                      style={{
                        width: `${(row.value / peak) * 100}%`,
                        backgroundColor:
                          metric === "failure_rate"
                            ? "var(--destructive)"
                            : USAGE_COLORS[i % USAGE_COLORS.length],
                      }}
                    />
                  ) : null}
                  {row.before !== null && row.before > 0 ? (
                    <span
                      className="bg-foreground ring-popover absolute h-3 w-0.5 -translate-x-1/2 rounded-full ring-1 rtl:translate-x-1/2"
                      style={{
                        insetInlineStart: `${(100 * row.before) / peak}%`,
                      }}
                    />
                  ) : null}
                </span>
              );
              return (
                <TableRow key={row.key}>
                  <TableCell className="py-3 ps-0 whitespace-normal">
                    <div className="flex min-w-0 flex-col gap-1">
                      {row.title ? (
                        <span className="font-medium text-pretty wrap-anywhere">
                          {row.title}
                        </span>
                      ) : null}
                      <span
                        className="text-muted-foreground font-mono text-xs wrap-anywhere"
                        dir="auto"
                      >
                        {row.key}
                      </span>
                      <span className="py-1 @3xl/usage:hidden">{meter}</span>
                    </div>
                  </TableCell>
                  <TableCell className="hidden @3xl/usage:table-cell">
                    {meter}
                  </TableCell>
                  <TableCell className="pe-0 text-end tabular-nums @3xl/usage:pe-3">
                    <span className="flex flex-col items-end gap-1">
                      <span className="font-medium">
                        {display(row.value, row.current.operations)}
                      </span>
                      {spec.ratio && row.current.operations > 0 ? (
                        <span className="text-muted-foreground text-xs whitespace-normal">
                          {metric === "failure_rate"
                            ? t("overview.groups.failed", {
                                count: measureValue("failures", row.current),
                              })
                            : t("overview.groups.runs", {
                                count: row.current.knownOperations,
                              })}
                        </span>
                      ) : null}
                      <span className="text-muted-foreground flex flex-col items-end gap-1 text-xs whitespace-normal @3xl/usage:hidden">
                        {t("overview.usage.previous")} · {previous}
                        {delta}
                      </span>
                    </span>
                  </TableCell>
                  <TableCell className="text-muted-foreground hidden text-end tabular-nums @3xl/usage:table-cell">
                    {previous}
                  </TableCell>
                  <TableCell className="hidden pe-0 text-end @3xl/usage:table-cell">
                    <span className="inline-flex">{delta}</span>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      )}
    </section>
  );
};
