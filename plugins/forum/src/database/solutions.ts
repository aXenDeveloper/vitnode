import { core_users } from "@vitnode/api/database/users";
import { camelCase, index } from "drizzle-orm/pg-core";

import { forum_comments } from "./comments";
import { forum_topics } from "./topics";

/**
 * The reply a topic's starter (or a moderator) marked as its solution: one row
 * per topic that ever had one. Kept beside the topic rather than on it, like
 * pins, so choosing an answer neither opens a revision nor bumps the topic's
 * version under an author's open edit form, and the reply itself is never
 * copied.
 *
 * - `commentId` is `null` once the answer was removed - cleared by hand,
 *   hidden or deleted. The row stays so `version` keeps counting, which is
 *   what a stale replace is compared against.
 * - The service checks under a lock on the topic that the comment belongs to
 *   this topic; every read joins on `comment.topic = topicId` too, so a row
 *   pointing elsewhere is never shown.
 * - Deleting the topic deletes the row; deleting the comment clears it;
 *   erasing the account that chose it only clears `selectedById`.
 */
export const forum_topic_solutions = camelCase.table.withRLS(
  "forum_topic_solutions",
  t => ({
    topicId: t
      .integer()
      .primaryKey()
      .references(() => forum_topics.id, { onDelete: "cascade" }),
    commentId: t
      .integer()
      .references(() => forum_comments.id, { onDelete: "set null" }),
    selectedById: t
      .integer()
      .references(() => core_users.id, { onDelete: "set null" }),
    selectedAt: t.timestamp().notNull().defaultNow(),
    /** Grows by one on every change, so a client can send what it last saw. */
    version: t.integer().notNull().default(1),
  }),
  t => [index("forum_topic_solutions_comment_id_idx").on(t.commentId)],
);
