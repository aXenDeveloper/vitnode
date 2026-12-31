import type { Context } from "hono";

import { OpenAPIHono } from "@hono/zod-openapi";
import { CacheModel } from "@vitnode/api/lib/cache";
import { describe, expect, it } from "vitest";

import { passageViewerRoute } from "./passage.route";

const read = async (rows: object[], reveal: string) => {
  const app = new OpenAPIHono();
  let selectedText = false;
  const chain = (): unknown =>
    new Proxy(() => undefined, {
      apply: () => chain(),
      get: (_, key) =>
        key === "then"
          ? (resolve: (value: object[]) => void) => resolve(rows)
          : chain(),
    });

  app.use("*", async (c, next) => {
    c.set("user", null);
    c.set("cache" as never, new CacheModel(null, c as Context) as never);
    c.set("db", {
      select: (fields?: object) => {
        if (fields && "text" in fields) selectedText = true;

        return chain();
      },
    } as unknown as Context["var"]["db"]);
    await next();
  });
  app.openapi(passageViewerRoute.route, passageViewerRoute.handler);
  const response = await app.request(`/topics/7/protected?reveal=${reveal}`);

  return { response, selectedText };
};

describe("passage viewer", () => {
  it.each(["0", "1"])(
    "does not fetch private text for absent rows (%s)",
    async reveal => {
      const { response, selectedText } = await read([], reveal);

      expect(response.status).toBe(200);
      expect(response.headers.get("cache-control")).toBe("private, no-store");
      expect(await response.json()).toEqual({ hint: null, text: null });
      expect(selectedText).toBe(false);
    },
  );

  it("rejects a client-supplied authorization value", async () => {
    const { response, selectedText } = await read([], "authorized");

    expect(response.status).toBe(400);
    expect(selectedText).toBe(false);
  });
});
