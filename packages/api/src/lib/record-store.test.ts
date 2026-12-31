import type { SQL } from "drizzle-orm";

import { PgDialect } from "drizzle-orm/pg-core";
import { describe, expect, it, vi } from "vitest";

import type { QueryContext } from "./query-resource";

import { recordBindings } from "./record-bindings";
import { recordContract } from "./record-contract";
import { bindRecords } from "./record-store";

const contract = recordContract(
  { label: "text" },
  { Insert: { label: "text" }, Rename: { label: "text" }, Drop: {} },
);

type State = Record<string, unknown> & { label: string; owner: number };

const setup = (id: number) => {
  const execute = vi.fn<(query: SQL) => Promise<unknown>>();
  const transaction = async <T>(run: (tx: QueryContext["db"]) => Promise<T>) =>
    run({ execute });
  const records = bindRecords(() =>
    id ? { user: { id }, db: { execute, transaction } } : null,
  );
  const own = (u: { id: number }, r: State) => u.id === r.owner;
  const app = records<State, { label: "text" }, typeof contract.actions>(
    contract,
    {
      table: "test_items",
      view: (user, row: State) => own(user, row) && row,
      create: {
        Insert: [
          user => user.id === 1,
          (user, fields) => ({ owner: user.id, label: fields.label }),
        ],
      },
      change: {
        Rename: [own, (user, row, fields) => ({ label: fields.label })],
        Drop: [own, () => null],
      },
    },
  );
  const post = async (value: unknown) =>
    app.request("/", {
      body: JSON.stringify(value),
      method: "POST",
      headers: { "content-type": "application/json" },
    });

  return { app, execute, post };
};

const row = { id: 8, version: 3, value: { owner: 1, label: "Private" } };

describe("record commands", () => {
  it("denies guests, invalid action names and untrusted fields before SQL", async () => {
    expect((await setup(0).app.request("/")).status).toBe(401);
    const { post, execute } = setup(2);
    expect((await post({ op: "insert", label: "a" })).status).toBe(409);
    expect((await post({ op: "insert", label: "a", owner: 1 })).status).toBe(
      400,
    );
    expect((await post({ op: "drop" })).status).toBe(409);
    expect((await post({ op: "constructor" })).status).toBe(400);
    expect(execute).not.toHaveBeenCalled();
  });

  it("uses a single insert with no table lock or capacity count", async () => {
    const { post, execute } = setup(1);
    execute.mockResolvedValueOnce([{ id: 1000001 }]).mockResolvedValueOnce([]);
    expect((await post({ op: "insert", label: "a" })).status).toBe(204);
    expect((await post({ op: "insert", label: "a" })).status).toBe(409);
    expect(execute).toHaveBeenCalledTimes(2);
    const q = execute.mock.calls[0]?.[0];
    if (!q) throw new Error("Missing insert");
    const insert = new PgDialect().sqlToQuery(q);
    expect(insert.sql).not.toMatch(/lock table|count\(/);
    expect(insert.sql).toContain("::text::jsonb");
    expect(insert.params).toContain(JSON.stringify({ owner: 1, label: "a" }));
  });

  it("bounds each read and advances past hidden rows without repeating the cursor row", async () => {
    const { app, execute } = setup(1);
    execute
      .mockResolvedValueOnce(
        Array.from({ length: 51 }, (_, n) => ({
          ...row,
          id: n + 1001,
          value: { ...row.value, owner: n === 49 ? 2 : 1 },
        })),
      )
      .mockResolvedValueOnce([{ ...row, id: 1051 }]);
    const first = await app.request("/");
    const data = (await first.json()) as { rows: unknown[]; next: string };
    expect(data.rows).toHaveLength(49);
    expect(data.next).toBe("1050");
    const second = await app.request("/?cursor=1050");
    expect(await second.json()).toMatchObject({ rows: [{ id: 1051 }] });
    const q = execute.mock.calls[1]?.[0];
    if (!q) throw new Error("Missing read");
    const parsed = new PgDialect().sqlToQuery(q);
    expect(parsed.params).toEqual([1050, 51]);
    expect(parsed.sql).not.toMatch(/offset/i);
    expect((await app.request("/?cursor=-1")).status).toBe(400);
    expect(execute).toHaveBeenCalledTimes(2);
  });

  it("exposes only the public fields of visible rows", async () => {
    const { app, execute } = setup(1);
    execute.mockResolvedValue([
      row,
      { ...row, value: { owner: 2, label: "secret" } },
    ]);
    expect(await (await app.request("/")).json()).toEqual({
      allowed: ["Insert"],
      rows: [{ id: 8, label: "Private", allowed: ["Rename", "Drop"] }],
    });
  });

  it("rechecks visibility, keeps values bound and rejects a lost race", async () => {
    const other = setup(2);
    other.execute.mockResolvedValue([row]);
    expect((await other.post({ op: "drop", id: 8 })).status).toBe(409);
    expect(other.execute).toHaveBeenCalledTimes(1);
    const { post, execute } = setup(1);
    execute.mockResolvedValueOnce([row]).mockResolvedValueOnce([]);
    expect((await post({ op: "rename", id: 8, label: "x" })).status).toBe(409);
    const call = execute.mock.calls[1]?.[0];
    if (!call) throw new Error("Missing update");
    const query = new PgDialect().sqlToQuery(call);
    expect(query.params).toContain(3);
    expect(query.sql).toContain("and version =");
  });

  it("fails closed on ambiguous or reserved command contracts", () => {
    expect(() => recordContract({}, { X: {}, x: {} })).toThrow();
    expect(() => recordContract({ id: "text" }, { A: {} })).toThrow();
    expect(() => recordContract({}, {})).toThrow();
  });
});

describe("record bindings", () => {
  it("keeps the plugin server code out of the public modules", () => {
    const files = recordBindings("example_items", "/api/items");
    expect(files["schema.sql"]).toContain('"example_items"');
    expect(files["api.js"]).toContain("./rules.js");
    expect(files["page.jsx"]).toContain("./view.jsx");
    expect(files["page.jsx"]).toContain('"/api/items"');
    const client = files["contract.js"] + files["page.jsx"];
    expect(client).not.toMatch(/rules|host|<main|<article|example_items/);
  });

  it("generates typed tables and connects an independently authored view", () => {
    const files = recordBindings(
      { tables: { items: { label: "text" } } },
      "/api/items",
    );
    expect(files["schema.ts"]).toContain("pg.pgTable");
    expect(files["schema.sql"]).not.toMatch(/jsonb/i);
    expect(files["api.js"]).toContain("relations(rules)");
    expect(files["page.jsx"]).toContain('useRelationPage("/api/items")');
    expect(files["page.jsx"]).not.toMatch(/rules|<main|<article/);
  });

  it("rejects unsafe names, absolute URLs and path traversal", () => {
    expect(() => recordBindings('items";', "/api/items")).toThrow();
    for (const url of ["https://host", "//host", "/../admin", "/a?b", '/"']) {
      expect(() => recordBindings("items", url)).toThrow();
    }
  });
});
