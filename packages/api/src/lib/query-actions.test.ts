import type { SQL } from "drizzle-orm";

import { sql } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { describe, expect, it, vi } from "vitest";

import type { QueryContext } from "./query-resource";

import { bindActions } from "./query-actions";

function setup() {
  const execute = vi.fn<(query: SQL) => Promise<unknown>>();
  const run = vi.fn<(query: SQL) => Promise<unknown>>();
  const commit = vi.fn();
  const transaction = async <T>(fn: (tx: QueryContext["db"]) => Promise<T>) => {
    const value = await fn({ execute: run });
    commit();

    return value;
  };
  const db = { execute, transaction };
  const actions = bindActions(c => {
    const user = c.req.header("x-test");

    return user ? { db, user } : null;
  });
  const app = actions({
    list: user =>
      sql`select id, editable from entries where owner=${user} order by id desc`,
    create: {
      Insert: [
        { title: "text" },
        u => u === "staff",
        (u, f) =>
          sql`insert into entries(owner,title) values(${u},${f.title}) returning id`,
      ],
    },
    change: {
      Edit: [
        { rank: "int" },
        (_, r) => r.editable === true,
        (u, f) =>
          sql`update entries set rank=${f.rank} where id=${f.id} and owner=${u} returning id`,
      ],
    },
  });
  const post = async (input: unknown, user = "a") =>
    app.request("/", {
      method: "POST",
      headers: { "x-test": user, "content-type": "application/json" },
      body: JSON.stringify(input),
    });

  return { app, execute, run, commit, post, actions };
}

const edit = { op: "edit", id: 2, rank: 7 };
describe("query actions", () => {
  it("sends only allowed fields and never returns server functions", async () => {
    const { app, execute } = setup();
    expect((await app.request("/")).status).toBe(401);
    expect(execute).not.toHaveBeenCalled();
    execute
      .mockResolvedValueOnce({
        rows: [
          { id: 1, editable: false },
          { id: 2, editable: true },
        ],
      })
      .mockResolvedValueOnce([]);
    const get = async (user: string) =>
      (await app.request("/", { headers: { "x-test": user } })).json();
    expect(await get("a")).toEqual({
      allowed: [],
      actions: { Edit: { rank: "int" } },
      rows: [
        { id: 1, editable: false, allowed: [] },
        { id: 2, editable: true, allowed: ["Edit"] },
      ],
    });
    expect(await get("staff")).toEqual({
      allowed: ["Insert"],
      actions: { Insert: { title: "text" } },
      rows: [],
    });
    const query = new PgDialect().sqlToQuery(execute.mock.calls[0][0]);
    expect(query.params).toEqual(["a"]);
    expect(query.sql).toContain("limit 100");
  });
  it("rejects forged fields, wrong scopes, invalid input and revoked permissions", async () => {
    const { post, run, commit } = setup();
    for (const input of [
      { ...edit, owner: "b" },
      { ...edit, rank: 0 },
      { ...edit, id: undefined },
      { ...edit, id: 3e9 },
      { op: "insert", title: " " },
      { op: "insert", id: 2, title: "x" },
      { op: "insert", title: "x" },
    ]) {
      expect([400, 409]).toContain((await post(input)).status);
    }
    expect(run).not.toHaveBeenCalled();
    for (const rows of [
      [],
      [{ id: 2, editable: false }],
      [{ id: 3, editable: true }],
    ]) {
      run.mockResolvedValueOnce([]).mockResolvedValueOnce(rows);
      expect((await post(edit)).status).toBe(409);
    }
    expect(commit).not.toHaveBeenCalled();
  });
  it("rechecks inside a serializable transaction and requires exactly one result", async () => {
    const { post, run, commit } = setup();
    for (const rows of [[], [{ id: 1 }, { id: 2 }], [{ id: 2 }]]) {
      run
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([{ id: 2, editable: true }])
        .mockResolvedValueOnce(rows);
      expect((await post(edit)).status).toBe(rows.length === 1 ? 204 : 409);
    }
    const queries = run.mock.calls.map(([q]) => new PgDialect().sqlToQuery(q));
    expect(queries[0].sql).toContain("serializable");
    expect(queries[1].params).toEqual(["a", 2]);
    expect(queries[2].params).toEqual([7, 2, "a"]);
    expect(commit).toHaveBeenCalledOnce();
  });
  it("rolls back unique and concurrent conflicts and validates before writing", async () => {
    const { run, post, commit } = setup();
    const insert = { op: "insert", title: "  a'-- " };
    for (const error of [{ code: "23505" }, { cause: { code: "40001" } }]) {
      run.mockRejectedValueOnce(error);
      expect((await post(insert, "staff")).status).toBe(409);
    }
    run.mockResolvedValueOnce([{ id: 1 }]);
    expect((await post(insert, "staff")).status).toBe(204);
    expect(new PgDialect().sqlToQuery(run.mock.calls[2][0]).params).toEqual([
      "staff",
      "a'--",
    ]);
    expect(commit).toHaveBeenCalledOnce();
  });
  it("rejects duplicate declarations", () => {
    const { actions } = setup();
    expect(() =>
      actions({
        list: () => sql`select id from entries`,
        create: { Save: [{}, () => true, () => false] },
        change: { Save: [{}, () => true, () => false] },
      }),
    ).toThrow();
  });
});
