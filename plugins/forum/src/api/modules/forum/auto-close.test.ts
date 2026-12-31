import { expect, it } from "vitest";

import { autoCloseDays } from "./auto-close";

it("leaves existing forums and unsupported policies alone", () => {
  for (const setting of [undefined, null, "off", -1, "7", {}, "day"])
    expect(autoCloseDays(setting)).toBeNull();
});

it("uses fixed days, including across month and year boundaries", () => {
  expect(["week", "month", "quarter", "year"].map(autoCloseDays)).toEqual([
    7, 30, 90, 365,
  ]);
});
