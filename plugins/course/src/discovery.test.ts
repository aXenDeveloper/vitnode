import { expect, it } from "vitest";

import type { Card } from "./contracts";

import { visibleCategories } from "./api/discovery";
import {
  categorySchema,
  filterCatalog,
  coverSchema,
  ratingSchema,
} from "./discovery";
const parent = {
  name: "Matematyka",
  id: 1,
  parentId: null,
  description: "",
  roleIds: [3],
};
const child = { ...parent, name: "Ułamki", id: 2, parentId: 1, roleIds: [4] };
const categories = [parent, child];
const course: Card = {
  id: 1,
  categoryId: 2,
  title: "Pierwszy kurs",
  description: "Procenty",
  level: "A1",
  minutes: 5,
  locale: "pl",
  visibility: "public",
  version: 1,
  access: "self",
  enrolled: false,
  canEnroll: true,
  progress: 0,
  author: "Joanna",
};
it("checks both roles and hides a child without an accessible parent", () => {
  expect(visibleCategories(categories, null)).toEqual([]);
  expect(visibleCategories(categories, { id: 5, roles: [4] })).toEqual([]);
  expect(visibleCategories(categories, { id: 5, roles: [3, 4] })).toHaveLength(
    2,
  );
  expect(visibleCategories([child], { id: 5, roles: [4] })).toEqual([]);
});
it("combines accent-insensitive search, parent scope and membership", () => {
  const filters = {
    category: 1,
    q: "ulamki JOAnna",
    language: "pl",
    level: "A1",
  };
  expect(filterCatalog([course], categories, filters).total).toBe(1);
  expect(
    filterCatalog([course], categories, { ...filters, mine: true }).total,
  ).toBe(0);
  expect(
    filterCatalog([course], categories, { ...filters, language: "fr" }).total,
  ).toBe(0);
});
it("sorts before pagination and never adds back an inaccessible category", () => {
  const rows = Array.from({ length: 14 }, (_, id) => ({
    ...course,
    id,
    students: id,
  }));
  expect(
    filterCatalog(rows, categories, { sort: "popular", page: 2 }).courses.map(
      row => row.id,
    ),
  ).toEqual([1, 0]);
  expect(filterCatalog(rows, [], { category: 1 }).courses).toEqual([]);
});
it("rejects out-of-scale ratings, blank categories and unsupported covers", () => {
  for (const rating of [0, 2.4, 6])
    expect(ratingSchema.safeParse({ rating, body: "" }).success).toBe(false);
  expect(categorySchema.safeParse({ ...child, name: " " }).success).toBe(false);
  expect(coverSchema.safeParse("https://example.com/image.jpg").success).toBe(
    false,
  );
});
