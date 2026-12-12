import type { Context } from "hono";

import { and, count, eq, isNull, lt, or, sql } from "drizzle-orm";

import type { SignInMethod } from "@/models/user/complete-sign-in";

import {
  core_mfa_challenges,
  core_users_mfa,
  core_users_mfa_recovery_codes,
} from "@/database/mfa";
import { userMfaRecoveryCodeUsedEvent } from "@/events/users";
import { openSecret } from "@/lib/crypto/secret-box";
import {
  acceptTotpCode,
  generateRecoveryCodes,
  hashRecoveryCode,
  isRecoveryCodeShape,
  isTotpCodeShape,
  normalizeMfaCode,
} from "@/lib/mfa/totp";
import { mfaRecoveryCodeUsedNotification } from "@/lib/notifications/core-types";
import { hashSessionToken } from "@/lib/session-token";

import { DeviceModel } from "./device";

/** A sign-in challenge lives this long. */
export const MFA_CHALLENGE_TTL_MS = 5 * 60_000;
/** Wrong codes a challenge takes before it is deleted. */
export const MFA_CHALLENGE_MAX_ATTEMPTS = 5;

/** The second factors a challenge accepts. */
export type MfaMethod = "recovery" | "totp";

type Db = Context["var"]["db"];
type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

/** The `purpose` a member's TOTP secret is sealed for. */
export const mfaSecretPurpose = (userId: number): string => `mfa:${userId}`;

const randomToken = (): string => {
  const bytes = crypto.getRandomValues(new Uint8Array(32));

  return Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
};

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

/** Removes the authenticator, recovery codes and pending challenges of a member. */
export const deleteMfa = async (tx: Db | Tx, userId: number): Promise<void> => {
  await tx
    .delete(core_mfa_challenges)
    .where(eq(core_mfa_challenges.userId, userId));
  await tx
    .delete(core_users_mfa_recovery_codes)
    .where(eq(core_users_mfa_recovery_codes.userId, userId));
  await tx.delete(core_users_mfa).where(eq(core_users_mfa.userId, userId));
};

const acceptTotp = async (
  c: Context,
  userId: number,
  code: string,
): Promise<boolean> => {
  const row = await findMfa(c, userId);
  if (!row?.enabledAt) return false;

  const secret = await openSecret(c, mfaSecretPurpose(userId), row.totpSecret);
  const step = acceptTotpCode({
    code,
    lastUsedStep: row.lastUsedStep,
    secret,
  });
  if (step === null) return false;

  // Conditional on the step, so two requests racing with one code cannot both
  // pass: the second finds the step already taken.
  const [updated] = await c
    .get("db")
    .update(core_users_mfa)
    .set({ lastUsedStep: step })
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
 */
export const acceptMfaCode = async (
  c: Context,
  {
    allowRecovery = true,
    code,
    userId,
  }: { allowRecovery?: boolean; code: string; userId: number },
): Promise<AcceptedMfaCode | null> => {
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
 * and 5 wrong codes.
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
  const challengeToken = randomToken();

  await db.insert(core_mfa_challenges).values({
    admin,
    deviceBindingHash: await deviceBindingHash(device.publicId),
    expiresAt: new Date(now.getTime() + MFA_CHALLENGE_TTL_MS),
    method,
    tokenHash: await hashSessionToken(challengeToken),
    userId,
  });

  return { challengeToken, methods: ["totp", "recovery"] };
};

export interface ConsumedMfaChallenge {
  admin: boolean;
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
 * code, another browser, expired, spent or unknown token all answer `null`.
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

  const accepted = await acceptMfaCode(c, { code, userId: challenge.userId });
  if (!accepted) {
    await countFailedAttempt(c, challenge.id);

    return null;
  }

  const [spent] = await db
    .delete(core_mfa_challenges)
    .where(eq(core_mfa_challenges.id, challenge.id))
    .returning({ id: core_mfa_challenges.id });
  if (!spent) return null;

  return {
    admin: challenge.admin,
    method: challenge.method,
    recoveryCodesLeft:
      accepted.method === "recovery" ? accepted.recoveryCodesLeft : null,
    userId: challenge.userId,
  };
};
