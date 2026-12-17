import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";

import type { SignInSubmit } from "@/views/auth/sign-in/form/sign-in-form-content";
import type { PasskeySignInSubmit } from "@/views/auth/sign-in/passkey/passkey-sign-in-button";

import { getPasskeyInBrowser } from "@/views/auth/passkeys/webauthn";

import type { OnMfaRequired } from "../auth/actions";

import { internalDestination } from "../auth/navigation";
import { signInFormResult } from "../auth/screens";
import { authTransport } from "../auth/transport";
import { removeAdminIdentityQueries } from "./queries";
import { markAdminTabAlive } from "./tab-presence";

export const useAdminSignInAction = ({
  destination,
  onMfaRequired,
}: {
  destination: () => string;
  /** Called when the administrator has two-factor sign-in on. */
  onMfaRequired?: OnMfaRequired;
}): SignInSubmit => {
  const queryClient = useQueryClient();
  const router = useRouter();

  return async values => {
    const result = await authTransport().signIn({ ...values, isAdmin: true });

    if (!result.ok && result.reason === "mfa_required" && onMfaRequired) {
      onMfaRequired({ ...result.challenge, method: "password" });

      return undefined;
    }

    if (!result.ok) return signInFormResult(result);

    removeAdminIdentityQueries(queryClient);
    markAdminTabAlive();
    await router.navigate(internalDestination(destination()));

    return undefined;
  };
};

export const useAdminPasskeySignInAction = ({
  destination,
  onMfaRequired,
}: {
  destination: () => string;
  /** Called when the site also asks passkey sign-ins for a code. */
  onMfaRequired?: OnMfaRequired;
}): PasskeySignInSubmit => {
  const queryClient = useQueryClient();
  const router = useRouter();

  return async () => {
    const start = await authTransport().startAdminPasskeySignIn();
    if (!start.ok) return start.reason;

    const ceremony = await getPasskeyInBrowser(start.options);
    if (!ceremony.ok) {
      return ceremony.failure === "already_registered"
        ? "failed"
        : ceremony.failure;
    }

    const result = await authTransport().finishAdminPasskeySignIn({
      response: ceremony.response,
    });

    if (!result.ok && result.reason === "mfa_required") {
      if (!onMfaRequired) return "rejected";

      onMfaRequired({ ...result.challenge, method: "passkey" });

      return undefined;
    }

    if (!result.ok) {
      return result.reason === "access_denied" ? "rejected" : result.reason;
    }

    removeAdminIdentityQueries(queryClient);
    markAdminTabAlive();
    await router.navigate(internalDestination(destination()));

    return undefined;
  };
};
