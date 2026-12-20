import { z } from "@hono/zod-openapi";
import { and, asc, count, eq, inArray, sql } from "drizzle-orm";
import { randomBytes } from "node:crypto";

import type {
  ProfileFieldAudience,
  ProfileFieldDefinition,
  ProfileFieldSettingsInput,
  ProfileFieldType,
} from "@/lib/profile-fields/contract";
import type { ProfileFieldsDb } from "@/lib/profile-fields/service.server";

import {
  core_profile_field_categories as categories,
  core_profile_field_values,
} from "@/database/profile-fields";
import { core_roles } from "@/database/roles";
import { multiLangAuditLabel } from "@/lib/audit/labels";
import {
  PROFILE_FIELD_AUDIENCES,
  PROFILE_FIELD_STATUSES,
} from "@/lib/profile-fields/contract";
import { normalizeProfileFieldSettings } from "@/lib/profile-fields/definitions";
import { profileFieldAudienceRank } from "@/lib/profile-fields/policy";

export const LOCK_PROFILE_FIELDS = sql`lock table core_profile_fields in share row exclusive mode`;

/** Called under the field lock so a concurrent delete cannot orphan a field. */
export const resolveFieldCategory = async (
  tx: ProfileFieldsDb,
  categoryId?: number,
) => {
  const [row] = await tx
    .select({ id: categories.id })
    .from(categories)
    .where(categoryId === undefined ? undefined : eq(categories.id, categoryId))
    .orderBy(asc(categories.position), asc(categories.id))
    .limit(1);
  return row?.id;
};

export const idParams = z.object({
  id: z.coerce.number().int().positive().openapi({ example: 1 }),
});

export const errorSchema = z.object({ error: z.string() });

export const json = <T extends z.ZodType>(schema: T, description: string) => ({
  content: { "application/json": { schema } },
  description,
});

/** The list filter: everything but archived, or only archived. */
export const PROFILE_FIELD_LIST_VIEWS = ["current", "archived"] as const;

export const listedStatuses = (
  view: (typeof PROFILE_FIELD_LIST_VIEWS)[number],
) =>
  view === "archived"
    ? (["archived"] as const)
    : PROFILE_FIELD_STATUSES.filter(status => status !== "archived");

export const newOptionId = (): string =>
  `opt_${randomBytes(5).toString("hex")}`;

/** Normalizes per-type options, or names the problem. */
export const settingsFor = (
  type: ProfileFieldType,
  input: ProfileFieldSettingsInput,
  previous?: ProfileFieldDefinition["settings"],
) => normalizeProfileFieldSettings(type, input, { newOptionId, previous });

/** Drops role ids that no longer exist, so a stale id never grants eligibility. */
export const knownRoleIds = async (
  db: ProfileFieldsDb,
  roleIds: readonly number[],
): Promise<number[]> => {
  const unique = [...new Set(roleIds)];
  if (unique.length === 0) return [];
  const rows = await db
    .select({ id: core_roles.id })
    .from(core_roles)
    .where(inArray(core_roles.id, unique));
  const known = new Set(rows.map(row => row.id));

  return unique.filter(id => known.has(id)).sort((a, b) => a - b);
};

/** How many members answered each field, one grouped query. */
export const answerCounts = async (
  db: ProfileFieldsDb,
  fieldIds: readonly number[],
): Promise<Map<number, number>> => {
  if (fieldIds.length === 0) return new Map();
  const rows = await db
    .select({
      fieldId: core_profile_field_values.fieldId,
      total: count(),
    })
    .from(core_profile_field_values)
    .where(inArray(core_profile_field_values.fieldId, [...fieldIds]))
    .groupBy(core_profile_field_values.fieldId);

  return new Map(rows.map(row => [row.fieldId, row.total]));
};

/** Answers that hold any of `optionIds`. */
export const answersHoldingOptions = async (
  db: ProfileFieldsDb,
  fieldId: number,
  optionIds: readonly string[],
): Promise<number> => {
  if (optionIds.length === 0) return 0;
  const [row] = await db
    .select({ total: count() })
    .from(core_profile_field_values)
    .where(
      and(
        eq(core_profile_field_values.fieldId, fieldId),
        sql`jsonb_exists_any(${core_profile_field_values.value}, array[${sql.join(
          optionIds.map(id => sql`${id}`),
          sql`, `,
        )}]::text[])`,
      ),
    );

  return row?.total ?? 0;
};

/**
 * Answers stored under an audience narrower than `audience`: after widening,
 * these stay private until each member confirms.
 */
export const answersNarrowerThan = async (
  db: ProfileFieldsDb,
  fieldId: number,
  audience: ProfileFieldAudience,
): Promise<number> => {
  const narrower = PROFILE_FIELD_AUDIENCES.filter(
    item => profileFieldAudienceRank(item) < profileFieldAudienceRank(audience),
  );
  if (narrower.length === 0) return 0;
  const [row] = await db
    .select({ total: count() })
    .from(core_profile_field_values)
    .where(
      and(
        eq(core_profile_field_values.fieldId, fieldId),
        inArray(core_profile_field_values.audience, narrower),
      ),
    );

  return row?.total ?? 0;
};

/** The definition fields an audit entry may record: never answers. */
export const auditableDefinition = (
  definition: Pick<
    ProfileFieldDefinition,
    | "audience"
    | "categoryId"
    | "editableBy"
    | "required"
    | "roleIds"
    | "status"
    | "type"
  > & { label: ProfileFieldDefinition["label"] },
) => ({
  audience: definition.audience,
  categoryId: definition.categoryId,
  editableBy: definition.editableBy,
  label: multiLangAuditLabel(definition.label),
  required: definition.required,
  roleIds: definition.roleIds.join(","),
  status: definition.status,
  type: definition.type,
});
