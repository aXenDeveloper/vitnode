import { describe, expect, it } from "vitest";

import {
  FORUM_POLL_ERRORS,
  normalizePollLabel,
  pollLeaders,
  pollOptionShare,
  zodForumPollInput,
} from "./contract";

const poll = (overrides: Record<string, unknown> = {}) => ({
  allowVoteChange: false,
  closesAt: null,
  maxChoices: 1,
  mode: "single",
  options: [{ label: "Coffee" }, { label: "Tea" }],
  question: "Coffee or tea?",
  results: "after_vote",
  ...overrides,
});

const messagesOf = (input: unknown) => {
  const parsed = zodForumPollInput.safeParse(input);

  return parsed.success ? [] : parsed.error.issues.map(issue => issue.message);
};

describe("zodForumPollInput", () => {
  it("accepts a single-choice and a multiple-choice poll", () => {
    expect(messagesOf(poll())).toEqual([]);
    expect(
      messagesOf(
        poll({
          maxChoices: 3,
          mode: "multiple",
          options: [{ label: "A" }, { label: "B" }, { label: "C" }],
        }),
      ),
    ).toEqual([]);
  });

  it.each([
    ["Yes", " yes "],
    ["Café", "CAFÉ"],
    ["two  words", "two words"],
  ])("refuses %j and %j as the same choice", (a, b) => {
    expect(messagesOf(poll({ options: [{ label: a }, { label: b }] }))).toEqual(
      [FORUM_POLL_ERRORS.duplicateOption],
    );
  });

  it.each([
    ["an empty question", { question: "  " }, FORUM_POLL_ERRORS.questionEmpty],
    [
      "a long question",
      { question: "q".repeat(201) },
      FORUM_POLL_ERRORS.questionTooLong,
    ],
    [
      "an empty choice",
      { options: [{ label: "A" }, { label: " " }] },
      FORUM_POLL_ERRORS.optionEmpty,
    ],
    [
      "a long choice",
      { options: [{ label: "A" }, { label: "b".repeat(101) }] },
      FORUM_POLL_ERRORS.optionTooLong,
    ],
    ["one choice", { options: [{ label: "A" }] }, FORUM_POLL_ERRORS.optionsMin],
    [
      "eleven choices",
      {
        options: Array.from({ length: 11 }, (_, index) => ({
          label: `Choice ${String(index)}`,
        })),
      },
      FORUM_POLL_ERRORS.optionsMax,
    ],
    [
      "a single choice with a limit",
      { maxChoices: 2 },
      FORUM_POLL_ERRORS.maxChoices,
    ],
    [
      "multiple choice limited to one",
      { maxChoices: 1, mode: "multiple" },
      FORUM_POLL_ERRORS.maxChoices,
    ],
    [
      "a limit above the number of choices",
      { maxChoices: 3, mode: "multiple" },
      FORUM_POLL_ERRORS.maxChoices,
    ],
  ])("refuses %s", (_, overrides, message) => {
    expect(messagesOf(poll(overrides))).toContain(message);
  });

  it("refuses the same option id twice", () => {
    expect(
      messagesOf(
        poll({
          options: [
            { id: 4, label: "A" },
            { id: 4, label: "B" },
          ],
        }),
      ),
    ).toEqual([FORUM_POLL_ERRORS.duplicateOption]);
  });

  it("normalizes labels for comparison only", () => {
    expect(normalizePollLabel("  Board\u00a0 Games ")).toBe("board games");
  });
});

describe("poll totals", () => {
  // Four voters: A+B, A, B and A+C.
  const options = [
    { id: 1, votes: 3 },
    { id: 2, votes: 2 },
    { id: 3, votes: 1 },
  ];

  it("shares each choice over distinct voters, so a multiple-choice poll can pass 100%", () => {
    const shares = options.map(option => pollOptionShare(option.votes, 4));

    expect(shares).toEqual([0.75, 0.5, 0.25]);
    expect(shares.reduce((sum, share) => sum + share, 0)).toBe(1.5);
  });

  it("is zero without voters", () => {
    expect(pollOptionShare(0, 0)).toBe(0);
  });

  it.each([
    ["one leader", options, [1]],
    [
      "a tie",
      [
        { id: 1, votes: 2 },
        { id: 2, votes: 2 },
        { id: 3, votes: 1 },
      ],
      [1, 2],
    ],
    [
      "no votes",
      [
        { id: 1, votes: 0 },
        { id: 2, votes: 0 },
      ],
      [],
    ],
  ])("finds the leaders with %s", (_, rows, leaders) => {
    expect(pollLeaders(rows)).toEqual(leaders);
  });
});

describe("questions on a shared ballot", () => {
  const extra = {
    question: "When?",
    options: [{ label: "AM" }, { label: "PM" }],
    mode: "multiple",
    maxChoices: 2,
  };

  it("checks limits, labels and answer rules for each question", () => {
    expect(messagesOf(poll({ additionalQuestions: [extra] }))).toEqual([]);
    expect(
      messagesOf(
        poll({ additionalQuestions: Array.from({ length: 5 }, () => extra) }),
      ),
    ).not.toEqual([]);
    expect(
      messagesOf(poll({ additionalQuestions: [{ ...extra, maxChoices: 3 }] })),
    ).toContain(FORUM_POLL_ERRORS.maxChoices);
    expect(
      messagesOf(
        poll({
          additionalQuestions: [
            { ...extra, options: [{ label: "a" }, { label: " A " }] },
          ],
        }),
      ),
    ).toContain(FORUM_POLL_ERRORS.duplicateOption);
  });

  it("rejects an option reused across questions during an edit", () => {
    const options = [{ id: 8, label: "Yes" }, { label: "No" }];
    expect(
      messagesOf(
        poll({ options, additionalQuestions: [{ ...extra, options }] }),
      ),
    ).toEqual([FORUM_POLL_ERRORS.duplicateOption]);
  });
});

it("limits images to local static assets and rejects mixed ranked ballots", () => {
  const withImage = (image: string) =>
    poll({ options: [{ label: "A", image }, { label: "B" }] });
  expect(messagesOf(withImage("/poll-images/a.webp"))).toEqual([]);
  expect(messagesOf(withImage("https://example.org/a.png"))).toContain(
    "invalid_image",
  );
  expect(messagesOf(withImage("/poll-images/../profile.png"))).toContain(
    "invalid_image",
  );
  const ranked = { ranked: true, mode: "multiple", maxChoices: 2 };
  expect(messagesOf(poll(ranked))).toEqual([]);
  expect(messagesOf(poll({ ...ranked, publicVotes: true }))).toContain(
    "invalid_ranking",
  );
  expect(
    messagesOf(poll({ ...ranked, additionalQuestions: [poll()] })),
  ).toContain("invalid_ranking");
});
