import type {
  ContentDatabase,
  ContentHistoricalMaintenance,
} from "@vitnode/api/content/server";
import type { Context } from "hono";

import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";

import type { PollRow } from "@/api/polls/service";

import { ballotProblem, sameBallot } from "@/api/polls/rules";
import { loadPollOptions } from "@/api/polls/service";
import {
  forum_poll_ballots,
  forum_poll_selections,
  forum_polls,
} from "@/database/polls";

import { ForumHistoryError } from "./errors";
import {
  assertHistoryContext,
  assertNotBefore,
  assertNotInFuture,
  lockMembers,
  parseHistory,
  topicMaintenance,
  writeHistory,
  zodId,
  zodMoment,
} from "./shared";

/** The most votes one call of {@link insertHistoricalBallots} takes. */
export const HISTORICAL_BALLOTS_MAX = 500;

/** One member's vote. A vote of somebody without an account can't be stored. */
export interface HistoricalBallot {
  /** Every choice they made, as ids of `insertHistoricalPoll`. */
  optionIds: readonly number[];
  userId: number;
  /** When they voted, or last changed their vote. */
  votedAt: Date;
}

export interface HistoricalBallots {
  /** 1 to {@link HISTORICAL_BALLOTS_MAX} votes, each by another member. */
  ballots: readonly HistoricalBallot[];
  pollId: number;
  /** The `version` that `insertHistoricalPoll` answered. */
  pollVersion: number;
}

/**
 * - `applied`: at least one vote was added. Dispatch `maintenance` in the same
 *   transaction.
 * - `unchanged`: there was nothing to add.
 * - `conflict`: nothing was written. `poll_changed` means that the poll isn't
 *   the one of `pollVersion`, so a choice may mean something else now,
 *   `poll_held` that it is hidden until its author corrects the deadline, and
 *   `poll_gone` that it was removed.
 *
 * `keptUserIds` are the members who have another vote in this poll. It stays.
 */
export type HistoricalBallotsResult =
  | {
      addedUserIds: number[];
      keptUserIds: number[];
      maintenance: ContentHistoricalMaintenance;
      status: "applied";
    }
  | {
      keptUserIds: number[];
      status: "unchanged";
    }
  | {
      reason: "poll_changed" | "poll_gone" | "poll_held";
      status: "conflict";
    };

const inputSchema = z.strictObject({
  ballots: z
    .array(
      z.strictObject({
        optionIds: z.array(zodId),
        userId: zodId,
        votedAt: zodMoment,
      }),
    )
    .min(1)
    .max(HISTORICAL_BALLOTS_MAX),
  pollId: zodId,
  pollVersion: z.number().int().positive(),
});

const BALLOT_PROBLEMS = {
  ballot_duplicate: "A choice is named twice.",
  ballot_size: "The poll doesn't allow this number of choices.",
  ballot_unknown_option: "A choice isn't one of this poll.",
} as const;

/** Whether the poll still took votes at `votedAt`. */
const wasOpen = (
  { closedAt, closesAt }: Pick<PollRow, "closedAt" | "closesAt">,
  votedAt: Date,
): boolean =>
  // Closed at the instant of its deadline. A person closed it after the votes
  // of the same second, which is all that many systems store.
  (closesAt === null || votedAt < closesAt) &&
  (closedAt === null || votedAt <= closedAt);

const assertBallot = (
  poll: PollRow,
  pollOptionIds: readonly number[],
  { optionIds, votedAt }: HistoricalBallot,
  index: number,
): void => {
  const problem = ballotProblem(poll, optionIds, pollOptionIds);
  if (problem) {
    throw new ForumHistoryError(problem, BALLOT_PROBLEMS[problem], {
      field: `ballots.${index}.optionIds`,
    });
  }
  const field = `ballots.${index}.votedAt`;
  assertNotInFuture(field, votedAt);
  assertNotBefore(field, votedAt, {
    date: poll.createdAt,
    name: 'the poll\'s "createdAt"',
  });
  if (!wasOpen(poll, votedAt)) {
    throw new ForumHistoryError(
      "date_conflict",
      `"${field}" is later than the end of the poll.`,
      { field },
    );
  }
};

const loadStoredBallots = async (
  tx: ContentDatabase,
  pollId: number,
  userIds: number[],
): Promise<Map<number, { optionIds: number[]; votedAt: Date }>> => {
  const ballots = await tx
    .select({
      createdAt: forum_poll_ballots.createdAt,
      userId: forum_poll_ballots.userId,
    })
    .from(forum_poll_ballots)
    .where(
      and(
        eq(forum_poll_ballots.pollId, pollId),
        inArray(forum_poll_ballots.userId, userIds),
      ),
    );
  if (ballots.length === 0) return new Map();
  const selections = await tx
    .select({
      optionId: forum_poll_selections.optionId,
      userId: forum_poll_selections.userId,
    })
    .from(forum_poll_selections)
    .where(
      and(
        eq(forum_poll_selections.pollId, pollId),
        inArray(forum_poll_selections.userId, userIds),
      ),
    );
  const chosen = Map.groupBy(selections, ({ userId }) => userId);

  return new Map(
    ballots.map(({ createdAt, userId }) => [
      userId,
      {
        optionIds: (chosen.get(userId) ?? []).map(({ optionId }) => optionId),
        votedAt: createdAt,
      },
    ]),
  );
};

/**
 * Adds the votes that a poll of `insertHistoricalPoll` already had, with their
 * original dates, inside the caller's transaction. For trusted server code,
 * such as an import script. Server-only.
 *
 * Each vote has to fit the poll: choices of this poll, as many as it allows,
 * made after it was started and before it closed. That the poll is closed today
 * doesn't matter. Whether the member was allowed to vote back then is for you to
 * know: today's roles and access rules say nothing about it.
 *
 * All votes of a call are checked first, so one bad vote refuses the call. A
 * member who voted in this poll already keeps that vote, so repeating a call is
 * safe.
 *
 * Totals are counted from the votes. Nobody hears about it: no
 * `forum.poll.voted` event and no Activity Logs entry, as always for a vote. No
 * page shows who voted. From here on it is an ordinary vote: the member can
 * change it if the poll is open and allows that, finds it in their data
 * download, and it goes with their account.
 *
 * @throws {ForumHistoryError} Nothing was written.
 *
 * @example
 * ```ts
 * import { insertHistoricalBallots } from "@vitnode/forum/api/history/ballots";
 *
 * const votes = await insertHistoricalBallots(c, tx, {
 *   ballots: [{ optionIds: [poll.optionIds[0]], userId, votedAt }],
 *   pollId: poll.pollId,
 *   pollVersion: poll.version,
 * });
 * if (votes.status === "applied") {
 *   await dispatchContentHistoricalMaintenance(c, [votes.maintenance], { tx });
 * }
 * ```
 */
export const insertHistoricalBallots = async (
  c: Context,
  tx: ContentDatabase,
  input: HistoricalBallots,
): Promise<HistoricalBallotsResult> => {
  assertHistoryContext(c, tx);
  const { ballots, pollId, pollVersion } = parseHistory(inputSchema, input);
  const seen = new Set<number>();
  for (const [index, { userId }] of ballots.entries()) {
    if (seen.has(userId)) {
      throw new ForumHistoryError(
        "ballot_repeated",
        "A member has two votes in this call.",
        { field: `ballots.${index}.userId` },
      );
    }
    seen.add(userId);
  }

  // Members before the poll, like every content write.
  const members = await lockMembers(tx, [...seen]);
  // The lock that a vote, an edit and a close take too.
  const [poll] = await tx
    .select()
    .from(forum_polls)
    .where(eq(forum_polls.id, pollId))
    .limit(1)
    .for("update");
  if (!poll) return { reason: "poll_gone", status: "conflict" };

  const stored = await loadStoredBallots(tx, pollId, [...seen]);
  const keptUserIds = ballots
    .filter(({ optionIds, userId, votedAt }) => {
      const ballot = stored.get(userId);

      return (
        ballot !== undefined &&
        (ballot.votedAt.getTime() !== votedAt.getTime() ||
          !sameBallot(ballot.optionIds, optionIds))
      );
    })
    .map(({ userId }) => userId);
  const added = ballots.filter(({ userId }) => !stored.has(userId));
  if (added.length === 0) return { keptUserIds, status: "unchanged" };

  if (poll.version !== pollVersion) {
    return { reason: "poll_changed", status: "conflict" };
  }
  // The first vote would lock a poll that only an edit can show again.
  if (poll.heldAt !== null) return { reason: "poll_held", status: "conflict" };

  const pollOptionIds = (await loadPollOptions(tx, pollId)).map(({ id }) => id);
  for (const [index, ballot] of ballots.entries()) {
    if (!stored.has(ballot.userId)) {
      assertBallot(poll, pollOptionIds, ballot, index);
    }
  }
  const unknown = added.filter(({ userId }) => !members.has(userId));
  if (unknown.length > 0) {
    throw new ForumHistoryError(
      "member_unknown",
      "Votes name members that do not exist.",
      { field: "ballots", userIds: unknown.map(({ userId }) => userId) },
    );
  }

  await writeHistory(async () => {
    await tx.insert(forum_poll_ballots).values(
      added.map(({ userId, votedAt }) => ({
        createdAt: votedAt,
        pollId,
        updatedAt: votedAt,
        userId,
      })),
    );
    await tx
      .insert(forum_poll_selections)
      .values(
        added.flatMap(({ optionIds, userId }) =>
          optionIds.map(optionId => ({ optionId, pollId, userId })),
        ),
      );
  });

  return {
    addedUserIds: added.map(({ userId }) => userId),
    keptUserIds,
    maintenance: topicMaintenance(poll.topicId),
    status: "applied",
  };
};
