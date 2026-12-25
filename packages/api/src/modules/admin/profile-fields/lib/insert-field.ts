import type { Context } from "hono";

import { count, eq, max } from "drizzle-orm";

import type { AuditWriteInput } from "@/lib/audit/write";

import { core_profile_fields } from "@/database/profile-fields";
import { auditDiff } from "@/lib/audit/diff";
import { writeAuditLog } from "@/lib/audit/write";
import {
  PROFILE_FIELD_LIMITS,
  PROFILE_NAME_KEYS,
  type ProfileFieldDefinition,
} from "@/lib/profile-fields/contract";

import {
  auditableDefinition,
  LOCK_PROFILE_FIELDS,
  resolveFieldCategory,
} from "./definition-input";

/** What stops a checked definition from being added. */
export type ProfileFieldInsertConflict =
  | { error: "category_missing" | "limit_reached" }
  | { error: "key_taken"; fieldId: number };

/**
 * Adds a checked custom field at the end of the list, with its audit entry,
 * inside the caller's transaction. Other changes to the definitions wait until
 * it ends. For trusted server code: it checks no permission and no input, and
 * emits nothing. A conflict is returned before anything is written.
 */
export const insertProfileField = async (
  c: Context,
  tx: Omit<Context["var"]["db"], "$client">,
  {
    audit,
    categoryId: wantedCategoryId,
    ...definition
  }: Omit<
    ProfileFieldDefinition,
    "category" | "categoryId" | "id" | "position" | "version"
  > & {
    /** Who the entry names. Omitted, the request decides. */
    audit?: Pick<AuditWriteInput, "actor" | "area" | "metadata">;
    /** Omitted, the first category. */
    categoryId?: number;
  },
): Promise<ProfileFieldInsertConflict | { id: number }> => {
  await tx.execute(LOCK_PROFILE_FIELDS);
  const categoryId = await resolveFieldCategory(tx, wantedCategoryId);
  if (!categoryId) return { error: "category_missing" };
  const [{ last, total }] = await tx
    .select({ last: max(core_profile_fields.position), total: count() })
    .from(core_profile_fields);
  if (total >= PROFILE_FIELD_LIMITS.maxFields + PROFILE_NAME_KEYS.length) {
    return { error: "limit_reached" };
  }
  const [taken] = await tx
    .select({ id: core_profile_fields.id })
    .from(core_profile_fields)
    .where(eq(core_profile_fields.key, definition.key))
    .limit(1);
  if (taken) return { error: "key_taken", fieldId: taken.id };

  const values = { ...definition, categoryId, position: (last ?? -1) + 1 };
  const [row] = await tx
    .insert(core_profile_fields)
    .values(values)
    .returning({ id: core_profile_fields.id });

  await writeAuditLog(
    c,
    {
      ...audit,
      action: "profile_field.created",
      changes: auditDiff({ after: auditableDefinition(values), before: null }),
      target: { id: row.id, label: definition.key, type: "profile_field" },
    },
    tx,
  );

  return row;
};
