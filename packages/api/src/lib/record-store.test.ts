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

  it("serializes creates before testing capacity and treats an empty result as rejection", async () => {
    const { post, execute } = setup(1);
    execute.mockResolvedValueOnce([]).mockResolvedValueOnce([]);
    expect((await post({ op: "insert", label: "a" })).status).toBe(409);
    const dialect = new PgDialect();
    const [lock, insert] = execute.mock.calls.map(([q]) =>
      dialect.sqlToQuery(q),
    );
    expect(lock?.sql).toContain('lock table "test_items"');
    expect(insert?.sql).toContain("< 500");
    expect(insert?.sql).toContain("::text::jsonb");
    expect(insert?.params).toContain(JSON.stringify({ owner: 1, label: "a" }));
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

  it("rejects unsafe names, absolute URLs and path traversal", () => {
    expect(() => recordBindings('items";', "/api/items")).toThrow();
    for (const url of ["https://host", "//host", "/../admin", "/a?b", '/"']) {
      expect(() => recordBindings("items", url)).toThrow();
    }
  });
});
