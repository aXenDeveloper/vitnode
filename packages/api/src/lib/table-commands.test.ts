import type { SQL } from "drizzle-orm";

import { sql } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { describe, expect, it, vi } from "vitest";

import type { TableCommand } from "./table-commands";

import { tableCommands } from "./table-commands";

const insert: TableCommand<number> = {
  allow: user => user > 0,
  fields: { title: "text", link: "https" },
  values: user => ({ owner: user }),
};
const apply: TableCommand<number> = {
  ...insert,
  table: "choices",
  parent: "item",
  fields: { tone: ["Blue", "Red"] },
  conflict: ["item", "owner"],
};
const root = { op: "insert", title: "  a'--  ", link: "https://example.org" };
const child = { op: "apply", id: 8, tone: "blue" };

function setup(
  related = apply,
  where = ({ user }: { user: number }) => sql`open or owner = ${user}`,
) {
  const commands = tableCommands<number>({
    table: "items",
    commands: { Insert: insert, Apply: related },
    where,
  });
  const execute = vi.fn<(query: SQL) => Promise<unknown>>();

  return { ...commands, execute, scope: { db: { execute }, user: 2 } };
}

describe("table commands", () => {
  it.each([
    { ...root, title: "  " },
    { ...root, link: "http://example.org" },
    { ...root, owner: 7 },
    { ...root, id: 2 },
    { ...child, op: "toString" },
    { ...child, tone: "Blue" },
    { ...child, tone: "green" },
    { ...child, id: 1.5 },
    { ...child, item: 1 },
    { op: "apply", tone: "red" },
  ])("rejects malformed or forged inputs %#", body => {
    expect(setup().input.safeParse(body).success).toBe(false);
  });

  it("filters metadata and checks the current user again", async () => {
    const { meta, change, execute, scope } = setup();
    expect(meta(scope).commands).toEqual([
      { name: "Insert", fields: insert.fields, row: false },
      { name: "Apply", fields: apply.fields, row: true },
    ]);
    const denied = { ...scope, user: 0 };
    expect(meta(denied).commands).toEqual([]);
    expect(await change(denied, child)).toBe(false);
    expect(execute).not.toHaveBeenCalled();
  });

  it("binds trimmed fields and server values on insert", async () => {
    const { change, execute, scope } = setup();
    execute.mockResolvedValue([{ id: 1 }]);
    expect(await change(scope, root)).toBe(true);
    const query = new PgDialect().sqlToQuery(execute.mock.calls[0][0]);
    expect(query.sql).toContain(
      'insert into "items" ("title", "link", "owner")',
    );
    expect(query.params).toEqual(["a'--", root.link, 2]);
  });

  it("limits upserts to one visible parent and editable fields", async () => {
    const { change, execute, scope } = setup();
    execute.mockResolvedValue({ rows: [] });
    expect(await change(scope, child)).toBe(false);
    const query = new PgDialect().sqlToQuery(execute.mock.calls[0][0]);
    expect(query.sql).toContain(
      'from "items" where id = $3 and (open or owner = $4)',
    );
    expect(query.sql.replaceAll(/\s+/g, " ")).toContain(
      'on conflict ("item", "owner") do update set "tone" = excluded."tone" returning id',
    );
    expect(query.params).toEqual(["blue", 2, 8, 2]);
  });

  it("fails closed on unsafe declarations and missing policies", async () => {
    expect(() => setup({ ...apply, table: 'bad"' })).toThrow();
    expect(() => setup({ ...apply, parent: undefined })).toThrow();
    expect(() => setup({ ...apply, conflict: ["owner"] })).toThrow();
    for (const commands of [
      setup(apply, vi.fn<() => SQL>()),
      setup({ ...apply, values: () => ({ tone: "red" }) }),
      setup({ ...apply, conflict: ["item", "tone"] }),
    ]) {
      await expect(commands.change(commands.scope, child)).rejects.toThrow();
      expect(commands.execute).not.toHaveBeenCalled();
    }
  });

  it("propagates database failures", async () => {
    const { change, execute, scope } = setup();
    execute.mockRejectedValue(new Error("offline"));
    await expect(change(scope, child)).rejects.toThrow("offline");
  });
});
