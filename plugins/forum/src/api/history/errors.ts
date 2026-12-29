/**
 * Why a pin, an answer, a poll or a ballot of another system was refused.
 *
 * - `invalid`: a value of the wrong type or out of its range.
 * - `not_allowed`: a key that can't be set, such as `global` on a pin.
 * - `transaction_required`: `tx` is the database, not a transaction.
 * - `plugin_missing`: the app's config doesn't have the Forum plugin.
 * - `member_unknown`: no such member; see `userIds`.
 * - `date_in_future`, `date_conflict`: a date after today, or one that can't be
 *   right next to another, such as a vote after the poll closed.
 * - `topic_unpublished`: the topic is a draft. A poll needs one that waits in
 *   the approval queue, so that a moderator sees it.
 * - `solutions_disabled`: the topic's forum has **Best answers** off.
 * - `answer_unknown`, `answer_elsewhere`: no such reply, or one of another topic.
 * - `answer_ineligible`: the reply, or one above it, isn't public.
 * - `ballot_repeated`: the same member twice in one call.
 * - `ballot_duplicate`, `ballot_size`, `ballot_unknown_option`: a choice named
 *   twice, more or fewer than the poll allows, or one of another poll.
 */
export type ForumHistoryErrorCode =
  | "answer_elsewhere"
  | "answer_ineligible"
  | "answer_unknown"
  | "ballot_duplicate"
  | "ballot_repeated"
  | "ballot_size"
  | "ballot_unknown_option"
  | "date_conflict"
  | "date_in_future"
  | "invalid"
  | "member_unknown"
  | "not_allowed"
  | "plugin_missing"
  | "solutions_disabled"
  | "topic_unpublished"
  | "transaction_required";

/**
 * A historical forum write was refused. Thrown before anything is written, so
 * the caller's transaction stays usable. The message never quotes a question, a
 * choice or a vote.
 */
export class ForumHistoryError extends Error {
  constructor(
    code: ForumHistoryErrorCode,
    message: string,
    {
      field = null,
      userIds = [],
    }: { field?: null | string; userIds?: readonly number[] } = {},
  ) {
    super(message);
    this.name = "ForumHistoryError";
    this.code = code;
    this.field = field;
    this.userIds = userIds;
  }

  readonly code: ForumHistoryErrorCode;
  /** The refused key, such as `closed.at` or `ballots.3.optionIds`. */
  readonly field: null | string;
  /** With `member_unknown`, every id that is no member. */
  readonly userIds: readonly number[];
}
