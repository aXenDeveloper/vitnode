import { drizzle } from "drizzle-orm/pg-proxy";
import { describe, expect, it } from "vitest";

import {
  cart,
  choice,
  date,
  defineFeature,
  int,
  number,
  ref,
  reviewsOn,
  sum,
  text,
} from "@/feature";

import type { FeatureScope, FeatureViewer } from "./context";
import type { AnyFeatureRow } from "./define";

import {
  claimCart,
  claimPlaces,
  claimTime,
  computedValues,
  moveClaims,
  ownedAmong,
  previewFeatureRow,
  resolveTyped,
} from "./claims";
import { resolveFeature } from "./define";
import { buildFeatureTables } from "./tables";

const shop = resolveFeature(
  "shop",
  defineFeature({
    tables: {
      products: {
        columns: {
          name: text(),
          price: number({ currency: "EUR" }),
          stock: int(),
        },
        read: "everyone",
      },
      codes: {
        columns: {
          code: text({ unique: true }),
          percent: int(),
          ends: date({ optional: true }),
        },
        read: "staff",
      },
      orders: {
        columns: {
          items: cart("products", { price: "price", stock: "stock" }),
          code: ref("codes", { by: "code", optional: true, until: "ends" }),
          total: number({ currency: "EUR" }),
          status: choice(["new", "sent", "cancelled"], { default: "new" }),
        },
        compute: {
          total: ({ row }) =>
            sum(row.items) * (1 - (row.code?.percent ?? 0) / 100),
        },
        create: "member",
        read: "owner",
      },
      reviews: reviewsOn("products", { needs: "orders" }),
      stays: {
        columns: {
          room: ref("products", { count: "people", max: 4 }),
          from: date(),
          to: date(),
          people: int({ min: 1 }),
        },
        create: "member",
        noOverlap: { from: "from", per: "room", to: "to" },
        read: "owner",
      },
    },
    title: "Shop",
  }),
);

const ada = { id: 7, name: "Ada", staff: false };
const MUG = [1, "2030-01-01", null, "Mug", "14.50", 3];
const CANDLE = [2, "2030-01-01", null, "Candle", "9.00", 0];
const TEN = [5, "2030-01-01", null, "TEN", 10, "2030-01-31"];

/** A scope whose database answers by the table a statement reads. */
const scopeOf = (
  answers: Record<string, unknown[][]> = {},
  {
    today = "2030-01-01",
    viewer = ada,
  }: { today?: string; viewer?: FeatureViewer | null } = {},
) => {
  const asked: { params: unknown[]; sql: string }[] = [];
  const db = drizzle(async (sql, params) => {
    asked.push({ params, sql });
    const table = /from "app_shop_(\w+)"/.exec(sql)?.[1] ?? "";

    return Promise.resolve({ rows: answers[table] ?? [] });
  });

  return {
    asked,
    scope: {
      db,
      feature: shop,
      fileUrl: (key: string) => key,
      pg: buildFeatureTables(shop),
      timeZone: "UTC",
      today,
      viewer,
    } as unknown as FeatureScope,
  };
};

const rowOf = (values: object) =>
  ({
    createdAt: "",
    id: 9,
    status: "new",
    userId: 7,
    ...values,
  }) as unknown as AnyFeatureRow;

describe("claimCart", () => {
  it("takes names and prices from the products and what was ordered from the stock", async () => {
    const { asked, scope } = scopeOf({ products: [MUG] });

    await expect(
      claimCart(
        scope,
        "orders",
        [{ id: 1, name: "Free mug", price: 0, quantity: 2 }],
        { take: true },
      ),
    ).resolves.toEqual([{ id: 1, name: "Mug", price: 14.5, quantity: 2 }]);
    expect(asked[0].sql).toMatch(/for update$/);
    expect(asked[1]).toMatchObject({
      params: [2, 1],
      sql: expect.stringMatching(/^update .*"stock" = .*"stock" - \$1/),
    });
  });

  it("refuses what is sold out, gone, or more than there is", async () => {
    const order = async (id: number, quantity: number, row?: unknown[]) =>
      claimCart(
        scopeOf({ products: row ? [row] : [] }).scope,
        "orders",
        [{ id, quantity }],
        { take: true },
      );

    await expect(order(1, 4, MUG)).rejects.toMatchObject({
      message: "Only 3 left of “Mug”.",
      status: 409,
    });
    await expect(order(2, 1, CANDLE)).rejects.toThrow("“Candle” is sold out.");
    await expect(order(3, 1)).rejects.toThrow("no longer available");
  });
});

describe("moveClaims", () => {
  const items = [{ id: 1, name: "Mug", price: 14.5, quantity: 2 }];
  const stockMoves = async (before: string, after: null | string) => {
    const { asked, scope } = scopeOf({ products: [MUG] });
    await moveClaims(
      scope,
      "orders",
      rowOf({ items, status: before }),
      after === null ? null : rowOf({ items, status: after }),
    );

    return asked
      .filter(({ sql }) => sql.startsWith("update"))
      .map(({ params }) => params);
  };

  it("puts a cancelled order back in stock, and takes it again", async () => {
    expect(await stockMoves("new", "cancelled")).toEqual([[-2, 1]]);
    expect(await stockMoves("cancelled", "new")).toEqual([[2, 1]]);
    expect(await stockMoves("new", "sent")).toEqual([]);
    expect(await stockMoves("cancelled", null)).toEqual([]);
  });
});

describe("resolveTyped", () => {
  it("finds a code whatever its capitals, and says nothing about others", async () => {
    const { asked, scope } = scopeOf({ codes: [[5, "TEN"]] });

    await expect(
      resolveTyped(scope, "orders", { code: "ten" }),
    ).resolves.toEqual({ code: 5 });
    expect(asked[0].sql).toMatch(/lower\(.*\) = lower\(\$1\)/);
    await expect(
      resolveTyped(scopeOf().scope, "orders", { code: "nope" }),
    ).rejects.toMatchObject({ field: "code", status: 404 });
  });
});

describe("previewFeatureRow", () => {
  const items = [{ id: 1, quantity: 2 }];

  it("works out the total without saving anything", async () => {
    const { asked, scope } = scopeOf({ codes: [TEN], products: [MUG] });
    // The code is looked up by its text first, which reads only two columns.
    const answer = await previewFeatureRow(scope, "orders", { items });

    expect(answer).toMatchObject({ problems: {}, values: { total: 29 } });
    expect(asked.every(({ sql }) => sql.startsWith("select"))).toBe(true);
    expect(asked.some(({ sql }) => sql.includes("for update"))).toBe(false);
  });

  it("names a wrong code and still says the total", async () => {
    const { scope } = scopeOf({ products: [MUG] });

    await expect(
      previewFeatureRow(scope, "orders", { code: "nope", items }),
    ).resolves.toMatchObject({
      problems: { code: "Code: this one isn’t valid." },
      values: { total: 29 },
    });
  });

  it("is only for those who may add the row", async () => {
    await expect(
      previewFeatureRow(scopeOf({}, { viewer: null }).scope, "orders", {}),
    ).rejects.toMatchObject({ status: 401 });
    await expect(
      previewFeatureRow(scopeOf().scope, "products", {}),
    ).rejects.toMatchObject({ status: 403 });
  });
});

describe("computedValues", () => {
  it("rounds to what the column holds and refuses what it can’t", () => {
    const { scope } = scopeOf();
    const total = (percent: number, price: number | null) =>
      computedValues(
        scope,
        "orders",
        rowOf({
          code: { percent },
          items: [{ id: 1, name: "Mug", price, quantity: 1 }],
        }),
      ).total;

    expect(total(33, 9.99)).toBe(6.69);
    expect(() => total(0, 1e12)).toThrow("Total can be at most");
  });

  it("keeps the price of an old order when something else is edited", () => {
    const edited = (...changed: string[]) =>
      computedValues(
        scopeOf().scope,
        "orders",
        rowOf({
          code: { percent: 90 },
          items: [{ id: 1, name: "Mug", price: 10, quantity: 1 }],
          total: 9,
        }),
        { changed },
      );

    expect(edited("address")).toEqual({});
    expect(edited("address", "items")).toEqual({ total: 1 });
  });
});

describe("claimPlaces", () => {
  const book = async (people: number, taken: number) =>
    claimPlaces(scopeOf({ stays: [[taken]] }).scope, "stays", {
      exceptId: undefined,
      key: "room",
      parent: rowOf({ id: 1 }),
      values: { people },
    });

  it("counts people, not bookings", async () => {
    await expect(book(2, 2)).resolves.toBeUndefined();
    await expect(book(3, 2)).rejects.toThrow("Only 2 places left.");
    await expect(book(1, 4)).rejects.toThrow("It’s already full.");
  });
});

describe("claimTime", () => {
  const stay = { from: "2030-01-05", room: 1, to: "2030-01-07" };

  it("waits for others who book the same room, and refuses a taken time", async () => {
    const { asked, scope } = scopeOf();
    await claimTime(scope, "stays", stay);
    expect(asked[0]).toMatchObject({
      params: ["app_shop_stays.time:1"],
      sql: expect.stringContaining("pg_advisory_xact_lock"),
    });

    await expect(
      claimTime(scopeOf({ stays: [[3]] }).scope, "stays", stay),
    ).rejects.toMatchObject({ field: "from", status: 409 });
    await expect(
      claimTime(scope, "stays", { ...stay, to: "2030-01-04" }),
    ).rejects.toMatchObject({ field: "to", status: 400 });
  });
});

describe("ownedAmong", () => {
  it("looks into the viewer’s own orders that are not cancelled", async () => {
    const { asked, scope } = scopeOf({ orders: [[1]] });
    const needs = { needs: { in: "orders" }, table: "products" };

    await expect(ownedAmong(scope, needs, [1, 2])).resolves.toEqual(
      new Set([1]),
    );
    expect(asked[0].sql).toContain("jsonb_array_elements");
    expect(asked[0].sql).toContain("is distinct from 'cancelled'");
    expect(asked[0].params).toEqual(expect.arrayContaining([7, 1, 2]));
    await expect(
      ownedAmong(scopeOf({}, { viewer: null }).scope, needs, [1]),
    ).resolves.toEqual(new Set());
  });
});
