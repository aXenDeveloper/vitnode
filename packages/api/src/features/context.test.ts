import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { describe, expect, it } from "vitest";

import { defineFeature, flag, ref, text } from "@/feature";

import type { FeatureScope, FeatureViewer } from "./context";

import {
  checkRefusalOf,
  createRefusalOf,
  isAvailable,
  moveRefusalOf,
  refusalOf,
  tableOf,
  visibleRows,
} from "./context";
import { resolveFeature } from "./define";
import { buildFeatureTables } from "./tables";

// Never connects: only the SQL it would run is read.
const db = drizzle({ client: postgres("postgres://localhost/none") });

const feature = resolveFeature(
  "library",
  defineFeature({
    tables: {
      books: {
        columns: { listed: flag({ default: true }), title: text() },
        read: { by: "everyone", where: { listed: true } },
      },
      loans: {
        columns: { book: ref("books") },
        create: "member",
        read: "owner",
      },
      notes: {
        columns: { body: text() },
        create: "member",
        read: "everyone",
        // @ts-expect-error a condition must answer, this one forgets to
        remove: {
          by: "owner",
          if: () => undefined,
        },
        update: "owner",
      },
      chapters: {
        columns: {
          after: ref("chapters", { optional: true }),
          book: ref("books"),
          shelf: ref("shelves", { optional: true }),
        },
        create: {
          by: "parentOwner",
          if: ({ row }) => row.book.listed || "This book is closed.",
        },
        read: "everyone",
        remove: {
          by: "owner",
          if: ({ row }) => row.book.title !== "Kept" || "It stays.",
        },
        update: "owner",
      },
      likes: {
        columns: { shelf: ref("shelves"), why: text({ optional: true }) },
        create: {
          by: "member",
          if: ({ row, user }) =>
            row.shelf.userId === user.id
              ? "Somebody else has to like it."
              : row.why !== "no" || "Say why.",
        },
        read: "everyone",
      },
      shelves: {
        columns: { name: text() },
        create: "member",
        read: "everyone",
      },
      reviews: {
        check: ({ row, today }) =>
          row.body !== today || `Not ${row.book.title}.`,
        columns: {
          body: text(),
          book: ref("books", { where: { listed: true } }),
        },
        create: "member",
        read: "everyone",
      },
    },
    title: "Library",
  }),
);

const scopeOf = (viewer: FeatureViewer | null) =>
  ({
    db,
    feature,
    pg: buildFeatureTables(feature),
    timeZone: "UTC",
    today: "2030-01-01",
    viewer,
  }) as unknown as FeatureScope;

const member = { id: 7, name: "Ada", staff: false };
const sqlOf = (table: string, viewer: FeatureViewer | null) => {
  const scope = scopeOf(viewer);
  const { pg } = tableOf(scope, table);

  return db
    .select()
    .from(pg)
    .where(visibleRows(scope, table, pg))
    .toSQL().sql;
};

describe("visibleRows", () => {
  it("shows a public table to a guest and to members other than the author", () => {
    expect(sqlOf("notes", null)).not.toContain("where");
    expect(sqlOf("notes", member)).not.toContain("where");
  });

  it("gives a guest nothing of a private table, and a member their own rows", () => {
    expect(sqlOf("loans", null)).toMatch(/where false$/);
    expect(sqlOf("loans", member)).toMatch(/where "[\w.]+"\."userId" = \$1$/);
  });

  it("hides what belongs to a hidden row", () => {
    expect(sqlOf("reviews", null)).toMatch(/in \(select .*"listed" = \$\d/);
  });

  it("shows staff everything", () => {
    expect(sqlOf("loans", { ...member, staff: true })).not.toContain("where");
  });
});

describe("refusalOf", () => {
  const row = { body: "", createdAt: "", id: 1, userId: 7 };
  const { remove, update } = tableOf(scopeOf(null), "notes").table;

  it("answers 401 to a guest, 403 to someone else, nothing to the author", () => {
    const refusal = (viewer: FeatureViewer | null) =>
      refusalOf(scopeOf(viewer), "notes", update, row)?.status;

    expect(refusal(null)).toBe(401);
    expect(refusal({ ...member, id: 8 })).toBe(403);
    expect(refusal(member)).toBeUndefined();
    expect(refusal({ ...member, id: 8, staff: true })).toBeUndefined();
  });

  it("refuses when a condition answers anything but true", () => {
    expect(refusalOf(scopeOf(member), "notes", remove, row)?.status).toBe(409);
  });
});

describe("check", () => {
  const book = {
    createdAt: "",
    id: 1,
    listed: true,
    title: "Atlas",
    userId: null,
  };
  const review = (body: string) => ({
    body,
    book,
    createdAt: "",
    id: 1,
    userId: 7,
  });

  it("holds a row to it when it is added and when it is changed", () => {
    for (const viewer of [member, { ...member, staff: true }]) {
      const scope = scopeOf(viewer);

      expect(createRefusalOf(scope, "reviews", {}, review("Good"))).toBeNull();
      expect(
        createRefusalOf(scope, "reviews", {}, review("2030-01-01")),
      ).toMatchObject({ message: "Not Atlas.", status: 409 });
      expect(
        checkRefusalOf(scope, "reviews", review("2030-01-01")),
      ).toMatchObject({ message: "Not Atlas.", status: 409 });
    }
  });

  it("refuses before the form is filled in when that changes nothing", () => {
    const scope = scopeOf(member);
    const shelf = (userId: number) => ({
      createdAt: "",
      id: 1,
      name: "Top",
      userId,
    });

    expect(
      createRefusalOf(scope, "likes", { shelf: shelf(member.id) }),
    ).toMatchObject({ message: "Somebody else has to like it." });
    expect(
      createRefusalOf(scope, "likes", { shelf: shelf(member.id + 1) }),
    ).toBeNull();
    expect(createRefusalOf(scope, "reviews", { book })).toBeNull();
  });

  it("lets only parents with the values of `where` be chosen", () => {
    const { book: column } = tableOf(scopeOf(null), "reviews").table.columns;

    expect(isAvailable(column, book)).toBe(true);
    expect(isAvailable(column, { ...book, listed: false })).toBe(false);
  });
});

describe("a row's parents", () => {
  const book = (userId: number, values: object = {}) => ({
    createdAt: "",
    id: userId,
    listed: true,
    title: "Atlas",
    userId,
    ...values,
  });
  const chapter = (values: object) => ({
    after: null,
    createdAt: "",
    id: 1,
    shelf: null,
    userId: 7,
    ...values,
  });
  const scope = scopeOf(member);

  it("takes every one of them to add a row for parentOwner", () => {
    const refusal = (values: object) =>
      createRefusalOf(scope, "chapters", {}, chapter(values))?.status;

    expect(refusal({ book: book(7) })).toBeUndefined();
    expect(refusal({ book: book(8) })).toBe(403);
    expect(refusal({ book: book(8), shelf: book(7) })).toBe(403);
    // Somebody's own chapter opens no door to another person's book.
    expect(refusal({ after: chapter({}), book: book(8) })).toBe(403);
    expect(refusal({ after: chapter({}) })).toBe(403);
  });

  it("holds a move to the rules of removing and adding", () => {
    const refusal = (from: object, to: object) =>
      moveRefusalOf(
        scope,
        "chapters",
        chapter({ book: from }),
        chapter({ book: to }),
      );

    expect(refusal(book(7), book(7))).toBeNull();
    expect(refusal(book(7), book(8))?.status).toBe(403);
    expect(refusal(book(7), book(7, { listed: false }))?.message).toBe(
      "This book is closed.",
    );
    expect(refusal(book(7, { title: "Kept" }), book(7))?.message).toBe(
      "It stays.",
    );
  });
});
