import { sql } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";

import type { TableAccess, TableDefinition } from "./table-definition";

import { tableBindings } from "./record-bindings";
import { definedRelations, tableSchema } from "./table-definition";

const definition: TableDefinition = {
  table: "items",
  columns: ["id", "title"],
  actor: "owner",
  parent: "item_id",
  commands: {
    Insert: { fields: { title: "text" } },
    Append: {
      table: "notes",
      fields: { label: "text" },
      list: { labels: "label" },
    },
    Mark: {
      table: "marks",
      fields: { tone: ["Red", "Blue"] },
      count: { reds: ["tone", "red"] },
      conflict: ["item_id", "owner"],
    },
  },
};
const access: TableAccess<string> = {
  allow: {
    Insert: user => user === "staff",
    Append: () => true,
    Mark: () => true,
  },
  actor: user => user,
  where: ({ table, user }) => sql`owner = ${user} and ${table} <> ''`,
};

describe("table definitions", () => {
  it("derives the migration, bindings and public projection from the same fields", () => {
    const files = tableBindings(definition, "/api/items");
    expect(files["schema.sql"]).toContain('"item_id" integer NOT NULL');
    expect(files["schema.sql"]).toContain(
      'UNIQUE INDEX "marks_item_id_owner_uidx"',
    );
    expect(files["schema.ts"]).toContain('pg.text("owner").notNull()');
    expect(files["api.js"]).toContain("definedRelations");
    expect(files["page.jsx"]).not.toContain("itemsTable");
    const ops = definedRelations(definition, access);
    expect(ops.columns).toEqual(["id", "title"]);
    expect(
      ops.input?.safeParse({ op: "mark", id: 9, tone: "red" }).success,
    ).toBe(true);
    expect(
      ops.input?.safeParse({ op: "mark", id: 9, tone: "red", owner: "other" })
        .success,
    ).toBe(false);
  });
  it("scopes related projections and fails closed on missing permissions", async () => {
    const execute = vi
      .fn()
      .mockResolvedValue([{ id: 7, labels: ["A"], reds: 1 }]);
    const where = vi.fn(access.where);
    const ops = definedRelations(definition, { ...access, where });
    const scope = { user: "a", db: { execute }, query: {} };
    await ops.where(scope);
    expect(await ops.enrich?.(scope, [{ id: 7 }])).toEqual([
      { id: 7, labels: ["A"], reds: 1 },
    ]);
    expect(where.mock.calls.map(([arg]) => arg.table)).toEqual([
      "items",
      "notes",
      "marks",
    ]);
    expect(() =>
      definedRelations(definition, { ...access, allow: {} }),
    ).toThrow();
    expect(await ops.change(scope, { op: "insert", title: "X" })).toBe(false);
    expect(execute).toHaveBeenCalledOnce();
  });
  it("rejects duplicate targets, forged columns, conflicting aliases and cross-actor keys", () => {
    const invalid = [
      { table: "notes", fields: {} },
      { table: "extra", fields: { owner: "text" } },
      { table: "extra", fields: { item_id: "text" } },
      { table: "extra", fields: {}, list: { title: "owner" } },
      { table: "extra", fields: {}, count: { n: ["absent", "open"] } },
      { table: "extra", fields: {}, conflict: ["item_id"] },
      { table: "extra", fields: {}, conflict: ["owner", "label"] },
      { table: "__proto__", fields: {} },
    ] as const;
    for (const Extra of invalid) {
      expect(() =>
        tableSchema({
          ...definition,
          commands: { ...definition.commands, Extra },
        }),
      ).toThrow();
    }
    expect(() =>
      tableSchema({ ...definition, columns: ["id", "secret"] }),
    ).toThrow();
  });
});
