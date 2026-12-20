import { camelCase, index, primaryKey } from "drizzle-orm/pg-core";

import type { MultiLangValue } from "@/lib/helpers/multi-lang";
import type {
  ProfileFieldAudience,
  ProfileFieldEditor,
  ProfileFieldSettings,
  ProfileFieldStatus,
  ProfileFieldType,
  ProfileFieldValue,
} from "@/lib/profile-fields/contract";

import {
  PROFILE_FIELD_AUDIENCES,
  PROFILE_FIELD_EDITORS,
  PROFILE_FIELD_STATUSES,
  PROFILE_FIELD_TYPES,
} from "@/lib/profile-fields/contract";

import { core_users } from "./users";

/** Independently ordered headings for custom profile fields. */
export const core_profile_field_categories = camelCase.table.withRLS(
  "core_profile_field_categories",
  t => ({
    id: t.serial().primaryKey(),
    label: t.jsonb().$type<MultiLangValue>().notNull(),
    position: t.integer().notNull().default(0),
  }),
);

/**
 * Custom profile fields administrators define in the AdminCP. Labels and
 * choices are stored with the definition so one transaction saves all of it;
 * adding a field never adds a column.
 */
export const core_profile_fields = camelCase.table.withRLS(
  "core_profile_fields",
  t => ({
    id: t.serial().primaryKey(),
    categoryId: t
      .integer()
      .notNull()
      .references(() => core_profile_field_categories.id, {
        onDelete: "restrict",
      }),
    key: t.varchar({ length: 64 }).notNull().unique(),
    type: t
      .varchar({ enum: PROFILE_FIELD_TYPES, length: 16 })
      .$type<ProfileFieldType>()
      .notNull(),
    status: t
      .varchar({ enum: PROFILE_FIELD_STATUSES, length: 16 })
      .$type<ProfileFieldStatus>()
      .notNull()
      .default("active"),
    position: t.integer().notNull().default(0),
    version: t.integer().notNull().default(1),
    label: t.jsonb().$type<MultiLangValue>().notNull(),
    description: t.jsonb().$type<MultiLangValue>().notNull().default([]),
    audience: t
      .varchar({ enum: PROFILE_FIELD_AUDIENCES, length: 16 })
      .$type<ProfileFieldAudience>()
      .notNull()
      .default("owner"),
    editableBy: t
      .varchar({ enum: PROFILE_FIELD_EDITORS, length: 16 })
      .$type<ProfileFieldEditor>()
      .notNull()
      .default("member"),
    required: t.boolean().notNull().default(false),
    /** Roles whose members have the field; empty means every role. */
    roleIds: t.integer().array().notNull().default([]),
    settings: t.jsonb().$type<ProfileFieldSettings>().notNull().default({}),
    createdAt: t.timestamp().notNull().defaultNow(),
    updatedAt: t
      .timestamp()
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  }),
  t => [index("core_profile_fields_position_idx").on(t.status, t.position)],
);

/**
 * One member's answer to one field. Removed with the account or with a
 * permanently deleted field.
 */
export const core_profile_field_values = camelCase.table.withRLS(
  "core_profile_field_values",
  t => ({
    userId: t
      .integer()
      .references(() => core_users.id, { onDelete: "cascade" })
      .notNull(),
    fieldId: t
      .integer()
      .references(() => core_profile_fields.id, { onDelete: "cascade" })
      .notNull(),
    value: t.jsonb().$type<ProfileFieldValue>().notNull(),
    /**
     * The field's audience when the member last saved or confirmed the
     * answer. Widening the field does not widen this, so an old answer stays
     * as private as it was until the member confirms.
     */
    audience: t
      .varchar({ enum: PROFILE_FIELD_AUDIENCES, length: 16 })
      .$type<ProfileFieldAudience>()
      .notNull(),
    version: t.integer().notNull().default(1),
    updatedAt: t
      .timestamp()
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  }),
  t => [
    primaryKey({ columns: [t.userId, t.fieldId] }),
    index("core_profile_field_values_field_idx").on(t.fieldId),
  ],
);
