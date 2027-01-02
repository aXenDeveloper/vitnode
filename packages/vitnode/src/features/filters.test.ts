import type { FeatureTableView } from "@vitnode/api/features/client";

import { describe, expect, it } from "vitest";

import { defaultFilters, optionsToFilterBy, sortLabelOf } from "./filters";

const table = (columns: FeatureTableView["columns"]): FeatureTableView => ({
  actions: {},
  columns,
  create: "member",
  createFields: [],
  guests: false,
  hasPreview: false,
  labels: {},
  only: {},
  read: "everyone",
  rowPages: false,
  sorts: [],
  update: "staff",
});
const tables = {
  lamps: table({
    name: { kind: "text", label: "Name" },
    price: { kind: "number", label: "Price" },
    sale: { kind: "date", label: "Sale" },
  }),
  likes: table({ lamp: { kind: "ref", label: "Lamp", table: "lamps" } }),
  reviews: table({ stars: { kind: "rating", label: "Stars" } }),
};

it.each([
  ["-createdAt", "created_desc", undefined],
  ["-reviews", "rated_desc", undefined],
  ["-likes", "count_desc", { name: "likes" }],
  ["price", "number_asc", { label: "Price" }],
  ["name", "text_asc", { label: "Name" }],
  ["-sale", "date_desc", { label: "Sale" }],
])("names the order %s", (sort, key, values) => {
  expect(sortLabelOf(tables, "lamps", sort)).toEqual(
    values === undefined ? { key } : { key, values },
  );
});

describe("optionsToFilterBy", () => {
  const options = ["new", "sold", "broken"];
  const pages = [
    { name: "sold", nav: true, table: "lamps", where: { state: "sold" } },
    {
      name: "cheap",
      nav: true,
      table: "lamps",
      where: { kind: "desk", state: "broken" },
    },
  ];

  it("leaves out on the main page what has a page of its own", () => {
    expect(optionsToFilterBy({ pages }, "lamps", "state", options)).toEqual([
      "new",
      "broken",
    ]);
    expect(optionsToFilterBy({ pages }, "chairs", "state", options)).toEqual(
      options,
    );
  });

  it("offers nothing to choose where a page has settled it", () => {
    const site = { page: "sold", pages };

    expect(optionsToFilterBy(site, "lamps", "state", options)).toEqual([]);
    expect(optionsToFilterBy(site, "lamps", "kind", ["desk"])).toEqual([
      "desk",
    ]);
  });
});

it("filters by the day of an appointment first, then by choices and references", () => {
  const open = { Mon: "09:00-17:00" } as const;
  const salon = {
    bookings: table({
      service: { kind: "ref", label: "Service", table: "services" },
      status: { kind: "choice", label: "Status" },
      at: { kind: "datetime", label: "Time", slot: { lasts: 30, open } },
      note: { kind: "text", label: "Note" },
    }),
    services: table({ name: { kind: "text", label: "Name" } }),
  };

  expect(defaultFilters(salon, "bookings")).toEqual([
    "at",
    "status",
    "service",
  ]);
});
