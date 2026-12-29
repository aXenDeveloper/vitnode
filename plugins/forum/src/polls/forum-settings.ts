/**
 * What a forum allows with polls, from its **Polls** and **Show results
 * before voting** settings (AdminCP → Forum → Forums → edit forum). Pure and
 * browser-safe: the API enforces it, the composer follows it.
 */
export interface ForumPollSettings {
  /** Members may add a poll to a new topic here. On unless turned off. */
  polls: boolean;
  /** A poll here may show results to readers who have not voted. Off unless turned on. */
  resultsBeforeVote: boolean;
}

/** A forum's poll settings from its stored metadata; a forum saved before them gets the defaults. */
export const forumPollSettingsOf = (metadata: unknown): ForumPollSettings => {
  const values =
    metadata && typeof metadata === "object"
      ? (metadata as Record<string, unknown>)
      : {};

  return {
    polls: values.polls !== false,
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
