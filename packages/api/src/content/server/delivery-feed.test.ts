import { OpenAPIHono } from "@hono/zod-openapi";
import { describe, expect, it, vi } from "vitest";

import { core_site_status } from "@/database/site";
import { createMemoryDb } from "@/tests/memory-db";

import type { ContentFeedPage } from "../feed";
import type { RegisteredContentType } from "../registry";

import { CONTENT_ACCESS_GUEST } from "../access/server/actor";
import { defineContentType } from "../define";
import { field } from "../fields";
import { validateContentTypes } from "../registry";
import { readContentDeliveryFeed } from "./delivery-feed";
import { createContentModel } from "./model";
import { buildContentPublicRoutes } from "./public-routes";

const PLUGIN_ID = "@vitnode/example";

type FeedInput = Record<string, unknown>;

const feedType = ({
  feed = { key: "posts", summaryField: "body", titleField: "title" },
  id = "test.feed-post",
  tableName = "test_feed_posts",
}: {
  /** `null` for a delivered content type without a feed. */
  feed?: FeedInput | null;
  id?: string;
  tableName?: string;
} = {}) =>
  defineContentType({
    id,
    tableName,
    fields: {
      title: field.text({ required: true, maxLength: 200 }),
      slug: field.slug({ source: "title" }),
      body: field.richText({ required: true }),
      flag: field.boolean({ defaultValue: false }),
      secret: field.text({ nullable: true }),
    },
    publication: true,
    publicApi: {
      path: tableName.replaceAll("_", "-"),
      fields: [
        "id",
        "title",
        "slug",
        "body",
        "flag",
        "publishedAt",
        "updatedAt",
      ],
      defaultOrderBy: "publishedAt",
    },
    delivery: feed === null ? {} : { feed: feed as never },
  });

describe("delivery.feed definition", () => {
  it("resolves a valid descriptor with its defaults", () => {
    expect(feedType().delivery.feed).toStrictEqual({
      key: "posts",
      path: null,
      scope: null,
      scopePath: null,
      summaryField: "body",
      title: "Posts",
      titleField: "title",
    });
  });

  it.each([
    ["a key that is not URL-safe", { key: "Blog Posts" }, /key/],
    ["a key longer than 40 characters", { key: "a".repeat(41) }, /key/],
    [
      "a title field outside the public API",
      { titleField: "secret" },
      /publicApi/,
    ],
    ["a summary field of the wrong kind", { summaryField: "flag" }, /kind/],
    ["an unknown title field", { titleField: "nope" }, /unknown/],
    [
      "a scope that is neither access.from nor a container",
      { scopeField: "title" },
      /scopeField/,
    ],
    ["a scope path without a scope", { scopePath: "/c/:slug" }, /scopeField/],
    ["a list path under /admin", { path: "/admin/posts" }, /path/],
    [
      "a scope path without :slug",
      { scopeField: "title", scopePath: "/c" },
      /scopePath/,
    ],
  ])("refuses %s", (_, change, message) => {
    expect(() =>
      feedType({
        feed: {
          key: "posts",
          summaryField: "body",
          titleField: "title",
          ...change,
        },
      }),
    ).toThrow(message);
  });

  it("refuses two content types claiming one feed key", () => {
    const entry = (
      definition: ReturnType<typeof feedType>,
      pluginId: string,
    ): RegisteredContentType => ({
      definition: definition,
      pluginId,
    });

    expect(() =>
      validateContentTypes([
        entry(feedType(), "@vitnode/a"),
        entry(
          feedType({ id: "test.other-post", tableName: "test_other_posts" }),
          "@vitnode/b",
        ),
      ]),
    ).toThrow(/Feed key "posts"/);
  });
});

const model = createContentModel(feedType());

const page: ContentFeedPage = {
  contentTypeId: "test.feed-post",
  items: [],
  link: { path: "/" },
  locale: null,
  scope: null,
  site: { description: null, name: "Brew Notes" },
  title: "Posts",
};

/** The feed route mounted the way a plugin mounts it, with a seam for `db` and `user`. */
const routeHarness = ({
  admin = false,
  db,
}: {
  /** An AdminCP session, which may browse the offline site. */
  admin?: boolean;
  db?: ReturnType<typeof createMemoryDb>;
} = {}) => {
  const service = {
    alternates: vi.fn(),
    feed: vi.fn().mockResolvedValue(page),
    findById: vi.fn(),
    history: vi.fn(),
    resolvePath: vi.fn(),
    resolveSlug: vi.fn(),
    sitemap: vi.fn(),
  };
  vi.spyOn(model, "deliveryService", "get").mockReturnValue(() => service);
  vi.spyOn(model, "publicService", "get").mockReturnValue(() => ({
    findById: vi.fn(),
    findBySlug: vi.fn(),
    findMany: vi.fn(),
  }));

  const app = new OpenAPIHono();
  app.use(async (c, next) => {
    if (db) c.set("db" as never, db.db as never);
    if (admin) {
      c.set("admin" as never, { id: 1 } as never);
      c.set("user" as never, { id: 1 } as never);
    }
    await next();
  });
  for (const { handler, route } of buildContentPublicRoutes(model, {
    pluginId: PLUGIN_ID,
  })) {
    app.openapi(route, handler);
  }

  return { app, service };
};

describe("GET /delivery/feed", () => {
  it("is mounted only for a content type with delivery.feed", () => {
    const without = createContentModel(
      feedType({ feed: null, id: "test.no-feed", tableName: "test_no_feed" }),
    );

    expect(
      buildContentPublicRoutes(model, { pluginId: PLUGIN_ID }).map(
        entry => entry.route.path,
      ),
    ).toContain("/delivery/feed");
    expect(
      buildContentPublicRoutes(without, { pluginId: PLUGIN_ID }).map(
        entry => entry.route.path,
      ),
    ).not.toContain("/delivery/feed");
  });

  it("answers the page with no-store, passing scope and limit on", async () => {
    const { app, service } = routeHarness();

    const response = await app.request("/delivery/feed?scope=7&limit=10");

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual(page);
    expect(service.feed).toHaveBeenCalledWith({ limit: 10, scope: "7" });
  });

  it("answers 404 when the scope is unknown or private - the same either way", async () => {
    const { app, service } = routeHarness();
    service.feed.mockResolvedValue(null);

    expect((await app.request("/delivery/feed?scope=3")).status).toBe(404);
  });

  it.each([
    ["a repeated parameter", "?scope=1&scope=2"],
    ["an unknown parameter", "?forum=1"],
    ["a malformed scope", "?scope=..%2F1"],
    ["a limit over the maximum", "?limit=51"],
  ])("refuses %s with 400", async (_, query) => {
    const { app, service } = routeHarness();

    expect((await app.request(`/delivery/feed${query}`)).status).toBe(400);
    expect(service.feed).not.toHaveBeenCalled();
  });

  it("answers 503 while the site is offline, even to staff who may browse it", async () => {
    const offline = (value: boolean) =>
      createMemoryDb([
        [
          core_site_status,
          [
            {
              changedAt: new Date(),
              changedById: null,
              id: 1,
              message: [],
              offline: value,
              opensAt: null,
              showCountdown: false,
            },
          ],
        ],
      ]);
    const online = routeHarness({ admin: true, db: offline(false) });
    expect((await online.app.request("/delivery/feed")).status).toBe(200);

    const { app, service } = routeHarness({ admin: true, db: offline(true) });
    const response = await app.request("/delivery/feed");

    expect(response.status).toBe(503);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(service.feed).not.toHaveBeenCalled();
  });
});

describe("readContentDeliveryFeed", () => {
  const rows = [
    {
      body: {
        content: [
          {
            content: [{ text: "Second <b>", type: "text" }],
            type: "paragraph",
          },
        ],
        type: "doc",
      },
      id: 2,
      publishedAt: new Date("2026-03-01T08:00:00Z"),
      slug: "second",
      title: "Second & last",
      updatedAt: new Date("2026-03-03T08:00:00Z"),
    },
    {
      body: { content: [], type: "doc" },
      id: 1,
      publishedAt: new Date("2026-03-01T08:00:00Z"),
      slug: "first",
      title: "First",
      updatedAt: new Date("2026-02-01T08:00:00Z"),
    },
  ];

  const read = async ({
    edges = [{ id: 2 }, { id: 1 }, { id: 9 }],
    scope = null,
  }: {
    edges?: { id: number }[];
    scope?: null | string;
  } = {}) => {
    const findMany = vi.fn().mockResolvedValue({ edges, pageInfo: {} });
    // In another order than the page, and without record 9, which was
    // unpublished between the two reads.
    const findManyByIds = vi.fn().mockResolvedValue([...rows].reverse());
    vi.spyOn(model, "publicService", "get").mockReturnValue(() => ({
      findById: vi.fn(),
      findBySlug: vi.fn(),
      findMany,
      findManyByIds,
    }));

    const app = new OpenAPIHono();
    let result: ContentFeedPage | null = null;
    app.get("/", async c => {
      c.set("core" as never, { metadata: { title: "Brew Notes" } } as never);
      c.set("i18n" as never, { defaultLocale: "en" } as never);
      // Whoever asks, the read is a guest's.
      c.set("user" as never, { id: 1 } as never);
      result = await readContentDeliveryFeed({
        args: { limit: 99, scope },
        c,
        model,
      });

      return c.text("ok");
    });
    await app.request("/");

    return {
      findMany,
      findManyByIds,
      result: result as ContentFeedPage | null,
    };
  };

  it("reads as a guest, newest first, with the limit clamped", async () => {
    const { findMany, findManyByIds } = await read();

    expect(findMany).toHaveBeenCalledWith({
      actor: CONTENT_ACCESS_GUEST,
      orderBy: { column: "publishedAt", order: "desc" },
      query: { first: "50" },
    });
    expect(findManyByIds).toHaveBeenCalledWith([2, 1, 9], {
      actor: CONTENT_ACCESS_GUEST,
      select: ["id", "slug", "title", "body", "publishedAt", "updatedAt"],
    });
  });

  it("keeps the list's order at equal publication times and skips vanished records", async () => {
    const { result } = await read();

    expect(result?.items.map(item => item.itemId)).toEqual(["2", "1"]);
    expect(result?.items[0]).toEqual({
      itemId: "2",
      locale: null,
      publishedAt: "2026-03-01T08:00:00.000Z",
      summary: "Second <b>",
      title: "Second & last",
      updatedAt: "2026-03-03T08:00:00.000Z",
      url: { path: "/test-feed-posts/second" },
    });
    // An `updatedAt` before publication is reported as the publication.
    expect(result?.items[1]?.updatedAt).toBe("2026-03-01T08:00:00.000Z");
    expect(result?.items[1]?.summary).toBeNull();
    expect(result?.site.name).toBe("Brew Notes");
  });

  it("answers null for a scope on a feed that has none, without reading", async () => {
    const { findMany, result } = await read({ scope: "1" });

    expect(result).toBeNull();
    expect(findMany).not.toHaveBeenCalled();
  });

  it("is an empty page, not an error, when nothing is published", async () => {
    const { findManyByIds, result } = await read({ edges: [] });

    expect(result?.items).toEqual([]);
    expect(findManyByIds).not.toHaveBeenCalled();
  });
});
