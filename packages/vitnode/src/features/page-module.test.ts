import type { FeatureView } from "@vitnode/api/features/client";

import { expect, it } from "vitest";

import type { AnyRow } from "./types";

import { rowHeadOf } from "./page-module";
import { countLabel } from "./values";

const view: FeatureView = {
  description: "Lamps for sale.",
  name: "lamps",
  pages: [],
  tables: {
    lamps: {
      actions: {},
      columns: {
        name: { kind: "text", label: "Name" },
        photo: { kind: "image", label: "Photo" },
        story: { kind: "text", label: "Story", multiline: true },
      },
      create: "member",
      createFields: [],
      guests: false,
      hasPreview: false,
      labels: {},
      only: {},
      read: "everyone",
      rowPages: true,
      sorts: [],
      update: "staff",
    },
  },
  timeZone: "UTC",
  title: "Lamps",
};
const head = (values: object) =>
  rowHeadOf(view, "lamps", {
    id: 1,
    name: "Desk lamp",
    ...values,
  } as unknown as AnyRow);

it("describes a row's page by its text and its photo", () => {
  expect(
    head({ photo: "/uploads/a.webp", story: "From\n1950.  Works." }),
  ).toEqual({
    description: "From 1950. Works.",
    openGraph: {
      image: { alt: "Desk lamp", url: "/uploads/a.webp" },
      type: "article",
    },
    title: "Desk lamp",
  });
  expect(head({ story: "a".repeat(200) }).description).toHaveLength(160);
});

it("falls back to the feature without a text, and has no icon as its image", () => {
  expect(head({ photo: "lamp", story: null })).toEqual({
    description: "Lamps for sale.",
    title: "Desk lamp",
  });
});

it.each([
  ["1", "entries", "1 entry"],
  ["1", "votes", "1 vote"],
  ["3", "photoMatches", "3 photo matches"],
  ["1", "photoMatches", "1 photo match"],
])("counts %s %s", (count, table, label) => {
  expect(countLabel(count, table)).toBe(label);
});
