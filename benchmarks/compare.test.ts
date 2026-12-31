import { expect, test } from "bun:test";

import type { Report } from "./report";

import { regressions } from "./compare";

const report = (api: number, ssr: number) =>
  ({
    label: "load-50",
    profile: "2g",
    cache: "on",
    limits: "capacity",
    warm: "yes",
    protocol: 1,
    api: { "p(95)": api },
    ssr: { "p(95)": ssr },
  }) as Report;
test("detects regressions independently and tolerates small changes", () => {
  expect(regressions(report(10, 100), report(14, 120))).toEqual([]);
  expect(regressions(report(10, 100), report(16, 121))).toEqual(["api", "ssr"]);
});
test("rejects mismatched profiles and incomplete samples", () => {
  expect(() =>
    regressions(report(10, 100), { ...report(10, 100), cache: "off" }),
  ).toThrow("cache");
  expect(() => regressions(report(10, 100), report(0, 100))).toThrow("p95");
});
