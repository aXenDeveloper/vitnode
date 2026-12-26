import { core_users } from "@vitnode/api/database/users";
import { camelCase, index } from "drizzle-orm/pg-core";

import { forum_comments } from "./comments";
import { forum_topics } from "./topics";

/** Explicit endorsement of one revision by its author, in the original topic. */
export const forum_staff_replies = camelCase.table.withRLS(
  "forum_staff_replies",
  t => ({
    commentId: t
      .integer()
      .primaryKey()
      .references(() => forum_comments.id, { onDelete: "cascade" }),
    topicId: t
      .integer()
      .notNull()
      .references(() => forum_topics.id, { onDelete: "cascade" }),
    authorId: t
      .integer()
      .notNull()
      .references(() => core_users.id, { onDelete: "cascade" }),
    version: t.integer().notNull(),
    markedAt: t.timestamp().notNull().defaultNow(),
  }),
  t => [index("forum_staff_replies_topic_idx").on(t.topicId)],
);
