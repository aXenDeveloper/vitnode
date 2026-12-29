import { useQuery } from "@tanstack/react-query";

import type { AccountDeletionHold } from "../../sign-in/deletion-hold/schema";
import type { MfaChallenge } from "../../sign-in/mfa/schema";
import type { SSOLinkOffer } from "../link/schema";
import type { SSOCallbackResult } from "./sso-callback-result";

export type SSOCallbackState =
  | { challenge: Omit<MfaChallenge, "method">; kind: "mfa_required" }
  | { emailSuggestion: null | string; kind: "email_required" }
  | { hold: AccountDeletionHold; kind: "deletion_pending" }
  | { kind: "email_exists"; offer: null | SSOLinkOffer }
  | {
      kind:
        | "access_denied"
        | "account_on_hold"
        | "confirm_invalid"
        | "confirm_other_browser"
        | "email_unavailable"
        | "error"
        | "expired"
        | "pending"
        | "provider_error";
    };

const stateOf = (result: SSOCallbackResult): SSOCallbackState => {
  if (!result?.failure) return { kind: "pending" };

  switch (result.failure) {
    case "access_denied":
    case "account_on_hold":
    case "email_unavailable":
    case "expired":
    case "provider_error":
      return { kind: result.failure };
    case "deletion_pending":
      return result.hold
        ? { hold: result.hold, kind: "deletion_pending" }
        : { kind: "error" };
    case "email_exists":
      return { kind: "email_exists", offer: result.offer ?? null };
    case "email_required":
      return {
        emailSuggestion: result.emailSuggestion ?? null,
        kind: "email_required",
      };
    case "mfa_required":
      return result.mfa
        ? { challenge: result.mfa, kind: "mfa_required" }
        : { kind: "error" };
    case "unknown":
      return { kind: "error" };
  }
};

export const useSSOCallback = ({
  attempt,
  oauthError,
  onCallback,
  onSignedIn,
  providerId,
}: {
  /** The round trip's single-use state, which tells its answer from another. */
  attempt: string;
  oauthError?: string;
  onCallback: () => Promise<SSOCallbackResult>;
  onSignedIn: () => void;
  providerId: string;
}): SSOCallbackState => {
  const denied = oauthError === "access_denied";
  const { data, isError } = useQuery({
    enabled: !denied,
    queryFn: async (): Promise<Exclude<SSOCallbackResult, undefined>> => {
      const result = (await onCallback()) ?? {};

      if (!result.failure) onSignedIn();

      return result;
    },
    queryKey: ["core.auth.sso.callback.sign-up", providerId, attempt],
    retry: false,
    // An answer works once: mounting again must not send it again.
    staleTime: Infinity,
  });

  if (denied) return { kind: "access_denied" };
  if (isError) return { kind: "error" };

  return stateOf(data);
};
