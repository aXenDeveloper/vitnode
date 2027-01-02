import type { ColumnSpec } from "@vitnode/api/features/columns";

import { expect, it } from "vitest";

import type { AnyRow } from "./types";

import { changedValues } from "./form";

const columns: Record<string, ColumnSpec> = {
  note: { kind: "text", optional: true },
  photo: { kind: "image", optional: true },
  shelf: { kind: "ref", table: "shelves" },
  title: { kind: "text" },
};
const row = {
  id: 1,
  note: null,
  photo: "/uploads/a.webp",
  shelf: { id: 3 },
  title: "Dune",
} as unknown as AnyRow;
const untouched = {
  note: "",
  photo: "/uploads/a.webp",
  shelf: "3",
  title: "Dune",
};

it("sends only what an edit changed", () => {
  expect(changedValues(columns, untouched, row)).toEqual({});
  expect(
    changedValues(columns, { ...untouched, photo: 12, shelf: "4" }, row),
  ).toEqual({ photo: 12, shelf: 4 });
  expect(changedValues(columns, { ...untouched, photo: null }, row)).toEqual({
    photo: null,
  });
});

it("sends everything of a new row", () => {
  expect(
    changedValues(columns, { note: "", shelf: "3", title: "Dune" }),
  ).toEqual({ note: null, shelf: 3, title: "Dune" });
});
