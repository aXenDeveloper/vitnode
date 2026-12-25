/** Reads a report with all its rows and writes it as a CSV stream. */
import { isWorkerdRuntime } from "@/ws/runtime";

import type { AnalyticsReport } from "./contract";
import type { ItemRanking } from "./reports/content-counts";
import type { AnalyticsReportContext } from "./reports/context";

import {
  type AnalyticsCsvRow,
  analyticsBreakdownCsvRows,
  analyticsCsvHeader,
  analyticsCsvLines,
  analyticsReportCsvRows,
} from "./csv";
import { buildAnalyticsReport } from "./reports";
import { itemRows } from "./reports/content-breakdowns";
import { chunkItems, readItemRanking } from "./reports/content-counts";

export interface AnalyticsExport {
  /** Lines after the header. */
  lines: number;
  report: AnalyticsReport;
  /** Starts writing. Call it once, when nothing else can refuse the export. */
  stream: () => ReadableStream<Uint8Array>;
}

let lastTurn: Promise<unknown> = Promise.resolve();

/**
 * One export of a process reads at a time. Each runs several heavy statements,
 * so a few started together would fill the connection pool and leave every
 * other request waiting for them. On Workers each request opens connections of
 * its own, and may not wait for a promise of another request.
 */
const inTurn = async <T>(read: () => Promise<T>): Promise<T> => {
  if (isWorkerdRuntime()) return await read();
  const turn = lastTurn.then(read);
  // Keeps nothing of the report: the next export may be hours away.
  lastTurn = turn.then(
    () => undefined,
    () => undefined,
  );

  return await turn;
};

/**
 * Everything the file says, read before its first byte: the line count at its
 * top and the ranked items come from one statement, so they always agree. Only
 * titles are looked up while the client downloads. Null when the client left
 * before its turn came.
 */
export const readAnalyticsExport = async (
  base: AnalyticsReportContext,
): Promise<AnalyticsExport | null> => {
  let reading: Promise<ItemRanking> | undefined;
  const ranking = async () => await (reading ??= readItemRanking(base));
  const context: AnalyticsReportContext = {
    ...base,
    ranking,
    // Sections are few and come with the report; only items are streamed.
    sectionsPageSize: Number.MAX_SAFE_INTEGER,
  };
  const read = await inTurn(async () => {
    if (base.c.req.raw.signal.aborted) return null;
    const report = await buildAnalyticsReport(context);
    const items = report.breakdowns.find(({ id }) => id === "items");

    return {
      chunks: items ? (await ranking()).chunks : [],
      items,
      report,
    };
  });
  if (!read) return null;
  const { chunks, items, report } = read;
  const later = items ? items.total * items.columns.length : 0;
  const rows = analyticsReportCsvRows(report, {
    later,
    streamed: items ? "items" : null,
  });

  /** Each part is made only once the client has taken the one before. */
  async function* parts(): AsyncGenerator<AnalyticsCsvRow[]> {
    yield rows;
    if (!items) return;
    for (;;) {
      const chunk = chunks.shift();
      if (chunk === undefined) return;
      yield analyticsBreakdownCsvRows(report, {
        columns: items.columns,
        id: items.id,
        rows: await itemRows(context, chunkItems(context, chunk)),
      });
    }
  }

  return {
    lines: rows.length + later,
    report,
    stream: () => csvStream(base, parts()),
  };
};

/**
 * Holds no database connection while it waits for the client. When a part
 * fails the stream breaks, so the browser reports a failed download rather
 * than saving part of the numbers.
 */
const csvStream = (
  { c }: Pick<AnalyticsReportContext, "c">,
  parts: AsyncIterable<AnalyticsCsvRow[]>,
): ReadableStream<Uint8Array> => {
  const encoder = new TextEncoder();
  const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
  const writer = writable.getWriter();

  const write = async () => {
    await writer.write(encoder.encode(analyticsCsvHeader()));
    for await (const rows of parts) {
      await writer.write(encoder.encode(analyticsCsvLines(rows)));
    }
    await writer.close();
  };

  void write().catch(async (error: unknown) => {
    // Also the way out when the client stops the download.
    await writer.abort(error).catch(() => undefined);
    if (error instanceof Error && !c.req.raw.signal.aborted) {
      await c.get("log")?.error(`[analytics] ${error.message}`);
    }
  });

  return readable;
};
