import type { Context } from "hono";

import { OpenAPIHono } from "@hono/zod-openapi";
import { expect, it } from "vitest";

import { core_ai_runs } from "@/database/ai";
import { aiFeedbackAdminRoute } from "@/modules/admin/ai/routes/feedback.route";
import { createMemoryDb } from "@/tests/memory-db";

import { aiFeedbackRoute } from "./feedback.route";

it.each([
  ["/runs/1/feedback", null, null, 401],
  ["/assist/runs/1/feedback", 7, null, 403],
  ["/runs/1/feedback", 7, null, 200],
  ["/runs/1/feedback", 7, 8, 404],
  ["/assist/runs/1/feedback", null, 7, 200],
  ["/assist/runs/1/feedback", null, 8, 404],
  ["/runs/2/feedback", 7, null, 404],
] as const)(
  "checks feedback owner and run status for %s (member %s, admin %s)",
  async (path, userId, adminId, status) => {
    const memory = createMemoryDb([
      [
        core_ai_runs,
        [
          { id: 1, userId: 7, status: "succeeded" },
          { id: 2, userId: 7, status: "failed" },
        ],
      ],
    ]);
    const app = new OpenAPIHono();
    app.use("*", async (c, next) => {
      c.set("db", memory.db as unknown as Context["var"]["db"]);
      c.set("user", (userId ? { id: userId } : null) as Context["var"]["user"]);
      c.set(
        "admin",
        (adminId ? { user: { id: adminId } } : null) as Context["var"]["admin"],
      );
      await next();
    });
    for (const route of [aiFeedbackRoute, aiFeedbackAdminRoute])
      app.openapi(route.route, route.handler);
    const response = await app.request(path, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ accepted: true }),
    });
    expect(response.status).toBe(status);
    expect(
      memory
        .rows(core_ai_runs)
        .filter(row => row.accepted)
        .map(row => row.id),
    ).toEqual(status === 200 ? [1] : []);
  },
);
