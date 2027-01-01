import { z } from "zod";

// The poll as the API reads it out: what a topic page's loader parses. Kept
// apart from the input rules (`contract.ts`) so the shared topic route does
// not carry the editor's validation. Browser-safe.

/** The limits a poll is checked against, on the client and the server. */
export const FORUM_POLL_LIMITS = {
  titleMax: 160,
  descriptionMax: 500,
  questionsMax: 5,
  questionMax: 200,
  optionMax: 100,
  optionsMin: 2,
  optionsMax: 10,
} as const;

/** Topic room signal for a fresh, permission-checked poll read. */
export const FORUM_POLL_LIVE_KEY = "forum.poll";

/** How many choices one ballot may hold. */
export const FORUM_POLL_MODES = ["single", "multiple"] as const;
export type ForumPollMode = (typeof FORUM_POLL_MODES)[number];

/**
 * When readers see the totals: `always`, once they voted (`after_vote`), or
 * once the poll is closed (`after_close`). A closed poll shows its totals to
 * everyone who may read the topic, whichever was chosen.
 */
export const FORUM_POLL_RESULTS = [
  "always",
  "after_vote",
  "after_close",
] as const;
export type ForumPollResults = (typeof FORUM_POLL_RESULTS)[number];

const zodQuestionDescriptor = z.object({
  optional: z.boolean().optional(),
  question: z.string(),
  options: z.array(
    z.object({
      id: z.number(),
      label: z.string(),
    }),
  ),
  mode: z.enum(FORUM_POLL_MODES),
  maxChoices: z.number(),
});

export type ForumPollQuestion = z.infer<typeof zodQuestionDescriptor>;

/** The poll's questions in order; the first one lives on the poll itself. */
export const pollQuestions = <Question, Poll extends Question>(
  poll: Poll & { additionalQuestions?: readonly Question[] },
): Question[] => [poll, ...(poll.additionalQuestions ?? [])];

/** Aggregate totals; never a voter. */
export const zodForumPollResults = z.object({
  /** Distinct members who voted. */
  voters: z.number(),
  /** Every chosen option over every ballot. */
  selections: z.number(),
  options: z.array(
    z.object({
      id: z.number(),
      votes: z.number(),
      points: z.number().optional(),
    }),
  ),
});

export type ForumPollResultsData = z.infer<typeof zodForumPollResults>;

/**
 * A poll's public descriptor: the same for every reader. No count while the
 * poll is open.
 */
export const zodForumPollDescriptor = zodQuestionDescriptor.extend({
  title: z.string().optional(),
  description: z.string().optional(),
  opensAt: z.string().optional(),
  shuffle: z.boolean().optional(),
  publicVotes: z.boolean().optional(),
  ranked: z.boolean().optional(),
  id: z.number(),
  topicId: z.number(),
  additionalQuestions: z.array(zodQuestionDescriptor).optional(),
  allowVoteChange: z.boolean(),
  results: z.enum(FORUM_POLL_RESULTS),
  closesAt: z.string().nullable(),
  closedAt: z.string().nullable(),
  /**
   * The totals of a closed poll, which everyone who may read the topic sees.
   * Only in the shared descriptor, for the topic page's cached HTML.
   */
  finalResults: zodForumPollResults.optional(),
  /** Whether at least one ballot exists: the poll's rules are frozen. */
  locked: z.boolean(),
  version: z.number(),
});

export type ForumPollDescriptor = z.infer<typeof zodForumPollDescriptor>;

/**
 * Why a viewer may not vote right now, as an i18n key under
 * `@vitnode/forum.polls.state`; `null` when they may.
 */
export const FORUM_POLL_VOTE_BLOCKS = [
  "sign_in",
  "scheduled",
  "ineligible",
  "no_permission",
  "closed",
  "topic_closed",
  "not_published",
  "already_voted",
] as const;
export type ForumPollVoteBlock = (typeof FORUM_POLL_VOTE_BLOCKS)[number];

/** What the signed-in viewer sees of a poll: private, never cached. */
export const zodForumPollViewer = z.object({
  /** The viewer's ballot, or `null` before they voted. */
  ballot: z
    .object({ optionIds: z.array(z.number()), revision: z.number() })
    .nullable(),
  canVote: z.boolean(),
  voteBlock: z.enum(FORUM_POLL_VOTE_BLOCKS).nullable(),
  /** Whether the viewer may edit the poll's settings (no ballot yet). */
  canEdit: z.boolean(),
  /** Whether the viewer may close the poll: its author or a poll moderator. */
  canClose: z.boolean(),
  /** Whether the viewer moderates polls in this forum (suppress). */
  canModerate: z.boolean(),
  /** Totals, or `null` while the poll's rules hide them from this viewer. */
  results: zodForumPollResults.nullable(),
  publicChoices: z
    .array(z.object({ optionId: z.number(), name: z.string() }))
    .optional(),
  /** When totals become visible, if hidden: after voting or after close. */
  resultsHiddenUntil: z.enum(["vote", "close"]).nullable(),
  /**
   * For the author and moderators: the deadline passed before the topic was
   * published, so the poll is hidden until it is corrected or removed.
   */
  held: z.boolean(),
  /** For poll moderators: hidden from readers by a moderator. */
  suppressed: z.boolean(),
  /**
   * For the author and moderators: an edit waiting for a moderator, apart
   * from the live poll; `null` without one.
   */
  proposal: z
    .object({
      proposedAt: z.string(),
      title: z.string().optional(),
      description: z.string().optional(),
      opensAt: z.string().optional(),
      shuffle: z.boolean().optional(),
      publicVotes: z.boolean().optional(),
      ranked: z.boolean().optional(),
      additionalQuestions: z
        .array(zodQuestionDescriptor.extend({ options: z.array(z.string()) }))
        .optional(),
      question: z.string(),
      options: z.array(z.string()),
      mode: z.enum(FORUM_POLL_MODES),
      maxChoices: z.number(),
      allowVoteChange: z.boolean(),
      results: z.enum(FORUM_POLL_RESULTS),
      closesAt: z.string().nullable(),
    })
    .nullable(),
  /** Whether the viewer may apply or discard a waiting edit. */
  canReviewProposal: z.boolean(),
});

export type ForumPollViewer = z.infer<typeof zodForumPollViewer>;

/**
 * What anyone sees of a closed poll, from its shared descriptor: the totals
 * and nothing of a member. `null` for an open poll, whose totals and ballot
 * depend on the viewer.
 */
export const closedPollViewer = (
  poll: ForumPollDescriptor,
): ForumPollViewer | null =>
  poll.closedAt && poll.finalResults
    ? {
        ballot: null,
        canClose: false,
        canEdit: false,
        canModerate: false,
        canReviewProposal: false,
        canVote: false,
        held: false,
        proposal: null,
        results: poll.finalResults,
        resultsHiddenUntil: null,
        suppressed: false,
        voteBlock: "closed",
      }
    : null;

/** The poll as a topic page reads it. */
export const zodForumPollState = z.object({
  poll: zodForumPollDescriptor.nullable(),
  viewer: zodForumPollViewer.nullable(),
});

export type ForumPollState = z.infer<typeof zodForumPollState>;
