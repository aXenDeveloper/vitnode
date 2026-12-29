import type { Context } from "hono";

import { HTTPException } from "hono/http-exception";

import type { EnvVitNode } from "@/middlewares/global.middleware";
import type { MfaMethod } from "@/models/mfa";

import {
  type AccountDeletionHold,
  assertNoAccountDeletion,
  holdSignInForAccountDeletion,
} from "@/lib/account-deletion/sign-in-hold";
import {
  assertCanAuthenticate,
  readEligibleAccount,
} from "@/lib/account-holds/auth-state";
import { isStaff } from "@/lib/check-staff-permission";
import { assertCanRotateMfa } from "@/lib/mfa/rotation-eligibility";
import { trackSignInDevice } from "@/lib/security-alerts";
import { createMfaChallenge, hasTotp } from "@/models/mfa";

import { SessionModel } from "../session";
import { SessionAdminModel } from "../session-admin";

/** How the member proved who they are, for the checks that depend on it. */
export type SignInMethod =
  | "deletion_cancel"
  | "passkey"
  | "password"
  | "sign_up"
  | "sso";

export type CompleteSignInResult =
  | {
      /** No session yet: finish with `POST /users/sign_in/mfa`. */
      challengeToken: string;
      kind: "mfa_required";
      methods: MfaMethod[];
    }
  | {
      /** No session yet: the account is scheduled for deletion. */
      hold: AccountDeletionHold;
      kind: "deletion_hold";
    }
  | {
      kind: "session";
      /** The raw session token whose cookie was just set. */
      token: string;
      userId: number;
    };

/** Whether the passkey this sign-in used counts as both factors. */
const isTwoFactorPasskey = (c: Context, method: SignInMethod): boolean =>
  method === "passkey" && c.get("core").authorization.twoFactor.passkeysCount;

/**
 * Whether a sign-in by `method` asks an enrolled member for a second factor.
 * A user-verified passkey already is two factors, unless the site turned that
 * off; a new account has none; a deletion hold is only handed out after the
 * second factor.
 */
const asksForSecondFactor = (c: Context, method: SignInMethod): boolean =>
  method === "password" ||
  method === "sso" ||
  (method === "passkey" && !isTwoFactorPasskey(c, method));

interface FinishSignInArgs {
  admin: boolean;
  method: SignInMethod;
  /** The member used a second factor, so sensitive actions need no new code for a while. */
  secondFactor: boolean;
  userId: number;
}

const startSession = async (
  c: Context<EnvVitNode>,
  { admin, method, secondFactor, userId }: FinishSignInArgs,
): Promise<CompleteSignInResult> => {
  if (method !== "deletion_cancel" && method !== "sign_up") {
    if (admin) {
      await assertNoAccountDeletion(c, userId);
    } else {
      const hold = await holdSignInForAccountDeletion(c, userId);
      if (hold) return { hold, kind: "deletion_hold" };
    }
  }

  await trackSignInDevice(c, userId);

  const session = admin ? new SessionAdminModel(c) : new SessionModel(c);
  const { token } = secondFactor
    ? await session.createSessionByUserId(userId, { identityConfirmed: true })
    : await session.createSessionByUserId(userId);

  return { kind: "session", token, userId };
};

/**
 * What runs once every factor is in: the account hold check, the account
 * deletion hold, the alert for a device the account never used, then the
 * session - whose transaction checks for a hold once more.
 *
 * @throws {HTTPException} 403 for an account on hold, or a sign-in that began
 * before a hold; for an AdminCP sign-in of an account without admin access or
 * scheduled for deletion.
 */
export const finishSignIn = async (
  c: Context<EnvVitNode>,
  args: FinishSignInArgs,
): Promise<CompleteSignInResult> => {
  await assertCanAuthenticate(c, args.userId);

  return await startSession(c, args);
};

/**
 * The one place a sign-in turns into a session. Every route that signs a
 * member in calls this instead of creating a session itself, so a check that
 * must hold for every sign-in cannot be bypassed through another route.
 *
 * Order: account holds, which refuse the sign-in like a wrong password would
 * (see `bindAuthProof` for flows that began before a hold), then an imported
 * authenticator that must be replaced, which every method has to go through
 * (also a passkey that counts as two factors), then the second
 * factor for password and SSO sign-ins (and passkeys, when the site does not
 * count them as two factors) of an enrolled member (answers `mfa_required`, no
 * session), then the account deletion hold, then the session. Route-specific
 * answers that are not sign-in policy (an unverified email) stay in the routes
 * and run before this.
 *
 * @throws {HTTPException} 403 for an account on hold; for an AdminCP sign-in of
 * an account without admin access or scheduled for deletion; for an account
 * whose imported authenticator is missing before it was replaced.
 */
export const completeSignIn = async (
  c: Context<EnvVitNode>,
  args: { admin: boolean; method: SignInMethod; userId: number },
): Promise<CompleteSignInResult> => {
  const { admin, method, userId } = args;
  const { mfaRotationState } = await readEligibleAccount(c, userId);

  if (mfaRotationState === "required") {
    await assertCanRotateMfa(c, args);

    return {
      kind: "mfa_required",
      ...(await createMfaChallenge(c, { ...args, imported: true })),
    };
  }

  if (asksForSecondFactor(c, method) && (await hasTotp(c, userId))) {
    if (admin && !(await isStaff(c, { live: true, type: "admin", userId }))) {
      throw new HTTPException(403);
    }

    return {
      kind: "mfa_required",
      ...(await createMfaChallenge(c, args)),
    };
  }

  return await startSession(c, {
    ...args,
    secondFactor: isTwoFactorPasskey(c, method),
  });
};
