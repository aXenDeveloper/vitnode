import { core_users } from "@vitnode/api/database/users";
import { camelCase, index, primaryKey } from "drizzle-orm/pg-core";

export const calendar_events = camelCase.table.withRLS(
  "calendar_events",
  t => ({
    id: t.serial().primaryKey(),
    authorId: t
      .integer()
      .references(() => core_users.id, { onDelete: "set null" }),
    title: t.text().notNull(),
    place: t.text().notNull(),
    detail: t.text().notNull(),
    zone: t.text().notNull(),
    starts: t.timestamp({ withTimezone: true }).notNull(),
    minutes: t.integer().notNull(),
    revision: t.integer().notNull().default(1),
    cancelled: t.boolean().notNull().default(false),
  }),
  t => [index("calendar_time").on(t.starts, t.id)],
);

export const calendar_rsvps = camelCase.table.withRLS(
  "calendar_rsvps",
  t => ({
    eventId: t
      .integer()
      .notNull()
      .references(() => calendar_events.id, { onDelete: "cascade" }),
    userId: t
      .integer()
      .notNull()
      .references(() => core_users.id, { onDelete: "cascade" }),
  }),
  t => [
    primaryKey({ columns: [t.eventId, t.userId] }),
    index("calendar_member").on(t.userId),
  ],
);
