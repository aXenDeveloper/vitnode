import type {
  AnalyticsKpi,
  CoreAnalyticsReportId,
} from "@vitnode/api/lib/analytics/contract";

import { ArrowRightIcon } from "@phosphor-icons/react/ssr";
import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import React from "react";
import { useTranslations } from "use-intl";

import type { AnalyticsSearch } from "@/tanstack/admin/analytics/route-search";

import { TooltipWithContent } from "@/components/ui/tooltip";
import {
  ANALYTICS_PATH,
  sharedAnalyticsSearch,
} from "@/tanstack/admin/analytics/route-search";

import { AnalyticsKpiBody } from "./kpi-cards";
import { useAnalyticsReport } from "./report-context";

/**
 * Headline numbers that choose what the chart below them draws: a radio group,
 * so arrow keys move through it. Each number also links to its own report.
 */
export const AnalyticsMetricSwitch = <TId extends string>({
  items,
  label,
  onSelect,
  search,
  selected,
}: {
  items: { id: TId; kpi: AnalyticsKpi; report: CoreAnalyticsReportId }[];
  /** Names the group for a screen reader. */
  label: string;
  onSelect: (id: TId) => void;
  search: AnalyticsSearch;
  selected: TId;
}) => {
  const t = useTranslations("admin.analytics");
  const name = React.useId();
  const { label: metricLabel } = useAnalyticsReport();

  return (
    <div
      aria-label={label}
      className={cn(
        "grid grid-cols-2 gap-1 pb-1",
        items.length > 2 && "@3xl/report:grid-cols-4",
      )}
      role="radiogroup"
    >
      {items.map(({ id, kpi, report }) => {
        const isSelected = id === selected;
        const reportLabel = t(`reports.${report}.title`);

        return (
          <div className="relative min-w-0" key={id}>
            <label
              className={cn(
                "has-focus-visible:outline-ring flex h-full min-w-0 cursor-pointer flex-col gap-1 rounded-lg p-3 text-start transition-[background-color,box-shadow] duration-150 ease-out has-focus-visible:outline-2 has-focus-visible:outline-offset-2 motion-reduce:transition-none",
                isSelected
                  ? "bg-card dark:bg-popover ring-primary shadow-sm ring-2 ring-inset forced-colors:outline-2 forced-colors:outline-[Highlight]"
                  : "hover:bg-card/70 hover:ring-border dark:hover:bg-popover/70 hover:ring-1 hover:ring-inset",
              )}
            >
              <input
                checked={isSelected}
                className="sr-only"
                name={name}
                onChange={() => {
                  onSelect(id);
                }}
                type="radio"
                value={id}
              />
              <span
                className={cn(
                  "min-h-5 pe-8 text-sm font-medium",
                  !isSelected && "text-muted-foreground",
                )}
              >
                {metricLabel(`metrics.${kpi.id}`)}
              </span>
              <AnalyticsKpiBody kpi={kpi} />
            </label>
            <TooltipWithContent text={reportLabel}>
              <Link
                aria-label={t("kpi.open_report", {
                  metric: metricLabel(`metrics.${kpi.id}`),
                  report: reportLabel,
                })}
                className="text-muted-foreground hover:text-foreground hover:bg-accent focus-visible:outline-ring absolute end-1.5 top-1.5 grid size-8 place-items-center rounded-md transition-colors duration-150 focus-visible:outline-2 motion-reduce:transition-none pointer-coarse:after:absolute pointer-coarse:after:-inset-1.5"
                search={sharedAnalyticsSearch(search)}
                to={`${ANALYTICS_PATH}/${report}`}
              >
                <ArrowRightIcon aria-hidden className="size-4 rtl:rotate-180" />
              </Link>
            </TooltipWithContent>
          </div>
        );
      })}
    </div>
  );
};
