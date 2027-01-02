import type { Context } from "hono";

import { eq } from "drizzle-orm";
import { camelCase } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";

import { core_content_views } from "@/database/content-views";
import { createMemoryDb } from "@/tests/memory-db";

import type { HistoricalViews } from "./historical-views";
import type { ContentDatabase } from "./service";

import { defineContentType } from "../define";
import { field } from "../fields";
import {
  HISTORICAL_VIEWS_MAX,
  insertHistoricalViews,
  insertHistoricalViewsBatch,
} from "./historical-views";
import { createContentModel } from "./model";
import { incrementContentViews } from "./views";

const articles = createContentModel(
  defineContentType({
    id: "test.viewed",
    tableName: "test_viewed",
    publication: true,
    views: true,
    fields: {
      title: field.text({ required: true, maxLength: 200 }),
      slug: field.slug({ source: "title" }),
    },
    publicApi: { path: "viewed", fields: ["id", "title", "slug"] },
  }),
);
const notes = createContentModel(
  defineContentType({
    id: "test.uncounted",
    tableName: "test_uncounted",
    fields: { title: field.text({ required: true, maxLength: 200 }) },
  }),
);
const ARTICLE = 7;
const contentTypeId = articles.definition.id;

/** The host's own map. Its key is all that keeps a total from counting twice. */
const archive_views = camelCase.table("test_archive_views", t => ({
  sourceId: t.varchar({ length: 50 }).primaryKey(),
}));

const setUp = () => {
  const memory = createMemoryDb([
    [
      articles.table,
      [
        { id: ARTICLE, slug: "a", status: "published", title: "Article" },
        { id: 8, slug: "b", status: "published", title: "Another" },
      ],
    ],
  ]);
  const values: Record<string, unknown> = {
    core: {
      contentModels: [articles, notes].map(model => ({
        model,
        pluginId: "@vitnode/example",
      })),
    },
  };
  // Without a database of its own: every statement has to go through `tx`.
  const c = { get: (key: string) => values[key] } as unknown as Context;
  const db = memory.db as unknown as Context["var"]["db"];
  const totalOf = (views: number, sourceId = "topic:1"): HistoricalViews => ({
    claim: async tx =>
      (
        await tx
          .insert(archive_views)
          .values({ sourceId })
          .onConflictDoNothing()
          .returning({ sourceId: archive_views.sourceId })
      ).length === 1,
    contentTypeId,
    itemId: ARTICLE,
    views,
  });

  return {
    c,
    claims: () => memory.rows(archive_views),
    count: () => memory.rows(core_content_views).at(0)?.count,
    db,
    run: async (input: HistoricalViews, after?: () => void) =>
      await db.transaction(async tx => {
        const result = await insertHistoricalViews(c, tx, input);
        after?.();

        return result;
      }),
    totalOf,
    view: async () =>
      await incrementContentViews(db, { contentTypeId, itemId: ARTICLE }),
  };
};

describe("the views of another system", () => {
  it("are added once to those counted here", async () => {
    const { count, run, totalOf, view } = setUp();
    await view();
    await view();

    await expect(run(totalOf(48_210))).resolves.toEqual({
      before: 2,
      count: 48_212,
      status: "imported",
    });
    // The process died before it could note the answer.
    await expect(run(totalOf(48_210))).resolves.toEqual({
      count: 48_212,
      status: "unchanged",
    });
    await view();
    await expect(run(totalOf(48_210))).resolves.toEqual({
      count: 48_213,
      status: "unchanged",
    });
    // Another total under the same key is a question for the host.
    await expect(run(totalOf(60_000))).resolves.toEqual({
      count: 48_213,
      reason: "lower",
      status: "conflict",
    });
    expect(count()).toBe(48_213);
  });

  it("go away with the claim when the transaction fails, and can be repeated", async () => {
    const { claims, count, run, totalOf } = setUp();

    await expect(
      run(totalOf(9), () => {
        throw new Error("the host failed");
      }),
    ).rejects.toThrow("the host failed");
    expect([claims(), count()]).toEqual([[], undefined]);

    await expect(run(totalOf(9))).resolves.toMatchObject({ count: 9 });
  });

  it("are added by one of two importers", async () => {
    const { count, run, totalOf } = setUp();

    const results = await Promise.all([run(totalOf(9)), run(totalOf(9))]);

    expect(results.map(({ status }) => status).sort()).toEqual([
      "imported",
      "unchanged",
    ]);
    expect(count()).toBe(9);
  });

  it("can be none, and are claimed all the same", async () => {
    const { claims, count, run, totalOf } = setUp();

    await expect(run(totalOf(0))).resolves.toEqual({
      before: 0,
      count: 0,
      status: "imported",
    });
    expect(claims()).toHaveLength(1);
    expect(count()).toBeUndefined();
  });

  it("stay within what a page can read, over several sources", async () => {
    const { claims, count, run, totalOf } = setUp();
    await run(totalOf(HISTORICAL_VIEWS_MAX, "topic:1"));
    await run(totalOf(HISTORICAL_VIEWS_MAX, "topic:2"));

    await expect(
      run(totalOf(HISTORICAL_VIEWS_MAX, "topic:3")),
    ).rejects.toMatchObject({ code: "total_too_large", field: "views" });
    expect(claims()).toHaveLength(2);
    expect(count()).toBe(2 * HISTORICAL_VIEWS_MAX);
  });
});

describe("a total that is refused", () => {
  it.each<[string, object, string, null | string]>([
    ["negative", { views: -1 }, "invalid", "views"],
    ["a fraction", { views: 1.5 }, "invalid", "views"],
    ["not a number", { views: Number.NaN }, "invalid", "views"],
    ["text", { views: "12" }, "invalid", "views"],
    ["a bigint", { views: 5n }, "invalid", "views"],
    ["too large", { views: HISTORICAL_VIEWS_MAX + 1 }, "invalid", "views"],
    ["without a claim", { claim: true }, "invalid", "claim"],
    ["with a count", { count: 4 }, "not_allowed", "count"],
    ["for no record", { itemId: 999 }, "target_unknown", "itemId"],
    ["for no id of it", { itemId: "abc" }, "invalid", "itemId"],
    [
      "for a type without views",
      { contentTypeId: "test.uncounted" },
      "target_unsupported",
      "contentTypeId",
    ],
    [
      "for an unknown type",
      { contentTypeId: "test.none" },
      "target_unsupported",
      "contentTypeId",
    ],
  ])("is %s, and is never claimed", async (_label, wrong, code, field) => {
    const { c, claims, count, db, totalOf } = setUp();

    await db.transaction(async tx => {
      await expect(
        insertHistoricalViews(c, tx, { ...totalOf(5), ...wrong }),
      ).rejects.toMatchObject({ code, field });
      expect(claims()).toEqual([]);
      await insertHistoricalViews(c, tx, totalOf(5));
    });
    expect(count()).toBe(5);
  });

  it("has a claim that doesn't answer, or no transaction", async () => {
    const { c, count, db, run, totalOf } = setUp();
    const claim = (async () => await Promise.resolve([])) as never;

    await expect(run({ ...totalOf(5), claim })).rejects.toMatchObject({
      code: "invalid",
      field: "claim",
    });
    await expect(
      insertHistoricalViews(c, db as unknown as ContentDatabase, totalOf(5)),
    ).rejects.toMatchObject({ code: "transaction_required" });
    expect(count()).toBeUndefined();
  });

  it("belongs to a record that was deleted meanwhile", async () => {
    const { claims, db, run, totalOf } = setUp();
    await db.delete(articles.table).where(eq(articles.table.id, ARTICLE));

    await expect(run(totalOf(5))).rejects.toMatchObject({
      code: "target_unknown",
    });
    expect(claims()).toEqual([]);
  });
});

describe("insertHistoricalViewsBatch", () => {
  it("adds each total once and keeps local views", async () => {
    const { c, claims, db, totalOf, view } = setUp();
    await view();
    const run = async () =>
      await db.transaction(
        async tx =>
          await insertHistoricalViewsBatch(c, tx, [
            { ...totalOf(20, "topic:2"), itemId: 8 },
            totalOf(10),
          ]),
      );

    await expect(run()).resolves.toEqual([
      { before: 0, count: 20, status: "imported" },
      { before: 1, count: 11, status: "imported" },
    ]);
    await expect(run()).resolves.toEqual([
      { count: 20, status: "unchanged" },
      { count: 11, status: "unchanged" },
    ]);
    expect(claims()).toHaveLength(2);
  });

  it("checks all targets before the first claim", async () => {
    const { c, claims, db, totalOf } = setUp();
    await db.transaction(async tx => {
      const run = async (itemId: number | string) =>
        await insertHistoricalViewsBatch(c, tx, [
          totalOf(5),
          { ...totalOf(20, "topic:2"), itemId },
        ]);

      await expect(run(999)).rejects.toMatchObject({ code: "target_unknown" });
      await expect(run(String(ARTICLE))).rejects.toMatchObject({
        code: "invalid",
      });
    });
    expect(claims()).toEqual([]);
  });
});
