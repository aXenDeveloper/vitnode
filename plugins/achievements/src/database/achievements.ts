import { core_users } from "@vitnode/api/database/users";
import { camelCase, primaryKey } from "drizzle-orm/pg-core";

import { DEFAULT_XP } from "@/contract";

export const achievement_settings = camelCase.table.withRLS(
  "achievement_settings",
  t => ({
    ruleId: t.varchar({ length: 100 }).primaryKey(),
    enabled: t.boolean().notNull().default(true),
    icon: t.varchar({ length: 32 }),
    xp: t.integer().notNull().default(DEFAULT_XP),
  }),
);

// Exactly one row per member and rule. Bounded by the goal and emptied
// permanently on award, the evidence is only needed to deduplicate progress.
export const achievement_progress = camelCase.table.withRLS(
  "achievement_progress",
  t => ({
    userId: t
      .integer()
      .notNull()
      .references(() => core_users.id, { onDelete: "cascade" }),
    ruleId: t.varchar({ length: 100 }).notNull(),
    evidence: t.jsonb().$type<string[]>().notNull().default([]),
    earnedAt: t.timestamp(),
  }),
  table => [primaryKey({ columns: [table.userId, table.ruleId] })],
);
