import type { Context } from "hono";

import { eq, inArray } from "drizzle-orm";
import { z } from "zod";

import { core_admin_permissions } from "@/database/admins";
import { core_moderators_permissions } from "@/database/moderators";
import { core_roles } from "@/database/roles";
import { core_users, core_users_secondary_roles } from "@/database/users";
import { withoutRow } from "@/lib/api/error-without-row";
import { canonicalizeEmail } from "@/lib/email-canonical";
import {
  importInputIssue,
  importLanguageProblems,
  zodImportedPastDate,
} from "@/lib/import-input";
import { removeSpecialCharacters } from "@/lib/special-characters";
import { canonicalTimeZone } from "@/lib/time-zone";
import { forgetUserRoles } from "@/lib/user-roles";
import { PasswordModel } from "@/models/password";
import { generateAvatarColor } from "@/modules/users/lib/avatar-color";
import {
  USER_EMAIL_MAX_LENGTH,
  USER_NAME_MAX_LENGTH,
  USER_NAME_PATTERN,
} from "@/modules/users/lib/credential-limits";

import {
  AccountImportError,
  type AccountImportErrorCode,
} from "./import-error";
import {
  type ImportedTotp,
  insertImportedTotp,
  requireImportedTotpKey,
  zodImportedTotp,
} from "./imported-totp";
import {
  type AccountDatabase,
  insertAccount,
  insertAccounts,
  type TakenIdentity,
  lockSignUps,
} from "./insert-account";

export {
  AccountImportError,
  type AccountImportErrorCode,
} from "./import-error";
export {
  assertImportedTotpReady,
  IMPORTED_TOTP_MAX_FORWARD_STEPS,
  IMPORTED_TOTP_STATES_MAX,
  IMPORTED_TOTP_VERSION,
  type ImportedTotp,
  type ImportedTotpState,
  readImportedTotpStates,
} from "./imported-totp";

/** An account of another system, as {@link insertImportedAccount} takes it. */
export interface ImportedAccount {
  /** A calendar date, `YYYY-MM-DD`. One without a year can't be stored. */
  birthday?: null | string;
  /** When they joined, to the millisecond. An unknown date can't be stored. */
  createdAt: Date;
  /** Stored the way a sign-up stores it: `jankowalski@gmail.com` for `Jan.Kowalski@googlemail.com`. */
  email: string;
  /** Whether they proved that the address is theirs. Say `false` when unsure. */
  emailVerified: boolean;
  /**
   * The stored password: bcrypt (`$2a$`, `$2b$`, `$2y$`) with cost 10 or 11, or
   * VitNode's own scrypt. It is kept as it is, and becomes scrypt at the first
   * sign-in. With `null` they set a password through **Forgot password**, or use
   * a connected account.
   */
  hashedPassword: null | string;
  /** A language of the app. Left out, the default of a new account. */
  language?: string;
  /** The display name, under the rules of the sign-up form. */
  name: string;
  /** `true` only when they agreed to these emails, and you can show it. */
  newsletter?: boolean;
  /** The primary role. */
  roleId: number;
  /** Every other role, for good. A role with an end date doesn't belong here. */
  secondaryRoleIds?: readonly number[];
  /** An IANA time zone, such as `Europe/Warsaw`. */
  timeZone?: null | string;
  /**
   * Their authenticator app, when they had one. Leave it out otherwise. At the
   * next sign-in they prove it once and replace it with a new one; until then
   * no session starts. Call {@link assertImportedTotpReady} before the first
   * account.
   */
  totp?: ImportedTotp;
}

export interface ImportedAccountResult {
  /**
   * Call it once your transaction has committed. It drops the roles this context
   * remembers, so later reads on the same `c` see the member's. No shared cache
   * knows a new account.
   */
  afterCommit: () => void;
  /** The `core_users` id. Always a new one: store it in your own mapping. */
  userId: number;
}

const roleId = z.number().int().positive().max(2_147_483_647);
const birthdayOf = (date: string): Date => new Date(`${date}T00:00:00.000Z`);

const inputSchema = z.strictObject({
  birthday: z.iso
    .date("must be a calendar date, YYYY-MM-DD")
    .refine(
      date => date >= "0001-01-01" && birthdayOf(date) <= new Date(),
      "must be a year after 0 and not in the future",
    )
    .nullish(),
  createdAt: zodImportedPastDate,
  email: z.email().max(USER_EMAIL_MAX_LENGTH),
  emailVerified: z.boolean(),
  hashedPassword: z.string().nullable(),
  language: z.string().min(1).optional(),
  name: z
    .string()
    .min(3)
    .max(USER_NAME_MAX_LENGTH)
    .regex(
      USER_NAME_PATTERN,
      "may have letters, digits, single spaces and . _ @ -",
    )
    .refine(name => {
      const { length } = removeSpecialCharacters(name);

      return length > 0 && length <= USER_NAME_MAX_LENGTH;
    }, "has no usable name code"),
  newsletter: z.boolean().default(false),
  roleId,
  secondaryRoleIds: z.array(roleId).readonly().default([]),
  timeZone: z
    .string()
    .transform((timeZone, context) => {
      const known = canonicalTimeZone(timeZone);
      if (known !== null && known.length <= 64) return known;
      context.addIssue({
        code: "custom",
        message: "must be an IANA time zone",
      });

      return z.NEVER;
    })
    .nullish(),
  totp: zodImportedTotp.optional(),
});

const parseAccount = (input: ImportedAccount): z.output<typeof inputSchema> => {
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) {
    const { field, message, unknownKey } = importInputIssue(parsed.error);
    if (unknownKey && field.startsWith("totp.")) {
      // A key of a mangled record may be the secret itself.
      throw new AccountImportError(
        "not_allowed",
        'An imported account can\'t set another key of "totp".',
        { field: "totp" },
      );
    }
    if (unknownKey) {
      throw new AccountImportError(
        "not_allowed",
        `An imported account can't set "${field}".`,
        { field },
      );
    }
    throw new AccountImportError(
      "invalid",
      `"${field}" of the imported account: ${message}`,
      { field: field || null },
    );
  }

  const { hashedPassword } = parsed.data;
  if (
    hashedPassword !== null &&
    !new PasswordModel().isSupportedHash(hashedPassword)
  ) {
    throw new AccountImportError(
      "password_unsupported",
      "Sign-in can't check this stored password. Pass null, so the member sets a new one.",
      { field: "hashedPassword" },
    );
  }

  return parsed.data;
};

/** The first person of a site becomes its administrator, never an import. */
const assertAdministrator = async (tx: AccountDatabase): Promise<void> => {
  const roots = (
    await tx
      .select({ id: core_roles.id })
      .from(core_roles)
      .where(eq(core_roles.root, true))
  ).map(({ id }) => id);
  if (roots.length > 0) {
    const [primary] = await tx
      .select({ id: core_users.id })
      .from(core_users)
      .where(inArray(core_users.roleId, roots))
      .limit(1);
    if (primary) return;
    const [secondary] = await tx
      .select({ id: core_users_secondary_roles.userId })
      .from(core_users_secondary_roles)
      .where(inArray(core_users_secondary_roles.roleId, roots))
      .limit(1);
    if (secondary) return;
  }
  throw new AccountImportError(
    "no_administrator",
    "Sign up as the site's administrator first.",
  );
};

const assertRoles = async (
  tx: AccountDatabase,
  { primary, secondary }: { primary: number; secondary: readonly number[] },
): Promise<void> => {
  const named = [primary, ...secondary];
  const refuse = (
    code: AccountImportErrorCode,
    reason: string,
    ids: readonly number[],
  ): void => {
    const roleIds = [...new Set(ids)];
    if (roleIds.length === 0) return;
    const index = named.lastIndexOf(roleIds[0]) - 1;
    throw new AccountImportError(code, `${reason}: ${roleIds.join(", ")}.`, {
      field: index < 0 ? "roleId" : `secondaryRoleIds.${index}`,
      roleIds,
    });
  };

  refuse(
    "role_repeated",
    "A role is named twice",
    named.filter((id, index) => named.indexOf(id) !== index),
  );
  // Until the commit nobody can delete them or turn them into another kind.
  const roles = await tx
    .select({
      guest: core_roles.guest,
      id: core_roles.id,
      root: core_roles.root,
    })
    .from(core_roles)
    .where(inArray(core_roles.id, named))
    .for("share");
  refuse(
    "role_unknown",
    "The app has no such role",
    named.filter(id => !roles.some(role => role.id === id)),
  );

  const staff = new Set<null | number>(
    roles.flatMap(role => (role.root || role.guest ? [role.id] : [])),
  );
  for (const table of [core_admin_permissions, core_moderators_permissions]) {
    // One connection: a transaction runs its queries in order anyway.
    // react-doctor-disable-next-line react-doctor/async-await-in-loop
    const entries = await tx
      .select({ roleId: table.roleId })
      .from(table)
      .where(inArray(table.roleId, named));
    for (const entry of entries) staff.add(entry.roleId);
  }
  refuse(
    "role_not_allowed",
    "An import can't give a root, guest or staff role",
    named.filter(id => staff.has(id)),
  );
};

/** The default of `core_users.language`. */
const DEFAULT_LANGUAGE = "en";

const assertLanguage = async (
  c: Context,
  tx: AccountDatabase,
  language: string | undefined,
): Promise<void> => {
  const code = language ?? DEFAULT_LANGUAGE;
  const problem = (await importLanguageProblems(c, tx, [code])).get(code);
  if (!problem) return;
  // A new account gets the default even where the config turns it off.
  if (language === undefined && problem.code === "language_disabled") return;
  throw new AccountImportError(problem.code, problem.message, {
    field: "language",
  });
};

type CheckedAccount = ReturnType<typeof parseAccount>;

const valuesOf = ({
  birthday,
  email,
  hashedPassword,
  language,
  secondaryRoleIds: _secondaryRoleIds,
  timeZone,
  totp,
  ...account
}: CheckedAccount): typeof core_users.$inferInsert => {
  return {
    ...account,
    avatarColor: generateAvatarColor(account.name),
    birthday: birthday ? birthdayOf(birthday) : null,
    email: canonicalizeEmail(email),
    // In the insert itself, so the account never exists without it.
    mfaRotationState: totp ? "required" : null,
    nameCode: removeSpecialCharacters(account.name),
    password: hashedPassword,
    timeZone: timeZone ?? null,
    ...(language === undefined ? {} : { language }),
  };
};

const refuseTaken = ({ kind, userIds }: TakenIdentity): never => {
  throw new AccountImportError(
    `${kind}_taken`,
    kind === "email"
      ? "Another account has this address or another spelling of it."
      : "Another account has this name or the same name code.",
    { field: kind, userIds },
  );
};

/**
 * Creates an account from another system inside the caller's transaction, with
 * its join date, all its roles and its stored password. For trusted server
 * code, such as an import script: it checks no permission. Server-only.
 *
 * It always creates. Keep your own mapping, look there first, and write the new
 * id to it in the same transaction. An address or a name that somebody has is
 * refused, never merged.
 *
 * Nobody hears about it: no event, no email, no notification, no session or
 * device, and no IP address. Activity Logs has no entry either, as for a
 * sign-up. The member still accepts the Terms at their first visit.
 *
 * What else belongs to the account goes into the same transaction, with the
 * `userId` it returns: `linkImportedIdentity` for a connected provider account,
 * `insertAccountHold` for one that mustn't sign in yet and
 * `applySystemAccountSanction` for a restriction. An unverified address stops a
 * sign-in only on a site that sends email, so elsewhere place a hold.
 *
 * From this call until your transaction ends, sign-ups and other imports wait.
 * Import one account per transaction, or a few, and keep the default isolation
 * level, `READ COMMITTED`.
 *
 * @throws {AccountImportError} Before anything is written. After any other
 * error roll back, or an account could stay without its authenticator.
 *
 * @example
 * ```ts
 * import { insertImportedAccount } from "@vitnode/api/models/user/import-account";
 *
 * const account = await c.get("db").transaction(async tx => {
 *   const created = await insertImportedAccount(c, tx, {
 *     createdAt: new Date("2011-03-05T18:20:00Z"),
 *     email: "jan@example.com",
 *     emailVerified: true,
 *     hashedPassword: null,
 *     name: "Jan Kowalski",
 *     roleId: 2,
 *     secondaryRoleIds: [7],
 *   });
 *   await tx
 *     .insert(archive_members)
 *     .values({ sourceId: "member:42", userId: created.userId });
 *
 *   return created;
 * });
 * account.afterCommit();
 * ```
 */
export const insertImportedAccount = async (
  c: Context,
  tx: AccountDatabase,
  input: ImportedAccount,
): Promise<ImportedAccountResult> => {
  // Without a transaction the account could stay behind without its roles, and
  // the lock below would end at once.
  if (!("rollback" in tx)) {
    throw new AccountImportError(
      "transaction_required",
      "Pass the transaction, not the database.",
    );
  }
  const parsed = parseAccount(input);
  const { language, roleId: primary, secondaryRoleIds, totp } = parsed;

  // Before the roles, so two imports never hold them while they wait.
  await lockSignUps(tx);
  await assertAdministrator(tx);
  await assertRoles(tx, {
    primary,
    secondary: secondaryRoleIds,
  });
  await assertLanguage(c, tx, language);
  const totpKey = totp ? await requireImportedTotpKey(tx) : null;

  const result = await insertAccount(tx, valuesOf(parsed)).catch(
    (error: unknown) => {
      throw withoutRow(error);
    },
  );
  if ("taken" in result) return refuseTaken(result.taken);

  const userId = result.account.id;
  if (secondaryRoleIds.length > 0) {
    await tx
      .insert(core_users_secondary_roles)
      .values(secondaryRoleIds.map(id => ({ roleId: id, userId })));
  }
  if (totp && totpKey) {
    await insertImportedTotp(tx, { key: totpKey, totp, userId });
  }

  return {
    afterCommit: () => {
      forgetUserRoles(c);
    },
    userId,
  };
};

/**
 * Create up to 1,000 accounts under one sign-up lock. Server-only.
 * Results follow input order. Add mappings, holds and restrictions in the
 * same transaction. Call each afterCommit only after the commit succeeds.
 * Use short batches because new registrations wait for the transaction.
 *
 * @throws {AccountImportError} A validation error refuses the batch.
 * Roll back the transaction on any failure, including a failed authenticator.
 *
 * @example
 * ```ts
 * const created = await insertImportedAccounts(c, tx, members);
 * ```
 */
export const insertImportedAccounts = async (
  c: Context,
  tx: AccountDatabase,
  inputs: readonly ImportedAccount[],
): Promise<ImportedAccountResult[]> => {
  if (!("rollback" in tx)) {
    throw new AccountImportError(
      "transaction_required",
      "Pass the transaction, not the database.",
    );
  }
  if (!Array.isArray(inputs) || inputs.length > 1000) {
    throw new AccountImportError("invalid", "Pass up to 1,000 accounts.");
  }
  if (!inputs.length) return [];

  const accounts = Array.from(inputs, parseAccount);
  const values = accounts.map(valuesOf);
  for (const field of ["email", "name", "nameCode"] as const) {
    if (new Set(values.map(row => row[field])).size !== values.length) {
      throw new AccountImportError(
        "invalid",
        "Two accounts in the batch share an identity.",
        { field: field === "email" ? field : "name" },
      );
    }
  }

  await lockSignUps(tx);
  await assertAdministrator(tx);
  const roles = new Set<string>();
  const languages = new Set<string | undefined>();
  for (const { language, roleId: primary, secondaryRoleIds } of accounts) {
    const key = JSON.stringify([primary, ...secondaryRoleIds]);
    if (!roles.has(key)) {
      // The shared locks last until the transaction ends.
      await assertRoles(tx, { primary, secondary: secondaryRoleIds });
      roles.add(key);
    }
    if (!languages.has(language)) {
      await assertLanguage(c, tx, language);
      languages.add(language);
    }
  }
  const key = accounts.some(account => account.totp)
    ? await requireImportedTotpKey(tx)
    : null;

  const result = await insertAccounts(tx, values).catch((error: unknown) => {
    throw withoutRow(error);
  });
  if ("taken" in result) return refuseTaken(result.taken);

  const created = values.map(({ email }) => {
    const userId = result.ids.get(email);
    if (!userId) throw new Error("Missing account in the insert result.");

    return {
      afterCommit: () => {
        forgetUserRoles(c);
      },
      userId,
    };
  });
  const secondary = accounts.flatMap((account, index) =>
    account.secondaryRoleIds.map(id => ({
      roleId: id,
      userId: created[index].userId,
    })),
  );
  if (secondary.length) {
    await tx
      .insert(core_users_secondary_roles)
      .values(secondary)
      .catch((error: unknown) => {
        throw withoutRow(error);
      });
  }
  if (key) {
    for (const [index, { totp }] of accounts.entries()) {
      if (!totp) continue;
      const { userId } = created[index];
      await insertImportedTotp(tx, { key, totp, userId });
    }
  }

  return created;
};
