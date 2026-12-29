import { expect, it } from "vitest";

import { debugHealth } from "./health";

it("keeps the summary and deadline warning on the same clock during hydration", () => {
  const snapshot = (time: string) =>
    debugHealth({
      deletions: {
        attention: [],
        deadlineDays: 30,
        erasedLast30Days: 0,
        failed: 0,
        job: { lastRun: null, nextRun: null },
        nextScheduledAt: null,
        oldestOpenAt: "2026-01-01T00:00:00.000Z",
        overdue: 0,
        pending: 1,
      },
      deletionsAsOf: Date.parse(time),
    });
  const before = snapshot("2026-01-30T23:59:59.999Z");
  const after = snapshot("2026-01-31T00:00:00.000Z");
  expect(before.areas[0].subtitle.values).toMatchObject({ oldest: 29 });
  expect(before.issues[0]?.tone).toBe("warn");
  expect(after.areas[0].subtitle.values).toMatchObject({ oldest: 30 });
  expect(after.issues[0]?.tone).toBe("critical");
});
