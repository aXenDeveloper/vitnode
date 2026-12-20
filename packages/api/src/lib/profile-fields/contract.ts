import { z } from "zod";

import type { MultiLangValue } from "@/lib/helpers/multi-lang";

/**
 * Custom profile field contract shared by the API and the React side.
 * Browser-safe: no database or server imports.
 */

/** Layout-only rows. The account owns the values, validation and visibility. */
export const PROFILE_NAME_KEYS = ["firstName", "lastName"] as const;
export type ProfileNameKey = (typeof PROFILE_NAME_KEYS)[number];

export const isProfileNameKey = (key: string): key is ProfileNameKey =>
  key === "firstName" || key === "lastName";

/** Every control a custom profile field can render as. */
export const PROFILE_FIELD_TYPES = [
  "text",
  "textarea",
  "url",
  "integer",
  "date",
  "checkbox",
  "select",
  "multiselect",
] as const;

export type ProfileFieldType = (typeof PROFILE_FIELD_TYPES)[number];

/**
 * Who may read an answer, widest first. `public` includes guests, `members`
 * any signed-in account, `owner` the member and authorized staff, `staff`
 * only staff holding `users:can_view_profile_fields` in the AdminCP.
 */
export const PROFILE_FIELD_AUDIENCES = [
  "public",
  "members",
  "owner",
  "staff",
] as const;

export type ProfileFieldAudience = (typeof PROFILE_FIELD_AUDIENCES)[number];

/** Who fills the field in: the member (staff may too) or staff only. */
export const PROFILE_FIELD_EDITORS = ["member", "staff"] as const;

export type ProfileFieldEditor = (typeof PROFILE_FIELD_EDITORS)[number];

/**
 * `active` fields show everywhere; `disabled` ones are hidden from members and
 * profiles but keep their answers; `archived` ones leave the main list too and
 * can be restored or permanently deleted.
 */
export const PROFILE_FIELD_STATUSES = [
  "active",
  "disabled",
  "archived",
] as const;

export type ProfileFieldStatus = (typeof PROFILE_FIELD_STATUSES)[number];

/** Upper bounds every definition and answer is checked against. */
export const PROFILE_FIELD_LIMITS = {
  /** Definitions an install may hold, archived ones included. */
  maxFields: 50,
  maxCategories: 50,
  keyMinLength: 2,
  keyMaxLength: 40,
  labelMaxLength: 100,
  descriptionMaxLength: 300,
  maxOptions: 50,
  optionLabelMaxLength: 100,
  /** Ceiling for a short text field's own `maxLength`. */
  textMaxLength: 255,
  textDefaultMaxLength: 100,
  /** Ceiling for a multiline field's own `maxLength`. */
  textareaMaxLength: 2000,
  textareaDefaultMaxLength: 500,
  urlMaxLength: 2048,
  integerMin: -2_147_483_647,
  integerMax: 2_147_483_647,
  maxRoles: 100,
  /** Definitions per page in the AdminCP list. */
  pageSizeMax: 100,
} as const;

/** The namespace every AdminCP-created key lives in: `custom.website`. */
export const PROFILE_FIELD_KEY_NAMESPACE = "custom";

/** The part of a key an admin types: lowercase letters, digits and `_`. */
export const PROFILE_FIELD_KEY_PATTERN = /^[a-z][a-z0-9_]*$/;

/**
 * Keys that would shadow built-in identity or account fields, or that are
 * unsafe as object keys in exports and JSON. Compared without `_`.
 */
export const RESERVED_PROFILE_FIELD_KEYS: ReadonlySet<string> = new Set(
  [
    "id",
    "user",
    "users",
    "name",
    "name_code",
    "username",
    "nickname",
    "display_name",
    "full_name",
    "email",
    "password",
    "first_name",
    "last_name",
    "real_name",
    "show_real_name",
    "phone",
    "headline",
    "time_zone",
    "language",
    "birthday",
    "newsletter",
    "avatar",
    "cover",
    "role",
    "roles",
    "staff",
    "admin",
    "moderator",
    "session",
    "token",
    "__proto__",
    "constructor",
    "prototype",
    "to_string",
    "value_of",
    "has_own_property",
    "is_prototype_of",
    "property_is_enumerable",
    "to_locale_string",
  ].map(key => key.replaceAll("_", "")),
);

/** Why a proposed key cannot be used, or `null` when it can. */
export const profileFieldKeyProblem = (
  slug: string,
): "invalid" | "reserved" | null => {
  if (
    slug.length < PROFILE_FIELD_LIMITS.keyMinLength ||
    slug.length > PROFILE_FIELD_LIMITS.keyMaxLength ||
    !PROFILE_FIELD_KEY_PATTERN.test(slug)
  ) {
    return "invalid";
  }

  return RESERVED_PROFILE_FIELD_KEYS.has(slug.replaceAll("_", ""))
    ? "reserved"
    : null;
};

/** `website` → `custom.website`: the immutable key stored and exported. */
export const namespacedProfileFieldKey = (slug: string): string =>
  `${PROFILE_FIELD_KEY_NAMESPACE}.${slug}`;

/** A choice of a select or multi-select field. Its `id` never changes. */
export interface ProfileFieldOption {
  /** Hidden from new answers; answers that already hold it still show it. */
  archived: boolean;
  id: string;
  label: MultiLangValue;
}

/**
 * Per-type validation options. Only the ones that apply to the definition's
 * type are stored; the rest are left out.
 */
export interface ProfileFieldSettings {
  /** `date`: the latest allowed day, `YYYY-MM-DD`. */
  maxDate?: null | string;
  /** `text` and `textarea`: the longest answer, in characters. */
  maxLength?: number;
  /** `multiselect`: how many choices one answer may hold. */
  maxSelections?: number;
  /** `integer`: the largest allowed number. */
  maxValue?: null | number;
  /** `date`: the earliest allowed day, `YYYY-MM-DD`. */
  minDate?: null | string;
  /** `integer`: the smallest allowed number. */
  minValue?: null | number;
  /** `select` and `multiselect`: the choices, in display order. */
  options?: ProfileFieldOption[];
}

/** One stored definition, as the AdminCP and the member form read it. */
export interface ProfileFieldDefinition {
  audience: ProfileFieldAudience;
  /** Resolved for member and staff forms, including the category display order. */
  category?: ProfileFieldCategory;
  categoryId: number;
  description: MultiLangValue;
  editableBy: ProfileFieldEditor;
  id: number;
  /** Immutable, namespaced: `custom.website`. */
  key: string;
  label: MultiLangValue;
  position: number;
  required: boolean;
  /** Roles whose members have the field; empty means every role. */
  roleIds: number[];
  settings: ProfileFieldSettings;
  status: ProfileFieldStatus;
  type: ProfileFieldType;
  /** Bumped by every change except reordering. */
  version: number;
}

/** A stored answer: text, a number, a day, a checkbox or option ids. */
export type ProfileFieldValue = boolean | number | string | string[];

/** Calendar day without a time or time zone. */
export const PROFILE_FIELD_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export const isProfileFieldDate = (value: string): boolean => {
  if (!PROFILE_FIELD_DATE_PATTERN.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);

  return (
    !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
  );
};

export const PROFILE_FIELD_OPTION_ID_PATTERN = /^[a-z0-9_-]{1,32}$/;

const multiLang = (max: number, min = 0) =>
  z
    .array(
      z.object({
        languageCode: z.string().min(1).max(32),
        value: z.string().trim().max(max),
      }),
    )
    .max(64)
    .transform(items => items.filter(item => item.value.length >= min));

const nonEmptyMultiLang = (max: number) =>
  multiLang(max, 1).refine(items => items.length > 0, {
    message: "required",
  });

/** Translated name supplied when creating or editing a category. */
export const profileFieldCategoryInputSchema = z.object({
  label: nonEmptyMultiLang(PROFILE_FIELD_LIMITS.labelMaxLength),
});

/** A category can exist before its first field is added. */
export const profileFieldCategorySchema = z.object({
  id: z.number().int(),
  label: z.array(z.object({ languageCode: z.string(), value: z.string() })),
  position: z.number().int(),
});
export type ProfileFieldCategory = z.infer<typeof profileFieldCategorySchema>;

export const profileFieldOptionInputSchema = z.object({
  /** Leave out for a new choice; the API assigns one. */
  id: z.string().regex(PROFILE_FIELD_OPTION_ID_PATTERN).optional(),
  label: nonEmptyMultiLang(PROFILE_FIELD_LIMITS.optionLabelMaxLength),
  archived: z.boolean().default(false),
});

export type ProfileFieldOptionInput = z.input<
  typeof profileFieldOptionInputSchema
>;

const dateOrNull = z
  .string()
  .refine(isProfileFieldDate, { message: "invalid_date" })
  .nullable();

const intOrNull = z
  .number()
  .int()
  .min(PROFILE_FIELD_LIMITS.integerMin)
  .max(PROFILE_FIELD_LIMITS.integerMax)
  .nullable();

/** Every per-type option at once; the API keeps the ones the type uses. */
export const profileFieldSettingsInputSchema = z.object({
  maxLength: z
    .number()
    .int()
    .min(1)
    .max(PROFILE_FIELD_LIMITS.textareaMaxLength)
    .optional(),
  minValue: intOrNull.optional(),
  maxValue: intOrNull.optional(),
  minDate: dateOrNull.optional(),
  maxDate: dateOrNull.optional(),
  options: z
    .array(profileFieldOptionInputSchema)
    .max(PROFILE_FIELD_LIMITS.maxOptions)
    .optional(),
  maxSelections: z
    .number()
    .int()
    .min(1)
    .max(PROFILE_FIELD_LIMITS.maxOptions)
    .optional(),
});

export type ProfileFieldSettingsInput = z.input<
  typeof profileFieldSettingsInputSchema
>;

/** The editable parts of a definition; `key` and `type` are set on create. */
export const profileFieldUpdateInputSchema = z.object({
  /** Omit to keep the current category, or use the first category on create. */
  categoryId: z.number().int().positive().optional(),
  label: nonEmptyMultiLang(PROFILE_FIELD_LIMITS.labelMaxLength),
  description: multiLang(PROFILE_FIELD_LIMITS.descriptionMaxLength, 1),
  audience: z.enum(PROFILE_FIELD_AUDIENCES),
  editableBy: z.enum(PROFILE_FIELD_EDITORS),
  required: z.boolean(),
  roleIds: z
    .array(z.number().int().positive())
    .max(PROFILE_FIELD_LIMITS.maxRoles),
  status: z.enum(["active", "disabled"]),
  settings: profileFieldSettingsInputSchema,
  /** A new type; refused once the field has answers, except text → multiline. */
  type: z.enum(PROFILE_FIELD_TYPES).optional(),
  /** Required to widen `audience`; old answers stay private until re-confirmed. */
  confirmWiden: z.boolean().optional(),
});

export const profileFieldCreateInputSchema =
  profileFieldUpdateInputSchema.extend({
    /** The part after `custom.`; immutable once created. */
    key: z
      .string()
      .trim()
      .min(PROFILE_FIELD_LIMITS.keyMinLength)
      .max(PROFILE_FIELD_LIMITS.keyMaxLength),
    type: z.enum(PROFILE_FIELD_TYPES),
    audience: z.enum(PROFILE_FIELD_AUDIENCES).default("owner"),
    editableBy: z.enum(PROFILE_FIELD_EDITORS).default("member"),
    required: z.boolean().default(false),
    roleIds: z
      .array(z.number().int().positive())
      .max(PROFILE_FIELD_LIMITS.maxRoles)
      .default([]),
    status: z.enum(["active", "disabled"]).default("active"),
    description: multiLang(
      PROFILE_FIELD_LIMITS.descriptionMaxLength,
      1,
    ).default([]),
    settings: profileFieldSettingsInputSchema.default({}),
  });

export type ProfileFieldCreateInput = z.input<
  typeof profileFieldCreateInputSchema
>;
export type ProfileFieldUpdateInput = z.input<
  typeof profileFieldUpdateInputSchema
>;

/** A definition as the API returns it. */
export const profileFieldDefinitionSchema = z.object({
  categoryId: z.number().int(),
  id: z.number().int(),
  key: z.string(),
  type: z.enum(PROFILE_FIELD_TYPES),
  status: z.enum(PROFILE_FIELD_STATUSES),
  position: z.number().int(),
  version: z.number().int(),
  label: z.array(z.object({ languageCode: z.string(), value: z.string() })),
  description: z.array(
    z.object({ languageCode: z.string(), value: z.string() }),
  ),
  audience: z.enum(PROFILE_FIELD_AUDIENCES),
  editableBy: z.enum(PROFILE_FIELD_EDITORS),
  required: z.boolean(),
  roleIds: z.array(z.number().int()),
  settings: z.object({
    maxLength: z.number().int().optional(),
    minValue: z.number().int().nullable().optional(),
    maxValue: z.number().int().nullable().optional(),
    minDate: z.string().nullable().optional(),
    maxDate: z.string().nullable().optional(),
    maxSelections: z.number().int().optional(),
    options: z
      .array(
        z.object({
          id: z.string(),
          archived: z.boolean(),
          label: z.array(
            z.object({ languageCode: z.string(), value: z.string() }),
          ),
        }),
      )
      .optional(),
  }),
});

/** A stored answer on the wire. */
export const profileFieldValueSchema = z.union([
  z.boolean(),
  z.number(),
  z.string(),
  z.array(z.string()),
]);

/**
 * A member's or staff member's write: answers by definition id, plus the
 * revision of the definitions the form was built from. A missing id keeps its
 * answer; `null` clears it.
 */
export const profileFieldsWriteSchema = z.object({
  /** From the self-read or admin read; a mismatch answers `409`. */
  revision: z.string().min(1).max(64),
  values: z
    .record(
      z.string().regex(/^[1-9]\d{0,8}$/),
      profileFieldValueSchema.nullable(),
    )
    .refine(
      values => Object.keys(values).length <= PROFILE_FIELD_LIMITS.maxFields,
      { message: "too_many_fields" },
    ),
  /**
   * Fields whose audience was widened after the member answered: listed here,
   * the stored answer is shown to the field's current audience.
   */
  confirmAudience: z
    .array(z.number().int().positive())
    .max(PROFILE_FIELD_LIMITS.maxFields)
    .optional(),
});

export type ProfileFieldsWrite = z.infer<typeof profileFieldsWriteSchema>;

/** Codes a rejected answer comes back with, translated by the client. */
export const PROFILE_FIELD_VALUE_ERRORS = [
  "invalid_type",
  "too_long",
  "invalid_text",
  "invalid_url",
  "out_of_range",
  "invalid_date",
  "unknown_option",
  "archived_option",
  "duplicate_option",
  "too_many_selections",
  "required",
  "not_editable",
  "unknown_field",
  "duplicate_field",
  "filtered",
] as const;

export type ProfileFieldValueError =
  (typeof PROFILE_FIELD_VALUE_ERRORS)[number];

/** One rejected answer: which field, and why. */
export const profileFieldErrorSchema = z.object({
  fieldId: z.number().int(),
  code: z.enum(PROFILE_FIELD_VALUE_ERRORS),
  /** With `filtered`, the words a word filter refused. */
  words: z.array(z.string()).optional(),
});

export type ProfileFieldError = z.infer<typeof profileFieldErrorSchema>;
