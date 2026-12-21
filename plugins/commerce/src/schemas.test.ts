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
