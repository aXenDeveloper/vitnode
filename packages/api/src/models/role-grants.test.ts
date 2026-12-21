import { expect, it } from "vitest";
import { extendedExpiry } from "./role-grants";
it("adds a 90 day renewal to the 20 remaining days and starts an expired grant today", () => {
  const now = new Date("2026-03-10T00:00:00Z");
  const first = extendedExpiry({ current: null, now, days: 30 });
  const later = new Date(now.getTime() + 10 * 86400000);
  const renewed = extendedExpiry({ current: first, now: later, days: 90 });
  expect((renewed.getTime() - later.getTime()) / 86400000).toBe(110);
  expect(extendedExpiry({ current: now, now: later, days: 1 }).getTime()).toBe(
    later.getTime() + 86400000,
  );
});
