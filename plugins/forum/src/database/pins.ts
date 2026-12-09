import { core_users } from "@vitnode/api/database/users";
import { camelCase } from "drizzle-orm/pg-core";

import { forum_topics } from "./topics";

/**
 * Topics a moderator pinned to the top of their forum. A topic without a row
 * is not pinned. Kept beside the topic rather than on it: pinning is a
 * moderation flag, so it neither opens a revision nor bumps the topic's
 * version under an author's open edit form. The row goes with the topic.
 */
export const forum_topic_pins = camelCase.table.withRLS(
  "forum_topic_pins",
  t => ({
    topicId: t
      .integer()
      .primaryKey()
      .references(() => forum_topics.id, { onDelete: "cascade" }),
    pinnedById: t
      .integer()
      .references(() => core_users.id, { onDelete: "set null" }),
    pinnedAt: t.timestamp().notNull().defaultNow(),
  }),
);
