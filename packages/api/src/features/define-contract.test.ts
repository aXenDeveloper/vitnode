import { expect, it } from "vitest";

import { choice, flag, image, rating, ref, steps, text } from "./columns";
import { defineFeature, resolveFeature } from "./define";

const feature = defineFeature({
  title: "Bikes",
  pages: {
    sold: { table: "bikes", title: "Sold bikes", where: { status: "sold" } },
  },
  tables: {
    bikes: {
      columns: {
        name: text({ max: 80 }),
        photo: image({ optional: true }),
        status: choice(["for sale", "sold"], { default: "for sale" }),
      },
      order: ["-createdAt", "-reviews"],
      read: "everyone",
      rowPages: true,
      seed: [{ name: "Red one", photo: "bicycle" }],
    },
    reviews: {
      columns: { bike: ref("bikes", { oncePerUser: true }), stars: rating() },
      create: "member",
      read: "everyone",
    },
    offers: {
      actions: {
        accept: {
          also: {
            bike: { status: "sold" },
            offers: { set: { status: "declined" }, where: { status: "open" } },
          },
          by: "staff",
          set: { status: "accepted" },
        },
      },
      columns: {
        bike: ref("bikes", { where: { status: "for sale" } }),
        status: choice(["open", "accepted", "declined"], { default: "open" }),
      },
      create: "member",
      read: "owner",
    },
    shows: {
      columns: { title: text(), open: flag({ default: true }) },
      read: "everyone",
      winner: { of: "entries", when: { open: false } },
    },
    entries: {
      columns: {
        show: ref("shows", { oncePerUser: true, where: { open: true } }),
        bike: ref("bikes", { own: true }),
      },
      create: "member",
      order: "-votes",
      read: "everyone",
    },
    votes: {
      columns: { entry: ref("entries", { oncePerUser: "show" }) },
      create: "member",
      read: "everyone",
      remove: "owner",
    },
    messages: {
      columns: {
        body: text({ multiline: true }),
        state: steps(["new", "done"]),
      },
      create: "everyone",
      read: "staff",
    },
  },
});

it("resolves pages, sorts, guests, winners and effects", () => {
  const { pages, tables } = resolveFeature("bikes", feature);

  expect(pages).toEqual([
    {
      name: "sold",
      nav: false,
      table: "bikes",
      title: "Sold bikes",
      where: { status: "sold" },
    },
  ]);
  expect(tables.get("bikes")).toMatchObject({
    guests: false,
    order: { by: "createdAt", descending: true },
    rowPages: true,
    sorts: ["-createdAt", "-reviews"],
  });
  expect(tables.get("messages")).toMatchObject({
    create: { by: "member" },
    guests: true,
  });
  expect(tables.get("shows")?.winner).toEqual({
    of: "entries",
    when: { open: false },
  });
});

const broken = (change: (input: typeof feature) => unknown) => () =>
  resolveFeature("bikes", change(structuredCloneFeature()));
const structuredCloneFeature = () =>
  ({
    ...feature,
    tables: Object.fromEntries(
      Object.entries(feature.tables).map(([name, table]) => [
        name,
        { ...table },
      ]),
    ),
  }) as typeof feature;

it.each([
  [
    "a public table guests write to",
    broken(input => {
      Object.assign(input.tables.messages, { read: "everyone" });

      return input;
    }),
    /only staff should see/,
  ],
  [
    "a winner nobody can be",
    broken(input => {
      Object.assign(input.tables.entries, { order: undefined });

      return input;
    }),
    /give entries an order/,
  ],
  [
    "an effect on a table that is not related",
    broken(input => {
      Object.assign(input.tables.offers, {
        actions: {
          accept: {
            also: { messages: { set: { state: "done" } } },
            by: "staff",
            set: {},
          },
        },
      });

      return input;
    }),
    /neither a ref\(\) column of offers/,
  ],
  [
    "a page of rows that do not exist",
    broken(input => ({
      ...input,
      pages: {
        sold: { table: "bikes", title: "x", where: { status: "gone" } },
      },
    })),
    /choose one of for sale, sold/,
  ],
  [
    "one vote per something the entry does not refer to",
    broken(input => {
      Object.assign(input.tables.votes, {
        columns: { entry: ref("entries", { oncePerUser: "bikes" }) },
      });

      return input;
    }),
    /must name a required ref\(\) column of entries/,
  ],
])("refuses %s", (_name, run, message) => {
  expect(run).toThrow(message);
});
