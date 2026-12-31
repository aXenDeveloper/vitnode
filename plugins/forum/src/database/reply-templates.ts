import { core_content_containers } from "@vitnode/api/database/content-containers";
import { camelCase } from "drizzle-orm/pg-core";

import type { ReplyTemplate } from "@/reply-templates";

/**
 * One bounded, versioned list per forum. Keep it separate from container
 * metadata so public topic delivery can never include staff drafts.
 */
export const forum_reply_templates = camelCase.table.withRLS(
  "forum_reply_templates",
  t => ({
    forumId: t
      .integer()
      .primaryKey()
      .references(() => core_content_containers.id, { onDelete: "cascade" }),
    version: t.integer().notNull(),
    items: t.jsonb().$type<ReplyTemplate[]>().notNull(),
  }),
);
