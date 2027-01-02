import type { Context } from "hono";
import type { ZodType } from "zod";

import { Hono } from "hono";

/**
 * Bind a private JSON read and write operation to the same Hono endpoint.
 * Supply a trusted session resolver and authorize each operation in the plugin.
 * Return false for a rejected write. Database errors propagate to the host.
 */
export function jsonResource<Actor extends object, Input>(options: {
  actor: (context: Context) => Actor | null | Promise<Actor | null>;
  input: ZodType<Input>;
  read: (actor: Actor, query: Record<string, string>) => Promise<unknown>;
  write: (actor: Actor, input: Input) => Promise<boolean>;
}) {
  const app = new Hono();

  app.use("*", async (c, next) => {
    await next();
    c.header("Cache-Control", "private, no-store");
  });

  app.get("/", async c => {
    const actor = await options.actor(c);
    if (!actor) return c.body(null, 401);

    return Response.json(
      await options.read(
        actor,
        Object.fromEntries(new URL(c.req.url).searchParams),
      ),
    );
  });

  app.post("/", async c => {
    const actor = await options.actor(c);
    if (!actor) return c.body(null, 401);
    const type = c.req.header("content-type")?.split(";")[0];
    if (type?.trim().toLowerCase() !== "application/json") {
      return c.body(null, 415);
    }
    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.body(null, 400);
    }
    const result = await options.input.safeParseAsync(body);
    if (!result.success) return c.body(null, 400);
    const accepted = await options.write(actor, result.data);

    return c.body(null, accepted ? 204 : 409);
  });

  return app;
}
