import { zodMfaRequired } from "@vitnode/api/modules/users/mfa/mfa.schema";

import type { SignInMethod } from "../../last-sign-in-method";

/** A sign-in waiting for its second factor, from a `401 mfa_required` answer. */
export interface MfaChallenge {
  challengeToken: string;
  /** How the first step signed in, remembered once the code is accepted. */
  method: SignInMethod;
  methods: ("recovery" | "totp")[];
}

/** Why a code was not accepted. `invalid` covers wrong, expired and spent challenges alike. */
export type MfaCodeFailure = "invalid" | "rate_limited" | "server_error";

/**
 * Sends a code for the challenge. Resolves with a failure, or - once signed in
 * - with how many recovery codes are left when one was used.
 */
export type MfaCodeSubmit = (
  challenge: MfaChallenge,
  code: string,
) => Promise<
  { failure: MfaCodeFailure } | { recoveryCodesLeft: null | number }
>;

/** The challenge in a `401 { error: "mfa_required" }` body, or `null` for any other body. */
export const mfaChallengeOf = (
  body: unknown,
): null | Omit<MfaChallenge, "method"> => {
  const parsed = zodMfaRequired.safeParse(body);

  return parsed.success
    ? {
        challengeToken: parsed.data.challengeToken,
        methods: parsed.data.methods,
      }
    : null;
};
