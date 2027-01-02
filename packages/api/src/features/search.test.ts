import type { Context } from "hono";

import { drizzle } from "drizzle-orm/pg-proxy";
import { describe, expect, it } from "vitest";

import type { EnvVitNode } from "@/middlewares/global.middleware";

import { choice, defineFeature, flag, image, ref, text } from "@/feature";

import type { ResolvedFeature } from "./define";

import { resolveFeature } from "./define";
import {
  featureSearchIndexers,
  isSearchable,
  searchTitles,
  seedSearchStatement,
  syncFeatureSearch,
} from "./search";
import { buildFeatureTables } from "./tables";

const books = resolveFeature(
  "books",
  defineFeature({
    pages: {
      lent: { table: "shelves", title: "Lent", where: { state: "lent" } },
    },
    tables: {
      books: {
        actions: {
          hide: { by: "owner", set: { hidden: true } },
          lend: {
            by: "owner",
            also: { shelf: { state: "lent" } },
            set: { hidden: false },
          },
        },
        columns: {
          about: text({ multiline: true }),
          cover: image({ optional: true }),
          hidden: flag(),
          shelf: ref("shelves"),
          title: text(),
        },
        create: "member",
        read: { by: "everyone", where: { hidden: false } },
        rowPages: true,
      },
      comments: {
        columns: { body: text(), book: ref("books") },
        create: "member",
        read: "everyone",
      },
      notes: { columns: { body: text() }, read: "staff" },
      shelves: {
        columns: {
          name: text(),
          state: choice(["free", "lent"], { default: "free" }),
        },
        read: "everyone",
      },
    },
    title: "Books",
  }),
);

const tableIn = ({ tables }: ResolvedFeature, name: string) => {
  const table = tables.get(name);
  if (!table) throw new Error(`No table ${name}`);

  return table;
};

const searchable = (feature: ResolvedFeature) =>
  [...feature.tables.values()]
    .filter(table => isSearchable(feature, table))
    .map(({ name }) => name);

/** A request whose database answers each query with what `answers` has for it. */
const requestOf = (answers: (sql: string) => unknown[][]) => {
  const index: unknown[] = [];
  const logged: string[] = [];
  const db = drizzle(async sql => Promise.resolve({ rows: answers(sql) }));
  const values: Record<string, unknown> = {
    db,
    log: {
      error: async (message: string) => Promise.resolve(logged.push(message)),
    },
    search: {
      delete: async (itemType: string, itemId: unknown) =>
        Promise.resolve(index.push(["delete", itemType, itemId])),
      index: async (document: unknown) =>
        Promise.resolve(index.push(["index", document])),
    },
  };

  return {
    c: {
      get: (key: string) => values[key],
    } as unknown as Context<EnvVitNode>,
    index,
    logged,
  };
};

const runtime = {
  feature: books,
  pg: buildFeatureTables(books),
  timeZone: "UTC",
};
const AT = "2030-01-01 10:00:00+00";
const bookRow = ({ cover = null as null | string, hidden = false } = {}) => [
  4,
  AT,
  7,
  "A whale.",
  cover,
  hidden,
  2,
  "Moby Dick",
];

describe("what the search finds", () => {
  it("is what everyone may read, and not what belongs to it", () => {
    expect(searchable(books)).toEqual(["books", "shelves"]);
    expect(
      featureSearchIndexers(runtime).map(({ itemType }) => itemType),
    ).toEqual(["app.books.books", "app.books.shelves"]);
  });

  it("calls the main table’s rows like the feature", () => {
    expect(searchTitles({ ...books, title: "Library" })).toEqual({
      books: "Library",
      shelves: "Shelves",
    });
  });

  it("has what belongs to something that can be hidden, while it is shown", () => {
    const topics = resolveFeature(
      "topics",
      defineFeature({
        tables: {
          boards: {
            columns: { closed: flag(), name: text() },
            read: { by: "everyone", where: { closed: false } },
          },
          topics: {
            columns: { board: ref("boards"), title: text() },
            read: "everyone",
            rowPages: true,
          },
        },
        title: "Topics",
      }),
    );

    expect(searchable(topics)).toEqual(["boards", "topics"]);
    expect(seedSearchStatement(topics, tableIn(topics, "topics"))).toContain(
      `"board" IN (SELECT "id" FROM "app_topics_boards" WHERE "closed" IS NOT DISTINCT FROM false)`,
    );
  });

  it("leaves out rows that an action on another row hides", () => {
    const jobs = resolveFeature(
      "jobs",
      defineFeature({
        tables: {
          jobs: {
            actions: {
              close: {
                by: "owner",
                also: { offers: { set: { open: false } } },
                set: { done: true },
              },
            },
            columns: { done: flag(), title: text() },
            read: "everyone",
          },
          offers: {
            columns: {
              job: ref("jobs", { optional: true }),
              open: flag({ default: true }),
              title: text(),
            },
            read: { by: "everyone", where: { open: true } },
          },
        },
        title: "Jobs",
      }),
    );

    expect(searchable(jobs)).toEqual(["jobs"]);
  });
});

describe("syncFeatureSearch", () => {
  const change = { action: "updated", row: { id: 4 }, table: "books" };

  it("indexes a row with its page, its author and its picture", async () => {
    const { c, index } = requestOf(sql =>
      sql.includes("core_files") ? [[12]] : [bookRow({ cover: "file:12" })],
    );
    await syncFeatureSearch(c, runtime, change);

    expect(index).toEqual([
      [
        "index",
        {
          authorIds: [7],
          content: "A whale.",
          createdAt: new Date(AT),
          imageId: 12,
          itemId: 4,
          itemType: "app.books.books",
          pluginId: "features",
          title: "Moby Dick",
          url: "/books/4",
        },
      ],
    ]);
  });

  it("shows no picture whose file is gone or private", async () => {
    const { c, index } = requestOf(sql =>
      sql.includes("core_files") ? [] : [bookRow({ cover: "file:12" })],
    );
    await syncFeatureSearch(c, runtime, change);

    expect(index).toMatchObject([["index", { imageId: null }]]);
  });

  it("takes out a row that is hidden now", async () => {
    const { c, index } = requestOf(() => [bookRow({ hidden: true })]);
    await syncFeatureSearch(c, runtime, { ...change, action: "hide" });

    expect(index).toEqual([["delete", "app.books.books", 4]]);
  });

  it("also indexes the row that an action changed with it", async () => {
    const { c, index } = requestOf(sql =>
      sql.includes('"app_books_shelves"')
        ? [[2, AT, null, "Sea", "lent"]]
        : [bookRow()],
    );
    await syncFeatureSearch(c, runtime, {
      action: "lend",
      row: { id: 4, shelf: { id: 2 } },
      table: "books",
    });

    expect(index).toMatchObject([
      ["index", { itemType: "app.books.books" }],
      ["index", { itemType: "app.books.shelves", url: "/books/lent" }],
    ]);
  });

  it("takes out a deleted row and what went with it", async () => {
    const { c, index } = requestOf(sql =>
      sql.includes("core_search_index") ? [["4", "app.books.books"]] : [],
    );
    await syncFeatureSearch(c, runtime, {
      action: "removed",
      isDeleted: true,
      row: { id: 2 },
      table: "shelves",
    });

    expect(index).toEqual([
      ["delete", "app.books.shelves", 2],
      ["delete", "app.books.books", "4"],
    ]);
  });

  it("leaves other tables alone", async () => {
    const { c, index } = requestOf(() => {
      throw new Error("Nothing to ask.");
    });
    await syncFeatureSearch(c, runtime, { ...change, table: "comments" });

    expect(index).toEqual([]);
  });

  it("logs what fails instead of refusing a change that is saved", async () => {
    const { c, logged } = requestOf(() => {
      throw new Error("Gone.");
    });
    await syncFeatureSearch(c, runtime, change);

    expect(logged).toHaveLength(1);
    expect(logged[0]).toContain(
      '[content-search] {"contentTypeId":"app.books.books"',
    );
  });
});

describe("the indexers", () => {
  it("count what is shown and read on past a page of hidden rows", async () => {
    const { c } = requestOf(sql =>
      sql.includes("count(") ? [[3]] : [bookRow({ hidden: true })],
    );
    const [indexer] = featureSearchIndexers(runtime);

    expect(await indexer.count?.(c)).toBe(3);
    expect(await indexer.load(c, 0, 10)).toEqual({
      documents: [],
      itemsRead: 1,
    });
  });
});

describe("seedSearchStatement", () => {
  it("indexes the starting rows everyone sees, with their page", () => {
    expect(seedSearchStatement(books, tableIn(books, "books"))).toBe(
      [
        `DELETE FROM "core_search_index" WHERE "itemType" = 'app.books.books';`,
        "--> statement-breakpoint",
        `INSERT INTO "core_search_index" ("authorIds", "content", "createdAt", "itemId", "itemType", "pluginId", "title", "url") SELECT array_remove(ARRAY["userId"], NULL), concat_ws(E'\\n', "about"), "createdAt" AT TIME ZONE 'UTC', "id"::text, 'app.books.books', 'features', "title", '/books/' || "id" FROM "app_books_books" WHERE "hidden" IS NOT DISTINCT FROM false;`,
      ].join("\n"),
    );
    expect(seedSearchStatement(books, tableIn(books, "shelves"))).toContain(
      `CASE WHEN "state" IS NOT DISTINCT FROM 'lent' THEN '/books/lent' ELSE '/books' END FROM "app_books_shelves";`,
    );
  });

  it("names a row without a title after its text", () => {
    const quotes = resolveFeature(
      "quotes",
      defineFeature({
        tables: {
          quotes: {
            columns: { text: text({ multiline: true }) },
            read: "everyone",
          },
        },
        title: "Quotes",
      }),
    );

    expect(seedSearchStatement(quotes, tableIn(quotes, "quotes"))).toContain(
      `COALESCE(NULLIF(left("text", 80), ''), '#' || "id")`,
    );
  });

  it("has nothing for what the search leaves out", () => {
    expect(seedSearchStatement(books, tableIn(books, "comments"))).toBeNull();
    expect(seedSearchStatement(books, tableIn(books, "notes"))).toBeNull();
  });
});
