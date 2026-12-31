import { sql } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";

import { actionOperations } from "./query-actions";
import { actionModel } from "./query-model";

interface Viewer {
  id: string;
}

const select = () => sql`title`;
const allow = () => true;
const definition = actionModel<Viewer>("items", ({ link }) => {
  const notes = link("notes", "item_id", "label author");
  const entries = link("entries", "item_id", "actor visible:flag", "actor");

  return {
    columns: "owner hidden:flag meta?",
    unique: "owner title",
    select: u =>
      sql`title, ${notes.latest("label", 5)} as labels, ${entries.exists(sql`actor = ${u.id}`)} as mine`,
    create: {
      Add: ["title cost:int published:instant", allow, u => ({ owner: u.id })],
    },
    change: { Note: notes.append("label", allow, u => ({ author: u.id })) },
  };
});

describe("action model", () => {
  it("generates one initial migration with foreign keys, indexes and defaults", () => {
    const { migration } = definition;
    expect(migration).toContain('"published" timestamptz NOT NULL');
    expect(migration).toContain('"meta" text,');
    expect(migration).toContain('"hidden" boolean NOT NULL DEFAULT false');
    expect(migration).toContain('UNIQUE ("owner", "title")');
    expect(migration).toContain(
      '"item_id" integer NOT NULL REFERENCES "items" ("id")',
    );
    expect(migration).toContain('CREATE INDEX ON "notes" ("item_id", "id");');
    expect(migration).toContain('PRIMARY KEY ("item_id", "actor")');
    expect(migration).not.toContain('INDEX ON "entries"');
  });

  it("validates permitted inputs and excludes private server fields", () => {
    const { contract } = actionOperations(definition.actions);
    const add = {
      op: "add",
      title: "Title",
      cost: 2,
      published: "2025-01-01T10:00:00Z",
    };
    expect(contract.input.safeParse(add).success).toBe(true);
    for (const invalid of [
      { owner: "fake" },
      { cost: 0 },
      { hidden: true },
      { title: "  " },
      { published: "bad" },
    ]) {
      expect(contract.input.safeParse({ ...add, ...invalid }).success).toBe(
        false,
      );
    }
    const note = { op: "note", id: 2, label: "entry" };
    expect(contract.input.safeParse(note).success).toBe(true);
    expect(contract.input.safeParse({ ...note, item_id: 3 }).success).toBe(
      false,
    );
    const query = new PgDialect().sqlToQuery(
      definition.actions.list({ id: "self" }),
    );
    expect(query.params).toContain("self");
    expect(query.sql).not.toContain("owner");
  });

  it("rejects ambiguous declarations, unsafe names and invalid keys", () => {
    for (const columns of [
      "a a",
      "a:money",
      "a:",
      "x;drop",
      "id",
      "constructor",
      "ctid",
      "value:int:flag",
    ]) {
      expect(() => actionModel("items", () => ({ select, columns }))).toThrow();
    }
    for (const unique of ["missing", "a a", "optional", ""]) {
      expect(() =>
        actionModel("items", () => ({
          select,
          columns: "a optional?",
          unique,
        })),
      ).toThrow();
    }
    for (const input of ["held", "a?", "author:int"]) {
      expect(() =>
        actionModel("items", () => ({
          select,
          columns: "held author",
          create: { Add: [input, allow] },
        })),
      ).toThrow();
    }
  });

  it("rejects client parent keys, invalid child inputs and ordering without a serial id", () => {
    for (const field of ["item_id", "missing", "private", "label label"]) {
      expect(() =>
        actionModel("items", ({ link }) => ({
          select,
          change: {
            Add: link("notes", "item_id", "label private?").append(
              field,
              allow,
            ),
          },
        })),
      ).toThrow();
    }
    expect(() =>
      actionModel("items", ({ link }) => {
        link("notes", "item_id", "label", "label").latest("label", 3);

        return { select };
      }),
    ).toThrow();
  });
});
