import { describe, expect, it } from "vitest";

import { readingPatch } from "./reading";

describe("member reading", () => {
  const now = new Date("2026-03-10T12:00:00Z");
  it("only sets a read timestamp on completion", () => {
    expect(readingPatch({ progress: 100 }, now)).toEqual({
      progress: 100,
      readAt: now,
    });
    expect(readingPatch({ progress: 50 }, now)).toEqual({
      progress: 50,
      readAt: null,
    });
    expect(readingPatch({ progress: 0 }, now)).toEqual({
      progress: 0,
      readAt: null,
    });
  });
  it("never overwrites reading position when muting", () => {
    expect(readingPatch({ muted: true }, now)).toEqual({ muted: true });
  });
  it.each([-1, 21.1, 101, Number.NaN])("rejects progress %s", progress => {
    expect(() => readingPatch({ progress }, now)).toThrow(RangeError);
  });
});
