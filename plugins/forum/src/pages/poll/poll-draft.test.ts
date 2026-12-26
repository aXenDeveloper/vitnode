import { describe, expect, it } from "vitest";

import type { PollDraft } from "./poll-draft";

import {
  emptyPollDraft,
  pollErrorKeyOf,
  pollInputOf,
  validatePollDraft,
} from "./poll-draft";

const NOW = new Date("2026-12-19T12:00:00.000Z");

const draft = (overrides: Partial<PollDraft> = {}): PollDraft => ({
  ...emptyPollDraft(),
  options: [
    { key: "a", label: "Coffee" },
    { key: "b", label: "Tea" },
  ],
  question: "Coffee or tea?",
  ...overrides,
});

describe("validatePollDraft", () => {
  it("accepts a complete draft", () => {
    expect(validatePollDraft(draft(), NOW)).toEqual({});
  });

  it("keys each problem by the field that shows it", () => {
    expect(
      validatePollDraft(
        draft({
          options: [
            { key: "a", label: "Tea" },
            { key: "b", label: "" },
            { key: "c", label: "tea" },
          ],
          question: "",
        }),
        NOW,
      ),
    ).toEqual({
      "options.1": "option_empty",
      "options.2": "duplicate_option",
      question: "question_empty",
    });
  });

  it("needs a deadline after now", () => {
    expect(
      validatePollDraft(
        draft({ closesAt: "2026-12-19T11:00", hasDeadline: true }),
        NOW,
      ),
    ).toMatchObject({ closesAt: "closes_at_past" });
  });
});

describe("pollInputOf", () => {
  it("sends one choice for a single-choice poll and no deadline when off", () => {
    expect(
      pollInputOf(draft({ closesAt: "2026-12-24T18:00", maxChoices: 2 })),
    ).toMatchObject({ closesAt: null, maxChoices: 1, mode: "single" });
  });

  it("turns the local date and time into an absolute instant", () => {
    const input = pollInputOf(
      draft({ closesAt: "2026-12-24T18:00", hasDeadline: true }),
    );

    expect(input.closesAt).toBe(new Date("2026-12-24T18:00").toISOString());
  });
});

it.each([
  ["poll.options.3.label", "options.3"],
  ["poll.closesAt", "closesAt"],
  ["poll.question", "question"],
  [null, "poll"],
])("maps the server field %j to %j", (field, key) => {
  expect(pollErrorKeyOf(field)).toBe(key);
});

it("maps nested errors to the question that owns the choice", () => {
  const extra = {
    ...draft(),
    key: "more",
    question: " ",
    options: [
      { key: "x", label: "" },
      { key: "y", label: "Y" },
    ],
  };
  expect(
    validatePollDraft(draft({ additionalQuestions: [extra] }), NOW),
  ).toEqual({
    "additionalQuestions.0.question": "question_empty",
    "additionalQuestions.0.options.0": "option_empty",
  });
  expect(pollErrorKeyOf("poll.additionalQuestions.0.options.0.label")).toBe(
    "additionalQuestions.0.options.0",
  );
});
