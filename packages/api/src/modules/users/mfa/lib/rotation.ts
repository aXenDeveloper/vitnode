import type { Context } from "hono";

import { and, eq, isNotNull } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import type { AccountDeletionHold } from "@/lib/account-deletion/sign-in-hold";
import type { EnvVitNode } from "@/middlewares/global.middleware";

import { core_mfa_challenges, core_users_mfa } from "@/database/mfa";
import { core_users } from "@/database/users";
import {
  userMfaAppChangedEvent,
  userMfaRecoveryCodesRegeneratedEvent,
} from "@/events/users";
import {
  AccountHeldError,
  bindAuthProof,
  lockEligibleAccountState,
} from "@/lib/account-holds/auth-state";
import { deleteAuthCookie } from "@/lib/auth-cookie";
import { loadSecretBoxKey, openWithKey } from "@/lib/crypto/secret-box";
import { describeError } from "@/lib/error-details";
import { assertCanRotateMfa } from "@/lib/mfa/rotation-eligibility";
import { acceptTotpCode } from "@/lib/mfa/totp";
import { mfaAppChangedNotification } from "@/lib/notifications/core-types";
import { hashSessionToken } from "@/lib/session-token";
import { DeviceModel } from "@/models/device";
import {
  countFailedAttempt,
  deviceBindingHash,
  isExpired,
  MFA_CHALLENGE_MAX_ATTEMPTS,
  mfaSecretPurpose,
  replaceRecoveryCodes,
} from "@/models/mfa";
import {
  type CompleteSignInResult,
  finishSignIn,
  type SignInMethod,
} from "@/models/user/complete-sign-in";
import {
  checkPasswordSignIn,
  readPasswordState,
} from "@/models/user/password-guard";

import { MFA_INVALID, MFA_ROTATION_EXPIRED } from "../mfa.schema";
import { revokeOtherDevices } from "./identity";

type Tx = Parameters<Parameters<Context["var"]["db"]["transaction"]>[0]>[0];

interface RotatedMfa {
  admin: boolean;
  method: SignInMethod;
  /** Set for a password sign-in, to notice a password changed meanwhile. */
  passwordState?: { id: number; passwordHash: null | string };
  /** Clear text: shown once, never stored. */
  recoveryCodes: string[];
  userId: number;
}

/** What became of the sign-in whose authenticator was just replaced. */
export type RotatedSignIn =
  | { hold: AccountDeletionHold; status: "deletion_hold" }
  | { id: number; status: "signed_in" }
  | { status: "sign_in_again" };

/**
 * Replaces an imported authenticator with the one the member just set up, with
 * its first code. One transaction locks the account and the continuation,
 * swaps the secret, records the rotation, replaces the recovery codes and drops
 * every pending sign-in. Until it commits, the old authenticator is the one
 * that counts.
 *
 * @throws {HTTPException} 403 when the account may not sign in this way any
 * more. Nothing was changed.
 */
export const completeMfaRotation = async (
  c: Context,
  { code, rotationToken }: { code: string; rotationToken: string },
): Promise<
  RotatedMfa | { error: typeof MFA_INVALID | typeof MFA_ROTATION_EXPIRED }
> => {
  const db = c.get("db");
  const expired = { error: MFA_ROTATION_EXPIRED };
  // Only to learn whose account to lock; everything is read again under it.
  const [found] = await db
    .select({
      admin: core_mfa_challenges.admin,
      authRevision: core_mfa_challenges.authRevision,
      expiresAt: core_mfa_challenges.expiresAt,
      id: core_mfa_challenges.id,
      method: core_mfa_challenges.method,
      userId: core_mfa_challenges.userId,
    })
    .from(core_mfa_challenges)
    .where(
      and(
        eq(
          core_mfa_challenges.tokenHash,
          await hashSessionToken(rotationToken),
        ),
        isNotNull(core_mfa_challenges.rotationSecret),
      ),
    )
    .limit(1);
  if (!found || isExpired(found)) return expired;
  const { userId } = found;

  // These may query the database, so not while the rows are locked.
  const [device, secretKey] = await Promise.all([
    new DeviceModel(c).getExistingDeviceId(),
    loadSecretBoxKey(c),
  ]);
  const binding = device ? await deviceBindingHash(device.publicId) : null;
  bindAuthProof(c, userId, { revision: found.authRevision });
  await assertCanRotateMfa(c, found);

  const rotate = async (tx: Tx) => {
    const { mfaRotationState } = await lockEligibleAccountState(c, tx, userId);
    if (mfaRotationState !== "required") return expired;
    const [pending] = await tx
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
      !pending?.rotationSecret ||
      isExpired(pending) ||
      pending.attempts >= MFA_CHALLENGE_MAX_ATTEMPTS
    ) {
      return expired;
    }
    if (pending.deviceBindingHash !== binding) {
      await countFailedAttempt(tx, pending.id);

      return expired;
    }

    const { admin, method, rotationSecret } = pending;
    const passwordState =
      method === "password"
        ? await readPasswordState(c, userId, tx)
        : undefined;
    if (method === "password" && !passwordState?.passwordHash) return expired;

    const step = acceptTotpCode({
      code,
      lastUsedStep: null,
      secret: await openWithKey(
        secretKey,
        mfaSecretPurpose(userId),
        rotationSecret,
      ),
    });
    if (step === null) {
      return (await countFailedAttempt(tx, pending.id))
        ? expired
        : { error: MFA_INVALID };
    }

    const now = new Date();
    const [recorded] = await tx
      .update(core_users)
      .set({ mfaRotationState: "completed" })
      .where(
        and(
          eq(core_users.id, userId),
          eq(core_users.mfaRotationState, "required"),
        ),
      )
      .returning({ userId: core_users.id });
    const [replaced] = await tx
      .update(core_users_mfa)
      .set({
        enabledAt: now,
        failedAttempts: 0,
        lastUsedStep: step,
        lockedUntil: null,
        pendingTotpSecret: null,
        // Sealed for this member already, under the purpose sign-in opens.
        totpSecret: rotationSecret,
      })
      .where(
        and(
          eq(core_users_mfa.userId, userId),
          isNotNull(core_users_mfa.enabledAt),
        ),
      )
      .returning({ userId: core_users_mfa.userId });
    if (!recorded || !replaced) {
      throw new Error("The imported authenticator is no longer there.");
    }

    const recoveryCodes = await replaceRecoveryCodes(tx, userId);
    await tx
      .delete(core_mfa_challenges)
      .where(eq(core_mfa_challenges.userId, userId));
    await c.get("notifications").publish({
      actorId: null,
      data: {},
      idempotencyKey: `mfa-app-changed:${userId}:${now.getTime()}`,
      recipients: [userId],
      tx,
      type: mfaAppChangedNotification,
    });

    return { admin, method, passwordState, recoveryCodes, userId };
  };

  try {
    return await db.transaction(rotate);
  } catch (error) {
    if (!(error instanceof AccountHeldError)) throw error;
    // Same answer as for an expired one.
    await db
      .delete(core_mfa_challenges)
      .where(eq(core_mfa_challenges.id, found.id));

    return expired;
  }
};

/**
 * Finishes the sign-in that {@link completeMfaRotation} was part of. The new
 * authenticator is in use by now and the recovery codes have to reach the
 * member, so whatever goes wrong here ends in `sign_in_again`, never in an
 * error: a fresh sign-in works with the new app.
 */
export const finishRotatedSignIn = async (
  c: Context<EnvVitNode>,
  { admin, method, passwordState, userId }: RotatedMfa,
): Promise<RotatedSignIn> => {
  let result: CompleteSignInResult | undefined;
  try {
    await c.get("events").emit(userMfaAppChangedEvent, { userId });
    await c
      .get("events")
      .emit(userMfaRecoveryCodesRegeneratedEvent, { userId });
    await revokeOtherDevices(c, userId);

    result = await finishSignIn(c, {
      admin,
      method,
      secondFactor: true,
      userId,
    });
    if (passwordState) {
      await checkPasswordSignIn(c, passwordState, admin, result);
    }
    if (result.kind === "session") return { id: userId, status: "signed_in" };
    if (result.kind === "deletion_hold") {
      return { hold: result.hold, status: "deletion_hold" };
    }
  } catch (error) {
    if (result?.kind === "session") {
      const { authorization } = c.get("core");
      deleteAuthCookie(
        c,
        admin ? authorization.adminCookieName : authorization.cookieName,
      );
    }
    if (!(error instanceof HTTPException)) {
      await c
        .get("log")
        ?.error(
          `Could not finish the sign-in of user ${userId} after replacing their authenticator: ${describeError(error)}`,
        )
        .catch(() => undefined);
    }
  }

  return { status: "sign_in_again" };
};
