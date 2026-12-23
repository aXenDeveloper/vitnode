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
import { core_users } from "@/database/users";
import { userMfaRecoveryCodeUsedEvent } from "@/events/users";
import {
  AccountHeldError,
  bindAuthProof,
  lockEligibleAccount,
} from "@/lib/account-holds/auth-state";
import { loadSecretBoxKey, openWithKey } from "@/lib/crypto/secret-box";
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
  db: Pick<Db, "select"> = c.get("db"),
): Promise<null | typeof core_users_mfa.$inferSelect> => {
  const [row] = await db
    .select()
    .from(core_users_mfa)
    .where(eq(core_users_mfa.userId, userId))
    .limit(1);

  return row ?? null;
};

/** Whether the member finished setting up an authenticator app. */
export const hasTotp = async (
  c: Context,
  userId: number,
  db?: Pick<Db, "select">,
): Promise<boolean> => Boolean((await findMfa(c, userId, db))?.enabledAt);

export const countRecoveryCodesLeft = async (
  c: Context,
  userId: number,
  db: Pick<Db, "select"> = c.get("db"),
): Promise<number> => {
  const [row] = await db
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
  // The account first, like everything else that locks these rows: a code being
  // accepted right now finishes before, instead of the two blocking each other.
  await tx
    .select({ id: core_users.id })
    .from(core_users)
    .where(eq(core_users.id, userId))
    .for("update");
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

export type AcceptedMfaCode =
  | { method: "recovery"; recoveryCodesLeft: number }
  | { method: "totp" };

/**
 * What a transaction found out about a code. Every kind is a result, not an
 * error: the count of wrong codes and the lock have to commit.
 */
type MfaCodeOutcome =
  | { accepted: AcceptedMfaCode; kind: "accepted"; recoveryCodeId?: number }
  | { kind: "locked"; lockedNow: boolean; until: Date }
  | { kind: "rejected" };

const REJECTED: MfaCodeOutcome = { kind: "rejected" };

/** Refuses the member's authenticator codes for a while. */
const lockTotp = async (
  tx: Tx,
  userId: number,
  now: Date,
): Promise<MfaCodeOutcome> => {
  const until = new Date(now.getTime() + MFA_LOCK_MS);
  const [locked] = await tx
    .update(core_users_mfa)
    .set({ failedAttempts: 0, lockedUntil: until })
    .where(
      and(
        eq(core_users_mfa.userId, userId),
        gte(core_users_mfa.failedAttempts, MFA_ACCOUNT_MAX_ATTEMPTS),
      ),
    )
    .returning({ userId: core_users_mfa.userId });

  return { kind: "locked", lockedNow: Boolean(locked), until };
};

interface TakeCodeArgs {
  code: string;
  /** From `loadSecretBoxKey`, loaded before the transaction. */
  secretKey: CryptoKey;
  userId: number;
}

const takeTotp = async (
  c: Context,
  tx: Tx,
  { code, secretKey, userId }: TakeCodeArgs,
): Promise<MfaCodeOutcome> => {
  const { acceptTotpCode } = await import("@/lib/mfa/totp");
  const now = new Date();
  const [row] = await tx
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
    const current = await findMfa(c, userId, tx);
    if (
      current?.enabledAt &&
      current.lockedUntil &&
      current.lockedUntil > now
    ) {
      return { kind: "locked", lockedNow: false, until: current.lockedUntil };
    }

    return REJECTED;
  }

  const step =
    row.failedAttempts > MFA_ACCOUNT_MAX_ATTEMPTS
      ? null
      : acceptTotpCode({
          code,
          lastUsedStep: row.lastUsedStep,
          secret: await openWithKey(
            secretKey,
            mfaSecretPurpose(userId),
            row.totpSecret,
          ),
        });

  if (step === null) {
    return row.failedAttempts >= MFA_ACCOUNT_MAX_ATTEMPTS
      ? await lockTotp(tx, userId, now)
      : REJECTED;
  }

  // Conditional on the step, so one code never passes twice.
  const [updated] = await tx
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

  return updated
    ? { accepted: { method: "totp" }, kind: "accepted" }
    : REJECTED;
};

const takeRecoveryCode = async (
  c: Context,
  tx: Tx,
  { code, userId }: Pick<TakeCodeArgs, "code" | "userId">,
): Promise<MfaCodeOutcome> => {
  const { hashRecoveryCode } = await import("@/lib/mfa/totp");
  const [used] = await tx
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
  if (!used) return REJECTED;

  return {
    accepted: {
      method: "recovery",
      recoveryCodesLeft: await countRecoveryCodesLeft(c, userId, tx),
    },
    kind: "accepted",
    recoveryCodeId: used.id,
  };
};

/**
 * Checks and spends a code inside a transaction that already locked the
 * account. Sends nothing: pass the outcome to {@link settleMfaCode} after the
 * commit.
 */
const takeMfaCode = async (
  c: Context,
  tx: Tx,
  {
    allowRecovery = true,
    code,
    secretKey,
    userId,
  }: TakeCodeArgs & { allowRecovery?: boolean },
): Promise<MfaCodeOutcome> => {
  const { isRecoveryCodeShape, isTotpCodeShape, normalizeMfaCode } =
    await import("@/lib/mfa/totp");
  const normalized = normalizeMfaCode(code);

  if (isTotpCodeShape(normalized)) {
    return await takeTotp(c, tx, { code: normalized, secretKey, userId });
  }
  if (
    allowRecovery &&
    isRecoveryCodeShape(normalized) &&
    (await hasTotp(c, userId, tx))
  ) {
    return await takeRecoveryCode(c, tx, { code: normalized, userId });
  }

  return REJECTED;
};

/**
 * Sends what a committed {@link takeMfaCode} has to tell the member.
 *
 * @throws {MfaLockedError}
 */
const settleMfaCode = async (
  c: Context,
  userId: number,
  outcome: MfaCodeOutcome,
): Promise<AcceptedMfaCode | null> => {
  if (outcome.kind === "rejected") return null;

  if (outcome.kind === "locked") {
    const { lockedNow, until } = outcome;
    if (lockedNow) {
      await sendSecurityAlert(c, async notifications =>
        notifications.publish({
          actorId: null,
          data: {},
          idempotencyKey: `mfa-locked:${userId}:${until.getTime()}`,
          recipients: [userId],
          type: mfaLockedNotification,
        }),
      );
    }

    throw new MfaLockedError(until);
  }

  const { accepted, recoveryCodeId } = outcome;
  if (accepted.method === "recovery") {
    const remaining = accepted.recoveryCodesLeft;
    // The code is spent by now, so a failed alert must not fail the sign-in.
    await sendSecurityAlert(c, async notifications =>
      notifications.publish({
        actorId: null,
        data: { remaining },
        idempotencyKey: `mfa-recovery-code-used:${recoveryCodeId}`,
        recipients: [userId],
        type: mfaRecoveryCodeUsedNotification,
      }),
    );
    await c.get("events").emit(userMfaRecoveryCodeUsedEvent, {
      remaining,
      userId,
    });
  }

  return accepted;
};

/**
 * Checks a second-factor code of an enrolled member - a 6-digit authenticator
 * code (never accepted twice) or an unused recovery code (spent, and the
 * member notified) - and runs `apply`, what the code was asked for, in the same
 * transaction: when it fails, the code is not spent. The account is locked
 * first, so a hold wins or loses against both together.
 * `allowRecovery: false` accepts authenticator codes only.
 *
 * `apply` must do its database work through `tx` and send nothing that cannot
 * be taken back.
 *
 * @returns what `apply` returned as `result`, or `null` for any wrong code.
 * @throws {AccountHeldError} 403 for an account on hold. No code is spent.
 * @throws {MfaLockedError} 423 for an authenticator code while the account is
 * locked after {@link MFA_ACCOUNT_MAX_ATTEMPTS} wrong ones.
 */
export const acceptMfaCode = async <T>(
  c: Context,
  {
    userId,
    ...input
  }: { allowRecovery?: boolean; code: string; userId: number },
  apply: (tx: Tx) => Promise<T>,
): Promise<null | { result: T }> => {
  const secretKey = await loadSecretBoxKey(c);
  const { applied, outcome } = await c.get("db").transaction(async tx => {
    await lockEligibleAccount(c, tx, userId);
    const taken = await takeMfaCode(c, tx, { ...input, secretKey, userId });

    return {
      applied: taken.kind === "accepted" ? { result: await apply(tx) } : null,
      outcome: taken,
    };
  });
  await settleMfaCode(c, userId, outcome);

  return applied;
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

const countFailedAttempt = async (tx: Tx, id: number): Promise<void> => {
  const [row] = await tx
    .update(core_mfa_challenges)
    .set({ attempts: sql`${core_mfa_challenges.attempts} + 1` })
    .where(eq(core_mfa_challenges.id, id))
    .returning({ attempts: core_mfa_challenges.attempts });

  if (row && row.attempts >= MFA_CHALLENGE_MAX_ATTEMPTS) {
    await tx.delete(core_mfa_challenges).where(eq(core_mfa_challenges.id, id));
  }
};

/** The challenge went away under its own code: takes the code back. */
class MfaChallengeGoneError extends Error {
  constructor() {
    super("The sign-in challenge no longer exists.");
    this.name = "MfaChallengeGoneError";
  }
}

const isExpired = ({ expiresAt }: { expiresAt: Date }): boolean =>
  expiresAt.getTime() <= Date.now();

/**
 * Finishes a challenge from {@link createMfaChallenge} with a code. Wrong
 * code, another browser, expired, spent or unknown token, and an account on
 * hold, all answer `null`.
 *
 * One transaction locks the account, then the challenge, and spends the code
 * and the challenge together. Placing a hold locks the account first too, so
 * either both are spent before it, or neither is.
 *
 * @throws {MfaLockedError} 423 while the account's authenticator codes are
 * locked.
 */
export const consumeMfaChallenge = async (
  c: Context,
  { challengeToken, code }: { challengeToken: string; code: string },
): Promise<ConsumedMfaChallenge | null> => {
  const db = c.get("db");
  // Only to learn whose account to lock; everything is read again under it.
  const [found] = await db
    .select({
      authRevision: core_mfa_challenges.authRevision,
      expiresAt: core_mfa_challenges.expiresAt,
      id: core_mfa_challenges.id,
      userId: core_mfa_challenges.userId,
    })
    .from(core_mfa_challenges)
    .where(
      eq(core_mfa_challenges.tokenHash, await hashSessionToken(challengeToken)),
    )
    .limit(1);
  if (!found || isExpired(found)) return null;
  const { userId } = found;

  // Both may query the database, so not while the rows are locked.
  const [device, secretKey] = await Promise.all([
    new DeviceModel(c).getExistingDeviceId(),
    loadSecretBoxKey(c),
  ]);
  const binding = device ? await deviceBindingHash(device.publicId) : null;

  bindAuthProof(c, userId, { revision: found.authRevision });

  const attempt = async (tx: Tx) => {
    await lockEligibleAccount(c, tx, userId);
    const [challenge] = await tx
      .select()
      .from(core_mfa_challenges)
      .where(
        and(
          eq(core_mfa_challenges.id, found.id),
          eq(core_mfa_challenges.userId, userId),
        ),
      )
      .for("update");
    if (
      !challenge ||
      isExpired(challenge) ||
      challenge.attempts >= MFA_CHALLENGE_MAX_ATTEMPTS
    ) {
      return null;
    }
    if (challenge.deviceBindingHash !== binding) {
      await countFailedAttempt(tx, challenge.id);

      return null;
    }

    const state =
      challenge.method === "password"
        ? await readPasswordState(c, userId, tx)
        : undefined;
    if (challenge.method === "password" && !state?.passwordHash) return null;

    const outcome = await takeMfaCode(c, tx, { code, secretKey, userId });
    if (outcome.kind === "rejected") await countFailedAttempt(tx, challenge.id);
    if (outcome.kind === "accepted") {
      const [spent] = await tx
        .delete(core_mfa_challenges)
        .where(eq(core_mfa_challenges.id, challenge.id))
        .returning({ id: core_mfa_challenges.id });
      if (!spent) throw new MfaChallengeGoneError();
    }

    return { challenge, outcome, state };
  };

  let attempted: Awaited<ReturnType<typeof attempt>>;
  try {
    attempted = await db.transaction(attempt);
  } catch (error) {
    if (error instanceof MfaChallengeGoneError) return null;
    if (!(error instanceof AccountHeldError)) throw error;
    // Same answer as for an expired one.
    await db
      .delete(core_mfa_challenges)
      .where(eq(core_mfa_challenges.id, found.id));

    return null;
  }
  if (!attempted) return null;

  const { challenge, outcome, state } = attempted;
  const accepted = await settleMfaCode(c, userId, outcome);
  if (!accepted) return null;

  return {
    checkPassword: async result => {
      if (state) await checkPasswordSignIn(c, state, challenge.admin, result);
    },
    admin: challenge.admin,
    method: challenge.method,
    recoveryCodesLeft:
      accepted.method === "recovery" ? accepted.recoveryCodesLeft : null,
    userId,
  };
};
