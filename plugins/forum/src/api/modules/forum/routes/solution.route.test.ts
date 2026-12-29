import type { Context } from "hono";

import { OpenAPIHono } from "@hono/zod-openapi";
import { describe, expect, it, vi } from "vitest";

import {
  deleteTopicSolutionRoute,
  topicSolutionControlsRoute,
  topicSolutionRoute,
  updateTopicSolutionRoute,
} from "./solution.route";

const HIDDEN_TOPIC = {
  author: 8,
  closedAt: null,
  forum: 5,
  hiddenAt: new Date(),
  id: 7,
  publishedAt: new Date(),
  status: "published",
  title: "Shots running fast",
};

/**
 * A query chain that resolves to `rows` however it is built - `where`,
 * `orderBy`, `limit` - so shared middleware (the Terms check) reads nothing.
 */
const chain = (rows: unknown[]): unknown =>
  new Proxy(() => undefined, {
    apply: () => chain(rows),
    get: (_, key) =>
      key === "then"
        ? (resolve: (value: unknown) => void) => {
            resolve(rows);
          }
        : chain(rows),
  });

/**
 * The routes with a database that answers `topic` to the topic lookup (the
 * only select naming `closedAt`), nothing to any other read, and counts
 * transactions: a refusal must come before one opens.
 */
const app = (topic: null | object, user: null | { id: number }) => {
  const topicLookups = vi.fn();
  const transaction = vi.fn();
  const hono = new OpenAPIHono();
  hono.use("*", async (c, next) => {
    c.set("user", user as Context["var"]["user"]);
    c.set("db", {
      select: (fields?: object) => {
        if (fields && "closedAt" in fields) {
          topicLookups();
          return chain(topic ? [topic] : []);
        }
        return chain([]);
      },
      transaction,
    } as unknown as Context["var"]["db"]);
    await next();
  });
  for (const route of [
    topicSolutionRoute,
    topicSolutionControlsRoute,
    updateTopicSolutionRoute,
    deleteTopicSolutionRoute,
  ]) {
    hono.openapi(route.route, route.handler);
  }

  return { hono, topicLookups, transaction };
};

const put = async (hono: OpenAPIHono) =>
  await hono.request("/topics/7/solution", {
    body: JSON.stringify({ commentId: 26, expectedVersion: 0 }),
    headers: { "content-type": "application/json" },
    method: "PUT",
  });

describe("topic solution routes", () => {
  it("answer 401 to a guest's change without touching the database", async () => {
    const { hono, topicLookups, transaction } = app(HIDDEN_TOPIC, null);

    expect((await put(hono)).status).toBe(401);
    expect(
      (
        await hono.request("/topics/7/solution?expectedVersion=1", {
          method: "DELETE",
        })
      ).status,
    ).toBe(401);
    expect(topicLookups).not.toHaveBeenCalled();
    expect(transaction).not.toHaveBeenCalled();
  });

  it.each([
    ["a missing topic", null],
    ["a hidden topic", HIDDEN_TOPIC],
  ])("answer 404 for %s, and never open a transaction", async (_, topic) => {
    const { hono, transaction } = app(topic, { id: 8 });

    expect((await hono.request("/topics/7/solution")).status).toBe(404);
    expect((await hono.request("/topics/7/solution/controls")).status).toBe(
      404,
    );
    expect((await put(hono)).status).toBe(404);
    expect(transaction).not.toHaveBeenCalled();
  });

  it("reject an expected version that is not a whole number", async () => {
    const { hono } = app(HIDDEN_TOPIC, { id: 8 });
    const res = await hono.request("/topics/7/solution", {
      body: JSON.stringify({ commentId: 26, expectedVersion: -1 }),
      headers: { "content-type": "application/json" },
      method: "PUT",
    });

    expect(res.status).toBe(400);
  });
});
