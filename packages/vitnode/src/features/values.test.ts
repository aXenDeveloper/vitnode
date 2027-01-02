import type { FeatureView } from "@vitnode/api/features/client";

import { describe, expect, it } from "vitest";

import type { AnyRow } from "./types";

import { filtersInSearch, knownFilters, pageFilterOf } from "./data";
import {
  childTablesOf,
  choiceLabel,
  hasPassed,
  headingOf,
  isOnPage,
  oneOf,
  rowHrefOf,
  titleOf,
  winnersFirst,
} from "./values";

const table = (columns: FeatureView["tables"][string]["columns"]) => ({
  actions: {},
  columns,
  create: "member" as const,
  createFields: [],
  guests: false,
  hasPreview: false,
  labels: {},
  only: {},
  read: "everyone" as const,
  rowPages: false,
  sorts: ["-createdAt"],
  update: "staff" as const,
});
const view: FeatureView = {
  name: "library",
  pages: [],
  tables: {
    books: table({ title: { kind: "text", label: "Title" } }),
    loans: table({
      note: { kind: "text", label: "Note", optional: true },
      book: { kind: "ref", label: "Book", table: "books" },
    }),
  },
  timeZone: "UTC",
  title: "Library",
};
const row = (values: object) => ({ id: 4, ...values }) as unknown as AnyRow;

describe("titleOf", () => {
  it("names a row by its text, or by what it refers to", () => {
    expect(titleOf(view, "books", row({ title: "Dune" }))).toBe("Dune");
    expect(
      titleOf(view, "loans", row({ book: { title: "Dune" }, note: "Late" })),
    ).toBe("Dune");
    expect(titleOf(view, "loans", row({ book: null, note: "Late" }))).toBe(
      "#4",
    );
  });

  it("names an order by what was ordered, and a topic by its title", () => {
    const text = (label: string) => ({ kind: "text" as const, label });
    const shop: FeatureView = {
      ...view,
      tables: {
        ...view.tables,
        orders: table({
          book: { kind: "ref", label: "Book", table: "books" },
          phone: text("Phone"),
        }),
        topics: table({
          book: { kind: "ref", label: "Book", table: "books" },
          title: text("Title"),
        }),
      },
    };
    const book = { title: "Dune" };

    expect(titleOf(shop, "orders", row({ book, phone: "555" }))).toBe("Dune");
    expect(titleOf(shop, "topics", row({ book, title: "Sand" }))).toBe("Sand");
  });
});

it("calls the page of a post without a title by how it starts", () => {
  const posts: FeatureView = {
    ...view,
    tables: {
      posts: table({
        text: { kind: "text", label: "Text", multiline: true },
      }),
    },
  };
  const user = { avatarColor: "", id: 1, name: "Leo", nameCode: "leo" };
  const post = (text: string) => ({ ...row({ text }), user }) as AnyRow;

  expect(headingOf(posts, "posts", post("Mic\npreferred."))).toBe(
    "Mic preferred.",
  );
  expect(headingOf(posts, "posts", post("ranked ".repeat(20)))).toMatch(
    /^(?:ranked ){10}ranked…$/,
  );
  expect(headingOf(posts, "posts", { ...post("Hi"), user: null })).toBe("#4");
});

it("capitalizes a choice only when it is written in lower case", () => {
  expect(["picked up", "iOS", "PC"].map(choiceLabel)).toEqual([
    "Picked up",
    "iOS",
    "PC",
  ]);
});

it("reads one table's filters from the URL, in a stable order", () => {
  expect(
    filtersInSearch(
      { "books.b": "2", "books.a": 1, "loans.a": "x", page: "3" },
      "books",
    ),
  ).toEqual({ a: "1", b: "2" });
});

it("gives the first table with row pages the short address", () => {
  const paged: FeatureView = {
    ...view,
    tables: {
      books: { ...view.tables.books, rowPages: true },
      loans: view.tables.loans,
      shelves: { ...table({}), rowPages: true },
    },
  };

  expect(
    ["books", "shelves", "loans"].map(name =>
      rowHrefOf(paged, name, { id: 7 }),
    ),
  ).toEqual(["/library/7", "/library/shelves/7", undefined]);
});

it("puts winners in front and leaves the rest in order", () => {
  const rows = [{ id: 1 }, { id: 2, isWinner: true }, { id: 3 }].map(values =>
    row(values),
  );

  expect(winnersFirst(rows).map(({ id }) => id)).toEqual([2, 1, 3]);
});

it("lists on the main page what no other page of the table shows", () => {
  const pages = [
    { name: "lent", nav: false, table: "books", title: "Lent out" },
  ];

  expect(pageFilterOf({ pages }, "books")).toEqual({ page: "main" });
  expect(pageFilterOf({ pages }, "books", "lent")).toEqual({ page: "lent" });
  expect(pageFilterOf({ pages }, "loans", "lent")).toEqual({});
});

it("ignores what an old link filters or sorts by", () => {
  expect(
    knownFilters(view.tables.books, {
      search: "dune",
      shelf: "3",
      sort: "price",
      title: "x",
    }),
  ).toEqual({ search: "dune", title: "x" });
});

describe("a shop", () => {
  const shop: FeatureView = {
    ...view,
    tables: {
      codes: table({
        code: { kind: "text", label: "Code" },
        ends: { kind: "date", label: "Ends" },
      }),
      orders: table({
        phone: { kind: "text", label: "Phone" },
        items: { kind: "cart", label: "Items", of: "books" },
        code: { by: "code", kind: "ref", label: "Code", table: "codes" },
      }),
    },
  };

  it("doesn’t name an order by its phone number or code", () => {
    expect(titleOf(shop, "orders", row({ code: null, phone: "555" }))).toBe(
      "#4",
    );
  });

  it("offers no order form under a code", () => {
    expect(childTablesOf(shop, "codes")).toEqual([]);
  });

  it("knows which codes are over", () => {
    const column = { table: "codes", until: "ends" };

    expect(hasPassed(shop, column, row({ ends: "2020-01-01" }))).toBe(true);
    expect(hasPassed(shop, column, row({ ends: "2999-01-01" }))).toBe(false);
    expect(hasPassed(shop, column, row({ ends: null }))).toBe(false);
  });
});

describe("isOnPage", () => {
  const matches = {
    ...view,
    tables: {
      matches: table({
        home: { kind: "flag", label: "Home" },
        kickoff: { kind: "datetime", label: "Kickoff" },
      }),
    },
  };
  const isOn = (where: Record<string, unknown>) =>
    isOnPage(
      matches,
      { table: "matches", where },
      row({ home: true, kickoff: "2020-01-01T10:00:00.000Z" }),
    );

  it("goes by the values and by what is over", () => {
    expect(isOn({ home: true, kickoff: "past" })).toBe(true);
    expect(isOn({ home: false, kickoff: "past" })).toBe(false);
    expect(isOn({ kickoff: "upcoming" })).toBe(false);
    expect(isOn({})).toBe(true);
  });
});

it("says one of a table in words", () => {
  expect(["matches", "timeOff", "categories"].map(oneOf)).toEqual([
    "match",
    "time off",
    "category",
  ]);
});
