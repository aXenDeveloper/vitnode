import { zodMfaRequired } from "@vitnode/api/modules/users/mfa/mfa.schema";

import type { SignInMethod } from "../../last-sign-in-method";

/** A sign-in waiting for its second factor, from a `401 mfa_required` answer. */
export interface MfaChallenge {
  challengeToken: string;
  /** How the first step signed in, remembered once the code is accepted. */
  method: SignInMethod;
  methods: ("recovery" | "totp")[];
}

/**
 * Why a code was not accepted. `invalid` covers wrong, expired and spent
 * challenges alike. `locked`: after too many wrong ones, authenticator codes
 * are refused until `retryAt`; the challenge still takes a recovery code.
 */
export type MfaCodeRejection =
  | { failure: "invalid" | "rate_limited" }
  | { failure: "locked"; retryAt: string };

/**
 * Sends a code for the challenge. Resolves with a failure, or - once signed in
 * - with how many recovery codes are left when one was used.
 */
export type MfaCodeSubmit = (
  challenge: MfaChallenge,
  code: string,
) => Promise<
  | MfaCodeRejection
  | { failure: "server_error" }
  | { recoveryCodesLeft: null | number }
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
