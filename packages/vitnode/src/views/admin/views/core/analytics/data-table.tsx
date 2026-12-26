import type {
  AnalyticsUnit,
  AnalyticsValue,
} from "@vitnode/api/lib/analytics/contract";

import { cn } from "cn";

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

import { useAnalyticsText } from "./format";
import { AnalyticsNumber } from "./number";

/**
 * A value in a table; an unknown one is a dash that says why. `rolls` animates
 * its digits, which is too much work for a table with a row per day.
 */
export const AnalyticsTableValue = ({
  rolls = false,
  unit,
  value,
}: {
  rolls?: boolean;
  unit: AnalyticsUnit;
  value: AnalyticsValue;
}) => {
  const text = useAnalyticsText();

  return value.value === null ? (
    <span className="text-muted-foreground" title={text.reason(value.reason)}>
      <span aria-hidden="true">—</span>
      <span className="sr-only">{text.reason(value.reason)}</span>
    </span>
  ) : rolls ? (
    <AnalyticsNumber unit={unit} value={value.value} />
  ) : (
    text.value(unit, value)
  );
};

/**
 * The exact numbers behind a chart. It scrolls inside its own region, reachable
 * by keyboard, so a year of days never stretches the page.
 */
export const AnalyticsDataTable = ({
  columns,
  label,
  rows,
}: {
  columns: string[];
  label: string;
  rows: { cells: React.ReactNode[]; key: string; title: React.ReactNode }[];
}) => (
  <div
    aria-label={label}
    className="focus-visible:outline-ring max-h-96 overflow-auto overscroll-x-contain rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 [&_[data-slot=table-container]]:overflow-visible"
    role="region"
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- a scroll region has to take keyboard focus
    tabIndex={0}
  >
    <Table>
      <TableHeader className="bg-card dark:bg-popover sticky top-0 z-1">
        <TableRow>
          {columns.map((column, index) => (
            <TableHead
              className={cn(index > 0 && "text-end")}
              key={column}
              scope="col"
            >
              {column}
            </TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map(row => (
          <TableRow key={row.key}>
            <TableHead
              className="text-foreground h-auto py-2 text-sm font-normal"
              scope="row"
            >
              {row.title}
            </TableHead>
            {row.cells.map((cell, index) => (
              <TableCell
                className="text-end whitespace-nowrap tabular-nums"
                // oxlint-disable-next-line react/no-array-index-key -- cells follow the columns
                key={index}
              >
                {cell}
              </TableCell>
            ))}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  </div>
);
