import { expect, it } from "vitest";

import { settingsSchema } from "./schemas";
it("rejects a store zone that would break local price history", () => {
  const settings = {
    name: " Shop ",
    currency: "PLN",
    enabled: false,
    timezone: "Europe/Warsaw",
  };
  expect(settingsSchema.parse(settings).name).toBe("Shop");
  expect(
    settingsSchema.safeParse({ ...settings, timezone: "Mars/Olympus" }).success,
  ).toBe(false);
});
import { effective, productView } from "./schemas";
it("keeps the free offer and stops recording prices when sales close", () => {
  const p = productView.parse({
    name: "Test",
    source: "test:resource:1",
    category: "Test",
    id: 1,
    currency: "PLN",
    revision: 1,
    status: "active",
    variants: [
      { name: "Trial", amount: 0, days: 1 },
      { name: "VIP", amount: null, days: 30 },
    ],
  });
  expect(effective(p, true).map(v => v.amount)).toEqual([0]);
  expect(effective(p, false)).toEqual([]);
  expect(effective({ ...p, status: "archived" }, true)).toEqual([]);
});
import { acceptance, matches, quoteSchema } from "./schemas";
it("requires a fresh acceptance on price changes and rejects client totals", () => {
  const request = {
    productId: 4,
    variant: "VIP",
    revision: 2,
    key: crypto.randomUUID(),
  };
  const item = quoteSchema.parse({
    ...request,
    name: "VIP",
    days: 30,
    source: "test:role:2",
    amount: 4900,
    currency: "PLN",
    version: 1,
    quantity: 1,
    seller: "owner",
    store: "Shop",
    channel: "direct",
  });
  expect(matches(item, request)).toBe(true);
  expect(matches(item, { ...request, revision: 3 })).toBe(false);
  expect(acceptance.safeParse({ ...request, amount: 0 }).success).toBe(false);
});
