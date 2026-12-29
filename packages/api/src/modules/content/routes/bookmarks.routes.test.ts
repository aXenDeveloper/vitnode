import type { Table } from "drizzle-orm";

import { OpenAPIHono } from "@hono/zod-openapi";
import { describe, expect, it } from "vitest";

import { defineContentType } from "@/content/define";
import { field } from "@/content/fields";
import { createContentModel } from "@/content/server/model";
import { core_content_bookmarks } from "@/database/content-bookmarks";
import { core_secrets } from "@/database/secrets";
import { createTestCache } from "@/tests/cache";
import { createMemoryDb } from "@/tests/memory-db";

import {
  contentBookmarkRemoveRoute,
  contentBookmarkSaveRoute,
  contentBookmarksListRoute,
  contentBookmarksStateRoute,
} from "./bookmarks.routes";

const recipeType = defineContentType({
  id: "test.recipe",
  tableName: "test_bookmark_recipes",
  publication: true,
  visibility: true,
  bookmarks: true,
  fields: {
    title: field.text({ required: true, maxLength: 200 }),
    slug: field.slug({ source: "title" }),
  },
  publicApi: { path: "recipes", fields: ["id", "title", "slug"] },
  delivery: { path: "/recipes/:slug", seo: { titleField: "title" } },
});
const recipes = createContentModel(recipeType);

const RECIPE = { PUBLISHED: 1, DRAFT: 2, HIDDEN: 3, SCHEDULED: 4 } as const;
const MAYA = 7;
const TOMASZ = 8;
const LIVE = new Date("2026-09-01T10:00:00.000Z");
const SAVED = new Date("2026-10-01T10:00:00.000Z");

const recipe = (id: number, extra: Record<string, unknown> = {}) => ({
  createdAt: LIVE,
  hiddenAt: null,
  id,
  publishedAt: LIVE,
  slug: `recipe-${id}`,
  status: "published",
  title: `Recipe ${id}`,
  updatedAt: LIVE,
  ...extra,
});

const createWorld = () => {
  const memory = createMemoryDb([
    [
      recipes.table,
      [
        recipe(RECIPE.PUBLISHED),
        recipe(RECIPE.DRAFT, { publishedAt: null, status: "draft" }),
        recipe(RECIPE.HIDDEN, { hiddenAt: LIVE }),
        recipe(RECIPE.SCHEDULED, { publishedAt: new Date("2999-01-01") }),
      ],
    ],
    [
      core_content_bookmarks,
      [
        // Tomasz's own save of the same recipe: never Maya's business.
        {
          contentTypeId: recipeType.id,
          createdAt: SAVED,
          itemId: String(RECIPE.PUBLISHED),
          userId: TOMASZ,
        },
      ],
    ],
    [core_secrets, []],
  ] as [Table, readonly object[]][]);

  const emitted: { name: string; payload: unknown }[] = [];
  const cache = createTestCache();
  const app = new OpenAPIHono();
  app.use("*", async (c, next) => {
    const header = c.req.header("x-user");
    const values: Record<string, unknown> = {
      cache,
      core: {
        authorization: { cookieDomain: undefined, cookieSecure: false },
        contentModels: [{ model: recipes, pluginId: "@vitnode/example" }],
      },
      db: memory.db,
      events: {
        emit: async (event: { name: string }, payload: unknown) => {
          emitted.push({ name: event.name, payload });

          return await Promise.resolve({ failures: [] });
        },
      },
      user: header ? { id: Number(header), roleId: 3 } : null,
    };
    for (const [key, value] of Object.entries(values)) {
      c.set(key as never, value as never);
    }
    await next();
  });
  for (const { handler, route } of [
    contentBookmarksListRoute,
    contentBookmarksStateRoute,
    contentBookmarkSaveRoute,
    contentBookmarkRemoveRoute,
  ]) {
    app.openapi(route as never, handler as never);
  }

  const send = async (
    method: string,
    path: string,
    { body, user }: { body?: unknown; user?: number } = {},
  ) =>
    await app.request(path, {
      method,
      headers: {
        "content-type": "application/json",
        ...(user === undefined ? {} : { "x-user": String(user) }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });

  const rowsOf = (userId: number) =>
    memory.rows(core_content_bookmarks).filter(row => row.userId === userId);

  return { emitted, rowsOf, send };
};

const save = (itemId: unknown, contentTypeId: string = recipeType.id) => ({
  body: { contentTypeId, itemId },
  user: MAYA,
});

describe("content bookmark routes", () => {
  it.each([
    ["GET", "/bookmarks"],
    ["GET", `/bookmarks/state?contentTypeId=${recipeType.id}&ids=1`],
    ["PUT", "/bookmarks"],
    ["DELETE", `/bookmarks?contentTypeId=${recipeType.id}&itemId=1`],
  ])("answers %s %s with 401 for a guest", async (method, path) => {
    const { send } = createWorld();
    const res = await send(method, path, {
      body:
        method === "PUT"
          ? { contentTypeId: recipeType.id, itemId: 1 }
          : undefined,
    });

    expect(res.status).toBe(401);
  });

  it("answers a draft, a hidden, a scheduled, a missing and an unknown record alike", async () => {
    const { emitted, rowsOf, send } = createWorld();
    const answers = await Promise.all(
      [
        save(RECIPE.DRAFT),
        save(RECIPE.HIDDEN),
        save(RECIPE.SCHEDULED),
        save(999),
        save("not-an-id"),
        save(RECIPE.PUBLISHED, "test.uninstalled"),
      ].map(async args => {
        const res = await send("PUT", "/bookmarks", args);

        return [res.status, await res.text()];
      }),
    );

    expect(new Set(answers.map(answer => JSON.stringify(answer)))).toEqual(
      new Set([
        JSON.stringify([404, JSON.stringify({ error: "unavailable" })]),
      ]),
    );
    expect(rowsOf(MAYA)).toEqual([]);
    expect(emitted).toEqual([]);
  });

  it("keeps the first save time when the same record is saved again", async () => {
    const { emitted, rowsOf, send } = createWorld();

    const first = await send("PUT", "/bookmarks", save(RECIPE.PUBLISHED));
    const second = await send(
      "PUT",
      "/bookmarks",
      save(String(RECIPE.PUBLISHED)),
    );

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect((await second.json()).savedAt).toBe((await first.json()).savedAt);
    expect(rowsOf(MAYA)).toHaveLength(1);
    // One private event with ids only, for the save that created the row.
    expect(emitted).toEqual([
      {
        name: "content.bookmark.saved",
        payload: {
          contentTypeId: recipeType.id,
          itemId: String(RECIPE.PUBLISHED),
          userId: MAYA,
        },
      },
    ]);
  });

  it("removes a save idempotently, even once the record is unreadable", async () => {
    const { emitted, rowsOf, send } = createWorld();
    await send("PUT", "/bookmarks", save(RECIPE.PUBLISHED));
    emitted.length = 0;

    const removed = await send(
      "DELETE",
      `/bookmarks?contentTypeId=${recipeType.id}&itemId=${RECIPE.PUBLISHED}`,
      { user: MAYA },
    );
    const again = await send(
      "DELETE",
      `/bookmarks?contentTypeId=${recipeType.id}&itemId=${RECIPE.PUBLISHED}`,
      { user: MAYA },
    );
    const stale = await send(
      "DELETE",
      `/bookmarks?contentTypeId=${recipeType.id}&itemId=${RECIPE.HIDDEN}`,
      { user: MAYA },
    );

    expect([removed.status, again.status, stale.status]).toEqual([
      204, 204, 204,
    ]);
    expect(rowsOf(MAYA)).toEqual([]);
    // Tomasz's save of the same record stays.
    expect(rowsOf(TOMASZ)).toHaveLength(1);
    expect(emitted.map(event => event.name)).toEqual([
      "content.bookmark.removed",
    ]);
  });

  it("removes a stale save of a content type that is no longer installed", async () => {
    const { rowsOf, send } = createWorld();
    const before = rowsOf(TOMASZ).length;

    const res = await send(
      "DELETE",
      "/bookmarks?contentTypeId=test.uninstalled&itemId=1",
      { user: TOMASZ },
    );

    expect(res.status).toBe(204);
    expect(rowsOf(TOMASZ)).toHaveLength(before);
  });

  it("reports only the viewer's own saves, once each", async () => {
    const { send } = createWorld();

    const before = await send(
      "GET",
      `/bookmarks/state?contentTypeId=${recipeType.id}&ids=1,1,2,abc`,
      { user: MAYA },
    );
    await send("PUT", "/bookmarks", save(RECIPE.PUBLISHED));
    const after = await send(
      "GET",
      `/bookmarks/state?contentTypeId=${recipeType.id}&ids=1,1,2`,
      { user: MAYA },
    );

    expect(await before.json()).toEqual({ items: [] });
    const { items } = (await after.json()) as {
      items: { id: string; savedAt: string }[];
    };
    expect(items.map(item => item.id)).toEqual(["1"]);
  });

  it("refuses a cursor sealed for another member", async () => {
    const { send } = createWorld();
    const tomasz = await send("GET", "/bookmarks?first=1", { user: TOMASZ });
    const { pageInfo } = (await tomasz.json()) as {
      pageInfo: { endCursor: null | string };
    };

    expect(pageInfo.endCursor).toBeNull();

    const forged = await send(
      "GET",
      "/bookmarks?cursor=v1.AAAAAAAAAAAAAAAA.AAAAAAAAAAAAAAAAAAAAAA",
      { user: MAYA },
    );

    expect(forged.status).toBe(400);
    expect(await forged.json()).toEqual({ error: "invalid_cursor" });
  });

  it("lists only the viewer's own readable saves", async () => {
    const { send } = createWorld();

    const maya = await send("GET", "/bookmarks", { user: MAYA });
    const tomasz = await send("GET", "/bookmarks", { user: TOMASZ });

    expect((await maya.json()).edges).toEqual([]);
    const { edges, types } = (await tomasz.json()) as {
      edges: { itemId: string; title: string; url: string }[];
      types: { contentTypeId: string }[];
    };
    expect(edges.map(edge => [edge.itemId, edge.title, edge.url])).toEqual([
      ["1", "Recipe 1", "/recipes/recipe-1"],
    ]);
    expect(types.map(type => type.contentTypeId)).toEqual([recipeType.id]);
  });
});
