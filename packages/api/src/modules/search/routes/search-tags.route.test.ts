import type { Context } from "hono";

import { OpenAPIHono } from "@hono/zod-openapi";
import { describe, expect, it, vi } from "vitest";

import type { buildRoute } from "@/lib/route";

import { core_tag_aliases, core_tags } from "@/database/tags";
import { createMemoryDb } from "@/tests/memory-db";

import { facetsRoute } from "./facets.route";
import { searchRoute } from "./search.route";

const EMPTY = {
  edges: [],
  pageInfo: {
    count: 0,
    endCursor: null,
    hasNextPage: false,
    hasPreviousPage: false,
    startCursor: null,
    totalCount: 0,
  },
};

const appWith = () => {
  const memory = createMemoryDb([
    [
      core_tags,
      [
        {
          id: 1,
          key: "espresso",
          label: "Espresso",
          slug: "espresso",
          status: "active",
        },
        {
          id: 2,
          key: "grinders",
          label: "Grinders",
          slug: "grinders",
          status: "active",
        },
        {
          id: 3,
          key: "decaf",
          label: "Decaf",
          slug: "decaf",
          status: "archived",
        },
      ],
    ],
    [core_tag_aliases, [{ slug: "grinder", tagId: 2 }]],
  ]);
  const search = vi.fn(async () => await Promise.resolve(EMPTY));
  const countByType = vi.fn(
    async () => await Promise.resolve({ "forum.topic": 2 }),
  );

  const app = new OpenAPIHono();
  app.use("*", async (c, next) => {
    c.set("db", memory.db as unknown as Context["var"]["db"]);
    c.set("search", {
      countByType,
      search,
    } as unknown as Context["var"]["search"]);
    c.set("core", { contentTypes: [] } as unknown as Context["var"]["core"]);
    c.set("user", null as unknown as Context["var"]["user"]);
    await next();
  });
  const routes: ReturnType<typeof buildRoute>[] = [searchRoute, facetsRoute];
  for (const route of routes) {
    app.openapi(route.route, route.handler);
  }

  return { app, countByType, search };
};

describe("GET /?tags=", () => {
  it.each([
    ["an unknown slug", "espresso,nope", ["nope"]],
    ["an archived tag", "decaf", ["decaf"]],
    ["a malformed slug", "espresso,bad slug!", ["bad slug!"]],
  ])(
    "answers nothing for %s instead of a broader search",
    async (_name, tags, missing) => {
      const { app, countByType, search } = appWith();

      const response = await app.request(
        `/?tags=${encodeURIComponent(tags)}&search=grind`,
      );
      const facets = await app.request(
        `/facets?tags=${encodeURIComponent(tags)}`,
      );

      expect(await response.json()).toMatchObject({
        edges: [],
        missingTags: missing,
        pageInfo: { totalCount: 0 },
      });
      expect(await facets.json()).toEqual({ types: {} });
      expect(search).not.toHaveBeenCalled();
      expect(countByType).not.toHaveBeenCalled();
    },
  );

  it("requires every tag by stable id and echoes the current slugs", async () => {
    const { app, search } = appWith();

    const response = await app.request("/?tags=Espresso,grinder&search=grind");

    expect(search).toHaveBeenCalledWith(
      expect.objectContaining({ tagIds: [1, 2], term: "grind" }),
    );
    expect(await response.json()).toMatchObject({
      missingTags: [],
      tags: [
        { id: 1, slug: "espresso" },
        { id: 2, slug: "grinders" },
      ],
    });
  });

  it("leaves an untagged search exactly as it was", async () => {
    const { app, search } = appWith();

    const body = await (await app.request("/?search=grind")).json();

    expect(search).toHaveBeenCalledWith(
      expect.objectContaining({ tagIds: undefined, term: "grind" }),
    );
    expect(body).not.toHaveProperty("tags");
    expect(body).not.toHaveProperty("missingTags");
  });
});
