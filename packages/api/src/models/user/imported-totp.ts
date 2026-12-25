import type { Context } from "hono";

import { inArray, sql } from "drizzle-orm";
import { z } from "zod";

import { core_mfa_challenges, core_users_mfa } from "@/database/mfa";
import { core_users } from "@/database/users";
import { withoutRow } from "@/lib/api/error-without-row";
import { isPgSchemaMissing } from "@/lib/api/pg-error";
import {
  openWithKey,
  readSecretBoxKey,
  sealWithKey,
} from "@/lib/crypto/secret-box";
import { importedTotpPurpose } from "@/lib/mfa/imported-factor";
import { TOTP_PERIOD_SECONDS } from "@/lib/mfa/totp";
import { mfaSecretPurpose } from "@/models/mfa";

import type { AccountDatabase } from "./insert-account";

import { AccountImportError } from "./import-error";

/**
 * The version of the imported authenticator contract: the `totp` key of
 * `insertImportedAccount`, {@link assertImportedTotpReady} and
 * {@link readImportedTotpStates}. A build without this export has none of them.
 */
export const IMPORTED_TOTP_VERSION = 1;

/** The most ids {@link readImportedTotpStates} takes at once. */
export const IMPORTED_TOTP_STATES_MAX = 500;

/**
 * How far `lastUsedStep` may lie ahead of this server's clock, in 30-second
 * steps: one for a code the source accepted early, one for clocks that differ.
 */
export const IMPORTED_TOTP_MAX_FORWARD_STEPS = 2;

/** 2010-01-01 as a step: no authenticator code is older. */
const EARLIEST_STEP = Date.UTC(2010, 0, 1) / 1000 / TOTP_PERIOD_SECONDS;

/**
 * An authenticator of another system: SHA-1, 6 digits, 30 seconds. Presence
 * always means that the member must replace it at their next sign-in.
 */
export interface ImportedTotp {
  /**
   * The last 30-second step (Unix seconds / 30, rounded down) whose code the
   * source accepted. VitNode accepts later ones only. Without that history,
   * pass the step at which the source stopped taking sign-ins, plus one.
   * Refused before 2010 or more than {@link IMPORTED_TOTP_MAX_FORWARD_STEPS}
   * steps ahead of this server's clock.
   */
  lastUsedStep: number;
  /** Exactly 16 uppercase Base32 characters, without spaces or padding. */
  secretBase32: string;
}

export const zodImportedTotp = z.strictObject({
  lastUsedStep: z
    .number({ error: "must be a 30-second step" })
    .refine(
      step =>
        Number.isSafeInteger(step) &&
        step >= EARLIEST_STEP &&
        step <=
          Math.floor(Date.now() / 1000 / TOTP_PERIOD_SECONDS) +
            IMPORTED_TOTP_MAX_FORWARD_STEPS,
      "must be a 30-second step after 2009 and not in the future",
    ),
  secretBase32: z
    .string({ error: "must be 16 uppercase Base32 characters" })
    .regex(/^[A-Z2-7]{16}$/, "must be 16 uppercase Base32 characters"),
});

const unavailable = (message: string): AccountImportError =>
  new AccountImportError("totp_unavailable", message, { field: "totp" });

/**
 * The sealing key as the caller's transaction sees it. Never creates one: a
 * database restored without its key has to stop the import.
 *
 * @throws {AccountImportError} `totp_unavailable`
 */
export const requireImportedTotpKey = async (
  db: Pick<AccountDatabase, "select">,
): Promise<CryptoKey> => {
  const key = await readSecretBoxKey(db);
  if (key) return key;

  throw unavailable("The key that seals authenticators is missing.");
};

/** Stores the imported factor of an account this transaction just created. */
export const insertImportedTotp = async (
  tx: AccountDatabase,
  { key, totp, userId }: { key: CryptoKey; totp: ImportedTotp; userId: number },
): Promise<void> => {
  const now = new Date();
  const totpSecret = await sealWithKey(
    key,
    importedTotpPurpose(userId),
    totp.secretBase32,
  );
  // A plain insert: a factor that exists already is an error, never replaced.
  try {
    await tx.insert(core_users_mfa).values({
      createdAt: now,
      enabledAt: now,
      lastUsedStep: totp.lastUsedStep,
      totpSecret,
      userId,
    });
  } catch (error) {
    throw withoutRow(error);
  }
};

/**
 * Checks, before an import writes anything, that this database can hold
 * imported authenticators: the migration is applied and the key that seals
 * them exists. Writes nothing. Server-only.
 *
 * The key is created the first time VitNode seals something. On a database that
 * never did, create it once with `loadSecretBoxKey(c)` from
 * `@vitnode/api/lib/crypto/secret-box`.
 *
 * @throws {AccountImportError} `totp_unavailable`
 *
 * @example
 * ```ts
 * await assertImportedTotpReady(c);
 * ```
 */
export const assertImportedTotpReady = async (c: Context): Promise<void> => {
  const db = c.get("db");
  try {
    // Postgres resolves every named column, also when no row can match.
    await db
      .select({ mfaRotationState: core_users.mfaRotationState })
      .from(core_users)
      .where(sql`false`);
    await db
      .select({ rotationSecret: core_mfa_challenges.rotationSecret })
      .from(core_mfa_challenges)
      .where(sql`false`);
    await db
      .select({
        enabledAt: core_users_mfa.enabledAt,
        lastUsedStep: core_users_mfa.lastUsedStep,
        totpSecret: core_users_mfa.totpSecret,
      })
      .from(core_users_mfa)
      .where(sql`false`);
  } catch (error) {
    if (!isPgSchemaMissing(error)) throw error;
    throw unavailable(
      "The database can't hold imported authenticators. Apply the migrations first.",
    );
  }
  await requireImportedTotpKey(db);
};

/**
 * What became of an imported authenticator.
 *
 * - `absent`: none was imported. The member may have set up one of their own.
 * - `rotation_required`: it is stored, and the next sign-in replaces it.
 * - `rotated`: the member proved it and confirmed a new one, which is on.
 * - `inconsistent`: anything else, such as one removed by staff or the member, a
 *   factor that is missing or off, or a secret the key doesn't open. Look into
 *   it.
 */
export type ImportedTotpState =
  | "absent"
  | "inconsistent"
  | "rotated"
  | "rotation_required";

const opensFor = async (
  key: CryptoKey,
  purpose: string,
  sealed: string,
): Promise<boolean> =>
  await openWithKey(key, purpose, sealed).then(
    () => true,
    () => false,
  );

/**
 * The state of each member's imported authenticator, one per id, also for an id
 * without an account (`absent`). Reads through `tx`, so it sees what the
 * transaction hasn't committed yet. Returns no secret, code or digest.
 * Server-only.
 *
 * @throws {AccountImportError} `invalid` for more than
 * {@link IMPORTED_TOTP_STATES_MAX} ids or something that isn't an id,
 * `totp_unavailable` when a factor can't be checked without the sealing key.
 */
export const readImportedTotpStates = async (
  _c: Context,
  tx: Pick<AccountDatabase, "select">,
  userIds: readonly number[],
): Promise<ReadonlyMap<number, ImportedTotpState>> => {
  const ids = [...new Set(userIds)];
  if (
    userIds.length > IMPORTED_TOTP_STATES_MAX ||
    ids.some(id => !Number.isInteger(id) || id < 1 || id > 2_147_483_647)
  ) {
    throw new AccountImportError(
      "invalid",
      `"userIds" must be at most ${IMPORTED_TOTP_STATES_MAX} account ids.`,
      { field: "userIds" },
    );
  }
  if (ids.length === 0) return new Map();

  const states = new Map(
    (
      await tx
        .select({ id: core_users.id, state: core_users.mfaRotationState })
        .from(core_users)
        .where(inArray(core_users.id, ids))
    ).map(row => [row.id, row.state]),
  );
  const factors = new Map(
    (
      await tx
        .select({
          enabledAt: core_users_mfa.enabledAt,
          totpSecret: core_users_mfa.totpSecret,
          userId: core_users_mfa.userId,
        })
        .from(core_users_mfa)
        .where(inArray(core_users_mfa.userId, ids))
    ).map(row => [row.userId, row]),
  );
  const key = factors.size > 0 ? await requireImportedTotpKey(tx) : null;

  const stateOf = async (userId: number): Promise<ImportedTotpState> => {
    const state = states.get(userId) ?? null;
    const factor = factors.get(userId);
    const isSealedFor = async (purpose: string): Promise<boolean> =>
      key !== null &&
      factor !== undefined &&
      (await opensFor(key, purpose, factor.totpSecret));

    if (state === null) {
      return (await isSealedFor(importedTotpPurpose(userId)))
        ? "inconsistent"
        : "absent";
    }
    if (state === "reset" || !factor?.enabledAt) return "inconsistent";
    if (state === "completed") {
      return (await isSealedFor(mfaSecretPurpose(userId)))
        ? "rotated"
        : "inconsistent";
    }

    return (await isSealedFor(importedTotpPurpose(userId)))
      ? "rotation_required"
      : "inconsistent";
  };

  return new Map(
    await Promise.all(
      ids.map(async (id): Promise<[number, ImportedTotpState]> => [
        id,
        await stateOf(id),
      ]),
    ),
  );
};
