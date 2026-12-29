import { expect, it } from "vitest";

import type { Edition, Release, Resource } from "../schemas";

import { catalogAction } from "./catalog-actions";
import { filterResources } from "./filter";

const release: Release = {
  id: 9,
  version: "1.0",
  publishedAt: "2026-12-01",
  size: 500,
  filename: "navigation.zip",
  canDownload: false,
  withdrawn: false,
  changelog: "",
};
const lite: Edition = {
  name: "Lite",
  id: 12,
  free: true,
  forSale: false,
  grants: [],
  releases: [release],
};
const pro: Edition = {
  ...lite,
  id: 13,
  name: "Pro",
  free: false,
  forSale: true,
};
const accessible = { ...release, canDownload: true };

it("keeps the edition choice explicit on a mixed resource and supports free access without Commerce", () => {
  expect(catalogAction([lite, pro], true).kind).toBe("details");
  expect(catalogAction([lite], false).kind).toBe("login");
  expect(catalogAction([lite], true)).toEqual({
    kind: "claim",
    edition: lite,
    release,
  });
  expect(catalogAction([{ ...lite, releases: [] }], true).kind).toBe("details");
});

it("downloads an owned current version instead of charging again and never labels an older file as current", () => {
  expect(catalogAction([{ ...pro, releases: [accessible] }], true)).toEqual({
    kind: "download",
    release: accessible,
  });
  expect(
    catalogAction(
      [
        {
          ...pro,
          releases: [release, { ...accessible, id: 8, version: "0.9" }],
        },
      ],
      true,
    ).kind,
  ).toBe("buy");
  expect(catalogAction([{ ...pro, forSale: false }], true).kind).toBe(
    "details",
  );
});

it("finds terms across title, summary and editions without moving the results", () => {
  const item: Resource = {
    name: "Community Navigation",
    description: "Grouped menus",
    published: true,
    id: 1,
    editions: [lite, pro],
  };
  const rows = [item, { ...item, id: 2, editions: [lite] }];
  expect(filterResources(rows, "  PRO navigation  grouped  ")).toEqual([item]);
  expect(filterResources(rows, "lite")).toEqual(rows);
});
