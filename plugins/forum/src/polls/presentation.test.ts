import { expect, it } from "vitest";

import type { ForumPollDescriptor } from "./read-contract";

import { exceedsPollLimits, forumPollSettingsOf } from "./forum-settings";
import { ballotOrder, pollCsv } from "./presentation";

const poll: ForumPollDescriptor = {
  allowVoteChange: false,
  closesAt: null,
  closedAt: null,
  id: 1,
  topicId: 7,
  locked: false,
  maxChoices: 1,
  mode: "single",
  question: "Which day?",
  options: [
    { id: 11, label: "=1+2" },
    { id: 12, label: 'Sunday, "maybe"' },
  ],
  results: "after_vote",
  version: 1,
  shuffle: true,
};

it("shuffles choices consistently without mutating the original", () => {
  const fixed = ballotOrder(poll, 77);
  expect(fixed).toEqual(ballotOrder(poll, 77));
  expect(fixed.options.map(x => x.id).sort((a, b) => a - b)).toEqual([11, 12]);
  expect(poll.options[0].id).toBe(11);
});

it("checks forum caps and quotes spreadsheet cells", () => {
  const settings = forumPollSettingsOf({
    pollQuestionsMax: 1,
    pollOptionsMax: 2,
  });
  expect(
    exceedsPollLimits({ ...poll, additionalQuestions: [poll] }, settings),
  ).toBe(true);
  expect(exceedsPollLimits(poll, settings)).toBe(false);
  const csv = pollCsv(poll, {
    voters: 2,
    selections: 2,
    options: [{ id: 11, votes: 2 }],
  });
  expect(csv).toContain(`"'=1+2",2,2`);
  expect(csv).toContain('"Sunday, ""maybe""",0,2');
});
