import type { FeatureTableView } from "@vitnode/api/features/client";

import { expect, it } from "vitest";

import type { AnyRow } from "./types";

import { adminFeature, siteFeature } from "./admin-name";
import { listedColumns } from "./admin-page";
import { featureQueryKey } from "./data";

const view = {
  columns: {
    title: { kind: "text", label: "Title" },
    photo: { kind: "image", label: "Photo" },
    about: { kind: "text", label: "About", multiline: true },
    code: { kind: "text", label: "Code", optional: true },
    price: { kind: "number", label: "Price" },
  },
  createFields: ["title", "photo", "about", "code", "price"],
} as unknown as FeatureTableView;
const row = {
  about: "Warm.",
  code: null,
  id: 1,
  price: 0,
  title: "Socks",
} as unknown as AnyRow;

it("lists what sets rows apart, long texts last and nothing nobody filled in", () => {
  expect(listedColumns(view, [row])).toEqual(["price", "about"]);
});

it("refreshes what the AdminCP shows together with the site", () => {
  const admin = adminFeature("shop");

  expect(siteFeature(admin)).toBe("shop");
  expect(featureQueryKey(admin).slice(0, 2)).toEqual(featureQueryKey("shop"));
  expect(featureQueryKey(admin)).not.toEqual(featureQueryKey("shop"));
});
