import { expect, it } from "vitest";

import { catalogSearch } from "./catalog-search";

it("restores discovery and pagination while keeping enrollment scope on its route", () => {
  const valid = {
    q: "Ułamki",
    category: 7,
    level: "A1",
    language: "pl",
    sort: "short",
    page: 3,
  };
  expect(
    catalogSearch({ ...valid, category: "7", page: "3", mine: true }),
  ).toEqual(valid);
  expect(catalogSearch({ q: 25 }).q).toBe("25");
  expect(
    catalogSearch({
      q: ["a"],
      category: -1,
      page: "100001",
      level: "a\0",
      language: "x".repeat(21),
      sort: "all",
    }),
  ).toEqual({});
});
