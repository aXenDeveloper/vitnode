import type { Context } from "hono";

import { and, eq, isNotNull, isNull } from "drizzle-orm";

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
import { findMfa, mfaSecretPurpose, replaceRecoveryCodes } from "@/models/mfa";

import type { IdentityProofError } from "./identity";

import { MFA_INVALID } from "../mfa.schema";
import { proveIdentity, revokeOtherDevices } from "./identity";

interface TotpSecret {
  /** Base32, for typing the key in by hand. */
  secret: string;
  /** The `otpauth://` link the QR code encodes. */
  uri: string;
}

const describeSecret = async (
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
  // Only a pending row is ever replaced: an enabled secret stays, even when
  // two requests race past the check above.
  const saved = await c.get("db").transaction(async tx => {
    await lockEligibleAccount(c, tx, user.id);
    const [row] = await tx
      .insert(core_users_mfa)
      .values({ totpSecret, userId: user.id })
      .onConflictDoUpdate({
        set: { createdAt: new Date(), lastUsedStep: null, totpSecret },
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
 * signs the member out of every other device.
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
      .set({ enabledAt: new Date(), lastUsedStep: step })
      .where(
        and(
          eq(core_users_mfa.userId, userId),
          eq(core_users_mfa.totpSecret, row.totpSecret),
          isNull(core_users_mfa.enabledAt),
        ),
      )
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
  const pendingTotpSecret = await sealSecret(
    c,
    mfaSecretPurpose(user.id),
    secret,
  );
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
 */
export const confirmTotpChange = async (
  c: Context,
  { code, userId }: { code: string; userId: number },
): Promise<"setup_required" | null | typeof MFA_INVALID> => {
  const row = await findMfa(c, userId);
  const newSecret = row?.enabledAt ? row.pendingTotpSecret : null;
  if (!newSecret) return "setup_required";

  const step = acceptTotpCode({
    code,
    lastUsedStep: null,
    secret: await openSecret(c, mfaSecretPurpose(userId), newSecret),
  });
  if (step === null) return MFA_INVALID;

  const changed = await c.get("db").transaction(async tx => {
    await lockEligibleAccount(c, tx, userId);
    const [updated] = await tx
      .update(core_users_mfa)
      .set({
        failedAttempts: 0,
        lastUsedStep: step,
        lockedUntil: null,
        pendingTotpSecret: null,
        totpSecret: newSecret,
      })
      .where(
        and(
          eq(core_users_mfa.userId, userId),
          eq(core_users_mfa.pendingTotpSecret, newSecret),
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
