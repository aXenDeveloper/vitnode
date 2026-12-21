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
