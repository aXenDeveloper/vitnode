import type { SQL } from "drizzle-orm";

import { sql } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { describe, expect, it, vi } from "vitest";

import type { QueryContext } from "./query-resource";

import { bindActions, insert, tableActions, update } from "./query-actions";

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

describe("SQL action helpers", () => {
  it("binds columns from the declaration and never writes a client-supplied identity", () => {
    const command = insert<string>(
      "items",
      { label: "text" },
      () => true,
      owner => ({ owner }),
    );
    const statement = command[2]("alice", {
      op: "insert",
      label: "a'--",
      owner: "bob",
    });
    if (!statement) throw new Error("Missing statement");
    const query = new PgDialect().sqlToQuery(statement);
    expect(query.sql).toBe(
      'insert into "items" ("label", "owner") values ($1, $2) returning id',
    );
    expect(query.params).toEqual(["a'--", "alice"]);
  });
  it("binds nullable values and scopes edits to a single ID", () => {
    const command = update(
      "items",
      {},
      () => true,
      () => ({ value: null }),
    );
    expect(command[2](1, { op: "clear" })).toBe(false);
    const statement = command[2](1, { op: "clear", id: 12 });
    if (!statement) throw new Error("Missing statement");
    const query = new PgDialect().sqlToQuery(statement);
    expect(query.sql).toBe(
      'update "items" set "value" = $1 where id = $2 returning id',
    );
    expect(query.params).toEqual([null, 12]);
  });
  it("rejects unsafe identifiers, conflicting columns and rejected state", () => {
    expect(() => insert("items;--", {}, () => true)).toThrow();
    const denied = insert(
      "items",
      { label: "text" },
      () => true,
      () => false,
    );
    expect(denied[2](1, { op: "insert", label: "x" })).toBe(false);
    const bad = insert(
      "items",
      { label: "text" },
      () => true,
      () => ({ label: "hidden" }),
    );
    expect(() => bad[2](1, { op: "insert", label: "x" })).toThrow();
    const invalid = update(
      "items",
      {},
      () => true,
      () => ({ id: 42 }),
    );
    expect(() => invalid[2](1, { op: "set", id: 1 })).toThrow();
  });
});

interface Actor {
  id: string;
  staff: boolean;
}
const actor = { id: "7", staff: false };
const compile = (query: SQL | false | undefined) => {
  if (!query) throw new Error("Missing statement");

  return new PgDialect().sqlToQuery(query);
};

describe("table actions", () => {
  const options = tableActions<Actor>("items", ({ link, patch }) => {
    const notes = link("notes", "item_id");

    return {
      select: user => sql`title, ${notes.count(sql`owner=${user.id}`)} as mine,
        ${notes.latest("label", 5)} as labels, ${notes.exists()} as has_notes`,
      where: user => sql`owner = ${user.id}`,
      create: { Add: [{ title: "text" }, u => u.staff] },
      change: {
        Note: notes.append(
          { label: "text" },
          () => true,
          u => ({ owner: u.id }),
        ),
        Link: notes.append({}, () => true, undefined, [
          () => sql`n=n-1`,
          () => sql`n>0`,
        ]),
        Hide: patch(
          u => u.staff,
          () => sql`hidden=true`,
          () => sql`not hidden`,
        ),
        Clear: notes.remove(
          () => true,
          u => sql`owner=${u.id} or shared`,
        ),
        Pin: notes.updateFirst(
          u => u.staff,
          "id",
          () => sql`pinned=true`,
          () => sql`not pinned`,
        ),
      },
    };
  });

  it("binds correlated aggregates, owner visibility and list bounds", () => {
    const query = compile(options.list(actor));
    expect(query.params).toEqual(["7", 5, "7", 20]);
    expect(query.sql).toContain('c."item_id" = p.id');
    expect(query.sql).toContain("order by c.id desc");
    expect(query.sql).toContain("exists(select 1");
    expect(query.sql).toContain("order by p.id desc");
  });

  it("locks the parent or conditionally updates it before inserting the child", () => {
    const note = compile(
      options.change?.Note[2](actor, { op: "note", id: 12, label: "text" }),
    );
    expect(note.params).toEqual([12, "text", "7"]);
    expect(note.sql).toContain("for update");
    expect(note.sql).toContain(
      'insert into "notes" ("item_id", "label", "owner")',
    );
    const link = compile(options.change?.Link[2](actor, { op: "link", id: 9 }));
    expect(link.sql).toContain('update "items" set n=n-1');
    expect(link.sql).toContain("and (n>0)");
    expect(link.sql).toContain(
      'insert into "notes" ("item_id") select id from target_parent',
    );
  });

  it("scopes writes to the selected parent and locks a single child", () => {
    const data = { op: "clear", id: 3 };
    const clear = compile(options.change?.Clear[2](actor, data));
    expect(clear.sql).toContain(
      'where "item_id" = $1 and (owner=$2 or shared)',
    );
    expect(clear.params).toEqual([3, "7"]);
    const pin = compile(options.change?.Pin[2](actor, data));
    expect(pin.sql).toContain('order by "id" limit 1 for update');
    const hide = compile(options.change?.Hide[2](actor, data));
    expect(hide.sql).toContain("where id = $1 and (not hidden)");
    expect(options.change?.Hide[2](actor, { op: "hide" })).toBe(false);
  });

  it("rejects forged parent keys, unsafe names and unbounded limits", () => {
    const select = () => sql`title`;
    expect(() =>
      tableActions("items", () => ({ select, limit: 101 })),
    ).toThrow();
    expect(() =>
      tableActions("items", ({ link }) => {
        link("notes", "item_id").append({ item_id: "int" }, () => true);

        return { select };
      }),
    ).toThrow();
    expect(() =>
      tableActions("items", ({ link }) => {
        link("notes", "item_id").latest("foo;drop", 1);

        return { select };
      }),
    ).toThrow();
    const forged = tableActions("items", ({ link }) => ({
      select,
      change: {
        Add: link("notes", "item_id").append(
          {},
          () => true,
          () => ({ item_id: 8 }),
        ),
      },
    }));
    expect(() => forged.change?.Add[2]({}, { op: "add", id: 3 })).toThrow();
  });
});
