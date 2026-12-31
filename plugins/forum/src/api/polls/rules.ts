import type { ForumPollInput, ForumPollVoteBlock } from "@/polls/contract";

import { FORUM_POLL_ERRORS } from "@/polls/contract";

/** A poll row, as much of it as the rules read. */
export interface PollRuleRow {
  presentation?: null | { opensAt?: string };
  allowVoteChange: boolean;
  closedAt: Date | null;
  closesAt: Date | null;
  heldAt: Date | null;
  maxChoices: number;
  mode: string;
  results: string;
  suppressedAt: Date | null;
}

/** A topic row, as much of it as the rules read. */
export interface PollTopicRow {
  closedAt: Date | null;
  /** Published, not hidden, not trashed - what readers see. */
  isPublic: boolean;
}

/** One poll issue, as the `400` lists it: the field path and an i18n key. */
export interface PollIssue {
  field: string;
  message: string;
}

/**
 * Whether the poll takes no more ballots at `now`: closed by hand, or past
 * its deadline. A deadline is closed *at* its instant, open one millisecond
 * before.
 */
export const isPollClosed = (
  poll: Pick<PollRuleRow, "closedAt" | "closesAt">,
  now: Date,
): boolean =>
  poll.closedAt !== null ||
  (poll.closesAt !== null && poll.closesAt.getTime() <= now.getTime());

/** When the poll stopped taking ballots, or `null` while it is open. */
export const pollClosedAt = (
  poll: Pick<PollRuleRow, "closedAt" | "closesAt">,
  now: Date,
): Date | null => {
  if (poll.closedAt) return poll.closedAt;
  if (poll.closesAt && poll.closesAt.getTime() <= now.getTime()) {
    return poll.closesAt;
  }

  return null;
};

/**
 * What the schema cannot know: a deadline must be in the future by the
 * server's clock when the poll is written. Returns the issues; none is valid.
 */
export const checkPollTiming = (
  poll: Pick<ForumPollInput, "closesAt">,
  now: Date,
): PollIssue[] => {
  if (poll.closesAt === null) return [];
  const closesAt = new Date(poll.closesAt);

  return closesAt.getTime() > now.getTime()
    ? []
    : [{ field: "poll.closesAt", message: FORUM_POLL_ERRORS.closesAtPast }];
};

/**
 * Why a ballot is invalid for a poll, as an i18n key under
 * `@vitnode/forum.polls.errors`, or `null` for a valid one: every id an
 * option of this poll, no repeats, and as many as the poll allows.
 */
export const ballotProblem = (
  poll: Pick<PollRuleRow, "maxChoices" | "mode"> & {
    additionalQuestions?:
      | null
      | {
          mode: string;
          maxChoices: number;
          offset: number;
          optional?: boolean;
        }[];
  },
  optionIds: readonly number[],
  pollOptionIds: readonly number[],
): "ballot_duplicate" | "ballot_size" | "ballot_unknown_option" | null => {
  if (new Set(optionIds).size !== optionIds.length) return "ballot_duplicate";
  const known = new Set(pollOptionIds);
  if (optionIds.some(id => !known.has(id))) return "ballot_unknown_option";
  const groups = [
    {
      mode: poll.mode,
      maxChoices: poll.maxChoices,
      offset: 0,
      optional: false,
    },
    ...(poll.additionalQuestions ?? []),
  ];
  const selected = new Set(optionIds);
  for (const [index, group] of groups.entries()) {
    const choices = pollOptionIds.slice(
      group.offset,
      groups[index + 1]?.offset,
    );
    const count = choices.filter(id => selected.has(id)).length;
    if (
      (!count && !group.optional) ||
      count > (group.mode === "single" ? 1 : group.maxChoices)
    )
      return "ballot_size";
  }

  return null;
};

/** Whether two ballots choose the same options, in any order. */
export const sameBallot = (
  a: readonly number[],
  b: readonly number[],
): boolean => {
  if (a.length !== b.length) return false;
  const set = new Set(a);

  return b.every(id => set.has(id));
};

/**
 * Why this viewer may not cast (or replace) a ballot now, or `null` when they
 * may. Checked in this order, so the first reason that applies is the one the
 * viewer can act on: sign in first, then permission, then the poll's state.
 */
export const voteBlockOf = ({
  canVote,
  hasBallot,
  now,
  poll,
  signedIn,
  topic,
}: {
  canVote: boolean;
  hasBallot: boolean;
  now: Date;
  poll: PollRuleRow;
  signedIn: boolean;
  topic: PollTopicRow;
}): ForumPollVoteBlock | null => {
  if (!signedIn) return "sign_in";
  if (!topic.isPublic || poll.heldAt !== null || poll.suppressedAt !== null) {
    return "not_published";
  }
  if (isPollClosed(poll, now)) return "closed";
  if (topic.closedAt !== null) return "topic_closed";
  if (
    poll.presentation?.opensAt &&
    Date.parse(poll.presentation.opensAt) > now.getTime()
  ) {
    return "scheduled";
  }
  if (!canVote) return "no_permission";
  if (hasBallot && !poll.allowVoteChange) return "already_voted";

  return null;
};

/**
 * Whether this viewer sees the totals now: always once the poll is closed;
 * otherwise as its `results` rule says. Moderators follow the same rule -
 * moderating a poll is not a reason to see it early.
 */
export const resultsVisibility = ({
  hasBallot,
  now,
  poll,
}: {
  hasBallot: boolean;
  now: Date;
  poll: Pick<PollRuleRow, "closedAt" | "closesAt" | "results">;
}): { hiddenUntil: "close" | "vote" | null; visible: boolean } => {
  if (isPollClosed(poll, now) || poll.results === "always") {
    return { hiddenUntil: null, visible: true };
  }
  if (poll.results === "after_vote") {
    return hasBallot
      ? { hiddenUntil: null, visible: true }
      : { hiddenUntil: "vote", visible: false };
  }

  return { hiddenUntil: "close", visible: false };
};

/**
 * The option rows an edit leaves: kept ids keep their row, new labels get a
 * new one, and ids the edit no longer lists are removed. An id that is not an
 * option of this poll is an error, never adopted from another poll.
 */
export const planOptionEdit = (
  current: readonly { id: number }[],
  next: readonly { id?: number; label: string }[],
):
  | { error: "unknown_option" }
  | {
      error: null;
      insert: { label: string; position: number }[];
      remove: number[];
      update: { id: number; label: string; position: number }[];
    } => {
  const known = new Set(current.map(option => option.id));
  if (next.some(option => option.id !== undefined && !known.has(option.id))) {
    return { error: "unknown_option" };
  }
  const kept = new Set(next.flatMap(option => option.id ?? []));

  return {
    error: null,
    insert: next.flatMap((option, position) =>
      option.id === undefined ? [{ label: option.label, position }] : [],
    ),
    remove: current.filter(option => !kept.has(option.id)).map(o => o.id),
    update: next.flatMap((option, position) =>
      option.id === undefined
        ? []
        : [{ id: option.id, label: option.label, position }],
    ),
  };
};

/**
 * The poll as a moderator reviewing its topic reads it in the ModCP
 * approval queue: the member's question and choices as written, then the
 * rules as identifiers (the same values the API takes), never translated
 * prose.
 */
export const pollReviewText = (
  poll: Pick<
    ForumPollInput,
    | "additionalQuestions"
    | "title"
    | "description"
    | "opensAt"
    | "shuffle"
    | "publicVotes"
    | "ranked"
    | "allowVoteChange"
    | "closesAt"
    | "maxChoices"
    | "mode"
    | "results"
  > & {
    options: readonly { label: string; image?: string }[];
    question: string;
  },
): string =>
  [
    ...(poll.title ? [poll.title] : []),
    ...(poll.description ? [poll.description] : []),
    ...(poll.opensAt ? [`opensAt=${poll.opensAt}`] : []),
    ...(poll.shuffle ? ["shuffle=true"] : []),
    ...(poll.ranked ? ["ranked=true"] : []),
    ...(poll.publicVotes ? ["publicVotes=true"] : []),
    poll.question,
    ...poll.options.map(
      option => `• ${option.label}${option.image ? ` (${option.image})` : ""}`,
    ),
    ...(poll.additionalQuestions ?? []).flatMap(extra => [
      "",
      extra.optional ? `[optional] ${extra.question}` : extra.question,
      ...extra.options.map(
        option =>
          `• ${option.label}${option.image ? ` (${option.image})` : ""}`,
      ),
      `mode=${extra.mode} maxChoices=${extra.maxChoices}`,
    ]),
    "",
    `mode=${poll.mode} maxChoices=${poll.maxChoices} results=${poll.results} allowVoteChange=${poll.allowVoteChange} closesAt=${poll.closesAt ?? "none"}`,
  ].join("\n");
