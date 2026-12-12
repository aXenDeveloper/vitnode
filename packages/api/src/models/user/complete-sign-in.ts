import type { Context } from "hono";

import { HTTPException } from "hono/http-exception";

import type { EnvVitNode } from "@/middlewares/global.middleware";
import type { MfaMethod } from "@/models/mfa";

import {
  type AccountDeletionHold,
  assertNoAccountDeletion,
  holdSignInForAccountDeletion,
} from "@/lib/account-deletion/sign-in-hold";
import { isStaff } from "@/lib/check-staff-permission";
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

/**
 * Whether a sign-in by `method` asks an enrolled member for a second factor.
 * A user-verified passkey already is two factors; a new account has none; a
 * deletion hold is only handed out after the second factor.
 */
const asksForSecondFactor = (method: SignInMethod): boolean =>
  method === "password" || method === "sso";

/**
 * What runs once every factor is in: the account deletion hold, then the
 * session.
 *
 * @throws {HTTPException} 403 for an AdminCP sign-in of an account without
 * admin access or scheduled for deletion.
 */
export const finishSignIn = async (
  c: Context<EnvVitNode>,
  {
    admin,
    method,
    userId,
  }: { admin: boolean; method: SignInMethod; userId: number },
): Promise<CompleteSignInResult> => {
  if (method !== "deletion_cancel" && method !== "sign_up") {
    if (admin) {
      await assertNoAccountDeletion(c, userId);
    } else {
      const hold = await holdSignInForAccountDeletion(c, userId);
      if (hold) return { hold, kind: "deletion_hold" };
    }
  }

  const { token } = admin
    ? await new SessionAdminModel(c).createSessionByUserId(userId)
    : await new SessionModel(c).createSessionByUserId(userId);

  return { kind: "session", token, userId };
};

/**
 * The one place a sign-in turns into a session. Every route that signs a
 * member in calls this instead of creating a session itself, so a check that
 * must hold for every sign-in cannot be bypassed through another route.
 *
 * Order: second factor for password and SSO sign-ins of an enrolled member
 * (answers `mfa_required`, no session), then the account deletion hold, then
 * the session. Route-specific answers that are not sign-in policy (an
 * unverified email) stay in the routes and run before this.
 *
 * @throws {HTTPException} 403 for an AdminCP sign-in of an account without
 * admin access or scheduled for deletion.
 */
export const completeSignIn = async (
  c: Context<EnvVitNode>,
  args: { admin: boolean; method: SignInMethod; userId: number },
): Promise<CompleteSignInResult> => {
  const { admin, method, userId } = args;

  if (asksForSecondFactor(method) && (await hasTotp(c, userId))) {
    if (admin && !(await isStaff(c, { live: true, type: "admin", userId }))) {
      throw new HTTPException(403);
    }

    return {
      kind: "mfa_required",
      ...(await createMfaChallenge(c, args)),
    };
  }

  return await finishSignIn(c, args);
};
