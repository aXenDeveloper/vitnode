import type { Context } from "hono";

import { OpenAPIHono } from "@hono/zod-openapi";
import { sql } from "drizzle-orm";
import { expect, it, vi } from "vitest";
import { z } from "zod";

import { createTestCache } from "@/tests/cache";
import { grantStaffPermissions } from "@/tests/staff-permissions";

import { memberQueries } from "./member-queries";
import { defineStaffPermissions } from "./staff-permissions";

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
    const db = {
      execute,
      select: () => ({
        from: () => ({
          where: () => ({
            limit: vi.fn().mockResolvedValue([]),
          }),
        }),
      }),
    };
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
