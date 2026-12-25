import type { AnalyticsCohorts } from "@vitnode/api/lib/analytics/contract";

import { cn } from "cn";
import React from "react";
import { createPortal } from "react-dom";
import { useTranslations } from "use-intl";

import { Button } from "@/components/ui/button";

import type { ChartImageContent } from "./chart-image/model";
import type { CohortCell } from "./cohort-model";
import type { CohortLevel } from "./cohort-scale";

import { cohortCells, moveInCohortGrid } from "./cohort-model";
import {
  COHORT_LEVEL_BOUNDS,
  COHORT_SCALE_CLASS,
  cohortColor,
  cohortTextColor,
} from "./cohort-scale";
import { AnalyticsDataTable, AnalyticsTableValue } from "./data-table";
import { useAnalyticsFormat, useAnalyticsText } from "./format";
import { AnalyticsPanel } from "./panel";
import { AnalyticsPanelMessage } from "./trend-panel";

/** Diagonal lines: "nothing to show here yet", told apart from a white zero. */
const UNKNOWN_CLASS =
  "bg-[repeating-linear-gradient(135deg,transparent_0_4px,color-mix(in_oklab,var(--muted-foreground)_35%,transparent)_4px_5px)]";

/** Every shade with the rates it stands for, from nobody up. */
const useCohortScale = () => {
  const t = useTranslations("admin.analytics.cohorts");
  const format = useAnalyticsFormat();
  const labels = COHORT_LEVEL_BOUNDS.map((bound, index) => {
    const next = COHORT_LEVEL_BOUNDS[index + 1];
    if (next === undefined) {
      return t("at_least", { value: format.roundPercent(bound) });
    }

    return index === 0
      ? t("below", { value: format.roundPercent(next) })
      : `${format.roundPercent(bound)}–${format.roundPercent(next)}`;
  });

  return [format.roundPercent(0), ...labels].map((label, level) => ({
    color: cohortColor(level as CohortLevel),
    label,
  }));
};

/**
 * On a phone the weeks share what the dates leave in whole columns, so none is
 * cut in half at the edge; the rest are a swipe away.
 */
const NARROW_GRID_CLASS =
  "[--cohort-head:5.75rem] [--cohort-pitch:calc((100cqw-var(--cohort-head))/var(--cohort-weeks))] [--cohort-weeks:3] @[17rem]/cohorts:[--cohort-weeks:4] @[19.5rem]/cohorts:[--cohort-weeks:5] @md/cohorts:[--cohort-weeks:7]";

const ScaleLegend = () => {
  const t = useTranslations("admin.analytics.cohorts");
  const scale = useCohortScale();

  return (
    <ul
      className={cn(
        "text-muted-foreground flex flex-wrap items-center gap-x-4 gap-y-2 text-xs",
        COHORT_SCALE_CLASS,
      )}
    >
      {scale.map(({ color, label }, level) => (
        <li className="flex items-center gap-1.5" key={label}>
          <span
            aria-hidden
            className={cn("size-3 rounded-xs", level === 0 && "border")}
            style={{ backgroundColor: color }}
          />
          {label}
        </li>
      ))}
      <li className="flex items-center gap-1.5">
        <span
          aria-hidden
          className={cn("size-3 rounded-xs border", UNKNOWN_CLASS)}
        />
        {t("unavailable")}
      </li>
    </ul>
  );
};

interface ActiveCell {
  column: number;
  rect: DOMRect;
  row: number;
}

/** Weekly sign-up cohorts by the weeks since they joined. */
export const AnalyticsCohortPanel = ({
  cohorts,
  onExtend,
}: {
  cohorts: AnalyticsCohorts;
  /** Shows a longer range; absent when this one is long enough. */
  onExtend?: () => void;
}) => {
  const t = useTranslations("admin.analytics");
  const format = useAnalyticsFormat();
  const text = useAnalyticsText();
  const [focused, setFocused] = React.useState({ column: 0, row: 0 });
  const [active, setActive] = React.useState<ActiveCell | null>(null);
  const gridRef = React.useRef<HTMLTableElement>(null);
  const tooltipId = React.useId();
  const scale = useCohortScale();
  const title = t("charts.cohorts");
  const rows = React.useMemo(
    () => cohorts.rows.map(row => ({ ...row, cells: cohortCells(row) })),
    [cohorts.rows],
  );
  const columns = rows[0]?.cells.length ?? 0;

  React.useEffect(() => {
    if (!active) return;
    const hide = () => {
      setActive(null);
    };
    window.addEventListener("scroll", hide, { capture: true, passive: true });

    return () => {
      window.removeEventListener("scroll", hide, { capture: true });
    };
  }, [active]);

  if (rows.length === 0) {
    return (
      <AnalyticsPanel id="cohorts" title={title}>
        <AnalyticsPanelMessage>{t("empty.cohorts")}</AnalyticsPanelMessage>
      </AnalyticsPanel>
    );
  }

  const describe = ({ value, week }: CohortCell) =>
    value.value === null
      ? text.reason(value.reason)
      : t("cohorts.cell", {
          active: format.count(value.numerator ?? 0),
          rate: format.percent(value.value),
          size: format.count(value.denominator ?? 0),
          week,
        });
  const show = (
    element: HTMLElement,
    position: { column: number; row: number },
  ) => {
    setActive({ ...position, rect: element.getBoundingClientRect() });
  };
  const activeRow = active ? rows[active.row] : undefined;
  const activeCell = active ? activeRow?.cells[active.column] : undefined;

  const buildImage = (): ChartImageContent => ({
    legend: [
      ...scale.map(item => ({ ...item, style: "solid" as const })),
      {
        color: "var(--border)",
        label: t("cohorts.unavailable"),
        style: "unknown",
      },
    ],
    plot: {
      columns: [
        t("cohorts.week_joined"),
        t("cohorts.size"),
        ...Array.from({ length: columns }, (_, week) =>
          t("cohorts.week_short", { week }),
        ),
      ],
      kind: "heatmap",
      rows: rows.map(row => ({
        cells: row.cells.map(({ level, value }) => ({
          level,
          text: text.value("ratio", value),
        })),
        label: format.range(row),
        size: format.count(row.size),
      })),
    },
    unit: t("units.cohorts"),
  });

  const isCutShort = rows.every(({ cells }) => cells.at(-1)?.level === null);

  return (
    <AnalyticsPanel
      action={
        isCutShort && onExtend ? (
          <Button
            className="mt-1 @max-2xl/report:h-11"
            onClick={onExtend}
            size="sm"
            variant="outline"
          >
            {t("cohorts.extend")}
          </Button>
        ) : null
      }
      buildImage={buildImage}
      description={t("cohorts.description")}
      id="cohorts"
      notes={[
        rows.some(({ partial }) => partial) ? t("notes.partial_cohort") : null,
        isCutShort ? t("notes.longer_range") : null,
      ]}
      table={
        <AnalyticsDataTable
          columns={[
            t("cohorts.week_joined"),
            t("cohorts.size"),
            ...Array.from({ length: columns }, (_, week) =>
              t("cohorts.week_short", { week }),
            ),
          ]}
          label={t("table.label", { title })}
          rows={rows.map(row => ({
            cells: [
              format.count(row.size),
              ...row.cells.map(({ value, week }) =>
                value.value === null ? (
                  <AnalyticsTableValue key={week} unit="ratio" value={value} />
                ) : (
                  t("cohorts.table_cell", {
                    active: format.count(value.numerator ?? 0),
                    rate: format.percent(value.value),
                    size: format.count(value.denominator ?? 0),
                  })
                ),
              ),
            ],
            key: row.start,
            title: format.range(row),
          }))}
        />
      }
      title={title}
    >
      <div className="@container/cohorts">
        <div
          className={cn(
            "supports-[animation-timeline:scroll()]:scroll-fade-x relative overflow-x-auto overscroll-x-contain [--scroll-fade-s-size:0px]",
            "@max-lg/cohorts:snap-x @max-lg/cohorts:scroll-ps-(--cohort-head) @max-lg/cohorts:[--scroll-fade-e-size:1.25rem]",
            COHORT_SCALE_CLASS,
            NARROW_GRID_CLASS,
          )}
        >
          <table
            aria-label={title}
            className="w-full border-separate border-spacing-0.5 text-xs tabular-nums @max-lg/cohorts:w-[calc(var(--cohort-head)+var(--cohort-columns)*var(--cohort-pitch))] @max-lg/cohorts:table-fixed @lg/cohorts:min-w-152"
            onMouseLeave={() => {
              setActive(null);
            }}
            ref={gridRef}
            role="grid"
            style={{ "--cohort-columns": columns } as React.CSSProperties}
          >
            <thead>
              <tr>
                <th
                  className="bg-card dark:bg-popover text-muted-foreground sticky start-0 z-1 pe-3 pb-1 text-start font-medium @max-lg/cohorts:w-(--cohort-head) @max-lg/cohorts:pe-1"
                  scope="col"
                >
                  {t("cohorts.week_joined")}
                </th>
                <th
                  className="text-muted-foreground pe-3 pb-1 text-end font-medium whitespace-nowrap @max-lg/cohorts:hidden"
                  scope="col"
                >
                  {t("cohorts.size")}
                </th>
                {Array.from({ length: columns }, (_, week) => (
                  <th
                    aria-label={t("cohorts.week", { week })}
                    className="text-muted-foreground pb-1 text-center font-medium @max-lg/cohorts:snap-start"
                    key={week}
                    scope="col"
                  >
                    {t("cohorts.week_short", { week })}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, rowIndex) => (
                <tr key={row.start}>
                  <th
                    className="bg-card dark:bg-popover sticky start-0 z-1 pe-3 text-start font-normal whitespace-nowrap @max-lg/cohorts:pe-1"
                    scope="row"
                  >
                    {format.cohort(row)}
                    {row.partial ? (
                      <span className="text-muted-foreground">*</span>
                    ) : null}
                    <span className="text-muted-foreground block @lg/cohorts:hidden">
                      {t("cohorts.members", { count: row.size })}
                    </span>
                  </th>
                  <td className="text-muted-foreground pe-3 text-end @max-lg/cohorts:hidden">
                    {format.count(row.size)}
                  </td>
                  {row.cells.map((cell, column) => {
                    const position = { column, row: rowIndex };
                    const isFocusable =
                      focused.row === rowIndex && focused.column === column;

                    return (
                      <td
                        aria-describedby={
                          active?.row === rowIndex && active.column === column
                            ? tooltipId
                            : undefined
                        }
                        aria-label={describe(cell)}
                        className={cn(
                          "focus-visible:outline-ring h-8 rounded-sm p-0 text-center whitespace-nowrap outline-offset-1 focus-visible:outline-2 @max-lg/cohorts:h-11 @lg/cohorts:min-w-12",
                          cell.level === 0 && "border",
                          cell.level === null &&
                            cn("text-muted-foreground", UNKNOWN_CLASS),
                        )}
                        data-cell={`${rowIndex}-${column}`}
                        key={cell.week}
                        onBlur={() => {
                          setActive(null);
                        }}
                        onFocus={event => {
                          setFocused(position);
                          show(event.currentTarget, position);
                        }}
                        onKeyDown={event => {
                          if (event.key === "Escape") {
                            setActive(null);

                            return;
                          }
                          const next = moveInCohortGrid(event.key, position, {
                            columns,
                            rows: rows.length,
                          });
                          if (!next) return;
                          event.preventDefault();
                          gridRef.current
                            ?.querySelector<HTMLElement>(
                              `[data-cell="${next.row}-${next.column}"]`,
                            )
                            ?.focus();
                        }}
                        onMouseEnter={event => {
                          show(event.currentTarget, position);
                        }}
                        style={
                          cell.level === null
                            ? undefined
                            : {
                                backgroundColor: cohortColor(cell.level),
                                color: cohortTextColor(cell.level),
                              }
                        }
                        tabIndex={isFocusable ? 0 : -1}
                      >
                        {cell.level === null
                          ? null
                          : text.value("ratio", cell.value)}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <ScaleLegend />
      {active && activeRow && activeCell
        ? createPortal(
            <div
              className="bg-popover text-popover-foreground ring-border pointer-events-none fixed z-50 grid w-max max-w-64 -translate-x-1/2 -translate-y-full gap-0.5 rounded-lg px-3 py-2 text-xs shadow-lg ring-1"
              id={tooltipId}
              role="tooltip"
              style={{
                left: Math.min(
                  Math.max(active.rect.left + active.rect.width / 2, 136),
                  document.documentElement.clientWidth - 136,
                ),
                top: active.rect.top - 8,
              }}
            >
              <span className="font-medium">
                {t("cohorts.joined", { range: format.range(activeRow) })}
              </span>
              <span className="text-muted-foreground">
                {t("cohorts.week", { week: activeCell.week })}
              </span>
              <span className="text-pretty">{describe(activeCell)}</span>
            </div>,
            document.body,
          )
        : null}
    </AnalyticsPanel>
  );
};
