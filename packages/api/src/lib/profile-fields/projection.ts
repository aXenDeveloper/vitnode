import { z } from "zod";

import type { MultiLangValue } from "@/lib/helpers/multi-lang";

import type {
  ProfileFieldAudience,
  ProfileFieldCategory,
  ProfileFieldDefinition,
  ProfileFieldType,
  ProfileFieldValue,
} from "./contract";
import type { ProfileFieldViewer } from "./policy";
import type { StoredProfileFieldValue } from "./write";

import {
  PROFILE_FIELD_AUDIENCES,
  PROFILE_FIELD_TYPES,
  profileFieldCategorySchema,
} from "./contract";
import { isChoiceProfileField } from "./definitions";
import {
  canViewProfileFieldAudience,
  effectiveProfileFieldAudience,
  isEligibleForProfileField,
} from "./policy";
import { isEmptyProfileFieldValue } from "./values";

const langValue = z.array(
  z.object({ languageCode: z.string(), value: z.string() }),
);

/** One answer as a profile shows it: label, value and the choices it names. */
export const profileFieldDisplaySchema = z.object({
  category: profileFieldCategorySchema.optional(),
  id: z.number().int(),
  key: z.string(),
  /** Display order, to merge public and viewer-only answers. */
  position: z.number().int(),
  type: z.enum(PROFILE_FIELD_TYPES),
  label: langValue,
  value: z.union([z.boolean(), z.number(), z.string(), z.array(z.string())]),
  /** Who can see this answer, so the owner can tell what is public. */
  audience: z.enum(PROFILE_FIELD_AUDIENCES),
  /** Only the choices the answer holds, archived ones included. */
  choices: z.array(z.object({ id: z.string(), label: langValue })),
});

export interface ProfileFieldDisplay {
  audience: ProfileFieldAudience;
  category?: ProfileFieldCategory;
  choices: { id: string; label: MultiLangValue }[];
  id: number;
  key: string;
  label: MultiLangValue;
  position: number;
  type: ProfileFieldType;
  value: ProfileFieldValue;
}

/**
 * The answers `viewer` may see on a member's profile, in field order: active
 * fields the member is eligible for, with a non-empty answer whose effective
 * audience reaches the viewer. Universal.
 */
export const projectProfileFields = ({
  definitions,
  memberRoleIds,
  stored,
  viewer,
}: {
  definitions: readonly ProfileFieldDefinition[];
  memberRoleIds: readonly number[];
  stored: ReadonlyMap<number, StoredProfileFieldValue>;
  viewer: ProfileFieldViewer;
}): ProfileFieldDisplay[] =>
  [...definitions]
    .sort(
      (a, b) =>
        (a.category?.position ?? 0) - (b.category?.position ?? 0) ||
        a.categoryId - b.categoryId ||
        a.position - b.position ||
        a.id - b.id,
    )
    .flatMap(definition => {
      const answer = stored.get(definition.id);
      if (
        !answer ||
        definition.status !== "active" ||
        isEmptyProfileFieldValue(answer.value) ||
        !isEligibleForProfileField(definition, memberRoleIds)
      ) {
        return [];
      }
      const audience = effectiveProfileFieldAudience(
        definition.audience,
        answer.audience,
      );
      if (!canViewProfileFieldAudience(viewer, audience)) return [];

      const held = new Set(
        Array.isArray(answer.value)
          ? answer.value
          : typeof answer.value === "string"
            ? [answer.value]
            : [],
      );
      const choices = isChoiceProfileField(definition.type)
        ? (definition.settings.options ?? [])
            .filter(option => held.has(option.id))
            .map(option => ({ id: option.id, label: option.label }))
        : [];

      return [
        {
          audience,
          category: definition.category,
          choices,
          id: definition.id,
          key: definition.key,
          label: definition.label,
          position: definition.position,
          type: definition.type,
          value: answer.value,
        },
      ];
    });
