import { describe, expect, it } from "vitest";

import { FORUM_FEED_MAX_PAGES, FORUM_FEED_PAGE_SIZE } from "@/feed-sorts";

import { feedRankingLimit } from "./feed-limit";

describe("feedRankingLimit", () => {
  const full = FORUM_FEED_MAX_PAGES * FORUM_FEED_PAGE_SIZE;
  const first = FORUM_FEED_PAGE_SIZE + 1;
  const restricted = new Set([2]);

  it("keeps a lookahead row when every candidate has the same access", () => {
    expect(feedRankingLimit(1, null, null)).toBe(first);
    expect(feedRankingLimit(1, [2], restricted)).toBe(first);
  });

  it("keeps deep candidates when unreadable forums can fill the first page", () => {
    expect(feedRankingLimit(1, null, restricted)).toBe(full);
    expect(feedRankingLimit(1, [2, 3], restricted)).toBe(full);
  });

  it("shares the full ranking across all later pages", () => {
    expect(feedRankingLimit(2, null, null)).toBe(full);
    expect(feedRankingLimit(FORUM_FEED_MAX_PAGES, [2], restricted)).toBe(full);
  });
});
