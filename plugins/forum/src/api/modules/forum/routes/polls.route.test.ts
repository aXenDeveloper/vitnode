import type { Context } from "hono";

import { OpenAPIHono } from "@hono/zod-openapi";
import { CacheModel } from "@vitnode/api/lib/cache";
import { describe, expect, it } from "vitest";

import { forum_polls } from "@/database/polls";

import { topicPollViewerRoute } from "./polls.route";

const HIDDEN_TOPIC = {
  author: 8,
  closedAt: null,
  forum: 5,
  hiddenAt: new Date(),
  id: 7,
  publishedAt: new Date(),
  status: "published",
};

const SUPPRESSED_POLL = {
  heldAt: null,
  id: 3,
  suppressedAt: new Date(),
  topicId: 7,
};

/** A query chain that resolves to its rows however it is built. */
const chain = (rows: unknown[], pollRows: unknown[] = []): unknown =>
  new Proxy(() => undefined, {
    apply: (_target, _self, [table]) =>
      chain(table === forum_polls ? pollRows : rows, pollRows),
    get: (_, key) =>
      key === "then"
        ? (resolve: (value: unknown) => void) => {
            resolve(rows);
          }
        : chain(rows, pollRows),
  });

const viewerState = async ({
  poll = null,
  topic = HIDDEN_TOPIC,
  userId,
}: {
  poll?: null | object;
  topic?: null | object;
  userId: number;
}) => {
  const hono = new OpenAPIHono();
  hono.use("*", async (c, next) => {
    c.set("user", { id: userId } as Context["var"]["user"]);
    c.set("cache" as never, new CacheModel(null, c as Context) as never);
    c.set("db", {
      select: (fields?: object) =>
        fields && "closedAt" in fields
          ? chain(topic ? [topic] : [])
          : chain([], poll ? [poll] : []),
    } as unknown as Context["var"]["db"]);
    await next();
  });
  hono.openapi(topicPollViewerRoute.route, topicPollViewerRoute.handler);

  return await hono.request("/topics/7/poll/viewer");
};

describe("topic poll viewer route", () => {
  it.each([
    ["without a poll", null],
    ["whose poll a moderator hid", SUPPRESSED_POLL],
  ])("answers the same empty state for a topic %s", async (_, poll) => {
    const res = await viewerState({ poll, userId: 8 });

    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toContain("private");
    expect(await res.json()).toEqual({ poll: null, viewer: null });
  });

  it.each([
    ["is missing", null],
    ["is hidden from the reader", HIDDEN_TOPIC],
  ])("answers 404 when the topic %s", async (_, topic) => {
    const res = await viewerState({ topic, userId: 9 });

    expect(res.status).toBe(404);
  });
});
