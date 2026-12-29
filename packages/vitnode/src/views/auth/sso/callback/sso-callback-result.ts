import type { AccountDeletionHold } from "../../sign-in/deletion-hold/schema";
import type { MfaChallenge } from "../../sign-in/mfa/schema";
import type { SSOLinkOffer } from "../link/schema";

export type SSOCallbackFailure =
  | "access_denied"
  | "account_on_hold"
  | "deletion_pending"
  | "email_exists"
  | "email_required"
  | "email_unavailable"
  | "expired"
  | "mfa_required"
  | "provider_error"
  | "unknown";

export type SSOCallbackResult =
  | undefined
  | {
      /** The provider's unverified address, offered as a starting point when `failure` is `email_required`. */
      emailSuggestion?: null | string;
      failure?: SSOCallbackFailure;
      hold?: AccountDeletionHold;
      /** The second-factor challenge when `failure` is `mfa_required`. */
      mfa?: Omit<MfaChallenge, "method">;
      offer?: SSOLinkOffer;
    };

export const ssoCallbackResultFromStatus = (
  status: number,
  offer?: SSOLinkOffer,
): SSOCallbackResult => {
  if (status === 200) return {};
  if (status === 409) {
    return offer
      ? { failure: "email_exists", offer }
      : { failure: "email_exists" };
  }

  return { failure: "unknown" };
};
