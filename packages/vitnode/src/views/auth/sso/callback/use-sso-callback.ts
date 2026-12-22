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
        | "pending";
    };

export const useSSOCallback = ({
  code,
  oauthError,
  onCallback,
  onSignedIn,
  providerId,
}: {
  code: string;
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
    queryKey: ["core.auth.sso.callback.sign-up", providerId, code],
    retry: false,
  });

  if (denied) return { kind: "access_denied" };
  if (isError) return { kind: "error" };
  if (data?.failure === "deletion_pending" && data.hold) {
    return { hold: data.hold, kind: "deletion_pending" };
  }
  if (data?.failure === "account_on_hold") return { kind: "account_on_hold" };
  if (data?.failure === "mfa_required" && data.mfa) {
    return { challenge: data.mfa, kind: "mfa_required" };
  }
  if (data?.failure === "email_exists") {
    return { kind: "email_exists", offer: data.offer ?? null };
  }
  if (data?.failure === "email_required") {
    return {
      emailSuggestion: data.emailSuggestion ?? null,
      kind: "email_required",
    };
  }
  if (data?.failure === "email_unavailable") {
    return { kind: "email_unavailable" };
  }
  if (data?.failure) return { kind: "error" };

  return { kind: "pending" };
};
