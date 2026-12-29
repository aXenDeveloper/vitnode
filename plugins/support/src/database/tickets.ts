import { core_users } from "@vitnode/api/database/users";
import { camelCase, index } from "drizzle-orm/pg-core";

export const tickets = camelCase.table.withRLS(
  "support_tickets",
  t => ({
    id: t.serial().primaryKey(),
    ownerId: t
      .integer()
      .notNull()
      .references(() => core_users.id, { onDelete: "cascade" }),
    assigneeId: t
      .integer()
      .references(() => core_users.id, { onDelete: "set null" }),
    subject: t.varchar({ length: 160 }).notNull(),
    department: t
      .varchar({ enum: ["general", "technical", "billing"] })
      .notNull(),
    status: t
      .varchar({ enum: ["new", "staff", "customer", "closed"] })
      .notNull()
      .default("new"),
    priority: t
      .varchar({ enum: ["normal", "high", "urgent"] })
      .notNull()
      .default("normal"),
    version: t.integer().notNull().default(1),
    createdAt: t.timestamp().notNull().defaultNow(),
    updatedAt: t.timestamp().notNull().defaultNow(),
    firstReplyAt: t.timestamp(),
  }),
  t => [
    index("support_owner_recent").on(t.ownerId, t.updatedAt),
    index("support_recent").on(t.updatedAt),
  ],
);

export const messages = camelCase.table.withRLS(
  "support_messages",
  t => ({
    id: t.serial().primaryKey(),
    ticketId: t
      .integer()
      .notNull()
      .references(() => tickets.id, { onDelete: "cascade" }),
    authorId: t
      .integer()
      .references(() => core_users.id, { onDelete: "set null" }),
    internal: t.boolean().notNull().default(false),
    staff: t.boolean().notNull().default(false),
    body: t.text().notNull(),
    createdAt: t.timestamp().notNull().defaultNow(),
  }),
  t => [index("support_messages_by_ticket").on(t.ticketId, t.id)],
);
