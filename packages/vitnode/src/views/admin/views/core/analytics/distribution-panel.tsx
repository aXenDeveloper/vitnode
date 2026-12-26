import type { AnalyticsDistribution } from "@vitnode/api/lib/analytics/contract";

import { WarningIcon } from "@phosphor-icons/react/ssr";
import { useTranslations } from "use-intl";

import type { ChartImageContent } from "./chart-image/model";

import { AnalyticsDataTable } from "./data-table";
import { useAnalyticsFormat } from "./format";
import { AnalyticsNumber } from "./number";
import { AnalyticsPanel } from "./panel";
import { useAnalyticsReport } from "./report-context";
import { AnalyticsPanelMessage } from "./trend-panel";

/** The bin that is not a duration: nobody answered at all. */
const NO_VALUE_BIN = "none";

/** Reports nobody has closed for a month: marked, and named on their card. */
export const OVERDUE_BIN = "gte_30d";

const binColor = (bin: string) =>
  bin === NO_VALUE_BIN
    ? "var(--chart-3)"
    : bin === OVERDUE_BIN
      ? "var(--warn)"
      : "var(--chart-1)";

/** How a set of records spreads over time bands: reply times or report ages. */
export const AnalyticsDistributionPanel = ({
  className,
  distribution,
}: {
  className?: string;
  distribution: AnalyticsDistribution;
}) => {
  const t = useTranslations("admin.analytics");
  const format = useAnalyticsFormat();
  const { data, label: panelLabel } = useAnalyticsReport();
  const { bins, id, scope, total } = distribution;
  const title = panelLabel(`charts.${id}`);
  const highest = Math.max(1, ...bins.map(({ count }) => count));
  const rows = bins.map(bin => ({
    ...bin,
    color: binColor(bin.id),
    label: panelLabel(`bins.${bin.id}`),
    ratio: total > 0 ? bin.count / total : null,
    share: total > 0 ? format.percent(bin.count / total) : null,
  }));

  const buildImage = (): ChartImageContent => ({
    legend: [],
    plot: {
      kind: "bars",
      rows: rows.map(({ color, count, label, share }) => ({
        color,
        label,
        text: share ? `${format.count(count)} (${share})` : format.count(count),
        value: count,
      })),
    },
    unit:
      scope === "now"
        ? t("distribution.now", { cutoff: format.instant(data.cutoff) })
        : panelLabel(`units.${id}`),
  });

  return (
    <AnalyticsPanel
      buildImage={total > 0 ? buildImage : undefined}
      className={className}
      description={
        scope === "now"
          ? t("distribution.now", { cutoff: format.instant(data.cutoff) })
          : panelLabel(`distribution.${id}`)
      }
      id={id}
      table={
        total > 0 ? (
          <AnalyticsDataTable
            columns={[
              panelLabel(`table.${id}`),
              panelLabel(`units.${id}`),
              t("table.share"),
            ]}
            label={t("table.label", { title })}
            rows={rows.map(({ count, id: key, label, share }) => ({
              cells: [format.count(count), share ?? "—"],
              key,
              title: label,
            }))}
          />
        ) : undefined
      }
      title={title}
    >
      {total > 0 ? (
        <ul className="grid flex-1 grid-cols-[auto_1fr] content-evenly gap-x-3 gap-y-3 text-sm">
          {rows.map(({ color, count, id: key, label, ratio }) => (
            <li
              className="col-span-2 grid grid-cols-subgrid items-center"
              key={key}
            >
              <span className="text-muted-foreground flex max-w-36 items-center gap-1.5">
                {label}
                {key === OVERDUE_BIN && count > 0 ? (
                  <WarningIcon
                    aria-hidden
                    className="text-warn size-4 shrink-0"
                    weight="duotone"
                  />
                ) : null}
              </span>
              <span className="flex min-w-0 items-center gap-2">
                <span className="flex h-5 min-w-0 flex-1 items-center gap-2">
                  <span
                    aria-hidden
                    className="ease-fluid h-full min-w-0.5 rounded-e-sm transition-[width] duration-300 motion-reduce:transition-none"
                    style={{
                      backgroundColor: count > 0 ? color : "var(--border)",
                      width: `${(count / highest) * 65}%`,
                    }}
                  />
                  <span className="font-medium whitespace-nowrap tabular-nums">
                    <AnalyticsNumber unit="count" value={count} />
                    {ratio === null ? null : (
                      <span className="text-muted-foreground ms-1.5 text-xs font-normal">
                        <AnalyticsNumber unit="ratio" value={ratio} />
                      </span>
                    )}
                  </span>
                </span>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <AnalyticsPanelMessage>
          {panelLabel(`empty.${id}`)}
        </AnalyticsPanelMessage>
      )}
    </AnalyticsPanel>
  );
};
