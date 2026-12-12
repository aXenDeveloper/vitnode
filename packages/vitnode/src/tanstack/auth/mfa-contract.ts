import { z } from "zod";

import type { MfaChallenge } from "@/views/auth/sign-in/mfa/schema";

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

export type MfaSignInResult =
  | AccountDeletionHeld
  | { ok: false; reason: "invalid" | "rate_limited" | "server_error" }
  | {
      ok: true;
      /** Set when a recovery code was used: how many are left. */
      recoveryCodesLeft: null | number;
    };

const mfaSignInSuccessSchema = z.object({
  recoveryCodesLeft: z.number().int().nullable(),
});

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
  if (status === 403) {
    const hold = accountDeletionHoldOf(body);
    if (hold) return { hold, ok: false, reason: "account_deletion_pending" };
  }
  if (status === RATE_LIMIT_STATUS) {
    return { ok: false, reason: "rate_limited" };
  }

  return { ok: false, reason: "server_error" };
};
