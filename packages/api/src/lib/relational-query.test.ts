import type { SQL } from "drizzle-orm";

import { sql } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { describe, expect, expectTypeOf, it, vi } from "vitest";
import { z } from "zod";

import type { QueryContext } from "./query-resource";

import { bindRelations, relationOperations } from "./relational-query";
import { tableRelations } from "./table-relations";

function setup() {
  const execute = vi.fn<(query: SQL) => Promise<unknown>>();
  const write = vi.fn<(query: SQL) => Promise<unknown>>();
  const commit = vi.fn();
  const transaction = async <T>(
    run: (tx: QueryContext["db"]) => Promise<T>,
  ) => {
    const result = await run({ execute: write });
    commit();

    return result;
  };
  const db = { execute, transaction };
  const relations = bindRelations(c => {
    const id = Number(c.req.header("x-test-member"));

    return id ? { user: { id }, db } : null;
  });

  return { relations, db, execute, write, commit };
}

const base = {
  table: "items",
  columns: ["id", "title"],
  where: () => sql`false`,
  change: () => false,
};

describe("relational queries", () => {
  it.each(["asc", "desc"] as const)(
    "continues a tied %s sort under the current member's policy",
    async direction => {
      const { relations, execute } = setup();
      const app = relations({
        ...base,
        limit: 1,
        order: ["title", direction],
        where: ({ user, query }) =>
          sql`owner = ${user.id} or label = ${query.label}`,
        enrich: (_, rows) => rows.map(row => ({ id: row.id })),
      });
      const first = { id: 8, title: "Łódź 📚" };
      const other = { ...first, id: direction === "asc" ? 9 : 7 };
      execute.mockResolvedValueOnce([first, other]);
      execute.mockResolvedValueOnce({ rows: [other] });
      const page = await app.request("/?label=x", {
        headers: { "x-test-member": "1" },
      });
      const result = z
        .object({ rows: z.array(z.unknown()), next: z.string() })
        .parse(await page.json());
      expect(result.rows).toEqual([{ id: 8 }]);
      expect(result.next).toMatch(/^[\w-]+$/);
      const next = await app.request(`/?label=x&cursor=${result.next}`, {
        headers: { "x-test-member": "2" },
      });
      expect(await next.json()).toEqual({
        rows: [{ id: other.id }],
        next: null,
      });
      const query = new PgDialect().sqlToQuery(execute.mock.calls[1][0]);
      const op = direction === "asc" ? ">" : "<";
      expect(query.sql).toContain(
        `(owner = $1 or label = $2) and ("title", id) ${op}`,
      );
      expect(query.params).toEqual([2, "x", first.title, first.id, 2]);
    },
  );

  it("seeks by descending id and rejects a different order", async () => {
    const { db, execute } = setup();
    const scope = { db, user: 1 };
    const options = { ...base, limit: 1, where: () => sql`true` };
    const ops = relationOperations(options);
    execute.mockResolvedValueOnce([{ id: 9 }, { id: 8 }]).mockResolvedValue([]);
    const page = await ops.read(scope);
    if (!page?.next) throw new Error("Missing cursor");
    const query = { cursor: page.next };
    const other = relationOperations({ ...options, order: ["id", "asc"] });
    expect(await other.read(scope, query)).toBeNull();
    expect(execute).toHaveBeenCalledOnce();
    expect(await ops.read(scope, query)).toEqual({ rows: [], next: null });
    const sqlQuery = new PgDialect().sqlToQuery(execute.mock.calls[1][0]);
    expect(sqlQuery.sql).toContain("and id < $1");
    expect(sqlQuery.params).toEqual([9, 2]);
  });

  it("rejects unsafe options and malformed cursors before SQL", async () => {
    const { relations, execute, db } = setup();
    expect(() => relations({ ...base, table: "items;--" })).toThrow();
    expect(() => relations({ ...base, columns: ["id", "*"] })).toThrow();
    expect(() => relations({ ...base, order: ["secret", "asc"] })).toThrow();
    expect(() => relations({ ...base, limit: 101 })).toThrow();
    const app = relations(base);
    expect((await app.request("/")).status).toBe(401);
    for (const cursor of ["", "!", "bnVsbA"]) {
      const response = await app.request(`/?cursor=${cursor}`, {
        headers: { "x-test-member": "1" },
      });
      expect(response.status).toBe(400);
    }
    const invalid = relationOperations({ ...base, where: vi.fn<() => SQL>() });
    await expect(invalid.read({ db, user: 1 })).rejects.toThrow(TypeError);
    expect(execute).not.toHaveBeenCalled();
  });

  it("keeps typed sort values out of the wrong cursor", async () => {
    const { db, execute } = setup();
    const scope = { db, user: 1 };
    const options = { ...base, columns: ["id", "rank"], limit: 1 };
    const text = relationOperations({ ...options, order: ["rank", "asc"] });
    const ints = relationOperations({
      ...options,
      order: ["rank", "asc", "integer"],
    });
    execute.mockResolvedValueOnce([{ id: 8, rank: "bad" }, { id: 9 }]);
    const page = await text.read(scope);
    if (!page?.next) throw new Error("Missing cursor");
    expect(await ints.read(scope, { cursor: page.next })).toBeNull();
    expect(execute).toHaveBeenCalledOnce();
  });

  it("returns allowed actions on an empty page without reading children", async () => {
    const { db, execute } = setup();
    const fields = { title: "text" } as const;
    const ops = relationOperations(
      tableRelations<number>({
        table: "items",
        columns: ["id", "title"],
        where: () => sql`true`,
        commands: { Insert: { fields, allow: user => user === 1 } },
        related: {
          labels: {
            table: "details",
            parent: "item",
            list: "label",
            where: () => sql`true`,
          },
        },
      }),
    );
    execute.mockResolvedValue([]);
    const creator = await ops.read({ db, user: 1 });
    const reader = await ops.read({ db, user: 2 });
    expect(creator).toEqual({
      rows: [],
      next: null,
      meta: { commands: [{ name: "Insert", fields, row: false }] },
    });
    expect(reader?.meta).toEqual({ commands: [] });
    expect(execute).toHaveBeenCalledTimes(2);
  });

  it("rolls back a rejected write after an earlier statement", async () => {
    const { relations, execute, write, commit } = setup();
    const app = relations({
      ...base,
      input: z.strictObject({ id: z.int() }),
      change: async ({ db, user }, input) => {
        expectTypeOf(input).toEqualTypeOf<{ id: number }>();
        await db.execute(
          sql`update items set seen = true where owner = ${user.id}`,
        );

        return input.id === user.id;
      },
    });
    const post = async (data: unknown, member = "1") =>
      app.request("/", {
        method: "POST",
        headers: {
          "x-test-member": member,
          "content-type": "application/json",
        },
        body: JSON.stringify(data),
      });
    expect((await post({ id: 1 }, "0")).status).toBe(401);
    expect((await post({ id: 1, owner: 1 })).status).toBe(400);
    expect(write).not.toHaveBeenCalled();
    expect((await post({ id: 2 })).status).toBe(409);
    expect(write).toHaveBeenCalledOnce();
    expect(commit).not.toHaveBeenCalled();
    expect((await post({ id: 1 })).status).toBe(204);
    expect(commit).toHaveBeenCalledOnce();
    expect(execute).not.toHaveBeenCalled();
  });
});
