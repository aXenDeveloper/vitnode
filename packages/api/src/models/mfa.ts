import type { Context } from "hono";

import {
  and,
  count,
  eq,
  gte,
  isNotNull,
  isNull,
  lt,
  lte,
  or,
  sql,
} from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import type { SignInMethod } from "@/models/user/complete-sign-in";

import { core_admin_sessions } from "@/database/admins";
import {
  core_mfa_challenges,
  core_users_mfa,
  core_users_mfa_recovery_codes,
} from "@/database/mfa";
import { core_sessions } from "@/database/sessions";
import { userMfaRecoveryCodeUsedEvent } from "@/events/users";
import {
  AccountHeldError,
  assertCanAuthenticate,
  bindAuthProof,
  lockEligibleAccount,
} from "@/lib/account-holds/auth-state";
import { openSecret } from "@/lib/crypto/secret-box";
import {
  mfaLockedNotification,
  mfaRecoveryCodeUsedNotification,
} from "@/lib/notifications/core-types";
import { sendSecurityAlert } from "@/lib/security-alerts";
import { createRandomToken, hashSessionToken } from "@/lib/session-token";

import type { CompleteSignInResult } from "./user/complete-sign-in";

import { DeviceModel } from "./device";
import { checkPasswordSignIn, readPasswordState } from "./user/password-guard";

/** A sign-in challenge lives this long. */
export const MFA_CHALLENGE_TTL_MS = 5 * 60_000;
/** Wrong codes a challenge takes before it is deleted. */
export const MFA_CHALLENGE_MAX_ATTEMPTS = 5;

/**
 * Wrong authenticator codes in a row, across every sign-in and prompt of one
 * account, before its codes are refused for {@link MFA_LOCK_MS}.
 */
export const MFA_ACCOUNT_MAX_ATTEMPTS = 10;
/** How long an account's authenticator codes are refused after too many wrong ones. */
export const MFA_LOCK_MS = 15 * 60_000;

/**
 * Too many wrong authenticator codes for this account: answers
 * `423 { error: "mfa_locked", retryAt }`. Recovery codes and passkeys still
 * work, so somebody guessing codes cannot lock the owner out.
 */
export class MfaLockedError extends HTTPException {
  constructor(retryAt: Date) {
    super(423, {
      message: "mfa_locked",
      res: Response.json(
        { error: "mfa_locked", retryAt: retryAt.toISOString() },
        { headers: { "Cache-Control": "no-store" }, status: 423 },
      ),
    });
    this.name = "MfaLockedError";
  }
}

/** The second factors a challenge accepts. */
export type MfaMethod = "recovery" | "totp";

type Db = Context["var"]["db"];
type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

/** The `purpose` a member's TOTP secret is sealed for. */
export const mfaSecretPurpose = (userId: number): string => `mfa:${userId}`;

const deviceBindingHash = async (publicId: string): Promise<string> =>
  await hashSessionToken(`mfa-device:${publicId}`);

export const findMfa = async (
  c: Context,
  userId: number,
): Promise<null | typeof core_users_mfa.$inferSelect> => {
  const [row] = await c
    .get("db")
    .select()
    .from(core_users_mfa)
    .where(eq(core_users_mfa.userId, userId))
    .limit(1);

  return row ?? null;
};

/** Whether the member finished setting up an authenticator app. */
export const hasTotp = async (c: Context, userId: number): Promise<boolean> =>
  Boolean((await findMfa(c, userId))?.enabledAt);

export const countRecoveryCodesLeft = async (
  c: Context,
  userId: number,
): Promise<number> => {
  const [row] = await c
    .get("db")
    .select({ left: count() })
    .from(core_users_mfa_recovery_codes)
    .where(
      and(
        eq(core_users_mfa_recovery_codes.userId, userId),
        isNull(core_users_mfa_recovery_codes.usedAt),
      ),
    );

  return row?.left ?? 0;
};

/**
 * Replaces every recovery code of the member with ten new ones.
 *
 * @returns the codes in clear text: shown once, never stored.
 */
export const replaceRecoveryCodes = async (
  tx: Db | Tx,
  userId: number,
): Promise<string[]> => {
  const { generateRecoveryCodes, hashRecoveryCode } =
    await import("@/lib/mfa/totp");
  const codes = generateRecoveryCodes();
  const hashes = await Promise.all(codes.map(hashRecoveryCode));

  await tx
    .delete(core_users_mfa_recovery_codes)
    .where(eq(core_users_mfa_recovery_codes.userId, userId));
  await tx
    .insert(core_users_mfa_recovery_codes)
    .values(hashes.map(codeHash => ({ codeHash, userId })));

  return codes;
};

/**
 * Removes the authenticator, recovery codes and pending challenges of a
 * member. Their open sessions no longer count as confirmed, so an account that
 * must use two-factor sign-in is asked to set it up again.
 */
export const deleteMfa = async (tx: Db | Tx, userId: number): Promise<void> => {
  await tx
    .delete(core_mfa_challenges)
    .where(eq(core_mfa_challenges.userId, userId));
  await tx
    .delete(core_users_mfa_recovery_codes)
    .where(eq(core_users_mfa_recovery_codes.userId, userId));
  await tx.delete(core_users_mfa).where(eq(core_users_mfa.userId, userId));
  await tx
    .update(core_sessions)
    .set({ identityConfirmedAt: null })
    .where(eq(core_sessions.userId, userId));
  await tx
    .update(core_admin_sessions)
    .set({ identityConfirmedAt: null })
    .where(eq(core_admin_sessions.userId, userId));
};

/** Refuses the member's authenticator codes for a while, and tells them once. */
const lockTotp = async (
  c: Context,
  userId: number,
  now: Date,
): Promise<never> => {
  const lockedUntil = new Date(now.getTime() + MFA_LOCK_MS);
  const [locked] = await c
    .get("db")
    .update(core_users_mfa)
    .set({ failedAttempts: 0, lockedUntil })
    .where(
      and(
        eq(core_users_mfa.userId, userId),
        gte(core_users_mfa.failedAttempts, MFA_ACCOUNT_MAX_ATTEMPTS),
      ),
    )
    .returning({ userId: core_users_mfa.userId });

  if (locked) {
    await sendSecurityAlert(c, async notifications =>
      notifications.publish({
        actorId: null,
        data: {},
        idempotencyKey: `mfa-locked:${userId}:${lockedUntil.getTime()}`,
        recipients: [userId],
        type: mfaLockedNotification,
      }),
    );
  }

  throw new MfaLockedError(lockedUntil);
};

const acceptTotp = async (
  c: Context,
  userId: number,
  code: string,
): Promise<boolean> => {
  const { acceptTotpCode } = await import("@/lib/mfa/totp");
  const db = c.get("db");
  const now = new Date();
  // Counted before the code is checked, so requests sent in parallel cannot
  // try more codes than the limit allows.
  const [row] = await db
    .update(core_users_mfa)
    .set({ failedAttempts: sql`${core_users_mfa.failedAttempts} + 1` })
    .where(
      and(
        eq(core_users_mfa.userId, userId),
        isNotNull(core_users_mfa.enabledAt),
        or(
          isNull(core_users_mfa.lockedUntil),
          lte(core_users_mfa.lockedUntil, now),
        ),
      ),
    )
    .returning();

  if (!row) {
    const current = await findMfa(c, userId);
    if (
      current?.enabledAt &&
      current.lockedUntil &&
      current.lockedUntil > now
    ) {
      throw new MfaLockedError(current.lockedUntil);
    }

    return false;
  }

  const step =
    row.failedAttempts > MFA_ACCOUNT_MAX_ATTEMPTS
      ? null
      : acceptTotpCode({
          code,
          lastUsedStep: row.lastUsedStep,
          secret: await openSecret(c, mfaSecretPurpose(userId), row.totpSecret),
        });

  if (step === null) {
    if (row.failedAttempts >= MFA_ACCOUNT_MAX_ATTEMPTS) {
      return await lockTotp(c, userId, now);
    }

    return false;
  }

  // Conditional on the step, so two requests racing with one code cannot both
  // pass: the second finds the step already taken.
  const [updated] = await db
    .update(core_users_mfa)
    .set({ failedAttempts: 0, lastUsedStep: step, lockedUntil: null })
    .where(
      and(
        eq(core_users_mfa.userId, userId),
        or(
          isNull(core_users_mfa.lastUsedStep),
          lt(core_users_mfa.lastUsedStep, step),
        ),
      ),
    )
    .returning({ userId: core_users_mfa.userId });

  return Boolean(updated);
};

const acceptRecoveryCode = async (
  c: Context,
  userId: number,
  code: string,
): Promise<null | number> => {
  const { hashRecoveryCode } = await import("@/lib/mfa/totp");
  const [used] = await c
    .get("db")
    .update(core_users_mfa_recovery_codes)
    .set({ usedAt: new Date() })
    .where(
      and(
        eq(core_users_mfa_recovery_codes.userId, userId),
        eq(
          core_users_mfa_recovery_codes.codeHash,
          await hashRecoveryCode(code),
        ),
        isNull(core_users_mfa_recovery_codes.usedAt),
      ),
    )
    .returning({ id: core_users_mfa_recovery_codes.id });
  if (!used) return null;

  const remaining = await countRecoveryCodesLeft(c, userId);
  await c.get("notifications").publish({
    actorId: null,
    data: { remaining },
    idempotencyKey: `mfa-recovery-code-used:${used.id}`,
    recipients: [userId],
    type: mfaRecoveryCodeUsedNotification,
  });
  await c.get("events").emit(userMfaRecoveryCodeUsedEvent, {
    remaining,
    userId,
  });

  return remaining;
};

export type AcceptedMfaCode =
  | { method: "recovery"; recoveryCodesLeft: number }
  | { method: "totp" };

/**
 * Checks a second-factor code of an enrolled member: a 6-digit authenticator
 * code (never accepted twice) or an unused recovery code (spent, and the
 * member notified). `allowRecovery: false` accepts authenticator codes only.
 *
 * @returns how the code was accepted, or `null` for any wrong code.
 * @throws {MfaLockedError} 423 for an authenticator code while the account is
 * locked after {@link MFA_ACCOUNT_MAX_ATTEMPTS} wrong ones.
 */
export const acceptMfaCode = async (
  c: Context,
  {
    allowRecovery = true,
    code,
    userId,
  }: { allowRecovery?: boolean; code: string; userId: number },
): Promise<AcceptedMfaCode | null> => {
  const { isRecoveryCodeShape, isTotpCodeShape, normalizeMfaCode } =
    await import("@/lib/mfa/totp");
  const normalized = normalizeMfaCode(code);

  if (isTotpCodeShape(normalized)) {
    return (await acceptTotp(c, userId, normalized))
      ? { method: "totp" }
      : null;
  }

  if (allowRecovery && isRecoveryCodeShape(normalized)) {
    if (!(await hasTotp(c, userId))) return null;
    const left = await acceptRecoveryCode(c, userId, normalized);

    return left === null
      ? null
      : { method: "recovery", recoveryCodesLeft: left };
  }

  return null;
};

/**
 * Starts the second step of a sign-in whose first factor was accepted. The
 * token is bound to this browser's device cookie, works once, for 5 minutes
 * and 5 wrong codes. Placing an account hold deletes it.
 *
 * @throws {AccountHeldError} 403 when the account was put on hold meanwhile.
 */
export const createMfaChallenge = async (
  c: Context,
  {
    admin,
    method,
    userId,
  }: { admin: boolean; method: SignInMethod; userId: number },
): Promise<{ challengeToken: string; methods: MfaMethod[] }> => {
  const db = c.get("db");
  const now = new Date();
  await db
    .delete(core_mfa_challenges)
    .where(lt(core_mfa_challenges.expiresAt, now));

  const device = await new DeviceModel(c).getOrCreateDeviceId();
  const challengeToken = createRandomToken();

  const values = {
    admin,
    deviceBindingHash: await deviceBindingHash(device.publicId),
    expiresAt: new Date(now.getTime() + MFA_CHALLENGE_TTL_MS),
    method,
    tokenHash: await hashSessionToken(challengeToken),
    userId,
  };
  await db.transaction(async tx => {
    const authRevision = await lockEligibleAccount(c, tx, userId);
    await tx.insert(core_mfa_challenges).values({ ...values, authRevision });
  });

  return { challengeToken, methods: ["totp", "recovery"] };
};

export interface ConsumedMfaChallenge {
  admin: boolean;
  checkPassword: (result: CompleteSignInResult) => Promise<void>;
  method: SignInMethod;
  /** Set when a recovery code was spent: how many are left. */
  recoveryCodesLeft: null | number;
  userId: number;
}

const countFailedAttempt = async (c: Context, id: number): Promise<void> => {
  const db = c.get("db");
  const [row] = await db
    .update(core_mfa_challenges)
    .set({ attempts: sql`${core_mfa_challenges.attempts} + 1` })
    .where(eq(core_mfa_challenges.id, id))
    .returning({ attempts: core_mfa_challenges.attempts });

  if (row && row.attempts >= MFA_CHALLENGE_MAX_ATTEMPTS) {
    await db.delete(core_mfa_challenges).where(eq(core_mfa_challenges.id, id));
  }
};

/**
 * Finishes a challenge from {@link createMfaChallenge} with a code. Wrong
 * code, another browser, expired, spent or unknown token, and an account on
 * hold, all answer `null`.
 */
export const consumeMfaChallenge = async (
  c: Context,
  { challengeToken, code }: { challengeToken: string; code: string },
): Promise<ConsumedMfaChallenge | null> => {
  const db = c.get("db");
  const [challenge] = await db
    .select()
    .from(core_mfa_challenges)
    .where(
      eq(core_mfa_challenges.tokenHash, await hashSessionToken(challengeToken)),
    )
    .limit(1);
  if (!challenge || challenge.expiresAt.getTime() <= Date.now()) return null;

  const device = await new DeviceModel(c).getExistingDeviceId();
  if (
    !device ||
    (await deviceBindingHash(device.publicId)) !== challenge.deviceBindingHash
  ) {
    await countFailedAttempt(c, challenge.id);

    return null;
  }

  // Before a code is looked at, so a stale challenge never spends a recovery
  // code. Same answer as for an expired one.
  bindAuthProof(c, challenge.userId, { revision: challenge.authRevision });
  try {
    await assertCanAuthenticate(c, challenge.userId);
  } catch (error) {
    if (!(error instanceof AccountHeldError)) throw error;
    await db
      .delete(core_mfa_challenges)
      .where(eq(core_mfa_challenges.id, challenge.id));

    return null;
  }

  const accepted = await acceptMfaCode(c, { code, userId: challenge.userId });
  if (!accepted) {
    await countFailedAttempt(c, challenge.id);

    return null;
  }

  const state =
    challenge.method === "password"
      ? await readPasswordState(c, challenge.userId)
      : undefined;
  if (challenge.method === "password" && !state?.passwordHash) return null;
  const [spent] = await db
    .delete(core_mfa_challenges)
    .where(eq(core_mfa_challenges.id, challenge.id))
    .returning({ id: core_mfa_challenges.id });
  if (!spent) return null;

  return {
    checkPassword: async result => {
      if (state) await checkPasswordSignIn(c, state, challenge.admin, result);
    },
    admin: challenge.admin,
    method: challenge.method,
    recoveryCodesLeft:
      accepted.method === "recovery" ? accepted.recoveryCodesLeft : null,
    userId: challenge.userId,
  };
};
