import type {
  ContentDatabase,
  ContentHistoricalAction,
  ContentHistoricalMaintenance,
} from "@vitnode/api/content/server";
import type { Context } from "hono";

import { AUDIT_SYSTEM_ACTOR } from "@vitnode/api/lib/audit/context";
import { writeAuditLog } from "@vitnode/api/lib/audit/write";
import { eq } from "drizzle-orm";
import { z } from "zod";

import {
  isEligibleAnswer,
  readSolutionForumIds,
} from "@/api/modules/forum/lib/solution-eligibility";
import { isAllowedAnswerAuthor } from "@/api/modules/forum/lib/solution-policy";
import { writeTopicSolution } from "@/api/modules/forum/lib/solutions";
import { forumRef } from "@/content/refs";
import { commentContent } from "@/database/comments";
import { forum_topic_solutions } from "@/database/solutions";
import { manifest } from "@/manifest.gen";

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
} from "./shared";

/**
 * The accepted answer of a topic: `at` is when it was accepted, `by` the member
 * who did it, or `null` when nobody knows.
 */
export interface HistoricalSolution extends ContentHistoricalAction {
  /** The reply. It has to be public, and so does every reply above it. */
  commentId: number;
  topicId: number;
}

/**
 * - `applied`: the reply is the answer. Dispatch `maintenance` in the same
 *   transaction.
 * - `unchanged`: it was already, with this date.
 * - `conflict`: nothing was written. `selected` means that somebody chose an
 *   answer, this reply or another one (`commentId`), `cleared` that an answer
 *   was removed, and `topic_gone` that there is no such topic.
 */
export type HistoricalSolutionResult =
  | { commentId: number; reason: "selected"; status: "conflict" }
  | { maintenance: ContentHistoricalMaintenance; status: "applied" }
  | { reason: "cleared" | "topic_gone"; status: "conflict" }
  | { status: "unchanged" };

const inputSchema = z.strictObject({
  ...zodAction,
  commentId: zodId,
  topicId: zodId,
});

/** The rules an ordinary choice follows, with a code for each. */
const assertAnswer = async (
  tx: ContentDatabase,
  {
    at,
    commentId,
    starterId,
    topicId,
  }: { at: Date; commentId: number; starterId: null | number; topicId: number },
): Promise<void> => {
  const comments = commentContent.table;
  // Locked for share: hiding this reply waits for the commit, so its cleanup
  // sees this choice.
  const [reply] = await tx
    .select({
      author: comments.author,
      publishedAt: comments.publishedAt,
      topic: comments.topic,
    })
    .from(comments)
    .where(eq(comments.id, commentId))
    .limit(1)
    .for("share");
  if (!reply) {
    throw new ForumHistoryError("answer_unknown", "No such reply.", {
      field: "commentId",
    });
  }
  if (reply.topic !== topicId) {
    throw new ForumHistoryError(
      "answer_elsewhere",
      "The reply belongs to another topic.",
      { field: "commentId" },
    );
  }
  if (
    !reply.publishedAt ||
    !isAllowedAnswerAuthor({ answerAuthorId: reply.author, starterId }) ||
    !(await isEligibleAnswer(tx, { commentId, topicId }))
  ) {
    throw new ForumHistoryError(
      "answer_ineligible",
      "The reply, or one above it, isn't public.",
      { field: "commentId" },
    );
  }
  assertNotBefore("at", at, {
    date: reply.publishedAt,
    name: 'the reply\'s "publishedAt"',
  });
};

/**
 * Marks a reply as the answer of its topic with the original date, inside the
 * caller's transaction. For trusted server code, such as an import script: it
 * checks no permission. Server-only.
 *
 * **Pass only what somebody accepted as the answer.** A vote for a helpful
 * reply, or a reply with many reactions, is not a solution.
 *
 * The forum has to have **Best answers** on, and the topic has to be published.
 * It may be hidden: readers then see the answer when the topic is shown again.
 * The timeline under the replies gets the entry, dated `at`, and Activity Logs
 * one by the system.
 *
 * An answer that somebody chose or removed here is never replaced, so repeating
 * a call is safe.
 *
 * Nobody hears about it: no `forum.topic.solution_selected` event, and the
 * author of the reply isn't notified. No solution awards points. Choosing
 * another answer later works and notifies as always.
 *
 * @throws {ForumHistoryError} Nothing was written.
 *
 * @example
 * ```ts
 * import { insertHistoricalSolution } from "@vitnode/forum/api/history/solutions";
 *
 * const answer = await insertHistoricalSolution(c, tx, {
 *   at: acceptedAt,
 *   by: starterId,
 *   commentId,
 *   topicId,
 * });
 * if (answer.status === "applied") {
 *   await dispatchContentHistoricalMaintenance(c, [answer.maintenance], { tx });
 * }
 * ```
 */
export const insertHistoricalSolution = async (
  c: Context,
  tx: ContentDatabase,
  input: HistoricalSolution,
): Promise<HistoricalSolutionResult> => {
  assertHistoryContext(c, tx);
  const { at, by, commentId, topicId } = parseHistory(inputSchema, input);
  assertNotInFuture("at", at);

  // Members before the record, like every content write.
  const members = await lockMembers(tx, [by]);
  const topic = await lockTopic(tx, topicId);
  if (!topic) return { reason: "topic_gone", status: "conflict" };

  const [stored] = await tx
    .select({
      commentId: forum_topic_solutions.commentId,
      selectedAt: forum_topic_solutions.selectedAt,
    })
    .from(forum_topic_solutions)
    .where(eq(forum_topic_solutions.topicId, topicId))
    .limit(1);
  if (stored) {
    if (stored.commentId === null) {
      return { reason: "cleared", status: "conflict" };
    }

    return stored.commentId === commentId &&
      stored.selectedAt.getTime() === at.getTime()
      ? { status: "unchanged" }
      : {
          commentId: stored.commentId,
          reason: "selected",
          status: "conflict",
        };
  }

  if (topic.status !== "published") {
    throw new ForumHistoryError(
      "topic_unpublished",
      "A draft can't have an answer.",
      { field: "topicId" },
    );
  }
  if (!(await readSolutionForumIds(tx)).has(topic.forum)) {
    throw new ForumHistoryError(
      "solutions_disabled",
      "The topic's forum doesn't take answers.",
      { field: "topicId" },
    );
  }
  await assertAnswer(tx, {
    at,
    commentId,
    starterId: topic.author,
    topicId,
  });
  assertMember(members, "by", by);

  await writeHistory(async () => {
    await writeTopicSolution(c, tx, {
      actorId: by,
      at,
      commentId,
      previousCommentId: null,
      topicId,
      version: 1,
    });
    await writeAuditLog(
      c,
      {
        action: "solution.selected",
        actor: AUDIT_SYSTEM_ACTOR,
        area: "system",
        metadata: { commentId, historical: true, selectedAt: at },
        pluginId: manifest.id,
        scope: { family: forumRef.id, id: topic.forum },
        target: { id: topicId, label: topic.title, type: "topic" },
      },
      tx,
    );
  });

  return { maintenance: topicMaintenance(topicId), status: "applied" };
};
