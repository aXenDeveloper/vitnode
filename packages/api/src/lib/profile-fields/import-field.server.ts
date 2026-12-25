import type { Context } from "hono";

import { inArray } from "drizzle-orm";
import { z } from "zod";

import { core_roles } from "@/database/roles";
import { AUDIT_SYSTEM_ACTOR } from "@/lib/audit/context";
import {
  importInputIssue,
  importLanguageProblems,
  zodImportedText,
} from "@/lib/import-input";
import { newOptionId } from "@/modules/admin/profile-fields/lib/definition-input";
import { insertProfileField } from "@/modules/admin/profile-fields/lib/insert-field";

import {
  isProfileFieldDate,
  namespacedProfileFieldKey,
  PROFILE_FIELD_AUDIENCES,
  PROFILE_FIELD_EDITORS,
  PROFILE_FIELD_LIMITS,
  PROFILE_FIELD_TYPES,
  profileFieldKeyProblem,
  type ProfileFieldSettingsInput,
} from "./contract";
import { normalizeProfileFieldSettings } from "./definitions";

/**
 * Why a field wasn't imported.
 *
 * - `invalid`: a value of the wrong type or out of its range, a language,
 *   choice or role named twice, or a choice field without a choice to pick.
 * - `setting_required`: a setting without a safe default is missing. Decide it.
 * - `not_allowed`: a key VitNode has nothing for, such as `searchable`,
 *   `showAtSignUp`, a pattern, or a limit of another type.
 * - `type_unsupported`: VitNode has no such type.
 * - `incompatible`: two settings that contradict each other.
 * - `key_reserved`: the key would shadow a built-in field.
 * - `key_taken`: a field has the key. `fieldId` names it.
 * - `language_unknown`, `language_disabled`: the app doesn't have the language,
 *   or its config turns it off.
 * - `role_unknown`: a role in `roleIds` doesn't exist.
 * - `category_unknown`: no such category.
 * - `limit_reached`: the site has 50 custom fields already.
 * - `transaction_required`: `tx` is the database, not a transaction.
 */
export type ProfileFieldImportErrorCode =
  | "category_unknown"
  | "incompatible"
  | "invalid"
  | "key_reserved"
  | "key_taken"
  | "language_disabled"
  | "language_unknown"
  | "limit_reached"
  | "not_allowed"
  | "role_unknown"
  | "setting_required"
  | "transaction_required"
  | "type_unsupported";

/**
 * A field was refused. Thrown before anything is written, so the caller's
 * transaction stays usable.
 */
export class ProfileFieldImportError extends Error {
  constructor(
    code: ProfileFieldImportErrorCode,
    message: string,
    {
      field = null,
      fieldId = null,
      roleIds = [],
    }: {
      field?: null | string;
      fieldId?: null | number;
      roleIds?: readonly number[];
    } = {},
  ) {
    super(message);
    this.name = "ProfileFieldImportError";
    this.code = code;
    this.field = field;
    this.fieldId = fieldId;
    this.roleIds = roleIds;
  }

  readonly code: ProfileFieldImportErrorCode;
  /** The refused key, such as `audience` or `settings.options.0.label`. */
  readonly field: null | string;
  /**
   * With `key_taken`, the field that has the key. It is no proof that both mean
   * the same thing.
   */
  readonly fieldId: null | number;
  /** With `role_unknown`, the roles that don't exist. */
  readonly roleIds: readonly number[];
}

const words = (max: number) =>
  z
    .array(
      z.strictObject({
        languageCode: z.string().min(1).max(32),
        value: zodImportedText(max),
      }),
    )
    .max(64)
    .refine(
      entries =>
        new Set(entries.map(({ languageCode }) => languageCode)).size ===
        entries.length,
      "names a language twice",
    );

const id = z.number().int().positive().max(2_147_483_647);
const bound = z
  .number()
  .int()
  .min(PROFILE_FIELD_LIMITS.integerMin)
  .max(PROFILE_FIELD_LIMITS.integerMax)
  .nullable();
const day = z
  .string()
  .refine(isProfileFieldDate, "isn't a calendar day, YYYY-MM-DD")
  .nullable();
const options = z
  .array(
    z.strictObject({
      /** No new answer may pick it, and answers that hold it still show it. */
      archived: z.boolean(),
      label: words(PROFILE_FIELD_LIMITS.optionLabelMaxLength).min(1),
      /** Your own id of the choice. It is returned with the new one, not stored. */
      sourceId: z.string().min(1).max(255),
    }),
  )
  .min(1)
  .max(PROFILE_FIELD_LIMITS.maxOptions)
  .refine(
    items =>
      new Set(items.map(({ sourceId }) => sourceId)).size === items.length,
    "names a choice twice",
  );

const common = {
  audience: z.enum(PROFILE_FIELD_AUDIENCES),
  categoryId: id,
  description: words(PROFILE_FIELD_LIMITS.descriptionMaxLength).default([]),
  editableBy: z.enum(PROFILE_FIELD_EDITORS),
  key: z.string(),
  label: words(PROFILE_FIELD_LIMITS.labelMaxLength).min(1),
  required: z.boolean(),
  roleIds: z
    .array(id)
    .max(PROFILE_FIELD_LIMITS.maxRoles)
    .refine(ids => new Set(ids).size === ids.length, "names a role twice"),
  status: z.enum(["active", "disabled"]),
};
const textSettings = (max: number) =>
  z.strictObject({ maxLength: z.number().int().min(1).max(max) });

const inputSchema = z.discriminatedUnion("type", [
  z.strictObject({
    ...common,
    settings: textSettings(PROFILE_FIELD_LIMITS.textMaxLength),
    type: z.literal("text"),
  }),
  z.strictObject({
    ...common,
    settings: textSettings(PROFILE_FIELD_LIMITS.textareaMaxLength),
    type: z.literal("textarea"),
  }),
  z.strictObject({
    ...common,
    settings: z.strictObject({ maxValue: bound, minValue: bound }),
    type: z.literal("integer"),
  }),
  z.strictObject({
    ...common,
    settings: z.strictObject({ maxDate: day, minDate: day }),
    type: z.literal("date"),
  }),
  z.strictObject({
    ...common,
    settings: z.strictObject({ options }),
    type: z.literal("select"),
  }),
  z.strictObject({
    ...common,
    settings: z.strictObject({
      maxSelections: z
        .number()
        .int()
        .min(1)
        .max(PROFILE_FIELD_LIMITS.maxOptions)
        .nullable(),
      options,
    }),
    type: z.literal("multiselect"),
  }),
  z.strictObject({
    ...common,
    settings: z.strictObject({}).optional(),
    type: z.enum(["checkbox", "url"]),
  }),
]);

/**
 * A profile field of another system, as {@link insertImportedProfileField}
 * takes it. Everything that decides who sees or fills in the field, and every
 * limit, has to be said: only `description` can be left out.
 *
 * | Key | Meaning |
 * | --- | --- |
 * | `key` | The part after `custom.`: 2 to 40 lowercase letters, digits and `_`, starting with a letter |
 * | `type` | One of `PROFILE_FIELD_TYPES` |
 * | `label`, `description` | Plain text per language the app has |
 * | `categoryId` | A `core_profile_field_categories` id |
 * | `audience` | The widest group an answer can be shown to |
 * | `editableBy` | `member`, or `staff` only |
 * | `required` | Whether members can't save their profile settings without an answer |
 * | `roleIds` | Roles that have the field, `[]` for every member |
 * | `status` | `active`, or `disabled` to hide it for now |
 * | `settings` | The limits of the type, with `null` for none |
 */
export type ImportedProfileField = z.input<typeof inputSchema>;

export interface ImportedProfileFieldResult {
  /** The `core_profile_fields` id. Always a new one: store it in your mapping. */
  fieldId: number;
  /** The stored key, such as `custom.website`. */
  key: string;
  /**
   * What each choice became, in display order. An answer holds `optionId`.
   * Empty for a type without choices.
   */
  options: { optionId: string; sourceId: string }[];
}

const isMissing = (input: unknown, path: readonly PropertyKey[]): boolean => {
  let value = input;
  for (const key of path) {
    if (typeof value !== "object" || value === null) return false;
    value = Reflect.get(value, key);
  }

  return value === undefined;
};

const parseField = (input: ImportedProfileField) => {
  const type: unknown = (input as null | undefined | { type?: unknown })?.type;
  if (
    type !== undefined &&
    !PROFILE_FIELD_TYPES.some(supported => supported === type)
  ) {
    throw new ProfileFieldImportError(
      "type_unsupported",
      "VitNode has no profile field of this type.",
      { field: "type" },
    );
  }

  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) {
    const { field, message, unknownKey } = importInputIssue(parsed.error);
    if (unknownKey) {
      throw new ProfileFieldImportError(
        "not_allowed",
        `An imported profile field of this type can't set "${field}".`,
        { field },
      );
    }
    if (field && isMissing(input, parsed.error.issues[0].path)) {
      throw new ProfileFieldImportError(
        "setting_required",
        `Say what "${field}" of the imported profile field is.`,
        { field },
      );
    }
    throw new ProfileFieldImportError(
      "invalid",
      `"${field}" of the imported profile field: ${message}`,
      { field: field || null },
    );
  }

  const field = parsed.data;
  const keyProblem = profileFieldKeyProblem(field.key);
  if (keyProblem) {
    throw new ProfileFieldImportError(
      keyProblem === "reserved" ? "key_reserved" : "invalid",
      keyProblem === "reserved"
        ? "This key would shadow a built-in field."
        : '"key" of the imported profile field: must be 2 to 40 lowercase letters, digits and _, starting with a letter',
      { field: "key" },
    );
  }
  if (field.audience === "staff" && field.editableBy === "member") {
    throw new ProfileFieldImportError(
      "incompatible",
      "Members can't fill in a field that only staff see.",
      { field: "editableBy" },
    );
  }
  if (field.required && field.editableBy === "staff") {
    throw new ProfileFieldImportError(
      "incompatible",
      "Only a field that members fill in can be required.",
      { field: "required" },
    );
  }

  return field;
};

type ParsedField = ReturnType<typeof parseField>;

/** The stored settings, and what each choice became. */
const settingsOf = (field: ParsedField) => {
  let input: ProfileFieldSettingsInput = {};
  let mapping: ImportedProfileFieldResult["options"] = [];
  if (field.type === "select" || field.type === "multiselect") {
    const choices = field.settings.options.map(({ sourceId, ...option }) => ({
      ...option,
      id: newOptionId(),
      sourceId,
    }));
    mapping = choices.map(choice => ({
      optionId: choice.id,
      sourceId: choice.sourceId,
    }));
    input = {
      options: choices.map(({ archived, id: optionId, label }) => ({
        archived,
        id: optionId,
        label,
      })),
    };
    if (field.type === "multiselect" && field.settings.maxSelections !== null) {
      input.maxSelections = field.settings.maxSelections;
    }
  } else if (field.settings) {
    input = field.settings;
  }

  const normalized = normalizeProfileFieldSettings(field.type, input, {
    newOptionId,
  });
  if (!normalized.ok) {
    throw new ProfileFieldImportError(
      "invalid",
      normalized.error === "options_required"
        ? "Every choice is archived, so nobody could answer."
        : "The smallest allowed value is above the largest.",
      {
        field:
          normalized.error === "options_required"
            ? "settings.options"
            : "settings",
      },
    );
  }

  return { mapping, settings: normalized.settings };
};

type Db = Omit<Context["var"]["db"], "$client">;

const assertLanguages = async (
  c: Context,
  tx: Db,
  field: ParsedField,
): Promise<void> => {
  const choices =
    field.type === "select" || field.type === "multiselect"
      ? field.settings.options
      : [];
  const named = [
    { entries: field.label, path: "label" },
    { entries: field.description, path: "description" },
    ...choices.map(({ label }, index) => ({
      entries: label,
      path: `settings.options.${index}.label`,
    })),
  ].flatMap(({ entries, path }) =>
    entries.map(({ languageCode }, index) => ({
      code: languageCode,
      field: `${path}.${index}.languageCode`,
    })),
  );
  const problems = await importLanguageProblems(
    c,
    tx,
    named.map(({ code }) => code),
  );
  for (const { code, field: path } of named) {
    const problem = problems.get(code);
    if (problem) {
      throw new ProfileFieldImportError(problem.code, problem.message, {
        field: path,
      });
    }
  }
};

/**
 * An unknown role is refused, never left out: without its last role a field
 * would belong to everybody.
 */
const assertRoles = async (
  tx: Db,
  roleIds: readonly number[],
): Promise<void> => {
  if (roleIds.length === 0) return;
  const roles = await tx
    .select({ id: core_roles.id })
    .from(core_roles)
    .where(inArray(core_roles.id, [...roleIds]))
    .for("share");
  const missing = roleIds.filter(
    roleId => !roles.some(role => role.id === roleId),
  );
  if (missing.length > 0) {
    throw new ProfileFieldImportError(
      "role_unknown",
      `The app has no such role: ${missing.join(", ")}.`,
      { field: "roleIds", roleIds: missing },
    );
  }
};

/**
 * Creates a custom profile field from another system inside the caller's
 * transaction, at the end of the list, with its Activity Logs entry. For
 * trusted server code, such as an import script: it checks no permission.
 * Server-only.
 *
 * It always creates. Keep your own mapping, look there first, and write the new
 * id and `options` to it in the same transaction. A key that is taken is
 * refused, never reused: that field may be shown to more people.
 *
 * Nothing about access is guessed. A missing setting is refused with
 * `setting_required`, and nothing is dropped or adjusted to fit. VitNode never
 * asks for a field at sign-up and doesn't search answers.
 *
 * No event is emitted, so plugins that listen to `profile_field.created` don't
 * hear about it. The entry in Activity Logs is the system's, dated now.
 *
 * Until your transaction ends, everybody who changes a profile field waits. A
 * new field has no answers, so no cached page has to be dropped.
 *
 * To store answers in the same transaction, read the definition with
 * `readProfileFieldDefinitions(tx)`, check them with `planProfileFieldWrite`
 * and store them with `insertMissingProfileAnswers`.
 *
 * @throws {ProfileFieldImportError} Before anything is written.
 *
 * @example
 * ```ts
 * import { insertImportedProfileField } from "@vitnode/api/lib/profile-fields/import-field.server";
 *
 * await c.get("db").transaction(async tx => {
 *   const field = await insertImportedProfileField(c, tx, {
 *     audience: "members",
 *     categoryId: 1,
 *     editableBy: "member",
 *     key: "platform",
 *     label: [{ languageCode: "en", value: "Platform" }],
 *     required: false,
 *     roleIds: [],
 *     settings: {
 *       options: [
 *         { archived: false, label: [{ languageCode: "en", value: "PC" }], sourceId: "0" },
 *         { archived: true, label: [{ languageCode: "en", value: "Amiga" }], sourceId: "1" },
 *       ],
 *     },
 *     status: "active",
 *     type: "select",
 *   });
 *   await tx.insert(archive_fields).values({
 *     fieldId: field.fieldId,
 *     options: field.options, // [{ optionId: "opt_9f…", sourceId: "0" }, …]
 *     sourceId: "field:7",
 *   });
 * });
 * ```
 */
export const insertImportedProfileField = async (
  c: Context,
  tx: Db,
  input: ImportedProfileField,
): Promise<ImportedProfileFieldResult> => {
  if (!("rollback" in tx)) {
    throw new ProfileFieldImportError(
      "transaction_required",
      "Pass the transaction, not the database.",
    );
  }
  const field = parseField(input);
  const { mapping, settings } = settingsOf(field);
  await assertLanguages(c, tx, field);
  await assertRoles(tx, field.roleIds);

  const key = namespacedProfileFieldKey(field.key);
  const created = await insertProfileField(c, tx, {
    audience: field.audience,
    audit: {
      actor: AUDIT_SYSTEM_ACTOR,
      area: "system",
      metadata: { imported: true },
    },
    categoryId: field.categoryId,
    description: field.description,
    editableBy: field.editableBy,
    key,
    label: field.label,
    required: field.required,
    roleIds: [...field.roleIds].sort((a, b) => a - b),
    settings,
    status: field.status,
    type: field.type,
  });
  if (!("error" in created)) {
    return { fieldId: created.id, key, options: mapping };
  }
  if (created.error === "key_taken") {
    throw new ProfileFieldImportError(
      "key_taken",
      "Another profile field has this key.",
      { field: "key", fieldId: created.fieldId },
    );
  }
  throw created.error === "category_missing"
    ? new ProfileFieldImportError(
        "category_unknown",
        "The app has no such profile field category.",
        { field: "categoryId" },
      )
    : new ProfileFieldImportError(
        "limit_reached",
        `The app has ${PROFILE_FIELD_LIMITS.maxFields} custom profile fields already.`,
      );
};
