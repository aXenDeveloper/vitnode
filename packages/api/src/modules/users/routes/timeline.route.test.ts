import type { Context } from "hono";

import { OpenAPIHono } from "@hono/zod-openapi";
import { expect, it, vi } from "vitest";

import { core_reactions, core_reactions_entries } from "@/database/reactions";
import { createTestCache } from "@/tests/cache";
import { createMemoryDb } from "@/tests/memory-db";

import { userTimelineRoute } from "./timeline.route";

it("loads previews only for displayed posts and drops extra reaction previews denied by access", async () => {
  const reaction = {
    userId: 1,
    pluginId: "forum",
    targetType: "topic",
    reactionId: 1,
  };
  const { db } = createMemoryDb([
    [
      core_reactions,
      [
        {
          id: 1,
          code: "like",
          enabled: true,
          fileId: null,
          posterFileId: null,
          icon: "heart",
          kind: "icon",
          points: 1,
          position: 1,
          allRoles: true,
        },
      ],
    ],
    [
      core_reactions_entries,
      [
        { ...reaction, id: 9, createdAt: new Date(90), targetId: "private" },
        { ...reaction, id: 8, createdAt: new Date(80), targetId: "public" },
      ],
    ],
  ]);
  const preview = vi.fn().mockResolvedValue(
    new Map([
      ["private", { title: "secret" }],
      ["public", { title: "visible" }],
    ]),
  );
  const findManyByIds = vi.fn().mockResolvedValue([]);
  const core = {
    reactions: {
      targets: [
        {
          pluginId: "forum",
          definition: {
            type: "topic",
            access: vi
              .fn()
              .mockResolvedValue(new Map([["public", { canRead: true }]])),
            preview,
          },
        },
      ],
    },
    contentModels: [
      {
        pluginId: "forum",
        model: {
          definition: {
            id: "topic",
            idStrategy: "serial",
            fields: { body: { kind: "richText" } },
            search: { enabled: true, contentFields: ["body"] },
            publicApi: { enabled: true, fields: ["body"] },
            views: { enabled: false },
          },
          publicService: () => ({ findManyByIds }),
        },
      },
    ],
  };
  const search = vi.fn().mockResolvedValue({
    edges: [7, 6].map(id => ({
      id,
      itemId: id,
      itemType: "topic",
      pluginId: "forum",
      createdAt: new Date(id * 10),
      isPublic: true,
      isHidden: false,
    })),
    pageInfo: { hasNextPage: false },
  });
  const app = new OpenAPIHono();
  app.use("*", async (c, next) => {
    c.set("db", db as unknown as Context["var"]["db"]);
    c.set("cache", createTestCache());
    c.set("search", { search } as unknown as Context["var"]["search"]);
    c.set("core", core as unknown as Context["var"]["core"]);
    await next();
  });
  app.openapi(userTimelineRoute.route, userTimelineRoute.handler as never);
  const response = await app.request("/1/timeline?first=2&lang=pl");
  expect(response.status).toBe(200);
  const result = (await response.json()) as {
    edges: unknown[];
    pageInfo: { endCursor: string };
  };
  expect(result.edges).toMatchObject([
    { kind: "reaction", target: { title: "visible" } },
    { kind: "content", item: { id: 7 } },
  ]);
  expect(preview).toHaveBeenCalledWith(expect.anything(), { ids: ["public"] });
  expect(findManyByIds).toHaveBeenCalledExactlyOnceWith([7], {
    locale: "pl",
    select: ["id", "body"],
  });
  expect(
    JSON.parse(Buffer.from(result.pageInfo.endCursor, "base64url").toString()),
  ).toEqual({ s: 7, r: 8, sd: false, rd: true });
});
