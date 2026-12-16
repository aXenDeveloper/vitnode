import type { Context } from "hono";

import { OpenAPIHono } from "@hono/zod-openapi";
import { describe, expect, it } from "vitest";

import { availableAiActionsAdminRoute } from "./available.route";

describe("GET /admin/ai/assist/available", () => {
  it("answers an administrator with no permissions at all", async () => {
    const app = new OpenAPIHono();
    app.use("*", async (c, next) => {
      c.set("admin", {
        user: { id: 7, roleId: 3 },
      } as unknown as Context["var"]["admin"]);
      c.set("ai", {
        ledger: () => ({
          loadSettings: async () => await Promise.resolve({ enabled: false }),
        }),
      } as unknown as Context["var"]["ai"]);
      await next();
    });
    app.openapi(
      availableAiActionsAdminRoute.route,
      availableAiActionsAdminRoute.handler as never,
    );

    const response = await app.request("/assist/available");

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ actions: [] });
  });
});
