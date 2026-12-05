import { core_users } from "@vitnode/api/database/users";
import { camelCase, primaryKey } from "drizzle-orm/pg-core";

import { forum_topics } from "./topics";

/**
 * What a member has read of one topic: its public comment count when they
 * last opened it. A topic without a row (and older than the member's
 * {@link forum_read_markers} mark) is unread; one whose count has grown since
 * has new replies. Rows go with the member or the topic.
 */
export const forum_topic_reads = camelCase.table.withRLS(
  "forum_topic_reads",
  t => ({
    userId: t
      .integer()
      .notNull()
      .references(() => core_users.id, { onDelete: "cascade" }),
    topicId: t
      .integer()
      .notNull()
      .references(() => forum_topics.id, { onDelete: "cascade" }),
    commentCount: t.integer().notNull(),
    readAt: t.timestamp().notNull().defaultNow(),
  }),
  t => [primaryKey({ columns: [t.userId, t.topicId] })],
);

/**
 * A member's "mark all read": every topic and comment published up to
 * `allReadAt` counts as read, without a row per topic.
 */
export const forum_read_markers = camelCase.table.withRLS(
  "forum_read_markers",
  t => ({
    userId: t
      .integer()
      .primaryKey()
      .references(() => core_users.id, { onDelete: "cascade" }),
    allReadAt: t.timestamp().notNull(),
  }),
);
