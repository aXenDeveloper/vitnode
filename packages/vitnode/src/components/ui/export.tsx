import { DownloadIcon } from "@phosphor-icons/react/ssr";
import { toCsv } from "@vitnode/api/lib/audit/csv";
import React from "react";
import { toast } from "sonner";

import { saveBlob } from "@/lib/save-blob";

import { Button, type ButtonProps } from "./button";

/** A CSV download built from rows already available to the viewer. */
export interface ExportCsv<Row> {
  /** The only fields included, in file order. Each accessor returns one cell. */
  columns: readonly {
    header: string;
    value: (row: Row) => boolean | Date | null | number | string | undefined;
  }[];
  /** Suggested download name including the .csv extension. */
  fileName: string;
  /** Pass the filtered or selected rows in the order to download. */
  rows: readonly Row[];
}

/** Choose either a local CSV or a callback that owns the download. */
export type ExportProps<Row> = Pick<
  ButtonProps,
  "className" | "disabled" | "variant"
> & {
  /** Visible, localized name of the action. */
  children: string;
  /** Localized toast shown if preparing or starting the download fails. */
  error: { description: string; title: string };
  /** Text button size. Defaults to the standard button height. */
  size?: "default" | "lg" | "sm" | "xs";
} & (
    | { csv: ExportCsv<Row>; onExport?: never }
    | {
        csv?: never;
        /** Start a download. Return its promise and reject on failure. */
        onExport: () => Promise<void> | void;
      }
  );

const saveCsv = <Row,>({ columns, fileName, rows }: ExportCsv<Row>) => {
  const csv = toCsv(
    columns.map(column => column.header),
    rows.map(row => columns.map(column => column.value(row))),
  );
  saveBlob(
    new Blob([csv], { type: "text/csv;charset=utf-8" }),
    fileName,
    "attached",
  );
};

/**
 * Downloads a CSV or runs a custom export once per click. Empty local exports
 * are disabled. Keep permission checks and sensitive filtering on the server.
 * @example
 * <Export onExport={downloadReport} error={messages}>Export report</Export>
 */
export const Export = <Row,>({
  children,
  csv,
  disabled = false,
  error,
  onExport,
  variant = "outline",
  ...props
}: ExportProps<Row>) => {
  const [pending, setPending] = React.useState(false);
  const busy = React.useRef(false);

  const handleExport = async () => {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    try {
      if (csv) saveCsv(csv);
      else await onExport();
    } catch {
      toast.error(error.title, { description: error.description });
    } finally {
      busy.current = false;
      setPending(false);
    }
  };

  return (
    <Button
      {...props}
      disabled={disabled || csv?.rows.length === 0 || csv?.columns.length === 0}
      isLoading={pending}
      onClick={handleExport}
      type="button"
      variant={variant}
    >
      <DownloadIcon aria-hidden data-icon="inline-start" />
      {children}
    </Button>
  );
};
