import { core_users } from "@vitnode/api/database/users";
import { camelCase, index } from "drizzle-orm/pg-core";

import type { PassageRule } from "@/protected/contract";

import { forum_topics } from "./topics";

/**
 * Never join this into the public content model. In particular, search,
 * notifications, rich-text quotes and revisions only receive the public body.
 */
export const forum_topic_passages = camelCase.table.withRLS(
  "forum_topic_passages",
  t => ({
    topicId: t
      .integer()
      .primaryKey()
      .references(() => forum_topics.id, { onDelete: "cascade" }),
    authorId: t
      .integer()
      .notNull()
      .references(() => core_users.id, { onDelete: "cascade" }),
    rule: t.jsonb().$type<PassageRule>().notNull(),
    text: t.text().notNull(),
  }),
  t => [index("forum_topic_passages_author_idx").on(t.authorId)],
);
