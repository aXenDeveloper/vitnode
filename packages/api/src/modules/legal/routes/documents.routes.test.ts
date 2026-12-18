import type { Context } from "hono";

import { OpenAPIHono } from "@hono/zod-openapi";
import { describe, expect, it } from "vitest";

import type { Route } from "@/lib/route";

import { core_legal_documents } from "@/database/legal";
import { createMemoryDb } from "@/tests/memory-db";

import { legalLinksRoute } from "./documents.routes";

describe("GET /legal/links", () => {
  it.each([
    [0, 0],
    [1, 0],
    [0, 2],
    [3, 1],
  ])(
    "returns both announcement flags for Terms %i and Privacy %i",
    async (terms, privacy) => {
      const { db } = createMemoryDb([
        [
          core_legal_documents,
          [
            { kind: "terms", lastVersion: terms },
            { kind: "privacy", lastVersion: privacy },
          ],
        ],
      ]);
      const app = new OpenAPIHono();
      app.use("*", async (c, next) => {
        c.set("db", db as unknown as Context["var"]["db"]);
        await next();
      });
      const { route, handler }: Route = legalLinksRoute;
      app.openapi(route, handler);

      const res = await app.request("/links");
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({
        privacy: privacy > 0,
        terms: terms > 0,
      });
    },
  );
});
