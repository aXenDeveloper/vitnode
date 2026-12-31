import { describe, expect, it } from "vitest";

import { discoverContent } from "./discovery";
const a = {
  key: "post:1",
  views: 900,
  publishedAt: 1,
  authors: ["lee"],
  tags: ["a", "a"],
};
const b = {
  key: "post:2",
  views: 1,
  publishedAt: 2,
  tags: ["a"],
  recent: { comments: 1 },
};
const now = 100;
describe("Content discovery", () => {
  it("excludes the source, duplicates, muted and future records", () => {
    expect(
      discoverContent([a, b, b, { ...b, key: "x", publishedAt: 101 }], {
        mode: "related",
        source: a,
        now,
      }),
    ).toEqual([b]);
    expect(
      discoverContent([a, b], {
        mode: "popular",
        muted: new Set([a.key]),
        now,
      }),
    ).toEqual([b]);
  });
  it("keeps activity in the supplied window distinct from total views", () => {
    expect(discoverContent([a, b], { mode: "trending", now })).toEqual([b]);
    expect(discoverContent([b, a], { mode: "popular", now, limit: 1 })).toEqual(
      [a],
    );
  });
  it("never revives missing rows from personal signals", () => {
    expect(
      discoverContent([b], {
        mode: "continue",
        now,
        progress: new Map([
          [a.key, { fraction: 0.4, at: 1 }],
          [b.key, { fraction: 1, at: 2 }],
        ]),
      }),
    ).toEqual([]);
    for (const mode of ["following", "personalized"] as const)
      expect(
        discoverContent([a, b], { mode, now, interests: { authors: ["lee"] } }),
      ).toEqual([a]);
    expect(
      discoverContent([a, b], {
        mode: "similar",
        now,
        similarity: new Map([[b.key, 0.7]]),
      }),
    ).toEqual([b]);
    expect(() =>
      discoverContent([a], { mode: "popular", now, limit: 101 }),
    ).toThrow();
  });
});
