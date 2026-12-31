/** Evaluate after checking that the member may manage answers, under the root lock.
 * Validate the proposed child belongs to the root and is readable before writing.
 */
export const decideBestAnswer = <Id extends number | string>({
  current,
  expectedVersion,
  requested,
}: {
  current: { commentId: Id | null; version: number };
  expectedVersion: number;
  requested: Id | null;
}) => {
  if (current.commentId === requested) return { kind: "noop" } as const;
  if (current.version !== expectedVersion) return { kind: "conflict" } as const;
  return {
    action:
      requested === null
        ? "cleared"
        : current.commentId === null
          ? "selected"
          : "replaced",
    kind: "write",
    version: current.version + 1,
  } as const;
};

/** A content owner can manage an open question. Moderators may override. */
export const bestAnswerRole = ({
  allowOwnerWhenClosed,
  closed,
  isModerator,
  isOwner,
}: {
  allowOwnerWhenClosed: boolean;
  closed: boolean;
  isModerator: boolean;
  isOwner: boolean;
}) => {
  if (isOwner && (!closed || allowOwnerWhenClosed)) return "owner" as const;
  return isModerator ? ("moderator" as const) : ("none" as const);
};

/** Reject self-ratings and rating closed topics, even for moderators. */
export const canGiveFeedback = (args: {
  closed: boolean;
  authorId: null | number;
  userId: null | number;
  restricted: boolean;
}) =>
  args.userId !== null &&
  args.userId !== args.authorId &&
  !args.closed &&
  !args.restricted;

/** Each member owns one rating and one independent vote. Null withdraws a choice. */
export type ContentFeedback =
  | { kind: "rating"; value: number | null }
  | { kind: "vote"; value: -1 | 1 | null };

/** Check non-HTTP inputs before using the database adapter. */
export const validateFeedback = (input: ContentFeedback) => {
  if (input.value === null) return;
  if (
    input.kind === "vote"
      ? Math.abs(input.value) !== 1
      : !Number.isInteger(input.value) || input.value < 1 || input.value > 5
  ) {
    throw new RangeError(
      "Choose one to five stars or a positive or negative vote.",
    );
  }
};
