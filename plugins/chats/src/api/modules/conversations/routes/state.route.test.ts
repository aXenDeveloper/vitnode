import { OpenAPIHono } from "@hono/zod-openapi";
import { expect, it } from "vitest";

import { chatsApiPlugin } from "@/config.api";
import { createWorld } from "@/tests/world";

const { hono } = chatsApiPlugin();

it.each([
  ["marks a chat read", "/conversations/5/read", { readSequence: 1 }, 200],
  ["refuses to accept a request", "/conversations/5/accept", {}, 403],
])("on a read-only site it %s", async (_, path, body, status) => {
  const { variables } = createWorld();
  const app = new OpenAPIHono();
  app.use("*", async (c, next) => {
    for (const [key, value] of Object.entries(variables)) {
      c.set(key as never, value as never);
    }
    c.set(
      "core" as never,
      { ...(variables.core ?? {}), readOnly: true } as never,
    );
    await next();
  });
  app.route("/", hono);
  const response = await app.request(path, {
    body: JSON.stringify(body),
    headers: { "Content-Type": "application/json" },
    method: "POST",
  });

  expect(response.status).toBe(status);
});
