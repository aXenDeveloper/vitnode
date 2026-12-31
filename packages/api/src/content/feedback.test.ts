import { describe, expect, it } from "vitest";

import {
  bestAnswerRole,
  canGiveFeedback,
  decideBestAnswer,
  validateFeedback,
} from "./feedback";

describe("content feedback", () => {
  const member = { authorId: 7, userId: 8, restricted: false, closed: false };

  it.each([
    { userId: null },
    { userId: 7 },
    { closed: true },
    { restricted: true },
  ])("denies an ineligible reader %o", overrides => {
    expect(canGiveFeedback({ ...member, ...overrides })).toBe(false);
  });

  it("accepts independent votes, ratings and withdrawals", () => {
    expect(canGiveFeedback(member)).toBe(true);
    validateFeedback({ kind: "vote", value: -1 });
    validateFeedback({ kind: "rating", value: 5 });
    validateFeedback({ kind: "vote", value: null });
    validateFeedback({ kind: "rating", value: null });
  });

  it.each([0, -1, 6, 2.5, Number.NaN])("rejects rating %s", value => {
    expect(() => validateFeedback({ kind: "rating", value })).toThrow(
      RangeError,
    );
  });

  it("keeps an existing answer on retries and rejects stale replacements", () => {
    const current = { commentId: "reply-8", version: 3 };
    expect(
      decideBestAnswer({ current, requested: "reply-8", expectedVersion: 2 }),
    ).toEqual({ kind: "noop" });
    expect(
      decideBestAnswer({ current, requested: null, expectedVersion: 2 }),
    ).toEqual({ kind: "conflict" });
    expect(
      decideBestAnswer({ current, requested: null, expectedVersion: 3 }),
    ).toEqual({
      kind: "write",
      action: "cleared",
      version: 4,
    });
  });

  it("recognizes a moderator override when the owner cannot change a closed answer", () => {
    const closed = { closed: true, isOwner: true, allowOwnerWhenClosed: false };
    expect(bestAnswerRole({ ...closed, isModerator: false })).toBe("none");
    expect(bestAnswerRole({ ...closed, isModerator: true })).toBe("moderator");
  });
});
