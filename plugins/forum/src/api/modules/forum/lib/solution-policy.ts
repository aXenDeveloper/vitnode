import {
  FORUM_SOLUTIONS_ALLOW_SELF_ANSWER,
  FORUM_SOLUTIONS_AUTHOR_WHEN_CLOSED,
} from "@/content/solution-settings";

/** The `code` of a `409` from a solution change; the body carries the current state. */
export const FORUM_SOLUTION_CONFLICT_CODE = "FORUM_SOLUTION_CONFLICT";

/** The `code` of a `403` when the topic's forum has solutions turned off. */
export const FORUM_SOLUTIONS_DISABLED_CODE = "FORUM_SOLUTIONS_DISABLED";

/** The `code` of a `422` when the chosen reply cannot be the answer. */
export const FORUM_SOLUTION_INELIGIBLE_CODE = "FORUM_SOLUTION_INELIGIBLE";

/** The `code` of a `403` when only a moderator may change a closed topic's answer. */
export const FORUM_SOLUTION_CLOSED_CODE = "FORUM_SOLUTION_CLOSED";

/** The `code` of a `403` for anyone who is neither the starter nor a moderator of the forum. */
export const FORUM_SOLUTION_FORBIDDEN_CODE = "FORUM_SOLUTION_FORBIDDEN";

export type SolutionRole = "moderator" | "none" | "owner";

/**
 * Who may change a topic's answer: its starter while the topic is open (see
 * `FORUM_SOLUTIONS_AUTHOR_WHEN_CLOSED`), or a moderator holding
 * `can_manage_solutions` for its forum, closed or not. A starter who is also
 * such a moderator acts as the starter while the topic is open, so their own
 * choices are not logged as overrides.
 */
export const solutionRole = ({
  closed,
  isModerator,
  isOwner,
}: {
  closed: boolean;
  isModerator: boolean;
  isOwner: boolean;
}): SolutionRole => {
  if (isOwner && (!closed || FORUM_SOLUTIONS_AUTHOR_WHEN_CLOSED)) {
    return "owner";
  }

  return isModerator ? "moderator" : "none";
};

/** The audit action of a moderator's change, by what it did. */
export type SolutionChangeAction = "cleared" | "replaced" | "selected";

export type SolutionDecision =
  | { action: SolutionChangeAction; kind: "write"; version: number }
  | { code: string; kind: "forbidden" }
  | { kind: "conflict" }
  | { kind: "noop" };

/**
 * What a request to set (`requested`) or clear (`null`) a topic's solution
 * does, from what the transaction read under the topic's lock, checked in
 * this order:
 *
 * 1. a forum without solutions, or an actor without a role: `forbidden`;
 * 2. the topic already in the requested state - a retry, a double click, a
 *    stale button asking for what is already true: `noop`, whatever version
 *    was sent;
 * 3. a version other than the stored one: `conflict`, so the client
 *    refreshes instead of overwriting a choice it never saw;
 * 4. otherwise `write`, with the next version.
 *
 * Whether the requested reply may be the answer is checked after a `write`
 * decision, against the database.
 */
export const decideSolutionChange = ({
  current,
  expectedVersion,
  forumEnabled,
  requested,
  role,
  starterIsActor,
  closed,
}: {
  closed: boolean;
  /** The stored answer and version; `{ commentId: null, version: 0 }` before any. */
  current: { commentId: null | number; version: number };
  expectedVersion: number;
  forumEnabled: boolean;
  requested: null | number;
  role: SolutionRole;
  /** The actor started the topic: a refusal while closed says so. */
  starterIsActor: boolean;
}): SolutionDecision => {
  if (!forumEnabled) {
    return { code: FORUM_SOLUTIONS_DISABLED_CODE, kind: "forbidden" };
  }
  if (role === "none") {
    return {
      code:
        closed && starterIsActor
          ? FORUM_SOLUTION_CLOSED_CODE
          : FORUM_SOLUTION_FORBIDDEN_CODE,
      kind: "forbidden",
    };
  }
  if (current.commentId === requested) return { kind: "noop" };
  if (current.version !== expectedVersion) return { kind: "conflict" };

  return {
    action:
      requested === null
        ? "cleared"
        : current.commentId === null
          ? "selected"
          : "replaced",
    kind: "write",
    version: current.version + 1,
  };
};

/**
 * Whether a reply's author may have it chosen as the answer: always, unless
 * `FORUM_SOLUTIONS_ALLOW_SELF_ANSWER` is off and the reply is the starter's
 * own. A reply of an erased account has no author and is always allowed.
 */
export const isAllowedAnswerAuthor = ({
  answerAuthorId,
  starterId,
}: {
  answerAuthorId: null | number;
  starterId: null | number;
}): boolean =>
  FORUM_SOLUTIONS_ALLOW_SELF_ANSWER ||
  answerAuthorId === null ||
  answerAuthorId !== starterId;
