import { parseSync } from "oxc-parser";
import { describe, expect, it } from "vitest";

import type { SchemaOptions } from "./relational-schema";

import { relationalSchema } from "./relational-schema";

const tables = {
  notes: { item: "ref:items", body: "text" },
  items: { title: "text", rank: "integer", published: "boolean" },
  tags: { label: "text" },
} as const;

describe("relationalSchema", () => {
  it("accepts forward references and merges redundant index requests", () => {
    const input = {
      tables,
      indexes: { items: [["published", "rank"]] },
      many: { item_tags: ["items", "tags"] },
      unique: { items: [["title", "rank"]] },
    } as const;
    const result = relationalSchema(input);
    expect(parseSync("schema.ts", result.source).errors).toEqual([]);
    expect(
      relationalSchema({
        ...input,
        indexes: { ...input.indexes, notes: [["item"], ["item"]] },
      }),
    ).toEqual(result);
  });

  it.each([
    "id",
    "ctid",
    "constructor",
    "a.b",
    "x".repeat(64),
    'name"); DROP TABLE items; --',
  ])("rejects unsafe or reserved columns (%s)", field => {
    expect(() =>
      relationalSchema({ tables: { items: { [field]: "text" } } }),
    ).toThrow(TypeError);
  });

  const invalid: SchemaOptions[] = [
    { tables: { "bad-name": {} } },
    { tables: { items: { owner: "ref:unknown" } } },
    { tables: { items: { owner: "ref:toString" } } },
    { tables: { items: {}, items_id_seq: {} } },
    { tables: { items: {}, items_pkey: {} } },
    { tables, indexes: { missing: [["rank"]] } },
    { tables, indexes: { items: [["rank", "rank"]] } },
    { tables, indexes: { items: [["unknown"]] } },
    { tables, unique: { items: [[]] } },
    { tables, many: { items: ["items", "tags"] } },
    { tables, many: { links: ["items", "missing"] } },
  ];
  it.each(invalid)("rejects an inconsistent schema %#", input => {
    expect(() => relationalSchema(input)).toThrow(TypeError);
  });

  it("rejects distinct keys with the same generated index name", () => {
    expect(() =>
      relationalSchema({
        tables: { items: { a: "text", b: "text", a_b: "text" } },
        indexes: { items: [["a", "b"], ["a_b"]] },
      }),
    ).toThrow(/Duplicate name/);
  });
});
