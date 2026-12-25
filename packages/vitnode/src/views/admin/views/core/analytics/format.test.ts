import { describe, expect, it } from "vitest";

import { durationParts, shownSeconds } from "./duration";
import { createAnalyticsFormat } from "./format";

describe("durationParts", () => {
  it.each([
    [0, [["second", 0]]],
    [42, [["second", 42]]],
    [
      135,
      [
        ["minute", 2],
        ["second", 15],
      ],
    ],
    // Seconds stop mattering after ten minutes.
    [1810, [["minute", 30]]],
    [
      8218,
      [
        ["hour", 2],
        ["minute", 17],
      ],
    ],
    [
      183_600,
      [
        ["day", 2],
        ["hour", 3],
      ],
    ],
  ])("reads %i seconds in two units at most", (seconds, parts) => {
    expect(durationParts(seconds)).toEqual(parts);
  });

  it("carries a rounded unit over instead of showing 60 minutes or 24 hours", () => {
    expect(durationParts(3599)).toEqual([["hour", 1]]);
    expect(durationParts(86_399)).toEqual([["day", 1]]);
  });
});

describe("shownSeconds", () => {
  it("drops what the words round off", () => {
    // 3 hr 29 min 21 s and 1 hr 54 min 36 s, written as 3 hr 29 min and 1 hr 55 min.
    expect(shownSeconds(12_561)).toBe(3 * 3600 + 29 * 60);
    expect(shownSeconds(6876)).toBe(3600 + 55 * 60);
    expect(shownSeconds(42)).toBe(42);
  });
});

describe("createAnalyticsFormat", () => {
  const en = createAnalyticsFormat("en");

  it("reads days in UTC, whatever the reader's time zone", () => {
    expect(en.range({ end: "2026-12-24", start: "2026-11-25" })).toBe(
      "Nov 25 – Dec 24, 2026",
    );
    expect(en.instant("2026-12-25T23:59:00.000Z")).toBe(
      "Dec 25, 2026, 23:59 UTC",
    );
  });

  it("names a cut-off month by its dates, a full one by its name", () => {
    const bucket = { end: "2026-12-31", start: "2026-12-01" };

    expect(en.bucketTitle({ ...bucket, partial: false }, "month")).toBe(
      "Dec 2026",
    );
    expect(
      en.bucketTitle({ ...bucket, end: "2026-12-24", partial: true }, "month"),
    ).toBe("Dec 1 – 24, 2026");
  });

  it("signs differences with a true minus", () => {
    expect(en.signedValue("count", -1200)).toBe("−1,200");
    expect(en.signedValue("ratio", -0.113)).toBe("−11.3");
    expect(en.signedValue("seconds", -1080)).toBe("−18 min");
    expect(en.signedPercent(0.333)).toBe("+33.3%");
  });

  it("gives every percentage one decimal, but keeps axis steps round", () => {
    expect(en.signedPercent(0.5)).toBe("+50.0%");
    expect(en.percent(0.25)).toBe("25.0%");
    expect(en.axis("ratio")(0.25)).toBe("25%");
  });

  it("writes none and all without a decimal", () => {
    expect(en.percent(0)).toBe("0%");
    expect(en.value("ratio", 1)).toBe("100%");
    expect(en.signedPercent(-1)).toBe("−100%");
  });

  it("follows the language", () => {
    const pl = createAnalyticsFormat("pl");

    expect(pl.percent(0.241)).toMatch(/^24,1\s?%$/);
    expect(pl.duration(8218)).toBe("2 godz. 17 min");
  });
});
