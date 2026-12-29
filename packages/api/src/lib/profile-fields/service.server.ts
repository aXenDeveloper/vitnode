import type { Context } from "hono";

import { and, asc, eq, inArray, sql } from "drizzle-orm";

import type { EnvVitNode } from "@/middlewares/global.middleware";

import {
  core_profile_field_categories,
  core_profile_field_values,
  core_profile_fields,
} from "@/database/profile-fields";
import { profileTextRefusal } from "@/lib/moderation/spam/profile";
import { invalidatePageCacheTags } from "@/lib/page-cache";
import { loadUserRoles } from "@/lib/user-roles";

import type { ProfileFieldWritePlan, StoredProfileFieldValue } from "./write";

import {
  isProfileNameKey,
  type ProfileFieldDefinition,
  type ProfileFieldError,
} from "./contract";

type Db = EnvVitNode["Variables"]["db"];
/** A database handle or an open transaction. */
export type ProfileFieldsDb = Omit<Db, "$client">;
type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

/** Every page that renders any member's public custom fields. */
export const PROFILE_FIELDS_PAGE_CACHE_TAG = "core:profile-fields";

/** Pages that render one member's public custom fields. */
export const profileFieldsUserPageCacheTag = (userId: number): string =>
  `${PROFILE_FIELDS_PAGE_CACHE_TAG}:user:${userId}`;

/**
 * Drops cached pages showing custom fields: every profile after a definition
 * changed, one member's after their answers did. Hard, so a field made private
 * is never served from an old page again. Server-only.
 */
export const invalidateProfileFieldPages = async (
  userId?: number,
): Promise<void> => {
  await invalidatePageCacheTags(
    [
      userId === undefined
        ? PROFILE_FIELDS_PAGE_CACHE_TAG
        : profileFieldsUserPageCacheTag(userId),
    ],
    { mode: "hard" },
  );
};

export const profileFieldColumns = {
  audience: core_profile_fields.audience,
  categoryId: core_profile_fields.categoryId,
  description: core_profile_fields.description,
  editableBy: core_profile_fields.editableBy,
  id: core_profile_fields.id,
  key: core_profile_fields.key,
  label: core_profile_fields.label,
  position: core_profile_fields.position,
  required: core_profile_fields.required,
  roleIds: core_profile_fields.roleIds,
  settings: core_profile_fields.settings,
  status: core_profile_fields.status,
  type: core_profile_fields.type,
  version: core_profile_fields.version,
};

/** All rows in display order, including the two account name placements. */
export const readProfileFieldLayout = async (db: ProfileFieldsDb) =>
  (
    await db
      .select({
        ...profileFieldColumns,
        categoryLabel: core_profile_field_categories.label,
        categoryPosition: core_profile_field_categories.position,
      })
      .from(core_profile_fields)
      .innerJoin(
        core_profile_field_categories,
        eq(core_profile_fields.categoryId, core_profile_field_categories.id),
      )
      .orderBy(
        asc(core_profile_field_categories.position),
        asc(core_profile_fields.categoryId),
        asc(core_profile_fields.position),
        asc(core_profile_fields.id),
      )
  ).map(({ categoryLabel, categoryPosition, ...field }) => ({
    ...field,
    category: {
      id: field.categoryId,
      label: categoryLabel,
      position: categoryPosition,
    },
  }));

/** Only custom definitions participate in answers, revisions and profile projections. */
export const readProfileFieldDefinitions = async (
  db: ProfileFieldsDb,
): Promise<ProfileFieldDefinition[]> =>
  (await readProfileFieldLayout(db)).filter(
    field => !isProfileNameKey(field.key),
  );

/** Custom fields only. Account names cannot be edited, archived or deleted here. */
export const readProfileFieldDefinition = async (
  db: ProfileFieldsDb,
  id: number,
): Promise<ProfileFieldDefinition | undefined> => {
  const [row] = await db
    .select(profileFieldColumns)
    .from(core_profile_fields)
    .where(eq(core_profile_fields.id, id))
    .limit(1);

  return row && !isProfileNameKey(row.key) ? row : undefined;
};

/** A member's stored answers, by field id. One query. Server-only. */
export const readStoredProfileFieldValues = async (
  db: ProfileFieldsDb,
  userId: number,
): Promise<Map<number, StoredProfileFieldValue>> => {
  const rows = await db
    .select({
      audience: core_profile_field_values.audience,
      fieldId: core_profile_field_values.fieldId,
      value: core_profile_field_values.value,
    })
    .from(core_profile_field_values)
    .where(eq(core_profile_field_values.userId, userId));

  return new Map(
    rows.map(row => [
      row.fieldId,
      { audience: row.audience, value: row.value },
    ]),
  );
};

/**
 * The facts a member's access to custom fields depends on, read on the server:
 * every role id they hold and whether all of them allow editing personal
 * information. Never taken from the client. Server-only.
 */
export const memberProfileFieldFacts = async (
  c: Context,
  user: { id: number; roleId: number },
): Promise<{ canEditPersonalInfo: boolean; roleIds: number[] }> => {
  const roles = await loadUserRoles(c, user);

  return {
    canEditPersonalInfo:
      roles.length > 0 && roles.every(role => role.allowEditPersonalInfo),
    roleIds: roles.map(role => role.id),
  };
};

/**
 * Runs the profile word filters over the text answers a write stores. Returns
 * the first refused field as a field error, or `null`. Server-only.
 */
export const profileFieldWordFilterError = async (
  c: Context,
  {
    definitions,
    plan,
    userId,
  }: {
    definitions: readonly ProfileFieldDefinition[];
    plan: ProfileFieldWritePlan;
    userId: number;
  },
): Promise<null | ProfileFieldError> => {
  const textTypes = new Set(["text", "textarea", "url"]);
  const byId = new Map(definitions.map(item => [item.id, item]));
  const values = Object.fromEntries(
    plan.upserts
      .filter(
        upsert =>
          typeof upsert.value === "string" &&
          textTypes.has(byId.get(upsert.fieldId)?.type ?? ""),
      )
      .map(upsert => [String(upsert.fieldId), upsert.value as string]),
  );
  if (Object.keys(values).length === 0) return null;

  const refusal = await profileTextRefusal(c, values, { userId });

  return refusal
    ? { code: "filtered", fieldId: Number(refusal.field), words: refusal.words }
    : null;
};

/** Stores a checked plan inside the caller's transaction. Server-only. */
export const commitProfileFieldPlan = async (
  tx: Tx,
  userId: number,
  plan: ProfileFieldWritePlan,
): Promise<void> => {
  if (plan.deletes.length > 0) {
    await tx
      .delete(core_profile_field_values)
      .where(
        and(
          eq(core_profile_field_values.userId, userId),
          inArray(core_profile_field_values.fieldId, plan.deletes),
        ),
      );
  }
  if (plan.upserts.length === 0) return;

  await tx
    .insert(core_profile_field_values)
    .values(plan.upserts.map(upsert => ({ ...upsert, userId })))
    .onConflictDoUpdate({
      target: [
        core_profile_field_values.userId,
        core_profile_field_values.fieldId,
      ],
      set: {
        audience: sql`excluded.audience`,
        updatedAt: new Date(),
        value: sql`excluded.value`,
        version: sql`${core_profile_field_values.version} + 1`,
      },
    });
};

/**
 * Stores the answers of a checked plan that the member doesn't have yet, inside
 * the caller's transaction, and returns their field ids. An answer they have,
 * also one saved a moment ago, stays as it is. For trusted server code such as
 * an import: it checks no permission and emits nothing. Server-only.
 *
 * Check the answers with `planProfileFieldWrite` first, as `staff` and with
 * `stored: new Map()`. A planned answer gets the audience of its field, so
 * narrow `audience` for a member who showed theirs to fewer people. Answers the
 * plan deletes are ignored. An answer the member cleared looks like one that
 * was never there, so ask your own mapping first.
 *
 * After the commit, call {@link invalidateProfileFieldPages}: with the member's
 * id, or once without it after many.
 *
 * @example
 * ```ts
 * const planned = planProfileFieldWrite({
 *   canRead: () => true,
 *   canWrite: definition => mappedFieldIds.has(definition.id),
 *   definitions: await readProfileFieldDefinitions(tx),
 *   isRequired: () => false,
 *   stored: new Map(),
 *   write: { values: { [fieldId]: "https://example.com" } },
 *   writer: "staff",
 * });
 * if (!planned.ok) return report(planned.errors);
 *
 * const stored = await insertMissingProfileAnswers(tx, userId, {
 *   ...planned.plan,
 *   upserts: planned.plan.upserts.map(answer => ({
 *     ...answer,
 *     audience: narrowerProfileFieldAudience(answer.audience, "owner"),
 *   })),
 * });
 * ```
 */
export const insertMissingProfileAnswers = async (
  tx: ProfileFieldsDb,
  userId: number,
  { upserts }: Pick<ProfileFieldWritePlan, "upserts">,
): Promise<number[]> => {
  if (upserts.length === 0) return [];
  const rows = await tx
    .insert(core_profile_field_values)
    .values(upserts.map(answer => ({ ...answer, userId })))
    .onConflictDoNothing()
    .returning({ fieldId: core_profile_field_values.fieldId });

  return rows.map(({ fieldId }) => fieldId);
};
