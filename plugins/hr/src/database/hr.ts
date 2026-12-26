import { core_users } from "@vitnode/api/database/users";
import { camelCase, index } from "drizzle-orm/pg-core";

import type { Month, Person, State, Leave } from "../model";

export const hr_config = camelCase.table.withRLS("hr_config", t => ({
  id: t.integer().primaryKey(),
  revision: t.integer().notNull(),
  data: t
    .jsonb()
    .$type<Pick<State, "settings" | "wards" | "policies" | "adjustments">>()
    .notNull(),
}));
export const hr_people = camelCase.table.withRLS("hr_people", t => ({
  id: t.text().primaryKey(),
  userId: t
    .integer()
    .unique()
    .references(() => core_users.id, { onDelete: "set null" }),
  profile: t.jsonb().$type<Omit<Person, "user">>().notNull(),
}));
export const hr_months = camelCase.table.withRLS("hr_months", t => ({
  month: t.text().primaryKey(),
  data: t.jsonb().$type<Month>().notNull(),
}));
export const hr_leaves = camelCase.table.withRLS(
  "hr_leaves",
  t => ({
    id: t.text().primaryKey(),
    year: t.integer().notNull(),
    data: t.jsonb().$type<Leave>().notNull(),
  }),
  t => [index("hr_leave_year").on(t.year)],
);
export const hr_audit = camelCase.table.withRLS("hr_audit", t => ({
  id: t.serial().primaryKey(),
  at: t.timestamp().notNull().defaultNow(),
  actor: t.integer().notNull(),
  action: t.text().notNull(),
  subject: t.text().notNull(),
  snapshot: t.jsonb(),
}));
