import { describe, expect, it } from "vitest";

import {
  decideSolutionChange,
  FORUM_SOLUTION_CLOSED_CODE,
  FORUM_SOLUTION_FORBIDDEN_CODE,
  FORUM_SOLUTIONS_DISABLED_CODE,
  isAllowedAnswerAuthor,
  solutionRole,
} from "./solution-policy";

describe("solutionRole", () => {
  it.each([
    // closed, isModerator, isOwner, role
    [false, false, true, "owner"],
    [true, false, true, "none"],
    [false, true, false, "moderator"],
    [true, true, false, "moderator"],
    // A starter who moderates the forum acts as the starter while it is open.
    [false, true, true, "owner"],
    [true, true, true, "moderator"],
    [false, false, false, "none"],
    [true, false, false, "none"],
  ] as const)(
    "closed=%s moderator=%s owner=%s -> %s",
    (closed, isModerator, isOwner, role) => {
      expect(solutionRole({ closed, isModerator, isOwner })).toBe(role);
    },
  );
});

describe("decideSolutionChange", () => {
  const base = {
    closed: false,
    current: { commentId: 26, version: 3 },
    expectedVersion: 3,
    forumEnabled: true,
    requested: 24 as null | number,
    role: "owner" as const,
    starterIsActor: true,
  };

  it("refuses a forum without solutions before anything else", () => {
    expect(
      decideSolutionChange({ ...base, forumEnabled: false, role: "moderator" }),
    ).toEqual({ code: FORUM_SOLUTIONS_DISABLED_CODE, kind: "forbidden" });
  });

  it("tells a starter of a closed topic why they are refused", () => {
    expect(
      decideSolutionChange({ ...base, closed: true, role: "none" }),
    ).toEqual({ code: FORUM_SOLUTION_CLOSED_CODE, kind: "forbidden" });
    expect(
      decideSolutionChange({ ...base, role: "none", starterIsActor: false }),
    ).toEqual({ code: FORUM_SOLUTION_FORBIDDEN_CODE, kind: "forbidden" });
  });

  it.each([
    ["the current answer again", 26, { commentId: 26, version: 3 }],
    ["a clear with no answer", null, { commentId: null, version: 4 }],
  ] as const)(
    "treats %s as a no-op, even with a stale version",
    (_, requested, current) => {
      expect(
        decideSolutionChange({
          ...base,
          current,
          expectedVersion: 1,
          requested,
        }),
      ).toEqual({ kind: "noop" });
    },
  );

  it("refuses a change made against another version", () => {
    expect(decideSolutionChange({ ...base, expectedVersion: 2 })).toEqual({
      kind: "conflict",
    });
  });

  it.each([
    ["selected", { commentId: null, version: 0 }, 24, 1],
    ["selected", { commentId: null, version: 5 }, 24, 6],
    ["replaced", { commentId: 26, version: 3 }, 24, 4],
    ["cleared", { commentId: 26, version: 3 }, null, 4],
  ] as const)(
    "writes %s with the next version",
    (action, current, requested, version) => {
      expect(
        decideSolutionChange({
          ...base,
          current,
          expectedVersion: current.version,
          requested,
        }),
      ).toEqual({ action, kind: "write", version });
    },
  );
});

describe("isAllowedAnswerAuthor", () => {
  it.each([
    [8, 8],
    [2, 8],
    [null, 8],
    [2, null],
  ])("allows answer author %s for starter %s", (answerAuthorId, starterId) => {
    expect(isAllowedAnswerAuthor({ answerAuthorId, starterId })).toBe(true);
  });
});
