import { describe, expect, it } from "vitest";

import { normalizeProgress, queueProgressKey } from "./progress";

describe("job progress", () => {
  it("isolates workers and subsequent reservations of the same job", () => {
    const first = queueProgressKey(7, new Date(100));
    expect(first).not.toBe(queueProgressKey(8, new Date(100)));
    expect(first).not.toBe(queueProgressKey(7, new Date(101)));
  });

  it.each([
    [-2, 0],
    [40.7, 40],
    [120, 100],
    [Number.NaN, null],
    [Number.POSITIVE_INFINITY, null],
    [null, null],
    ["50", null],
  ])("normalizes %s", (value, expected) => {
    expect(normalizeProgress(value)).toBe(expected);
  });
});
