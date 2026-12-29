import type { ReactNode } from "react";

import { cn } from "cn";
import { useId } from "react";

import { Checkbox } from "./checkbox";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "./table";

/** One permission shared across all columns. */
export interface PermissionMatrixRow {
  /** Optional explanation, such as a missing prerequisite. */
  description?: ReactNode;
  /** Extra controls or validation messages beneath the permission. */
  details?: ReactNode;
  /** Stable permission key used in the columns' grant sets. */
  key: string;
  /** Localized permission name. */
  label: string;
}

/** One subject or revision of the grants being compared. */
export interface PermissionMatrixColumn {
  /** Keys to display as checked, including any locked grants. */
  granted: ReadonlySet<string>;
  /** Stable column identifier. */
  id: string;
  /** Localized column heading. */
  label: string;
  /** Keys that cannot be changed in this column. */
  locked?: ReadonlySet<string>;
  /** Omit for a read-only column. The caller owns validation and persistence. */
  onChange?: (key: string, checked: boolean) => void;
}

/** Display order follows the supplied arrays. Keys and column IDs must be unique. */
export interface PermissionMatrixProps {
  /** Grant sets to compare or edit. */
  columns: readonly PermissionMatrixColumn[];
  /** Accessible table name and heading for the permission names. */
  label: string;
  /** Permission names and optional details. */
  rows: readonly PermissionMatrixRow[];
}

/**
 * Compare controlled grant sets. Each editable cell requests one change.
 * Keep dependencies, resource scopes and authorization in the calling application.
 *
 * @example
 * <PermissionMatrix
 *   columns={[{ granted, id: "editors", label: "Editors", onChange }]}
 *   label="Articles"
 *   rows={[{ key: "publish", label: "Publish articles" }]}
 * />
 */
export const PermissionMatrix = ({
  columns,
  label,
  rows,
}: PermissionMatrixProps) => {
  const id = useId();
  const editable = columns.filter(column => column.onChange);
  const target = editable.length === 1 ? editable[0] : undefined;

  return (
    <Table aria-label={label} data-slot="permission-matrix">
      <TableHeader>
        <TableRow className="bg-muted/40 text-foreground">
          <TableHead
            className="w-full wrap-anywhere whitespace-normal"
            scope="col"
          >
            {label}
          </TableHead>
          {columns.map(column => (
            <TableHead
              className="min-w-16 px-2 py-2 text-center whitespace-normal"
              key={column.id}
              scope="col"
            >
              {column.label}
            </TableHead>
          ))}
        </TableRow>
      </TableHeader>
      {rows.map((row, index) => {
        const rowId = `${id}-${index}`;
        const canToggle = target && !target.locked?.has(row.key);

        return (
          <TableBody className="border-b last:border-b-0" key={row.key}>
            <TableRow className="border-0">
              <th className="min-w-24 text-start font-normal" scope="row">
                <label
                  className={cn(
                    "flex min-h-11 flex-col justify-center gap-1 px-3 py-2 leading-relaxed wrap-anywhere",
                    canToggle && "cursor-pointer",
                  )}
                  htmlFor={canToggle ? `${rowId}-edit` : undefined}
                >
                  {row.label}
                  {row.description ? (
                    <span
                      className="text-muted-foreground"
                      id={`${rowId}-description`}
                    >
                      {row.description}
                    </span>
                  ) : null}
                </label>
              </th>
              {columns.map(column => {
                const locked =
                  !column.onChange || column.locked?.has(row.key) === true;

                return (
                  <TableCell className="p-0" key={column.id}>
                    <div className="grid min-h-11 place-items-center">
                      <Checkbox
                        aria-describedby={
                          row.description ? `${rowId}-description` : undefined
                        }
                        aria-label={`${row.label}, ${column.label}`}
                        checked={column.granted.has(row.key)}
                        disabled={locked}
                        id={column === target ? `${rowId}-edit` : undefined}
                        onCheckedChange={value => {
                          if (!locked) column.onChange?.(row.key, value);
                        }}
                      />
                    </div>
                  </TableCell>
                );
              })}
            </TableRow>
            {row.details ? (
              <TableRow>
                <TableCell
                  className="p-0 whitespace-normal"
                  colSpan={columns.length + 1}
                >
                  {row.details}
                </TableCell>
              </TableRow>
            ) : null}
          </TableBody>
        );
      })}
    </Table>
  );
};
