import { camelCase, index } from "drizzle-orm/pg-core";

import type {
  AdminDashboardWidgetRows,
  AdminDashboardWidgetSettings,
  AdminDashboardWidgetSpan,
} from "@/lib/dashboard-widgets";

import { core_users } from "./users";

export interface AdminDashboardWidgetLayoutItem {
  /** Width on the twelve-column board. Older layouts use span alone. */
  columns?: 3 | 4 | 6 | 8 | 9 | 12;
  /** Prevent layout changes until explicitly unlocked. */
  locked?: boolean;
  hidden?: boolean;
  id: string;
  rows?: AdminDashboardWidgetRows;
  settings?: AdminDashboardWidgetSettings;
  span?: AdminDashboardWidgetSpan;
}

export const core_admin_dashboard = camelCase.table.withRLS(
  "core_admin_dashboard",
  t => ({
    id: t.serial().primaryKey(),
    userId: t
      .integer()
      .references(() => core_users.id, {
        onDelete: "cascade",
      })
      .notNull()
      .unique(),
    widgets: t
      .jsonb()
      .$type<AdminDashboardWidgetLayoutItem[]>()
      .notNull()
      .default([]),
    createdAt: t.timestamp().notNull().defaultNow(),
    updatedAt: t
      .timestamp()
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  }),
  t => [index("core_admin_dashboard_user_id_idx").on(t.userId)],
);
