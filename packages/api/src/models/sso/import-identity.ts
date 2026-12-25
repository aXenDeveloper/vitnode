import type { Context } from "hono";

import { eq } from "drizzle-orm";
import { z } from "zod";

import { core_users } from "@/database/users";
import { withoutRow } from "@/lib/api/error-without-row";
import { importInputIssue } from "@/lib/import-input";

import { claimSsoIdentity, type SsoClaim } from "../sso-connection-store";

/**
 * Why a provider account wasn't connected.
 *
 * - `invalid`: a value of the wrong type or out of its range, such as an
 *   account id that is a number.
 * - `not_allowed`: a key an import can't set, such as a token or an email.
 * - `provider_unknown`: no adapter in `authorization.ssoAdapters` has this id.
 * - `member_unknown`: no such member.
 * - `identity_taken`: another member has this provider account.
 * - `provider_in_use`: the member has another account of this provider.
 * - `transaction_required`: `tx` is the database, not a transaction.
 */
export type IdentityImportErrorCode =
  | "identity_taken"
  | "invalid"
  | "member_unknown"
  | "not_allowed"
  | "provider_in_use"
  | "provider_unknown"
  | "transaction_required";

/**
 * A provider account was refused. Nothing was written, so the caller's
 * transaction stays usable. The message never quotes the account id.
 */
export class IdentityImportError extends Error {
  constructor(
    code: IdentityImportErrorCode,
    message: string,
    {
      field = null,
      userIds = [],
    }: { field?: null | string; userIds?: readonly number[] } = {},
  ) {
    super(message);
    this.name = "IdentityImportError";
    this.code = code;
    this.field = field;
    this.userIds = userIds;
  }

  readonly code: IdentityImportErrorCode;
  /** The refused key, such as `providerAccountId`. */
  readonly field: null | string;
  /**
   * With `identity_taken`, the member who has the provider account. It is no
   * proof that both are the same person.
   */
  readonly userIds: readonly number[];
}

/**
 * A provider account that another system has verified, as
 * {@link linkImportedIdentity} takes it.
 */
export interface ImportedIdentity {
  /**
   * The provider's stable id of the account, exactly as the adapter's sign-in
   * returns it: a SteamID64 for Steam, `{tid}:{oid}` for Microsoft. Always
   * text, because a long number loses its last digits.
   */
  providerAccountId: string;
  /** The adapter's `id`, such as `steam`. */
  providerId: string;
  /** The `core_users` id. The member may come from the same transaction. */
  userId: number;
}

export interface ImportedIdentityResult {
  /** `already_linked` when the member had this very provider account before. */
  status: "already_linked" | "linked";
}

const identifier = z
  .string()
  .min(1)
  .max(255)
  // A sign-in trims the id it gets, so a padded one would never match.
  .refine(value => value === value.trim(), "has spaces around it")
  .refine(value => !/\p{Cc}/u.test(value), "has control characters");

const inputSchema = z.strictObject({
  providerAccountId: identifier,
  providerId: identifier,
  userId: z.number().int().positive().max(2_147_483_647),
});

const parseIdentity = (input: ImportedIdentity): ImportedIdentity => {
  const parsed = inputSchema.safeParse(input);
  if (parsed.success) return parsed.data;

  const { field, message, unknownKey } = importInputIssue(parsed.error);
  if (unknownKey) {
    throw new IdentityImportError(
      "not_allowed",
      `An imported identity can't set "${field}".`,
      { field },
    );
  }
  throw new IdentityImportError(
    "invalid",
    `"${field}" of the imported identity: ${message}`,
    { field: field || null },
  );
};

type IdentityDatabase = Omit<Context["var"]["db"], "$client">;

const claimForMember = async (
  tx: IdentityDatabase,
  identity: ImportedIdentity,
): Promise<null | SsoClaim> => {
  // Connecting, disconnecting and placing a hold lock the same row.
  const [member] = await tx
    .select({ id: core_users.id })
    .from(core_users)
    .where(eq(core_users.id, identity.userId))
    .for("update");

  return member ? await claimSsoIdentity(tx, identity) : null;
};

/**
 * Connects a provider account to a member inside the caller's transaction, so
 * they can sign in with it. For trusted server code, such as an import script:
 * it checks no permission. Server-only.
 *
 * **You vouch for the identity.** Whoever controls the provider account can sign
 * in as the member from now on, so pass only a connection the other system
 * verified itself, never an id from a profile field, a matching email or a
 * matching name. Nothing is asked of the provider.
 *
 * A repeated call answers `already_linked` and changes nothing. A provider
 * account is never moved to another member, and a member's connection is never
 * replaced: both throw. After `insertImportedAccount`, let that error leave your
 * transaction, so that no account stays behind without its sign-in.
 *
 * A member on hold is connected too and stays on hold. No restriction, email
 * confirmation or profile field changes.
 *
 * Nobody hears about it: no event, no email, no notification and no Activity
 * Logs entry. Nothing is left to do after the commit, because no cache holds
 * connections.
 *
 * @throws {IdentityImportError} Nothing was written.
 *
 * @example
 * ```ts
 * import { linkImportedIdentity } from "@vitnode/api/models/sso/import-identity";
 * import { insertImportedAccount } from "@vitnode/api/models/user/import-account";
 *
 * const created = await c.get("db").transaction(async tx => {
 *   const result = await insertImportedAccount(c, tx, account);
 *   await linkImportedIdentity(c, tx, {
 *     providerAccountId: verifiedSteamId,
 *     providerId: "steam",
 *     userId: result.userId,
 *   });
 *
 *   return result;
 * });
 * created.afterCommit();
 * ```
 */
export const linkImportedIdentity = async (
  c: Context,
  tx: IdentityDatabase,
  input: ImportedIdentity,
): Promise<ImportedIdentityResult> => {
  // Without a transaction the lock on the member would end at once.
  if (!("rollback" in tx)) {
    throw new IdentityImportError(
      "transaction_required",
      "Pass the transaction, not the database.",
    );
  }
  const identity = parseIdentity(input);
  // Not quoted: a caller that swaps the two ids would log the account's.
  if (
    !c
      .get("core")
      .authorization.ssoAdapters.some(({ id }) => id === identity.providerId)
  ) {
    throw new IdentityImportError(
      "provider_unknown",
      "The app's config has no SSO adapter with this id.",
      { field: "providerId" },
    );
  }

  const claim = await claimForMember(tx, identity).catch((error: unknown) => {
    throw withoutRow(error);
  });
  if (!claim) {
    throw new IdentityImportError("member_unknown", "No such member.", {
      field: "userId",
    });
  }
  if (claim.outcome === "taken") {
    throw new IdentityImportError(
      "identity_taken",
      "Another member has this provider account.",
      { field: "providerAccountId", userIds: [claim.ownerId] },
    );
  }
  if (claim.outcome === "provider_in_use") {
    throw new IdentityImportError(
      "provider_in_use",
      "The member has another account of this provider.",
      { field: "providerId" },
    );
  }

  return { status: claim.outcome };
};
