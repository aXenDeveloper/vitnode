import type { Context } from "hono";

import { Hono } from "hono";
import { describe, expect, it } from "vitest";

import { core_content_revisions } from "@/database/content";
import { createTestCache } from "@/tests/cache";
import {
  testForumContentType,
  testTopicContentType,
} from "@/tests/content-fixtures";
import { createMemoryDb } from "@/tests/memory-db";

import type { ContentPublicCreateContribution } from "./public-write-service";

import { ContentEngineError } from "../errors";
import { createContentModel } from "./model";
import { createContentPublicWriteService } from "./public-write-service";

const forums = createContentModel(testForumContentType);
const topics = createContentModel(testTopicContentType, {
  references: { forum: () => forums.table.id },
});

const LIVE = new Date("2026-09-01T10:00:00.000Z");
const values = {
  body: {
    content: [
      { content: [{ text: "Hello", type: "text" }], type: "paragraph" },
    ],
    type: "doc",
  },
  forum: 1,
  title: "Hello world",
};

/** Runs one public create with `contribution`, as member 1. */
const create = async (contribution: ContentPublicCreateContribution) => {
  const memory = createMemoryDb([
    [
      forums.table,
      [
        {
          id: 1,
          publishedAt: LIVE,
          slug: "live",
          status: "published",
          title: "Live",
        },
      ],
    ],
    [topics.table, []],
    [core_content_revisions, []],
  ]);
  const emitted: string[] = [];
  const app = new Hono();
  app.use("*", async (c, next) => {
    c.set("user", { id: 1, roleId: 2 } as never);
    c.set("cache", createTestCache());
    c.set("db", memory.db as unknown as Context["var"]["db"]);
    c.set("events", {
      emit: async ({ name }: { name: string }) => {
        emitted.push(name);

        return await Promise.resolve({
          delivered: 0,
          eventId: "event",
          failures: [],
        });
      },
    } as never);
    await next();
  });
  let thrown: unknown = null;
  app.post("/", async c => {
    try {
      const record = await createContentPublicWriteService({
        c,
        model: topics,
        pluginId: "@vitnode/example",
      }).create(values as never, { contribution });

      return c.json(record, 201);
    } catch (error) {
      thrown = error;

      return c.body(null, 500);
    }
  });

  const response = await app.request("/", { method: "POST" });

  return {
    emitted,
    response,
    rows: memory.rows(topics.table),
    thrown,
  };
};

describe("public create contribution", () => {
  it("runs inside the create, with the new record and its filtered text", async () => {
    const seen: unknown[] = [];
    const { response, rows } = await create({
      texts: { "poll.question": "Coffee or tea?" },
      write: async (_tx, input) => {
        seen.push({
          itemId: input.itemId,
          status: input.decision.status,
          texts: input.texts,
        });

        return await Promise.resolve(undefined);
      },
    });

    expect(response.status).toBe(201);
    expect(rows).toHaveLength(1);
    expect(seen).toEqual([
      {
        itemId: rows[0]?.id,
        status: "published",
        texts: { "poll.question": "Coffee or tea?" },
      },
    ]);
  });

  it("rolls the record back when the contribution fails", async () => {
    const failure = new Error("poll insert failed");
    const { emitted, response, rows, thrown } = await create({
      write: async () => await Promise.reject(failure),
    });

    expect(response.status).toBe(500);
    expect(thrown).toBe(failure);
    expect(rows).toEqual([]);
    // Write effects run after the commit, so a rolled-back create emits none.
    expect(emitted).toEqual([]);
  });

  it.each([
    [
      "a text key",
      {
        texts: { title: "Shadowing" },
        write: async () => await Promise.resolve(undefined),
      },
    ],
    [
      "a review key",
      {
        write: async () => await Promise.resolve({ review: { body: "x" } }),
      },
    ],
  ])("refuses %s that names a field, writing nothing", async (_, input) => {
    const { response, rows, thrown } = await create(input);

    expect(response.status).toBe(500);
    expect(thrown).toBeInstanceOf(ContentEngineError);
    expect(rows).toEqual([]);
  });
});
