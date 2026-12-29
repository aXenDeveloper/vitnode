import { camelCase, customType, foreignKey, index } from "drizzle-orm/pg-core";

import { course_releases } from "./courses";

const privateBytes = customType<{ data: Uint8Array; driverData: Buffer }>({
  dataType: () => "bytea",
  fromDriver: value =>
    new Uint8Array(value.buffer, value.byteOffset, value.byteLength),
  toDriver: value =>
    Buffer.from(value.buffer, value.byteOffset, value.byteLength),
});

/** Private, bounded lesson resources. Metadata queries must explicitly omit the payload. */
export const course_materials = camelCase.table.withRLS(
  "course_materials",
  t => ({
    id: t.serial().primaryKey(),
    courseId: t.integer().notNull(),
    version: t.integer().notNull(),
    lessonId: t.varchar({ length: 80 }).notNull(),
    name: t.varchar({ length: 200 }).notNull(),
    mime: t.varchar({ length: 100 }).notNull(),
    size: t.integer().notNull(),
    payload: privateBytes().notNull(),
  }),
  t => [
    foreignKey({
      columns: [t.courseId, t.version],
      foreignColumns: [course_releases.courseId, course_releases.version],
    }).onDelete("cascade"),
    index("course_materials_release_idx").on(t.courseId, t.version, t.lessonId),
  ],
);
