import { core_users } from "@vitnode/api/database/users";
import { sql } from "drizzle-orm";
import {
  camelCase,
  foreignKey,
  index,
  primaryKey,
  uniqueIndex,
} from "drizzle-orm/pg-core";

import type { Work, Progress } from "@/api/engine";
import type { CourseDraft } from "@/contracts";

/** An editable draft and its optimistic revision. Version 0 has no public edition. */
export const course_courses = camelCase.table.withRLS("course_courses", t => ({
  id: t.serial().primaryKey(),
  authorId: t
    .integer()
    .references(() => core_users.id, { onDelete: "set null" }),
  draft: t.jsonb().$type<CourseDraft>().notNull(),
  revision: t.integer().notNull().default(1),
  publishedVersion: t.integer().notNull().default(0),
  updatedAt: t.timestamp().notNull().defaultNow(),
}));

/** Immutable question keys and marking rules. Never return this JSON to learners. */
export const course_releases = camelCase.table.withRLS(
  "course_releases",
  t => ({
    courseId: t
      .integer()
      .notNull()
      .references(() => course_courses.id, { onDelete: "cascade" }),
    version: t.integer().notNull(),
    content: t.jsonb().$type<CourseDraft>().notNull(),
    publishedAt: t.timestamp().notNull().defaultNow(),
  }),
  t => [primaryKey({ columns: [t.courseId, t.version] })],
);

/** Lock this row before starting, submitting, grading or revoking a learner's work. */
export const course_enrollments = camelCase.table.withRLS(
  "course_enrollments",
  t => ({
    id: t.serial().primaryKey(),
    courseId: t.integer().notNull(),
    version: t.integer().notNull(),
    userId: t
      .integer()
      .notNull()
      .references(() => core_users.id, { onDelete: "cascade" }),
    assigned: t.boolean().notNull().default(false),
    revoked: t.boolean().notNull().default(false),
    extraSeconds: t.integer().notNull().default(0),
    percent: t.smallint().notNull().default(0),
    progress: t.jsonb().$type<Progress>().notNull(),
    updatedAt: t.timestamp().notNull().defaultNow(),
  }),
  t => [
    uniqueIndex("course_enrollments_member_idx").on(t.userId, t.courseId),
    index("course_enrollments_report_idx").on(t.courseId, t.id),
    foreignKey({
      columns: [t.courseId, t.version],
      foreignColumns: [course_releases.courseId, course_releases.version],
    }).onDelete("cascade"),
  ],
);

/** A work record references an enrollment's fixed edition, with no copies of private keys. */
export const course_attempts = camelCase.table.withRLS(
  "course_attempts",
  t => ({
    id: t.serial().primaryKey(),
    enrollmentId: t
      .integer()
      .notNull()
      .references(() => course_enrollments.id, { onDelete: "cascade" }),
    itemId: t.varchar({ length: 128 }).notNull(),
    requestId: t.varchar({ length: 80 }).notNull(),
    active: t.boolean().notNull().default(true),
    work: t.jsonb().$type<Work>().notNull(),
    updatedAt: t.timestamp().notNull().defaultNow(),
  }),
  t => [
    index("course_attempts_history_idx").on(t.enrollmentId, t.id),
    uniqueIndex("course_attempts_start_idx").on(t.enrollmentId, t.requestId),
    uniqueIndex("course_attempts_active_idx")
      .on(t.enrollmentId, t.itemId)
      .where(sql`${t.active}`),
  ],
);
