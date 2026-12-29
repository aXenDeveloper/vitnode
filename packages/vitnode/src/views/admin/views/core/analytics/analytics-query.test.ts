import { describe, expect, it } from "vitest";

import { analyticsFileName } from "./analytics-query";

describe("analyticsFileName", () => {
  const range = { end: "2026-12-24", start: "2026-11-25" };

  it("says which report, chart and dates a file holds", () => {
    expect(analyticsFileName({ range, report: "forum" })).toBe(
      "vitnode-analytics-forum-2026-11-25_2026-12-24",
    );
    expect(
      analyticsFileName({ chart: "first_reply", range, report: "forum" }),
    ).toBe("vitnode-analytics-forum-first-reply-2026-11-25_2026-12-24");
  });
});
