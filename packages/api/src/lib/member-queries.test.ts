import type { Context } from "hono";

import { OpenAPIHono } from "@hono/zod-openapi";
import { sql } from "drizzle-orm";
import { expect, it, vi } from "vitest";
import { z } from "zod";

import { createTestCache } from "@/tests/cache";
import { grantStaffPermissions } from "@/tests/staff-permissions";

import { memberActions } from "./member-actions";
import { memberQueries } from "./member-queries";
import { memberRecords } from "./member-records";
import { recordContract } from "./record-contract";
import { defineStaffPermissions } from "./staff-permissions";

// Empty site settings, role memberships and legal version metadata.
const emptySelect = () => ({
  from: () => ({
    limit: () => [],
    where: () => Object.assign([], { limit: () => [], orderBy: () => [] }),
  }),
});

it("resolves the signed-in member, grants and database on each request", async () => {
  const cache = createTestCache();
  const pluginId = "@vitnode/test";
  const ref = defineStaffPermissions(
    { id: pluginId },
    { moderator: { items: ["can_edit"] } },
  ).moderator.items.canEdit;
  const execute = vi.fn<() => Promise<unknown>>().mockResolvedValue([]);
  const app = new OpenAPIHono();
  app.use("*", async (c, next) => {
    const id = Number(c.req.header("x-test-member"));
    c.set("cache", cache);
    const db = { execute, select: emptySelect };
    c.set("db", db as unknown as Context["var"]["db"]);
    c.set("user", id ? ({ id, roleId: 1 } as Context["var"]["user"]) : null);
    await next();
  });
  const routes = memberQueries({
    pluginId,
    path: "/items",
    contract: {
      input: z.strictObject({ text: z.string() }),
      output: z.object({ rows: z.array(z.string()), meta: z.boolean() }),
    },
    select: ({ user }) => sql`select text from items where owner = ${user.id}`,
    meta: async ({ can }) => can(ref),
    change: () => false,
  });
  for (const route of routes) app.openapi(route.route, route.handler);
  expect((await app.request("/items")).status).toBe(401);
  expect(execute).not.toHaveBeenCalled();
  for (const id of [1, 2]) {
    await grantStaffPermissions(cache, {
      type: "moderator",
      userId: id,
      permissions:
        id === 1
          ? [{ module: "items", permission: "can_edit", plugin: pluginId }]
          : [],
    });
    const res = await app.request("/items", {
      headers: { "x-test-member": String(id) },
    });
    expect(res.headers.get("cache-control")).toContain("no-store");
    expect(await res.json()).toEqual({ rows: [], meta: id === 1 });
  }
  expect(execute).toHaveBeenCalledTimes(2);
});

it("keeps the native record projection and commands scoped to the current member", async () => {
  const app = new OpenAPIHono();
  const execute = vi
    .fn()
    .mockResolvedValue([
      { id: 4, version: 1, value: { owner: 1, label: "a" } },
    ]);
  app.use("*", async (c, next) => {
    const id = Number(c.req.header("x-test-member"));
    c.set("cache", createTestCache());
    const db = { execute, select: emptySelect };
    c.set("db", db as unknown as Context["var"]["db"]);
    c.set("user", id ? ({ id, roleId: 1 } as Context["var"]["user"]) : null);
    await next();
  });
  const routes = memberRecords({
    pluginId: "@vitnode/test",
    path: "/records",
    table: "test_items",
    contract: recordContract({ label: "text" }, { Drop: {} }),
    actor: ({ user }) => user.id,
    view: (id, row) => id === row.owner && row,
    change: { Drop: [() => true, () => null] },
  });
  for (const route of routes) app.openapi(route.route, route.handler);
  expect((await app.request("/records")).status).toBe(401);
  expect(execute).not.toHaveBeenCalled();
  const authorized = await app.request("/records", {
    headers: { "x-test-member": "1" },
  });
  expect(authorized.headers.get("cache-control")).toContain("no-store");
  expect(await authorized.json()).toEqual({
    allowed: [],
    rows: [{ id: 4, label: "a", allowed: ["Drop"] }],
  });
  const other = { "x-test-member": "2", "content-type": "application/json" };
  expect(
    await (await app.request("/records", { headers: other })).json(),
  ).toEqual({ allowed: [], rows: [] });
  const res = await app.request("/records", {
    method: "POST",
    headers: other,
    body: JSON.stringify({ op: "drop", id: 4 }),
  });
  expect(res.status).toBe(409);
  expect(execute).toHaveBeenCalledTimes(3);
});

it("binds the signed-in actor to action queries on every request", async () => {
  const app = new OpenAPIHono();
  const execute = vi.fn().mockResolvedValue([{ id: 4, title: "Test" }]);
  const transaction = async (
    run: (tx: { execute: typeof execute }) => Promise<boolean>,
  ) => run({ execute });
  app.use("*", async (c, next) => {
    const id = Number(c.req.header("x-test-member"));
    c.set("cache", createTestCache());
    const db = { execute, transaction, select: emptySelect };
    c.set("db", db as unknown as Context["var"]["db"]);
    c.set("user", id ? ({ id, roleId: 1 } as Context["var"]["user"]) : null);
    await next();
  });
  const routes = memberActions({
    pluginId: "@vitnode/test",
    path: "/actions",
    actor: ({ user }) => user.id,
    list: id => sql`select id, title from items where owner = ${id}`,
    create: {
      Insert: [
        { title: "text" },
        id => id === 1,
        (id, fields) =>
          sql`insert into items(owner,title) values (${id},${fields.title}) returning id`,
      ],
    },
  });
  for (const route of routes) app.openapi(route.route, route.handler);
  expect((await app.request("/actions")).status).toBe(401);
  expect(execute).not.toHaveBeenCalled();
  const res = await app.request("/actions", {
    headers: { "x-test-member": "1" },
  });
  expect(res.headers.get("cache-control")).toContain("no-store");
  expect(await res.json()).toEqual({
    actions: { Insert: { title: "text" } },
    allowed: ["Insert"],
    rows: [{ id: 4, title: "Test", allowed: [] }],
  });
  const submit = async (member: string) =>
    app.request("/actions", {
      method: "POST",
      headers: { "content-type": "application/json", "x-test-member": member },
      body: JSON.stringify({ op: "insert", title: "A" }),
    });
  expect((await submit("2")).status).toBe(409);
  expect((await submit("1")).status).toBe(204);
  expect(execute).toHaveBeenCalledTimes(2);
});
