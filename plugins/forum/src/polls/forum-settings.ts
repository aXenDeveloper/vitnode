import { FORUM_POLL_LIMITS, pollQuestions } from "./read-contract";

/**
 * What a forum allows with polls, from its **Polls** and **Show results
 * before voting** settings (AdminCP → Forum → Forums → edit forum). Pure and
 * browser-safe: the API enforces it, the composer follows it.
 */
export interface ForumPollSettings {
  /** Members may add a poll to a new topic here. On unless turned off. */
  polls: boolean;
  questionsMax?: number;
  optionsMax?: number;
  minimumDays?: number;
  minimumPosts?: number;
  /** A poll here may show results to readers who have not voted. Off unless turned on. */
  resultsBeforeVote: boolean;
}

/** A stored whole number in this range; anything else counts as unset. */
const wholeNumber = (value: unknown, min: number, max = Infinity) =>
  typeof value === "number" &&
  Number.isInteger(value) &&
  value >= min &&
  value <= max
    ? value
    : undefined;

/** A forum's poll settings from its stored metadata; a forum saved before them gets the defaults. */
export const forumPollSettingsOf = (metadata: unknown): ForumPollSettings => {
  const values =
    metadata && typeof metadata === "object"
      ? (metadata as Record<string, unknown>)
      : {};

  return {
    polls: values.polls !== false,
    minimumDays: wholeNumber(values.pollMinimumDays, 1),
    minimumPosts: wholeNumber(values.pollMinimumPosts, 1),
    questionsMax: wholeNumber(
      values.pollQuestionsMax,
      1,
      FORUM_POLL_LIMITS.questionsMax,
    ),
    optionsMax: wholeNumber(
      values.pollOptionsMax,
      FORUM_POLL_LIMITS.optionsMin,
      FORUM_POLL_LIMITS.optionsMax,
    ),
    resultsBeforeVote:
      values.polls !== false && values.pollResultsBeforeVote === true,
  };
};

/**
 * The results rule a poll follows in its forum: `always` reads as
 * `after_vote` where the forum does not show results before voting.
 */
export const effectivePollResults = <T extends string>(
  results: T,
  settings: ForumPollSettings,
): "after_vote" | T =>
  results === "always" && !settings.resultsBeforeVote ? "after_vote" : results;

export const exceedsPollLimits = (
  poll: {
    options: readonly unknown[];
    additionalQuestions?: { options: readonly unknown[] }[];
  },
  settings: ForumPollSettings,
): boolean => {
  const questions = pollQuestions(poll);
  const questionsMax = settings.questionsMax ?? FORUM_POLL_LIMITS.questionsMax;
  const optionsMax = settings.optionsMax ?? FORUM_POLL_LIMITS.optionsMax;

  return (
    questions.length > questionsMax ||
    questions.some(({ options }) => options.length > optionsMax)
  );
};
