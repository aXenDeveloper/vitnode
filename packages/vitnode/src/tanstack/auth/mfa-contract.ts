import { zodMfaRotationRequired } from "@vitnode/api/modules/users/mfa/mfa.schema";
import { z } from "zod";

import type { AccountDeletionHold } from "@/views/auth/sign-in/deletion-hold/schema";
import type {
  MfaChallenge,
  MfaRotation,
} from "@/views/auth/sign-in/mfa/schema";

import { RATE_LIMIT_STATUS } from "@/lib/fetcher/rate-limit";
import { accountDeletionHoldOf } from "@/views/auth/sign-in/deletion-hold/schema";
import { mfaChallengeOf } from "@/views/auth/sign-in/mfa/schema";

import type { AccountDeletionHeld } from "./contract";

/** A sign-in step accepted the first factor; the member has two-factor sign-in on. */
export interface MfaRequired {
  challenge: Omit<MfaChallenge, "method">;
  ok: false;
  reason: "mfa_required";
}

/** `401 { error: "mfa_required" }` as a result, or `null` for any other answer. */
export const mfaRequiredOf = (
  status: number,
  body: unknown,
): MfaRequired | null => {
  if (status !== 401) return null;
  const challenge = mfaChallengeOf(body);

  return challenge ? { challenge, ok: false, reason: "mfa_required" } : null;
};

export const mfaSignInInputSchema = z.object({
  challengeToken: z.string().min(16).max(256),
  code: z.string().trim().min(6).max(32),
});

export type MfaSignInInput = z.infer<typeof mfaSignInInputSchema>;

/** The status while the account's authenticator codes are refused. */
export const MFA_LOCKED_STATUS = 423;

export type MfaSignInResult =
  | AccountDeletionHeld
  | { ok: false; reason: "invalid" | "rate_limited" | "server_error" }
  | { ok: false; reason: "locked"; retryAt: string }
  /** The code is right, but its authenticator has to be replaced first. */
  | { ok: false; reason: "rotation_required"; rotation: MfaRotation }
  | {
      ok: true;
      /** Set when a recovery code was used: how many are left. */
      recoveryCodesLeft: null | number;
    };

const mfaSignInSuccessSchema = z.object({
  recoveryCodesLeft: z.number().int().nullable(),
});

const mfaLockedSchema = z.object({ retryAt: z.iso.datetime() });

/** The answer of `POST /users/sign_in/mfa` as a result. */
export const mfaSignInResultFromStatus = (
  status: number,
  body?: unknown,
): MfaSignInResult => {
  if (status === 201) {
    const parsed = mfaSignInSuccessSchema.safeParse(body);

    return {
      ok: true,
      recoveryCodesLeft: parsed.success ? parsed.data.recoveryCodesLeft : null,
    };
  }
  if (status === 400) return { ok: false, reason: "invalid" };
  if (status === 401) {
    const required = zodMfaRotationRequired.safeParse(body);
    if (required.success) {
      const { rotationToken, secret, uri } = required.data;

      return {
        ok: false,
        reason: "rotation_required",
        rotation: { rotationToken, secret, uri },
      };
    }
  }
  if (status === 403) {
    const hold = accountDeletionHoldOf(body);
    if (hold) return { hold, ok: false, reason: "account_deletion_pending" };
  }
  if (status === MFA_LOCKED_STATUS) {
    const locked = mfaLockedSchema.safeParse(body);
    if (locked.success) {
      return { ok: false, reason: "locked", retryAt: locked.data.retryAt };
    }
  }
  if (status === RATE_LIMIT_STATUS) {
    return { ok: false, reason: "rate_limited" };
  }

  return { ok: false, reason: "server_error" };
};

export const mfaRotationInputSchema = z.object({
  code: z.string().trim().min(6).max(32),
  rotationToken: z.string().min(16).max(256),
});

export type MfaRotationInput = z.infer<typeof mfaRotationInputSchema>;

/** What became of the sign-in once the authenticator was replaced. */
export type MfaRotatedSignIn =
  | { hold: AccountDeletionHold; status: "deletion_hold" }
  | { status: "sign_in_again" }
  | { status: "signed_in" };

export type MfaRotationResult =
  | {
      ok: false;
      /** `expired`: sign in from the start; nothing can be retried. */
      reason: "expired" | "invalid" | "rate_limited" | "server_error";
    }
  | {
      ok: true;
      /** Clear text, shown once. */
      recoveryCodes: string[];
      signIn: MfaRotatedSignIn;
    };

const mfaRotationSuccessSchema = z.object({
  recoveryCodes: z.array(z.string()),
  // The codes are shown once, so nothing wrong in here may hide them.
  signIn: z
    .object({ hold: z.unknown().optional(), status: z.string() })
    .catch({ status: "sign_in_again" }),
});

/** The answer of `POST /users/sign_in/mfa/rotation` as a result. */
export const mfaRotationResultFromStatus = (
  status: number,
  body?: unknown,
): MfaRotationResult => {
  if (status === 201) {
    const parsed = mfaRotationSuccessSchema.safeParse(body);
    if (!parsed.success) return { ok: false, reason: "expired" };
    const { recoveryCodes, signIn } = parsed.data;
    const hold =
      signIn.status === "deletion_hold"
        ? accountDeletionHoldOf(signIn.hold)
        : null;

    return {
      ok: true,
      recoveryCodes,
      signIn: hold
        ? { hold, status: "deletion_hold" }
        : {
            status:
              signIn.status === "signed_in" ? "signed_in" : "sign_in_again",
          },
    };
  }
  if (status === 400) return { ok: false, reason: "invalid" };
  if (status === 403 || status === 409) return { ok: false, reason: "expired" };
  if (status === RATE_LIMIT_STATUS)
    return { ok: false, reason: "rate_limited" };

  return { ok: false, reason: "server_error" };
};
