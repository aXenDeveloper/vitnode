import type { SQL } from "drizzle-orm";

import { sql } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { describe, expect, expectTypeOf, it, vi } from "vitest";
import { z } from "zod";

import { bindQueries } from "./query-resource";

const setup = () => {
  const execute = vi.fn<(statement: SQL) => Promise<unknown>>();
  const resource = bindQueries(c => {
    const id = Number(c.req.header("x-test-member"));

    return id ? { user: { id }, db: { execute } } : null;
  });
  const app = resource({
    contract: {
      input: z.strictObject({ text: z.string().trim().min(1) }),
      output: z.object({
        rows: z.array(z.object({ text: z.string() })),
        meta: z.number(),
      }),
    },
    select: ({ user }) => sql`select text from items where owner = ${user.id}`,
    meta: ({ user }) => user.id,
    change: ({ user }, input) => {
      expectTypeOf(input).toEqualTypeOf<{ text: string }>();

      return (
        user.id === 1 &&
        sql`update items set text = ${input.text} where owner = ${user.id} returning id`
      );
    },
  });
  const post = async (id: string, value: unknown) =>
    app.request("/", {
      body: JSON.stringify(value),
      method: "POST",
      headers: { "content-type": "application/json", "x-test-member": id },
    });

  return { app, execute, post };
};

describe("query resources", () => {
  it("binds each request separately and filters database output", async () => {
    const { app, execute } = setup();
    expect((await app.request("/")).status).toBe(401);
    expect(execute).not.toHaveBeenCalled();
    execute.mockResolvedValue({ rows: [{ text: "ok", internal: 4 }] });
    for (const id of [1, 2]) {
      const result = await app.request("/", {
        headers: { "x-test-member": String(id) },
      });
      expect(await result.json()).toEqual({ rows: [{ text: "ok" }], meta: id });
    }
  });

  it("checks input before SQL and only succeeds with a returned row", async () => {
    const { execute, post } = setup();
    expect((await post("0", { text: "a" })).status).toBe(401);
    expect((await post("1", { text: " " })).status).toBe(400);
    expect((await post("2", { text: "x", user: 1 })).status).toBe(400);
    expect((await post("2", { text: "x" })).status).toBe(409);
    expect(execute).not.toHaveBeenCalled();
    execute.mockResolvedValueOnce([]).mockResolvedValueOnce([{ id: 2 }]);
    expect((await post("1", { text: " new " })).status).toBe(409);
    expect((await post("1", { text: "new" })).status).toBe(204);
    const statement = execute.mock.calls[0]?.[0];
    if (!statement) throw new Error("Missing SQL");
    const query = new PgDialect().sqlToQuery(statement);
    expect(query.params).toEqual(["new", 1]);
    expect(query.sql).toContain("select 1 from changed limit 1");
  });
});
