import type { Context } from "hono";

import { and, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";

import { core_languages_words } from "@/database/languages";
import { AUDIT_SYSTEM_ACTOR } from "@/lib/audit/context";
import { checkColorType } from "@/lib/colors";
import { parseEmojiIcon } from "@/lib/emoji-icon";
import {
  importInputIssue,
  importLanguageProblems,
  zodImportedText,
} from "@/lib/import-input";
import { forgetUserRoles } from "@/lib/user-roles";
import {
  dailyLimitSchema,
  perItemLimitSchema,
} from "@/modules/admin/reactions/reactions.schema";
import { insertRole } from "@/modules/admin/roles/lib/insert-role";
import {
  zodNewRoleSettingsSchema,
  zodRoleEditorUploadKindsSchema,
} from "@/modules/admin/roles/roles.schema";

/**
 * Why a role wasn't imported.
 *
 * - `invalid`: a value of the wrong type or out of its range, or a language
 *   named twice.
 * - `not_allowed`: a key an import can't set, such as `root` or `requireMfa`.
 * - `limit_required`: the role may do something without a stated limit. Give the
 *   limit, with `null` for unlimited, or turn the permission off.
 * - `language_unknown`, `language_disabled`: the app doesn't have the language,
 *   or its config turns it off.
 * - `name_taken`: another role has the name in the same language.
 * - `transaction_required`: `tx` is the database, not a transaction.
 */
export type RoleImportErrorCode =
  | "invalid"
  | "language_disabled"
  | "language_unknown"
  | "limit_required"
  | "name_taken"
  | "not_allowed"
  | "transaction_required";

/**
 * A role was refused. Thrown before anything is written, so the caller's
 * transaction stays usable.
 */
export class RoleImportError extends Error {
  constructor(
    code: RoleImportErrorCode,
    message: string,
    {
      field = null,
      roleIds = [],
    }: { field?: null | string; roleIds?: readonly number[] } = {},
  ) {
    super(message);
    this.name = "RoleImportError";
    this.code = code;
    this.field = field;
    this.roleIds = roleIds;
  }

  readonly code: RoleImportErrorCode;
  /** The refused key, such as `settings.color` or `name.0.value`. */
  readonly field: null | string;
  /**
   * With `name_taken`, the roles that have the name. It says nothing about who
   * created them or what their members may do.
   */
  readonly roleIds: readonly number[];
}

// `core_roles` keeps its limits in `integer` columns.
const storageKb = z.number().int().min(0).max(2_147_483_647).nullable();

const settingsSchema = zodNewRoleSettingsSchema
  // Whether members skip the word filter or have to set up two-factor sign-in
  // is for an administrator to decide.
  .omit({ bypassWordFilter: true, requireMfa: true })
  .extend({
    allowReact: z.boolean().optional(),
    allowReactOwnContent: z.boolean().optional(),
    color: z
      .string()
      .trim()
      .max(50)
      .refine(color => {
        const type = checkColorType(color);

        return type === "hex" ? color.startsWith("#") : type !== null;
      }, "must be a hex, rgb(), hsl() or oklch() color")
      .nullable()
      .optional(),
    editorUploadKinds: zodRoleEditorUploadKindsSchema
      .refine(kinds => new Set(kinds).size === kinds.length, "repeats a kind")
      .optional(),
    maxReactionsPerItem: perItemLimitSchema.optional(),
    maxStorageForSubmit: storageKb.optional(),
    prefix: z
      .string()
      .refine(
        prefix => parseEmojiIcon(prefix) !== undefined,
        "must be one emoji:… or icon:… value",
      )
      .nullable()
      .optional(),
    reactionsPerDay: dailyLimitSchema.optional(),
    totalMaxStorage: storageKb.optional(),
  })
  .strict();

const inputSchema = z.strictObject({
  name: z
    .array(
      z.strictObject({
        languageCode: z.string().min(1),
        value: zodImportedText(255),
      }),
    )
    .min(1)
    .refine(
      names =>
        new Set(names.map(({ languageCode }) => languageCode)).size ===
        names.length,
      "names a language twice",
    ),
  settings: settingsSchema,
});

/**
 * What an import may set on a role. A key left out gets the default of a new
 * role, except a limit whose default is unlimited: those must be given, with
 * `null` for unlimited, unless their permission is `false`.
 *
 * | Limit | Permission |
 * | --- | --- |
 * | `totalMaxStorage`, `maxStorageForSubmit` (kB) | `allowUploadFiles` |
 * | `editOwnContentMinutes` | `allowEditOwnContent` |
 * | `reactionsPerDay` | `allowReact` |
 *
 * Not here, and refused at runtime: `root`, `default`, `guest`, `protected`,
 * `bypassWordFilter`, `requireMfa`, dates and an id.
 */
export type ImportedRoleSettings = z.input<typeof settingsSchema>;

/** A role of another system, as {@link insertImportedRole} takes it. */
export interface ImportedRole {
  /**
   * The name in each language, as plain text of 1 to 255 characters. Every
   * `languageCode` must be one the app has and hasn't turned off.
   */
  name: { languageCode: string; value: string }[];
  settings: ImportedRoleSettings;
}

export interface ImportedRoleResult {
  /**
   * Call it once your transaction has committed. It drops what this context
   * remembers about roles, so later reads on the same `c` see the new one.
   * Nothing else is cached.
   */
  afterCommit: () => void;
  /** The `core_roles` id. Always a new one: store it in your own mapping. */
  roleId: number;
}

/** Limits whose column default is unlimited, by the permission they bound. */
const UNLIMITED_BY_DEFAULT = [
  ["allowUploadFiles", "totalMaxStorage"],
  ["allowUploadFiles", "maxStorageForSubmit"],
  ["allowEditOwnContent", "editOwnContentMinutes"],
  ["allowReact", "reactionsPerDay"],
] as const;

const parseRole = (input: ImportedRole): z.output<typeof inputSchema> => {
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) {
    const { field, message, unknownKey } = importInputIssue(parsed.error);
    if (unknownKey) {
      throw new RoleImportError(
        "not_allowed",
        `An imported role can't set "${field}".`,
        { field },
      );
    }
    throw new RoleImportError(
      "invalid",
      `"${field}" of the imported role: ${message}`,
      { field: field || null },
    );
  }

  const { settings } = parsed.data;
  for (const [permission, limit] of UNLIMITED_BY_DEFAULT) {
    if (settings[permission] !== false && settings[limit] === undefined) {
      throw new RoleImportError(
        "limit_required",
        `Set "${limit}", with null for unlimited, or turn "${permission}" off.`,
        { field: `settings.${limit}` },
      );
    }
  }

  return parsed.data;
};

type Db = Omit<Context["var"]["db"], "$client">;

const assertLanguages = async (
  c: Context,
  tx: Db,
  codes: readonly string[],
): Promise<void> => {
  const problems = await importLanguageProblems(c, tx, codes);
  for (const [index, code] of codes.entries()) {
    const problem = problems.get(code);
    if (problem) {
      throw new RoleImportError(problem.code, problem.message, {
        field: `name.${index}.languageCode`,
      });
    }
  }
};

const NAMES_LOCK_KEY = "core_roles:import";

const nameKey = (value: string): string =>
  value.normalize("NFKC").trim().replace(/\s+/gu, " ").toLowerCase();

const assertNameFree = async (
  tx: Db,
  name: ImportedRole["name"],
): Promise<void> => {
  const wanted = new Map(
    name.map(({ languageCode, value }) => [languageCode, nameKey(value)]),
  );
  // An app has few roles, so their names are compared here: the database can't
  // fold a name the same way.
  const stored = await tx
    .select({
      languageCode: core_languages_words.languageCode,
      roleId: core_languages_words.itemId,
      value: core_languages_words.value,
    })
    .from(core_languages_words)
    .where(
      and(
        eq(core_languages_words.tableName, "core_roles"),
        eq(core_languages_words.variable, "name"),
        eq(core_languages_words.pluginCode, "core"),
        inArray(core_languages_words.languageCode, [...wanted.keys()]),
      ),
    );
  const taken = stored.filter(
    row => wanted.get(row.languageCode) === nameKey(row.value),
  );
  if (taken.length === 0) return;

  const roleIds = [...new Set(taken.map(({ roleId }) => roleId))].sort(
    (a, b) => a - b,
  );
  const { languageCode } = taken[0];
  throw new RoleImportError(
    "name_taken",
    `Another role has this name in "${languageCode}".`,
    {
      field: `name.${name.findIndex(entry => entry.languageCode === languageCode)}.value`,
      roleIds,
    },
  );
};

/**
 * Creates an ordinary role from another system inside the caller's transaction,
 * with its names and its Activity Logs entry. For trusted server code, such as
 * an import script: it checks no permission. Server-only.
 *
 * It always creates. Keep your own mapping, look there first, and write the new
 * id to it in the same transaction. When a role with the name exists, the import
 * is refused with `name_taken` instead of reusing that role, which may be a
 * staff role. Case and extra spaces don't make a name different.
 *
 * The role grants no staff permission and is nobody's default. No event is
 * emitted, so plugins that listen to `role.created` don't hear about it. The
 * entry in Activity Logs is the system's, dated now.
 *
 * Two imports at once wait for each other until the first one's transaction
 * ends, so keep the default isolation level, `READ COMMITTED`.
 *
 * @throws {RoleImportError} Before anything is written.
 *
 * @example
 * ```ts
 * import { insertImportedRole } from "@vitnode/api/models/role/import-role";
 *
 * const role = await c.get("db").transaction(async tx => {
 *   const created = await insertImportedRole(c, tx, {
 *     name: [
 *       { languageCode: "en", value: "Readers" },
 *       { languageCode: "pl", value: "Czytelnicy" },
 *     ],
 *     settings: {
 *       allowEditOwnContent: false,
 *       allowReact: true,
 *       allowUploadFiles: false,
 *       reactionsPerDay: 20,
 *     },
 *   });
 *   await tx
 *     .insert(archive_roles)
 *     .values({ roleId: created.roleId, sourceId: "group:12" });
 *
 *   return created;
 * });
 * role.afterCommit();
 * ```
 */
export const insertImportedRole = async (
  c: Context,
  tx: Db,
  input: ImportedRole,
): Promise<ImportedRoleResult> => {
  // Without a transaction the role could stay behind without its names, and the
  // lock below would end at once.
  if (!("rollback" in tx)) {
    throw new RoleImportError(
      "transaction_required",
      "Pass the transaction, not the database.",
    );
  }
  const { name, settings } = parseRole(input);
  await assertLanguages(
    c,
    tx,
    name.map(({ languageCode }) => languageCode),
  );
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtext(${NAMES_LOCK_KEY}))`,
  );
  await assertNameFree(tx, name);

  const { id } = await insertRole(c, tx, {
    audit: {
      actor: AUDIT_SYSTEM_ACTOR,
      area: "system",
      metadata: { imported: true },
    },
    name,
    settings,
  });

  return {
    afterCommit: () => {
      forgetUserRoles(c);
    },
    roleId: id,
  };
};
