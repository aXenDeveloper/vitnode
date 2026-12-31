import { describe, expect, it } from "vitest";

import type { PollRuleRow } from "./rules";

import {
  ballotProblem,
  checkPollTiming,
  isPollClosed,
  planOptionEdit,
  pollClosedAt,
  pollReviewText,
  resultsVisibility,
  sameBallot,
  voteBlockOf,
} from "./rules";

const DEADLINE = new Date("2026-12-24T18:00:00.000Z");
const before = new Date(DEADLINE.getTime() - 1);

const poll = (overrides: Partial<PollRuleRow> = {}): PollRuleRow => ({
  allowVoteChange: false,
  closedAt: null,
  closesAt: DEADLINE,
  heldAt: null,
  maxChoices: 2,
  mode: "multiple",
  results: "after_vote",
  suppressedAt: null,
  ...overrides,
});

const open = { closedAt: null, isPublic: true };

describe("deadline", () => {
  it("is open one millisecond before the deadline and closed at it", () => {
    expect(isPollClosed(poll(), before)).toBe(false);
    expect(isPollClosed(poll(), DEADLINE)).toBe(true);
    expect(pollClosedAt(poll(), DEADLINE)).toEqual(DEADLINE);
    expect(pollClosedAt(poll(), before)).toBeNull();
  });

  it("stays closed after a manual close, whatever the deadline", () => {
    const closedAt = new Date("2026-12-01T00:00:00.000Z");

    expect(isPollClosed(poll({ closedAt, closesAt: null }), before)).toBe(true);
    expect(pollClosedAt(poll({ closedAt }), before)).toEqual(closedAt);
  });

  it("needs a new poll's deadline in the future by the server's clock", () => {
    expect(
      checkPollTiming({ closesAt: DEADLINE.toISOString() }, before),
    ).toEqual([]);
    expect(
      checkPollTiming({ closesAt: DEADLINE.toISOString() }, DEADLINE),
    ).toEqual([{ field: "poll.closesAt", message: "closes_at_past" }]);
    expect(checkPollTiming({ closesAt: null }, DEADLINE)).toEqual([]);
  });
});

describe("ballotProblem", () => {
  const ids = [10, 11, 12];

  it.each([
    ["a foreign option", [10, 99], "ballot_unknown_option"],
    ["a repeated option", [10, 10], "ballot_duplicate"],
    ["too many options", [10, 11, 12], "ballot_size"],
    ["no option", [], "ballot_size"],
    ["a valid multi-selection", [12, 10], null],
  ])("finds %s", (_, optionIds, problem) => {
    expect(ballotProblem(poll(), optionIds, ids)).toBe(problem);
  });

  it("allows one choice in a single-choice poll, whatever the stored limit", () => {
    const single = poll({ maxChoices: 1, mode: "single" });

    expect(ballotProblem(single, [10], ids)).toBeNull();
    expect(ballotProblem(single, [10, 11], ids)).toBe("ballot_size");
  });

  it("compares ballots as sets", () => {
    expect(sameBallot([1, 2], [2, 1])).toBe(true);
    expect(sameBallot([1, 2], [1, 3])).toBe(false);
    expect(sameBallot([1], [1, 2])).toBe(false);
  });
});

describe("voteBlockOf", () => {
  const base = {
    canVote: true,
    hasBallot: false,
    now: before,
    poll: poll(),
    signedIn: true,
    topic: open,
  };

  it.each([
    // A suspended member reaches the API as a guest.
    ["a guest or suspended member", { signedIn: false }, "sign_in"],
    ["a role without the grant", { canVote: false }, "no_permission"],
    ["the deadline", { now: DEADLINE }, "closed"],
    [
      "a closed topic",
      { topic: { closedAt: before, isPublic: true } },
      "topic_closed",
    ],
    [
      "a hidden or unpublished topic",
      { topic: { closedAt: null, isPublic: false } },
      "not_published",
    ],
    [
      "a poll held for an expired deadline",
      { poll: poll({ heldAt: before }) },
      "not_published",
    ],
    [
      "a suppressed poll",
      { poll: poll({ suppressedAt: before }) },
      "not_published",
    ],
    ["a final ballot", { hasBallot: true }, "already_voted"],
    [
      "a ballot that may change",
      { hasBallot: true, poll: poll({ allowVoteChange: true }) },
      null,
    ],
    ["nothing", {}, null],
  ])("blocks for %s", (_, overrides, block) => {
    expect(voteBlockOf({ ...base, ...overrides })).toBe(block);
  });

  it("keeps a closed poll closed when its topic is reopened", () => {
    expect(
      voteBlockOf({ ...base, poll: poll({ closedAt: before }), topic: open }),
    ).toBe("closed");
  });
});

describe("resultsVisibility", () => {
  it.each([
    ["always", false, before, { hiddenUntil: null, visible: true }],
    ["after_vote", false, before, { hiddenUntil: "vote", visible: false }],
    ["after_vote", true, before, { hiddenUntil: null, visible: true }],
    ["after_close", true, before, { hiddenUntil: "close", visible: false }],
    ["after_close", false, DEADLINE, { hiddenUntil: null, visible: true }],
    ["after_vote", false, DEADLINE, { hiddenUntil: null, visible: true }],
  ])("%s with a ballot %s", (results, hasBallot, now, expected) => {
    expect(
      resultsVisibility({ hasBallot, now, poll: poll({ results }) }),
    ).toEqual(expected);
  });
});

describe("planOptionEdit", () => {
  it("keeps ids, adds new choices and removes the rest, in the new order", () => {
    expect(
      planOptionEdit(
        [{ id: 1 }, { id: 2 }, { id: 3 }],
        [{ id: 3, label: "C" }, { label: "D" }, { id: 1, label: "A" }],
      ),
    ).toEqual({
      error: null,
      insert: [{ label: "D", position: 1 }],
      remove: [2],
      update: [
        { id: 3, label: "C", position: 0 },
        { id: 1, label: "A", position: 2 },
      ],
    });
  });

  it("never adopts an option id of another poll", () => {
    expect(planOptionEdit([{ id: 1 }], [{ id: 7, label: "B" }])).toEqual({
      error: "unknown_option",
    });
  });
});

it("shows a moderator the poll as written, with its rules as identifiers", () => {
  expect(
    pollReviewText({
      allowVoteChange: false,
      closesAt: null,
      maxChoices: 2,
      mode: "multiple",
      options: [{ label: "A" }, { label: "B" }],
      question: "Pick two",
      results: "after_close",
    }),
  ).toBe(
    "Pick two\n• A\n• B\n\nmode=multiple maxChoices=2 results=after_close allowVoteChange=false closesAt=none",
  );
});

describe("multi-question ballots", () => {
  const rules = {
    mode: "single",
    maxChoices: 1,
    additionalQuestions: [
      { mode: "multiple", maxChoices: 2, offset: 2 },
      { mode: "single", maxChoices: 1, offset: 5 },
    ],
  };
  const problem = (selected: number[]) =>
    ballotProblem(rules, selected, [90, 40, 8, 2, 1, 21, 22]);

  it("applies every limit in display order, independent of option IDs", () => {
    expect(problem([21, 1, 2, 40])).toBeNull();
    expect(problem([90, 8, 22])).toBeNull();
    expect(problem([90, 8, 2])).toBe("ballot_size");
    expect(problem([90, 40, 8, 21])).toBe("ballot_size");
    expect(problem([90, 8, 2, 1, 21])).toBe("ballot_size");
    expect(problem([90, 21, 7])).toBe("ballot_unknown_option");
    expect(problem([90, 8, 8, 21])).toBe("ballot_duplicate");
  });
});

it("allows skipping an optional follow-up but enforces the first question and the opening instant", () => {
  const descriptor = {
    ...poll({
      closesAt: null,
      presentation: { opensAt: DEADLINE.toISOString() },
    }),
    additionalQuestions: [
      { offset: 2, maxChoices: 1, mode: "single", optional: true },
    ],
  };
  expect(ballotProblem(descriptor, [2], [1, 2, 3, 4])).toBeNull();
  expect(ballotProblem(descriptor, [3], [1, 2, 3, 4])).toBe("ballot_size");
  expect(ballotProblem(descriptor, [1, 3, 4], [1, 2, 3, 4])).toBe(
    "ballot_size",
  );
  const args = {
    canVote: true,
    hasBallot: false,
    signedIn: true,
    poll: descriptor,
    topic: open,
  };
  expect(voteBlockOf({ ...args, now: before })).toBe("scheduled");
  expect(voteBlockOf({ ...args, now: DEADLINE })).toBeNull();
});
