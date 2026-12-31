import type {
  ContentDatabase,
  ContentHistoricalAction,
  ContentHistoricalMaintenance,
} from "@vitnode/api/content/server";
import type { Context } from "hono";

import {
  findPendingContentSubmission,
  setContentSubmissionReview,
} from "@vitnode/api/content/server";
import { z } from "zod";

import type { PollOptionRow, PollRow } from "@/api/polls/service";
import type {
  ForumPollInput,
  ForumPollMode,
  ForumPollResults,
} from "@/polls/contract";

import { pollReviewText } from "@/api/polls/rules";
import {
  insertPoll,
  loadPoll,
  loadPollOptions,
  pollSettingsValues,
} from "@/api/polls/service";
import { topicContent } from "@/database/topics";
import {
  FORUM_POLL_LIMITS,
  FORUM_POLL_MODES,
  FORUM_POLL_RESULTS,
  pollOptions,
  zodForumPollInput,
} from "@/polls/contract";

import { ForumHistoryError } from "./errors";
import {
  assertHistoryContext,
  assertMember,
  assertNotBefore,
  assertNotInFuture,
  lockMembers,
  lockTopic,
  parseHistory,
  topicMaintenance,
  writeHistory,
  zodAction,
  zodId,
  zodMoment,
} from "./shared";

/** v2 adds additionalQuestions and anonymous totals with no member records. */
export const FORUM_HISTORY_POLL_VERSION = 2;

/**
 * A poll of another system. One topic has one poll of up to five questions.
 */
export interface HistoricalPoll {
  /** Only voters absent from insertHistoricalBallots. Counts follow optionIds. */
  historicalResults?: { voters: number; votes: readonly number[] };
  /** Later questions, in order. All share visibility, deadline and vote changes. */
  additionalQuestions?: readonly Pick<
    HistoricalPoll,
    "mode" | "maxChoices" | "question" | "options"
  >[];
  /** Whether a member may change their vote while the poll is open. */
  allowVoteChange: boolean;
  /** When a person closed it, and who. `null` when nobody did. */
  closed: ContentHistoricalAction | null;
  /** The deadline, past or still to come. `null` without one. */
  closesAt: Date | null;
  /** When the poll was started. Not earlier than its topic. */
  createdAt: Date;
  /** How many choices one vote may have: `1` for `single`, 2 or more for `multiple`. */
  maxChoices: number;
  mode: ForumPollMode;
  /** 2 to 10 choices of up to 100 characters, in their order. */
  options: readonly { label: string }[];
  /** Up to 200 characters, as plain text. */
  question: string;
  /**
   * When readers see the totals. Nobody ever sees who voted for what, whatever
   * it says. `always` works as `after_vote` in a forum that has **Show results
   * before voting** off.
   */
  results: ForumPollResults;
  topicId: number;
}

interface StoredHistoricalPoll {
  /** The ids of the choices, in question order, then option order. */
  optionIds: number[];
  pollId: number;
  /** Pass it to `insertHistoricalBallots`. */
  version: number;
}

/**
 * - `applied`: the topic has the poll. Dispatch `maintenance` in the same
 *   transaction.
 * - `unchanged`: it had this very poll already. Somebody may have closed or
 *   hidden it since, and it stays that way.
 * - `conflict`: nothing was written. `different_poll` means that the topic has
 *   another poll, or that this one was edited, and `topic_gone` that there is
 *   no such topic.
 */
export type HistoricalPollResult =
  | (StoredHistoricalPoll & {
      maintenance: ContentHistoricalMaintenance;
      status: "applied";
    })
  | (StoredHistoricalPoll & { status: "unchanged" })
  | { pollId: number; reason: "different_poll"; status: "conflict" }
  | { reason: "topic_gone"; status: "conflict" };

// PostgreSQL refuses both, which would end the caller's transaction.
const zodText = z
  .string()
  .refine(
    text => text.isWellFormed() && !text.includes("\0"),
    "has a character that can't be stored",
  );

const inputSchema = z.strictObject({
  historicalResults: z
    .strictObject({
      voters: z.number().int().positive().max(2147483647),
      votes: z
        .array(z.number().int().nonnegative().max(2147483647))
        .max(FORUM_POLL_LIMITS.questionsMax * FORUM_POLL_LIMITS.optionsMax),
    })
    .optional(),
  additionalQuestions: z
    .array(
      z.strictObject({
        maxChoices: z.number().int(),
        mode: z.enum(FORUM_POLL_MODES),
        options: z
          .array(z.strictObject({ label: zodText }))
          .max(FORUM_POLL_LIMITS.optionsMax),
        question: zodText,
      }),
    )
    .max(FORUM_POLL_LIMITS.questionsMax - 1)
    .optional(),
  allowVoteChange: z.boolean(),
  closed: z.strictObject(zodAction).nullable(),
  closesAt: zodMoment.nullable(),
  createdAt: zodMoment,
  maxChoices: z.number().int(),
  mode: z.enum(FORUM_POLL_MODES),
  options: z
    .array(z.strictObject({ label: zodText }))
    .max(FORUM_POLL_LIMITS.optionsMax),
  question: zodText,
  results: z.enum(FORUM_POLL_RESULTS),
  topicId: zodId,
});

type ParsedPoll = Pick<
  z.output<typeof inputSchema>,
  "closed" | "createdAt" | "topicId" | "historicalResults"
> & {
  poll: ForumPollInput;
};

const parsePoll = (input: HistoricalPoll): ParsedPoll => {
  const {
    closed,
    closesAt,
    createdAt,
    historicalResults,
    topicId,
    ...settings
  } = parseHistory(inputSchema, input);
  // The rules of the poll editor.
  const poll = parseHistory(zodForumPollInput, {
    ...settings,
    closesAt: closesAt?.toISOString() ?? null,
  });

  assertNotInFuture("createdAt", createdAt);
  const start = { date: createdAt, name: '"createdAt"' };
  if (closesAt) assertNotBefore("closesAt", closesAt, start);
  if (closed) {
    assertNotInFuture("closed.at", closed.at);
    assertNotBefore("closed.at", closed.at, start);
    if (closesAt && closed.at > closesAt) {
      throw new ForumHistoryError(
        "date_conflict",
        '"closed.at" is later than "closesAt", when the poll had closed by itself.',
        { field: "closed.at" },
      );
    }
  }

  if (historicalResults) {
    const { voters, votes } = historicalResults;
    let offset = 0;
    for (const group of [poll, ...(poll.additionalQuestions ?? [])]) {
      const row = votes.slice(offset, offset + group.options.length);
      const sum = row.reduce((total, value) => total + value, 0);
      if (
        row.some(value => value > voters) ||
        sum < voters ||
        sum > voters * group.maxChoices
      ) {
        throw new ForumHistoryError(
          "invalid",
          "Historic counts disagree with the ballot rules.",
          {
            field: "historicalResults.votes",
          },
        );
      }
      offset += group.options.length;
    }
    if (votes.length !== offset) {
      throw new ForumHistoryError(
        "invalid",
        "Expected a count for every option.",
        {
          field: "historicalResults.votes",
        },
      );
    }
  }

  return { closed, createdAt, historicalResults, poll, topicId };
};

/** Whether the stored poll is this one, whatever happened to it since. */
const isSamePoll = (
  stored: PollRow,
  options: readonly PollOptionRow[],
  { closed, createdAt, historicalResults, poll }: ParsedPoll,
): boolean => {
  const wanted = pollSettingsValues(poll);
  const choices = pollOptions(poll);
  const extra = stored.additionalQuestions ?? [];

  return (
    stored.createdAt.getTime() === createdAt.getTime() &&
    !stored.presentation &&
    stored.historicalResults?.voters === historicalResults?.voters &&
    stored.historicalResults?.votes.length ===
      historicalResults?.votes.length &&
    (stored.historicalResults?.votes.every(
      (v, i) => v === historicalResults?.votes[i],
    ) ??
      true) &&
    stored.question === wanted.question &&
    stored.mode === wanted.mode &&
    stored.maxChoices === wanted.maxChoices &&
    stored.allowVoteChange === wanted.allowVoteChange &&
    stored.results === wanted.results &&
    stored.closesAt?.getTime() === wanted.closesAt?.getTime() &&
    (closed === null || stored.closedAt?.getTime() === closed.at.getTime()) &&
    extra.length === (wanted.additionalQuestions?.length ?? 0) &&
    extra.every(({ question, mode, maxChoices, offset, optional }, index) => {
      const expected = wanted.additionalQuestions?.[index];
      return (
        !optional &&
        expected?.question === question &&
        expected.mode === mode &&
        expected.maxChoices === maxChoices &&
        expected.offset === offset
      );
    }) &&
    options.length === choices.length &&
    options.every(({ label }, index) => label === choices[index].label)
  );
};

/**
 * Adds a poll to a topic with its original dates, inside the caller's
 * transaction, and says which choice became which. For trusted server code,
 * such as an import script: it checks no permission. Server-only.
 *
 * A poll without `closed`, whose `closesAt` is `null` or still to come, takes
 * votes from now on. Pass the votes it already has to `insertHistoricalBallots`
 * in the same transaction: after the first one nobody can edit the poll.
 *
 * The forum may have **Polls** off, which only stops new ones. A draft has to
 * wait in the approval queue already (`submitContentHistoricalDraft`), and the
 * moderator sees the poll there.
 *
 * A poll that exists is never replaced, so repeating a call is safe. Only a
 * poll that somebody removed is not remembered: keep your own mapping.
 *
 * Nobody hears about it: no `forum.poll.created` event, and no Activity Logs
 * entry, which starting a poll doesn't write either.
 *
 * @throws {ForumHistoryError} Nothing was written.
 *
 * @example
 * ```ts
 * import { insertHistoricalPoll } from "@vitnode/forum/api/history/polls";
 *
 * const poll = await insertHistoricalPoll(c, tx, {
 *   allowVoteChange: false,
 *   closed: null,
 *   closesAt: new Date("2014-06-01T00:00:00Z"),
 *   createdAt: new Date("2014-05-03T09:00:00Z"),
 *   maxChoices: 1,
 *   mode: "single",
 *   options: [{ label: "Saturday" }, { label: "Sunday" }],
 *   question: "Which day suits you?",
 *   results: "after_vote",
 *   topicId,
 * });
 * if (poll.status === "conflict") throw new Error(poll.reason);
 * const [saturday, sunday] = poll.optionIds;
 * ```
 */
export const insertHistoricalPoll = async (
  c: Context,
  tx: ContentDatabase,
  input: HistoricalPoll,
): Promise<HistoricalPollResult> => {
  assertHistoryContext(c, tx);
  const parsed = parsePoll(input);
  const { closed, createdAt, poll, topicId } = parsed;

  // Members before the record, like every content write.
  const members = await lockMembers(tx, [closed?.by ?? null]);
  const topic = await lockTopic(tx, topicId);
  if (!topic) return { reason: "topic_gone", status: "conflict" };

  const stored = await loadPoll(tx, topicId);
  if (stored) {
    const options = await loadPollOptions(tx, stored.id);

    return isSamePoll(stored, options, parsed)
      ? {
          optionIds: options.map(({ id }) => id),
          pollId: stored.id,
          status: "unchanged",
          version: stored.version,
        }
      : { pollId: stored.id, reason: "different_poll", status: "conflict" };
  }

  assertNotBefore("createdAt", createdAt, {
    date: topic.createdAt,
    name: 'the topic\'s "createdAt"',
  });
  assertMember(members, "closed.by", closed?.by ?? null);
  const waits = topic.status !== "published";
  if (
    waits &&
    (await findPendingContentSubmission(tx, topicContent.definition, topicId))
      ?.kind !== "create"
  ) {
    throw new ForumHistoryError(
      "topic_unpublished",
      "The topic is a draft that isn't in the approval queue, so no moderator would see its poll.",
      { field: "topicId" },
    );
  }

  return await writeHistory(async () => {
    const pollId = await insertPoll(tx, topicId, poll, {
      historicalResults: parsed.historicalResults ?? null,
      closedAt: closed?.at ?? null,
      closedById: closed?.by ?? null,
      createdAt,
      updatedAt: closed?.at ?? createdAt,
    });
    if (waits) {
      await setContentSubmissionReview(tx, topicContent.definition, topicId, {
        poll: pollReviewText(poll),
      });
    }

    return {
      maintenance: topicMaintenance(topicId),
      optionIds: (await loadPollOptions(tx, pollId)).map(({ id }) => id),
      pollId,
      status: "applied",
      version: 1,
    };
  });
};
