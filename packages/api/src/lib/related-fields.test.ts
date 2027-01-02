import type { SQL } from "drizzle-orm";

import { sql } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { describe, expect, it, vi } from "vitest";

import type { RelatedField } from "./related-fields";

import { relatedFields } from "./related-fields";

const child = {
  table: "children",
  parent: "parent_id",
  where: ({ user }: { user: number }) => sql`owner = ${user} or shared`,
};

describe("related fields", () => {
  it("binds both policies and keeps parent order in one batch", async () => {
    const value = "x' or true --";
    const enrich = relatedFields<number>({
      names: { ...child, list: "name", limit: 3 },
      total: {
        ...child,
        count: ["kind", value],
        where: ({ user }) => sql`reader = ${user} or public_read`,
      },
    });
    const first = { id: 8, names: [], total: 0 };
    const second = { id: 2, names: ["a"], total: 1 };
    const execute = vi.fn<(query: SQL) => Promise<unknown>>();
    execute.mockResolvedValue({ rows: [second, first] });
    const scope = { db: { execute }, user: 7 };
    const rows = [{ id: 8, x: 1 }, { id: 2 }, { id: 8, x: 2 }];
    expect(await enrich(scope, rows)).toEqual([
      { ...first, x: 1 },
      second,
      { ...first, x: 2 },
    ]);
    expect(execute).toHaveBeenCalledOnce();
    const query = new PgDialect().sqlToQuery(execute.mock.calls[0][0]);
    expect(query.params).toEqual([7, 3, 7, value, 8, 2]);
    expect(query.sql).not.toContain(value);
    expect(query.sql).toContain(
      '"parent_id" = _page.id and (owner = $1 or shared)',
    );
    expect(query.sql).toContain('order by "children".id desc limit $2');
    expect(query.sql).toContain(
      '"parent_id" = _page.id and (reader = $3 or public_read)',
    );
    expect(query.sql).toContain('and "children"."kind" = $4');
  });

  it("skips empty pages and evaluates visibility on every read", async () => {
    const enrich = relatedFields({ names: { ...child, list: "name" } });
    const execute = vi.fn<(query: SQL) => Promise<unknown>>();
    execute.mockResolvedValue([{ id: 1, names: [] }]);
    const db = { execute };
    expect(await enrich({ db, user: 1 }, [])).toEqual([]);
    expect(execute).not.toHaveBeenCalled();
    for (const user of [1, 2]) {
      await enrich({ db, user }, [{ id: 1 }]);
      const query = new PgDialect().sqlToQuery(execute.mock.calls[user - 1][0]);
      expect(query.params).toEqual([user, 10, 1]);
    }
  });

  it("rejects ambiguous projections, unsafe names and bad limits", () => {
    const field = (options: Partial<RelatedField<number>>) =>
      relatedFields({ names: { ...child, ...options } });
    const list = { list: "name" };
    expect(() => field({})).toThrow();
    expect(() => field({ ...list, count: ["kind", "x"] })).toThrow();
    expect(() => field({ list: "*" })).toThrow();
    expect(() => field({ count: ["kind;--", "x"] })).toThrow();
    expect(() => field({ ...list, parent: "x.id" })).toThrow();
    expect(() => field({ ...list, where: undefined })).toThrow();
    for (const limit of [0, 1.5, 101]) {
      expect(() => field({ ...list, limit })).toThrow();
    }
  });

  it("rejects bad policies, ids and collisions before SQL", async () => {
    const execute = vi.fn<(query: SQL) => Promise<unknown>>();
    const scope = { db: { execute }, user: 1 };
    const field = { ...child, list: "name" };
    for (const where of [vi.fn<() => SQL>(), () => sql.empty()]) {
      const bad = relatedFields({ names: { ...field, where } });
      await expect(bad(scope, [{ id: 1 }])).rejects.toThrow(TypeError);
    }
    const enrich = relatedFields({ names: field });
    await expect(enrich(scope, [{ id: "1" }])).rejects.toThrow();
    await expect(enrich(scope, [{ id: 1, names: [] }])).rejects.toThrow();
    expect(execute).not.toHaveBeenCalled();
  });
});
