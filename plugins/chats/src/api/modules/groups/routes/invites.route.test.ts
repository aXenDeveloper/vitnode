import type { SQL } from "drizzle-orm";

import { OpenAPIHono } from "@hono/zod-openapi";
import { PgDialect } from "drizzle-orm/pg-core";
import { expect, it, vi } from "vitest";

import { chatsApiPlugin } from "@/config.api";
import { createWorld, VIEWER } from "@/tests/world";

const { hono } = chatsApiPlugin();

it("holds the inviter's daily number before the group and the count", async () => {
  const { db, reads, variables } = createWorld({
    kind: "group",
    conversation: { ownerId: VIEWER.id },
    member: { role: "owner" },
  });
  const order: string[] = [];
  const push = reads.push.bind(reads);
  reads.push = (...tables) => {
    order.push(...tables);

    return push(...tables);
  };
  vi.spyOn(db, "execute").mockImplementation((async (query: SQL) => {
    order.push(...new PgDialect().sqlToQuery(query).params.map(String));

    return await Promise.resolve([]);
  }) as never);
  variables.notifications = { publish: async () => Promise.resolve() };
  const app = new OpenAPIHono();
  app.use("*", async (c, next) => {
    for (const [key, value] of Object.entries(variables)) {
      c.set(key as never, value as never);
    }
    await next();
  });
  app.route("/", hono);
  const response = await app.request("/groups/5/invites", {
    body: JSON.stringify({ userIds: [3] }),
    headers: { "Content-Type": "application/json" },
    method: "POST",
  });

  expect(response.status).toBe(200);
  const held = order.indexOf(`chats:quota:${VIEWER.id}`);
  expect(held).toBeGreaterThan(-1);
  expect(order.indexOf("chats_conversations")).toBeGreaterThan(held);
  expect(order.indexOf("chats_invites")).toBeGreaterThan(held);
});
