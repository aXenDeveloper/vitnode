import type { Context } from "hono";

import { and, eq, gt, isNotNull, isNull, lt, sql } from "drizzle-orm";

import { core_users_mfa } from "@/database/mfa";
import { userMfaAppChangedEvent, userMfaEnabledEvent } from "@/events/users";
import { lockEligibleAccount } from "@/lib/account-holds/auth-state";
import { openSecret, sealSecret } from "@/lib/crypto/secret-box";
import { acceptTotpCode, generateTotpSecret, totpUri } from "@/lib/mfa/totp";
import {
  mfaAppChangedNotification,
  mfaEnabledNotification,
} from "@/lib/notifications/core-types";
import { loadApiSiteIdentity } from "@/lib/site-settings.server";
import { markIdentityConfirmed } from "@/models/identity-confirmation";
import {
  findMfa,
  MFA_CHALLENGE_MAX_ATTEMPTS,
  mfaSecretPurpose,
  replaceRecoveryCodes,
} from "@/models/mfa";

import type { IdentityProofError } from "./identity";

import { MFA_INVALID } from "../mfa.schema";
import { proveIdentity, revokeOtherDevices } from "./identity";

/** How long a new authenticator secret waits for its first code. */
const PENDING_TOTP_TTL_MS = 10 * 60_000;

/** A new secret for {@link confirmTotpChange}, sealed together with its limits. */
interface PendingTotpChange {
  attemptsLeft: number;
  expiresAt: number;
  secret: string;
}

const sealPendingChange = async (
  c: Context,
  userId: number,
  { attemptsLeft, expiresAt, secret }: PendingTotpChange,
): Promise<string> =>
  await sealSecret(
    c,
    mfaSecretPurpose(userId),
    [secret, expiresAt, attemptsLeft].join(":"),
  );

/** `null` once it expired. One sealed without its limits counts as expired. */
const openPendingChange = async (
  c: Context,
  userId: number,
  sealed: string,
): Promise<null | PendingTotpChange> => {
  const [secret, expiresAt, attemptsLeft] = (
    await openSecret(c, mfaSecretPurpose(userId), sealed)
  ).split(":");

  return Number(expiresAt) > Date.now() && Number(attemptsLeft) > 0
    ? {
        attemptsLeft: Number(attemptsLeft),
        expiresAt: Number(expiresAt),
        secret,
      }
    : null;
};

interface TotpSecret {
  /** Base32, for typing the key in by hand. */
  secret: string;
  /** The `otpauth://` link the QR code encodes. */
  uri: string;
}

export const describeSecret = async (
  c: Context,
  { email, secret }: { email: string; secret: string },
): Promise<TotpSecret> => ({
  secret,
  uri: totpUri({
    issuer: (await loadApiSiteIdentity(c)).shortTitle,
    label: email,
    secret,
  }),
});

/**
 * Starts setting up the member's first authenticator app: a pending secret,
 * replacing one not confirmed yet.
 */
export const startTotpSetup = async (
  c: Context,
  {
    admin,
    password,
    user,
  }: {
    admin: boolean;
    password?: string;
    user: { email: string; id: number };
  },
): Promise<TotpSecret | { error: "already_enabled" | IdentityProofError }> => {
  const proof = await proveIdentity(c, { admin, password, userId: user.id });
  if (proof) return { error: proof };
  if ((await findMfa(c, user.id))?.enabledAt) {
    return { error: "already_enabled" };
  }

  const secret = generateTotpSecret();
  const totpSecret = await sealSecret(c, mfaSecretPurpose(user.id), secret);
  const pending = {
    createdAt: new Date(),
    failedAttempts: 0,
    lastUsedStep: null,
    totpSecret,
  };
  // Only a pending row is ever replaced: an enabled secret stays, even when
  // two requests race past the check above.
  const saved = await c.get("db").transaction(async tx => {
    await lockEligibleAccount(c, tx, user.id);
    const [row] = await tx
      .insert(core_users_mfa)
      .values({ ...pending, userId: user.id })
      .onConflictDoUpdate({
        set: pending,
        setWhere: isNull(core_users_mfa.enabledAt),
        target: core_users_mfa.userId,
      })
      .returning({ userId: core_users_mfa.userId });

    return row;
  });
  if (!saved) return { error: "already_enabled" };

  return await describeSecret(c, { email: user.email, secret });
};

/**
 * Turns two-factor sign-in on with the first code of the pending secret, and
 * signs the member out of every other device. The secret is dropped after
 * {@link MFA_CHALLENGE_MAX_ATTEMPTS} wrong codes or 10 minutes.
 *
 * @returns ten recovery codes in clear text: shown once, never stored.
 */
export const enableTotp = async (
  c: Context,
  { admin, code, userId }: { admin: boolean; code: string; userId: number },
): Promise<
  | { error: "already_enabled" | "setup_required" | typeof MFA_INVALID }
  | { recoveryCodes: string[] }
> => {
  const row = await findMfa(c, userId);
  if (!row) return { error: "setup_required" };
  if (row.enabledAt) return { error: "already_enabled" };

  const pendingRow = and(
    eq(core_users_mfa.userId, userId),
    eq(core_users_mfa.totpSecret, row.totpSecret),
    isNull(core_users_mfa.enabledAt),
  );
  // Counted before the check, so parallel guesses cannot pass the limit.
  const [attempt] = await c
    .get("db")
    .update(core_users_mfa)
    .set({ failedAttempts: sql`${core_users_mfa.failedAttempts} + 1` })
    .where(
      and(
        pendingRow,
        lt(core_users_mfa.failedAttempts, MFA_CHALLENGE_MAX_ATTEMPTS),
        gt(
          core_users_mfa.createdAt,
          new Date(Date.now() - PENDING_TOTP_TTL_MS),
        ),
      ),
    )
    .returning({ failedAttempts: core_users_mfa.failedAttempts });
  if (!attempt) return { error: "setup_required" };

  const step = acceptTotpCode({
    code,
    lastUsedStep: null,
    secret: await openSecret(c, mfaSecretPurpose(userId), row.totpSecret),
  });
  if (step === null) return { error: MFA_INVALID };

  const recoveryCodes = await c.get("db").transaction(async tx => {
    await lockEligibleAccount(c, tx, userId);
    const [enabled] = await tx
      .update(core_users_mfa)
      .set({ enabledAt: new Date(), failedAttempts: 0, lastUsedStep: step })
      .where(pendingRow)
      .returning({ enabledAt: core_users_mfa.enabledAt });
    if (!enabled) return null;

    const codes = await replaceRecoveryCodes(tx, userId);
    await c.get("notifications").publish({
      actorId: null,
      data: {},
      idempotencyKey: `mfa-enabled:${userId}:${enabled.enabledAt?.getTime()}`,
      recipients: [userId],
      tx,
      type: mfaEnabledNotification,
    });

    return codes;
  });
  if (!recoveryCodes) return { error: "already_enabled" };

  await markIdentityConfirmed(c, { admin });
  await c.get("events").emit(userMfaEnabledEvent, { userId });
  await revokeOtherDevices(c, userId);

  return { recoveryCodes };
};

/**
 * Starts moving to another authenticator app. Sign-in keeps asking for codes
 * of the current app until {@link confirmTotpChange}.
 */
export const startTotpChange = async (
  c: Context,
  user: { email: string; id: number },
): Promise<null | TotpSecret> => {
  const secret = generateTotpSecret();
  const pendingTotpSecret = await sealPendingChange(c, user.id, {
    attemptsLeft: MFA_CHALLENGE_MAX_ATTEMPTS,
    expiresAt: Date.now() + PENDING_TOTP_TTL_MS,
    secret,
  });
  const saved = await c.get("db").transaction(async tx => {
    await lockEligibleAccount(c, tx, user.id);
    const [row] = await tx
      .update(core_users_mfa)
      .set({ pendingTotpSecret })
      .where(
        and(
          eq(core_users_mfa.userId, user.id),
          isNotNull(core_users_mfa.enabledAt),
        ),
      )
      .returning({ userId: core_users_mfa.userId });

    return row;
  });

  return saved ? await describeSecret(c, { email: user.email, secret }) : null;
};

/**
 * Switches sign-in to the new authenticator app with its first code. The old
 * app stops working, recovery codes stay, and every other device is signed out.
 * The new secret is dropped after {@link MFA_CHALLENGE_MAX_ATTEMPTS} wrong codes
 * or 10 minutes. These codes don't count towards the limit of the current app.
 */
export const confirmTotpChange = async (
  c: Context,
  { code, userId }: { code: string; userId: number },
): Promise<"setup_required" | null | typeof MFA_INVALID> => {
  const row = await findMfa(c, userId);
  const sealed = row?.enabledAt ? row.pendingTotpSecret : null;
  const pending = sealed ? await openPendingChange(c, userId, sealed) : null;
  if (!sealed || !pending) return "setup_required";

  // Counted before the check. Of two codes sent at once only one replaces the
  // sealed value, so parallel guesses cannot pass the limit.
  const counted = await sealPendingChange(c, userId, {
    ...pending,
    attemptsLeft: pending.attemptsLeft - 1,
  });
  const [attempt] = await c
    .get("db")
    .update(core_users_mfa)
    .set({ pendingTotpSecret: counted })
    .where(
      and(
        eq(core_users_mfa.userId, userId),
        eq(core_users_mfa.pendingTotpSecret, sealed),
      ),
    )
    .returning({ userId: core_users_mfa.userId });
  if (!attempt) return MFA_INVALID;

  const step = acceptTotpCode({
    code,
    lastUsedStep: null,
    secret: pending.secret,
  });
  if (step === null) return MFA_INVALID;

  const totpSecret = await sealSecret(
    c,
    mfaSecretPurpose(userId),
    pending.secret,
  );

  const changed = await c.get("db").transaction(async tx => {
    await lockEligibleAccount(c, tx, userId);
    const [updated] = await tx
      .update(core_users_mfa)
      .set({
        failedAttempts: 0,
        lastUsedStep: step,
        lockedUntil: null,
        pendingTotpSecret: null,
        totpSecret,
      })
      .where(
        and(
          eq(core_users_mfa.userId, userId),
          eq(core_users_mfa.pendingTotpSecret, counted),
        ),
      )
      .returning({ userId: core_users_mfa.userId });
    if (!updated) return false;

    await c.get("notifications").publish({
      actorId: null,
      data: {},
      idempotencyKey: `mfa-app-changed:${userId}:${Date.now()}`,
      recipients: [userId],
      tx,
      type: mfaAppChangedNotification,
    });

    return true;
  });
  if (!changed) return "setup_required";

  await markIdentityConfirmed(c, { admin: false });
  await c.get("events").emit(userMfaAppChangedEvent, { userId });
  await revokeOtherDevices(c, userId);

  return null;
};
