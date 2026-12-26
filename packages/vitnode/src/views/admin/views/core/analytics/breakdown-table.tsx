import type {
  AnalyticsBreakdown,
  AnalyticsMetricId,
} from "@vitnode/api/lib/analytics/contract";

import {
  ArrowUpIcon,
  CaretLeftIcon,
  CaretRightIcon,
} from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import { useTranslations } from "use-intl";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { HrefLink } from "@/tanstack/link/href-link";

import { AnalyticsTableValue } from "./data-table";
import { AnalyticsRowChange } from "./delta";
import { useAnalyticsFormat } from "./format";
import { useAnalyticsReport } from "./report-context";
import { AnalyticsPanelMessage } from "./trend-panel";

/** Rolling digits are dozens of elements each: a site can have 100 forums. */
const MAX_ROLLING_ROWS = 25;

type BreakdownRow = AnalyticsBreakdown["rows"][number];

const SortButton = ({
  isActive,
  label,
  onClick,
  order,
}: {
  isActive: boolean;
  label: string;
  onClick: () => void;
  order: AnalyticsBreakdown["order"];
}) => (
  <Button
    className={cn(
      "group/sort -me-2 h-8 px-2 text-xs",
      isActive && "text-foreground",
    )}
    onClick={onClick}
    size="sm"
    variant="ghost"
  >
    <ArrowUpIcon
      aria-hidden
      className={cn(
        "size-3 transition-[opacity,rotate] duration-150 ease-out motion-reduce:transition-none",
        isActive
          ? "text-primary"
          : "opacity-0 group-hover/sort:opacity-70 group-focus-visible/sort:opacity-70 pointer-coarse:opacity-70",
        isActive && order === "desc" && "rotate-180",
      )}
    />
    {label}
  </Button>
);

/** The column headers' sorting, for a phone where rows have no columns. */
const SortSelect = ({
  columns,
  onSort,
  order,
  sort,
}: {
  columns: { id: AnalyticsMetricId; label: string }[];
  onSort: (sort: AnalyticsMetricId, order: "asc" | "desc") => void;
  order: AnalyticsBreakdown["order"];
  sort: AnalyticsMetricId;
}) => {
  const t = useTranslations("admin.analytics.breakdowns");

  return (
    <div className="flex flex-wrap items-end gap-2 border-b p-3">
      <label className="flex min-w-0 flex-1 basis-36 flex-col gap-1.5 text-sm">
        <span className="text-muted-foreground">{t("sort")}</span>
        <NativeSelect
          className="w-full"
          onChange={event => {
            const next = columns.find(({ id }) => id === event.target.value);
            if (next) onSort(next.id, "desc");
          }}
          value={sort}
        >
          {columns.map(({ id, label }) => (
            <NativeSelectOption key={id} value={id}>
              {label}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </label>
      <Button
        className="h-10 shrink-0 pointer-coarse:h-11"
        onClick={() => {
          onSort(sort, order === "desc" ? "asc" : "desc");
        }}
        variant="outline"
      >
        <ArrowUpIcon
          aria-hidden
          className={cn(order === "desc" && "rotate-180")}
        />
        {t(order === "desc" ? "descending" : "ascending")}
      </Button>
    </div>
  );
};

const RowTitle = ({
  breakdown,
  row,
  share,
}: {
  breakdown: AnalyticsBreakdown["id"];
  row: BreakdownRow;
  share: null | number;
}) => {
  const format = useAnalyticsFormat();
  const { sourceLabel, sourceNoun } = useAnalyticsReport();
  const title = row.label ?? sourceLabel(row.source ?? row.key);
  const details =
    breakdown === "items"
      ? [
          row.source ? sourceNoun(row.source) : null,
          row.publishedAt ? format.day(row.publishedAt) : null,
        ].filter(Boolean)
      : [];

  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      {row.href ? (
        <HrefLink
          className="focus-visible:outline-ring rounded-sm font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
          href={row.href}
        >
          {title}
        </HrefLink>
      ) : (
        <span className="font-medium">{title}</span>
      )}
      {details.length > 0 ? (
        <span className="text-muted-foreground text-xs">
          {details.join(" · ")}
        </span>
      ) : null}
      {share === null ? null : (
        <span
          aria-hidden
          className="bg-muted mt-1 h-1.5 w-full max-w-48 overflow-hidden rounded-full"
        >
          <span
            className="block h-full rounded-full"
            style={{
              backgroundColor: "var(--chart-1)",
              width: `${share * 100}%`,
            }}
          />
        </span>
      )}
    </div>
  );
};

const Cell = ({
  cell,
  column,
  marksWorse,
  rolls,
}: {
  cell: BreakdownRow["cells"][string] | undefined;
  column: AnalyticsBreakdown["columns"][number];
  marksWorse: boolean;
  rolls: boolean;
}) => {
  const t = useTranslations("admin.analytics.breakdowns");
  if (!cell) {
    return (
      <span className="text-muted-foreground" title={t("not_counted")}>
        <span aria-hidden="true">—</span>
        <span className="sr-only">{t("not_counted")}</span>
      </span>
    );
  }

  return (
    <span className="flex flex-col items-end gap-0.5">
      <AnalyticsTableValue
        rolls={rolls}
        unit={column.unit}
        value={cell.current}
      />
      <AnalyticsRowChange
        current={cell.current}
        marksWorse={marksWorse}
        polarity={column.polarity}
        previous={cell.previous}
        unit={column.unit}
      />
    </span>
  );
};

/** Content types, sections or titles with a column per metric. */
export const AnalyticsBreakdownTable = ({
  action,
  description,
  breakdown,
  className,
  isFetching = false,
  notes = [],
  onPageChange,
  onSort,
  limit,
  marksWorse = false,
  shareOf,
}: {
  action?: React.ReactNode;
  breakdown: AnalyticsBreakdown;
  className?: string;
  description?: string;
  isFetching?: boolean;
  /** Shows this many rows of the ranking, for a summary. */
  limit?: number;
  /** Names the cells that got worse, in a table read for what needs attention. */
  marksWorse?: boolean;
  notes?: (null | string)[];
  onPageChange?: (page: number) => void;
  onSort?: (sort: AnalyticsMetricId, order: "asc" | "desc") => void;
  /** Draws each row's part of this metric's total under its name. */
  shareOf?: AnalyticsMetricId;
}) => {
  const t = useTranslations("admin.analytics");
  const { repliesLabel, plugin, label: panelLabel } = useAnalyticsReport();
  const { columns, id, order, page, pageSize, rows, sort, total } = breakdown;
  const title = panelLabel(`breakdowns.${id}.title`);
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const sum = shareOf
    ? rows.reduce(
        (all, row) => all + (row.cells[shareOf]?.current.value ?? 0),
        0,
      )
    : 0;
  const shownNotes = notes.filter(note => note !== null);
  // The title says these are content, so its two columns can be short.
  const columnLabel = (metric: AnalyticsMetricId) =>
    plugin
      ? panelLabel(`metrics.${metric}`)
      : metric === "publications" || metric === "views"
        ? t(`breakdowns.columns.${metric}`)
        : metric === "replies"
          ? repliesLabel
          : panelLabel(`metrics.${metric}`);
  const shown = rows.slice(0, limit).map(row => ({
    row,
    title: (
      <RowTitle
        breakdown={id}
        row={row}
        share={
          shareOf && sum > 0
            ? (row.cells[shareOf]?.current.value ?? 0) / sum
            : null
        }
      />
    ),
  }));
  const rolls = shown.length <= MAX_ROLLING_ROWS;

  return (
    <Card aria-label={title} className={className} render={<section />}>
      <CardHeader>
        <CardTitle className="text-base" render={<h2 />}>
          {title}
        </CardTitle>
        {description ? <CardDescription>{description}</CardDescription> : null}
      </CardHeader>
      <CardContent
        aria-busy={isFetching}
        className={cn(
          "transition-opacity duration-150 ease-out motion-reduce:transition-none",
          rows.length > 0 && "p-0",
          isFetching && "opacity-60",
        )}
      >
        {rows.length > 0 ? (
          <>
            <div className="h-full max-sm:hidden">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead scope="col">
                      {panelLabel(`breakdowns.${id}.column`)}
                    </TableHead>
                    {columns.map(column => {
                      const isActive = column.id === sort;

                      return (
                        <TableHead
                          aria-sort={
                            onSort && isActive
                              ? order === "asc"
                                ? "ascending"
                                : "descending"
                              : undefined
                          }
                          className="text-end"
                          key={column.id}
                          scope="col"
                        >
                          {onSort ? (
                            <SortButton
                              isActive={isActive}
                              label={columnLabel(column.id)}
                              onClick={() => {
                                onSort(
                                  column.id,
                                  isActive && order === "desc" ? "asc" : "desc",
                                );
                              }}
                              order={order}
                            />
                          ) : (
                            columnLabel(column.id)
                          )}
                        </TableHead>
                      );
                    })}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {shown.map(({ row, title: rowTitle }) => (
                    <TableRow key={row.key}>
                      <TableCell className="w-full max-w-0 min-w-40 align-top whitespace-normal">
                        {rowTitle}
                      </TableCell>
                      {columns.map(column => (
                        <TableCell
                          className="text-end align-top tabular-nums"
                          key={column.id}
                        >
                          <Cell
                            cell={row.cells[column.id]}
                            column={column}
                            marksWorse={marksWorse}
                            rolls={rolls}
                          />
                        </TableCell>
                      ))}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            <div className="flex flex-col sm:hidden">
              {onSort ? (
                <SortSelect
                  columns={columns.map(column => ({
                    id: column.id,
                    label: columnLabel(column.id),
                  }))}
                  onSort={onSort}
                  order={order}
                  sort={sort}
                />
              ) : null}
              <ul className="divide-y">
                {shown.map(({ row, title: rowTitle }) => (
                  <li className="flex flex-col gap-3 px-3 py-3" key={row.key}>
                    {rowTitle}
                    <dl className="flex flex-col gap-1.5 text-sm">
                      {columns.map(column => (
                        <div
                          className="flex items-start justify-between gap-4"
                          key={column.id}
                        >
                          <dt className="text-muted-foreground min-w-2/5 flex-1">
                            {columnLabel(column.id)}
                          </dt>
                          <dd className="min-w-0 text-end tabular-nums">
                            <Cell
                              cell={row.cells[column.id]}
                              column={column}
                              marksWorse={marksWorse}
                              rolls={rolls}
                            />
                          </dd>
                        </div>
                      ))}
                    </dl>
                  </li>
                ))}
              </ul>
            </div>
          </>
        ) : (
          <AnalyticsPanelMessage>
            {panelLabel(`breakdowns.${id}.empty`)}
          </AnalyticsPanelMessage>
        )}
      </CardContent>
      {action || shownNotes.length > 0 || (onPageChange && pages > 1) ? (
        <CardFooter className="justify-between">
          <div className="flex min-w-0 flex-1 basis-48 flex-col gap-1">
            {shownNotes.map(note => (
              <p className="text-pretty" key={note}>
                {note}
              </p>
            ))}
            {onPageChange && pages > 1 ? (
              <p aria-live="polite">
                {t("breakdowns.rows", {
                  from: (page - 1) * pageSize + 1,
                  to: Math.min(page * pageSize, total),
                  total,
                })}
              </p>
            ) : null}
          </div>
          {action}
          {onPageChange && pages > 1 ? (
            <div className="flex items-center gap-1">
              <Button
                className="@max-2xl/report:h-11"
                disabled={page <= 1}
                onClick={() => {
                  onPageChange(page - 1);
                }}
                size="sm"
                variant="outline"
              >
                <CaretLeftIcon aria-hidden className="rtl:rotate-180" />
                {t("breakdowns.previous_page")}
              </Button>
              <Button
                className="@max-2xl/report:h-11"
                disabled={page >= pages}
                onClick={() => {
                  onPageChange(page + 1);
                }}
                size="sm"
                variant="outline"
              >
                {t("breakdowns.next_page")}
                <CaretRightIcon aria-hidden className="rtl:rotate-180" />
              </Button>
            </div>
          ) : null}
        </CardFooter>
      ) : null}
    </Card>
  );
};
