import type { SQL } from "drizzle-orm";
import type { Context } from "hono";

import {
  bigint,
  integer,
  jsonb,
  PgDialect,
  pgTable,
  primaryKey,
} from "drizzle-orm/pg-core";
import { expect, it, vi } from "vitest";

import { rewriteFileDocuments } from "./file-documents";

it("resumes a page within a single translated record without rounding its bigint id", async () => {
  const table = pgTable(
    "translations",
    {
      itemId: bigint({ mode: "string" }),
      languageId: integer(),
      body: jsonb(),
    },
    t => [primaryKey({ columns: [t.itemId, t.languageId] })],
  );
  const recordId = "9007199254740993";
  const documents = Array.from({ length: 101 }, (_, i) => ({
    cursor: [recordId, String(i + 1)],
    recordId,
    ctid: `(0,${i + 1})`,
    xmin: "345",
    document: { attrs: { fileId: 7 } },
  }));
  const execute = vi
    .fn()
    .mockResolvedValueOnce(Array(100))
    .mockResolvedValueOnce([1]);
  const orderBy = vi.fn(() => ({
    limit: (n: number) => documents.splice(0, n),
  }));
  const where = vi.fn((_filter: SQL) => ({ orderBy }));
  const db = { select: () => ({ from: () => ({ where }) }), execute };
  const c = { get: () => db } as unknown as Context;
  const patch = vi.fn(() => ({ src: "/private" }));
  const touched = await rewriteFileDocuments(
    c,
    [{ table, itemId: table.itemId }],
    [7],
    patch,
  );
  expect(touched).toEqual(new Set([recordId]));
  expect(orderBy).toHaveBeenCalledWith(table.itemId, table.languageId);
  const dialect = new PgDialect();
  expect(dialect.sqlToQuery(where.mock.calls[1][0]).params.slice(-2)).toEqual([
    recordId,
    "100",
  ]);
  expect(execute).toHaveBeenCalledTimes(2);
  expect(patch).toHaveBeenCalledTimes(101);
});
