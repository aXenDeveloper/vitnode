import { z } from "zod";

import type { ProfileFieldDefinition } from "./contract";
import type { StoredProfileFieldValue } from "./write";

import {
  PROFILE_FIELD_AUDIENCES,
  profileFieldCategorySchema,
  profileFieldDefinitionSchema,
  profileFieldValueSchema,
} from "./contract";
import {
  isEligibleForProfileField,
  isRequiredForMember,
  memberProfileFieldAccess,
  profileFieldAudienceRank,
} from "./policy";
import { isEmptyProfileFieldValue } from "./values";
import { answersShownToMember } from "./write";

/**
 * One field as an edit form needs it: its definition (choices trimmed to what
 * may be picked plus what the answer already holds), the stored answer and
 * what the editor may do with it.
 */
export const profileFieldFormFieldSchema = profileFieldDefinitionSchema
  .pick({
    audience: true,
    description: true,
    id: true,
    key: true,
    label: true,
    position: true,
    required: true,
    settings: true,
    status: true,
    type: true,
  })
  .extend({
    category: profileFieldCategorySchema.optional(),
    access: z.enum(["editable", "readonly"]),
    /** Why a read-only field cannot be edited. */
    readonlyReason: z.enum(["locked", "staff_edits"]).nullable(),
    value: profileFieldValueSchema.nullable(),
    /** The audience the stored answer was saved under. */
    savedAudience: z.enum(PROFILE_FIELD_AUDIENCES).nullable(),
    /** The field became wider after the answer was saved; it stays narrower until confirmed. */
    pendingAudience: z.boolean(),
    /** Required for this member and still unanswered. */
    missing: z.boolean(),
    /** The member's roles make them eligible (staff forms show ineligible fields too). */
    eligible: z.boolean(),
  });

export type ProfileFieldFormField = z.infer<typeof profileFieldFormFieldSchema>;

/** Self-read and staff-read response: the fields plus the revision to send back. */
export const profileFieldFormSchema = z.object({
  revision: z.string(),
  fields: z.array(profileFieldFormFieldSchema),
});

const trimChoices = (
  definition: ProfileFieldDefinition,
  stored: StoredProfileFieldValue | undefined,
): ProfileFieldDefinition["settings"] => {
  if (!definition.settings.options) return definition.settings;
  const held = new Set(
    Array.isArray(stored?.value)
      ? stored.value
      : typeof stored?.value === "string"
        ? [stored.value]
        : [],
  );

  return {
    ...definition.settings,
    options: definition.settings.options.filter(
      option => !option.archived || held.has(option.id),
    ),
  };
};

const formField = (
  definition: ProfileFieldDefinition,
  stored: StoredProfileFieldValue | undefined,
  {
    access,
    eligible,
    missing,
    readonlyReason,
  }: Pick<
    ProfileFieldFormField,
    "access" | "eligible" | "missing" | "readonlyReason"
  >,
): ProfileFieldFormField => ({
  access,
  audience: definition.audience,
  category: definition.category,
  description: definition.description,
  eligible,
  id: definition.id,
  key: definition.key,
  label: definition.label,
  position: definition.position,
  missing,
  pendingAudience: stored
    ? profileFieldAudienceRank(stored.audience) <
      profileFieldAudienceRank(definition.audience)
    : false,
  readonlyReason,
  required: definition.required,
  savedAudience: stored?.audience ?? null,
  settings: trimChoices(definition, stored),
  status: definition.status,
  type: definition.type,
  value: stored?.value ?? null,
});

/**
 * The member's own form: active fields they are eligible for, never
 * staff-only ones, each editable or read-only from server-side facts. An
 * answer staff saved while the field was staff-only reads as no answer.
 * Universal.
 */
export const memberProfileFieldForm = ({
  canEditPersonalInfo,
  definitions,
  memberRoleIds,
  stored,
}: {
  canEditPersonalInfo: boolean;
  definitions: readonly ProfileFieldDefinition[];
  memberRoleIds: readonly number[];
  stored: ReadonlyMap<number, StoredProfileFieldValue>;
}): ProfileFieldFormField[] => {
  const shown = answersShownToMember(stored);

  return definitions.flatMap(definition => {
    const access = memberProfileFieldAccess({
      canEditPersonalInfo,
      definition,
      memberRoleIds,
    });
    if (access.mode === "hidden") return [];
    const answer = shown.get(definition.id);

    return [
      formField(definition, answer, {
        access: access.mode,
        eligible: true,
        missing:
          isRequiredForMember(definition, access) &&
          isEmptyProfileFieldValue(answer?.value),
        readonlyReason: access.mode === "readonly" ? access.reason : null,
      }),
    ];
  });
};

/**
 * Authorized staff's form for one member: every field that is not archived,
 * staff-only ones included, with eligibility shown rather than enforced.
 * Universal.
 */
export const staffProfileFieldForm = ({
  canEdit,
  definitions,
  memberRoleIds,
  stored,
}: {
  canEdit: boolean;
  definitions: readonly ProfileFieldDefinition[];
  memberRoleIds: readonly number[];
  stored: ReadonlyMap<number, StoredProfileFieldValue>;
}): ProfileFieldFormField[] =>
  definitions
    .filter(definition => definition.status !== "archived")
    .map(definition =>
      formField(definition, stored.get(definition.id), {
        access: canEdit ? "editable" : "readonly",
        eligible: isEligibleForProfileField(definition, memberRoleIds),
        missing: false,
        readonlyReason: null,
      }),
    );
