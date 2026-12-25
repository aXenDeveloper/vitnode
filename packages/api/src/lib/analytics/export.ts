/** Writes a report as a CSV stream that never holds more than one page. */
import type { AnalyticsReport } from "./contract";
import type { AnalyticsReportContext } from "./reports/context";

import {
  analyticsBreakdownCsvRows,
  analyticsCsvHeader,
  analyticsCsvLines,
  analyticsReportCsvRows,
} from "./csv";
import { itemRows } from "./reports/content-breakdowns";
import { eachRankedItemPage } from "./reports/content-counts";

const ITEMS_PER_CHUNK = 500;

/** The file ended short of what its first lines promise. */
class IncompleteExportError extends Error {
  constructor(written: number, expected: number) {
    super(
      `The analytics export has ${written} of ${expected} ranked items, so it was cut off instead of ending early.`,
    );
    this.name = "IncompleteExportError";
  }
}

export interface AnalyticsExport {
  body: ReadableStream<Uint8Array>;
  /** Lines after the header. */
  lines: number;
}

/**
 * The CSV of `report`. Ranked items are read again, all of them, through one
 * database cursor while the client downloads; everything else is in the report
 * already. When something fails halfway the stream breaks, so the browser
 * reports a failed download rather than saving part of the numbers.
 */
export const exportAnalyticsReport = (
  context: AnalyticsReportContext,
  report: AnalyticsReport,
): AnalyticsExport => {
  const items = report.breakdowns.find(({ id }) => id === "items");
  const later = items ? items.total * items.columns.length : 0;
  const rows = analyticsReportCsvRows(report, {
    later,
    streamed: items ? "items" : null,
  });
  const head = analyticsCsvHeader() + analyticsCsvLines(rows);
  const encoder = new TextEncoder();
  const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
  const writer = writable.getWriter();

  const write = async () => {
    await writer.write(encoder.encode(head));
    if (items) {
      let written = 0;
      await eachRankedItemPage(context, ITEMS_PER_CHUNK, async page => {
        written += page.length;
        const lines = analyticsBreakdownCsvRows(report, {
          columns: items.columns,
          id: items.id,
          rows: await itemRows(context, page),
        });
        await writer.write(encoder.encode(analyticsCsvLines(lines)));
      });
      if (written !== items.total) {
        throw new IncompleteExportError(written, items.total);
      }
    }
    await writer.close();
  };

  void write().catch(async (error: unknown) => {
    // Also the way out when the client stops the download.
    await writer.abort(error).catch(() => undefined);
    if (error instanceof Error && !context.c.req.raw.signal.aborted) {
      await context.c.get("log")?.error(`[analytics] ${error.message}`);
    }
  });

  return { body: readable, lines: rows.length + later };
};
