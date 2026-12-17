import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { useLocale } from "use-intl";

import type { ChangePasswordSubmit } from "@/views/auth/password-reset/change-password-form/change-password-form-content";
import type { PasswordResetSubmit } from "@/views/auth/password-reset/form/use-password-reset-form";
import type {
  CancelDeletionSignInSubmit,
  HeldSignIn,
} from "@/views/auth/sign-in/deletion-hold/schema";
import type { SignInSubmit } from "@/views/auth/sign-in/form/sign-in-form-content";
import type {
  MfaChallenge,
  MfaCodeSubmit,
} from "@/views/auth/sign-in/mfa/schema";
import type { PasskeySignInSubmit } from "@/views/auth/sign-in/passkey/passkey-sign-in-button";
import type { SignUpSubmit } from "@/views/auth/sign-up/form/sign-up-form-content";
import type { SSOSelectProvider } from "@/views/auth/sso/buttons/sso-buttons-content";
import type { SSOCallbackResult } from "@/views/auth/sso/callback/sso-callback-result";
import type { SSOEmailCompletionActions } from "@/views/auth/sso/email/sso-email-completion";
import type { SSOLinkSubmit } from "@/views/auth/sso/link/use-sso-link-form";
import type {
  ConfirmEmailSubmit,
  ResendVerificationSubmit,
} from "@/views/auth/verify-email/schema";

import {
  rememberSignInMethod,
  type SignInMethod,
  ssoSignInMethod,
} from "@/views/auth/last-sign-in-method";
import { getPasskeyInBrowser } from "@/views/auth/passkeys/webauthn";
import {
  confirmSsoEmailInBrowser,
  sendSsoEmailLinkInBrowser,
  type SSOConfirmEmailResult,
} from "@/views/auth/sso/email/sso-email-mutations";

import type { SsoCallbackInput } from "./contract";

import { removeAdminIdentityQueries } from "../admin/queries";
import { markAdminTabAlive } from "../admin/tab-presence";
import { termsAwareDestination } from "../legal/terms-gate";
import { internalDestination } from "./navigation";
import { removeUserIdentityQueries } from "./queries";
import {
  anonymousSession,
  changePasswordFormResult,
  confirmEmailResult,
  passwordResetFormResult,
  resendVerificationFormResult,
  signInFormResult,
  signUpFormResult,
  ssoCallbackResult,
  ssoLinkFormResult,
  ssoStartFeedback,
} from "./screens";
import {
  invalidateSession,
  sessionQueryOptions,
  setSessionData,
} from "./session-query";
import { shouldRefreshSessionAfterSignUp } from "./sign-up-session";
import { authTransport } from "./transport";

export type OnDeletionHold = (hold: HeldSignIn) => void;

/** Called when a sign-in step needs a second factor before any session. */
export type OnMfaRequired = (challenge: MfaChallenge) => void;

export const useSignInAction = ({
  destination,
  onDeletionHold,
  onMfaRequired,
}: {
  destination: () => string;
  onDeletionHold?: OnDeletionHold;
  onMfaRequired?: OnMfaRequired;
}): SignInSubmit => {
  const queryClient = useQueryClient();
  const router = useRouter();

  return async values => {
    const result = await authTransport().signIn(values);

    if (!result.ok && result.reason === "mfa_required" && onMfaRequired) {
      onMfaRequired({ ...result.challenge, method: "password" });

      return undefined;
    }

    if (
      !result.ok &&
      result.reason === "account_deletion_pending" &&
      onDeletionHold
    ) {
      onDeletionHold({ ...result.hold, method: "password" });

      return undefined;
    }

    if (!result.ok) return signInFormResult(result);

    rememberSignInMethod("password");
    // Somebody has just identified themselves, and it may not be whoever this
    // browser held data for. Dropping it costs nothing when there is none -
    // which is the usual case on the public login page - and forces every
    // private answer to be re-derived from the cookie when there is. Both
    // halves: the AdminCP's privileged entries, and this visitor's own files
    // and devices. See the long note on `useSignOutAction`.
    removeAdminIdentityQueries(queryClient);
    removeUserIdentityQueries(queryClient);

    await invalidateSession(queryClient);
    await router.navigate(
      internalDestination(
        await termsAwareDestination(queryClient, destination()),
      ),
    );

    return undefined;
  };
};

export const usePasskeySignInAction = ({
  destination,
  onDeletionHold,
  onMfaRequired,
}: {
  destination: () => string;
  onDeletionHold?: OnDeletionHold;
  /** Called when the site also asks passkey sign-ins for a code. */
  onMfaRequired?: OnMfaRequired;
}): PasskeySignInSubmit => {
  const queryClient = useQueryClient();
  const router = useRouter();

  return async () => {
    const start = await authTransport().startPasskeySignIn();
    if (!start.ok) return start.reason;

    const ceremony = await getPasskeyInBrowser(start.options);
    if (!ceremony.ok) {
      return ceremony.failure === "already_registered"
        ? "failed"
        : ceremony.failure;
    }

    const result = await authTransport().finishPasskeySignIn({
      response: ceremony.response,
    });

    if (!result.ok && result.reason === "mfa_required") {
      if (!onMfaRequired) return "rejected";

      onMfaRequired({ ...result.challenge, method: "passkey" });

      return undefined;
    }

    if (!result.ok && result.reason === "account_deletion_pending") {
      if (!onDeletionHold) return "rejected";

      onDeletionHold({ ...result.hold, method: "passkey" });

      return undefined;
    }

    if (!result.ok) {
      return result.reason === "access_denied" ? "rejected" : result.reason;
    }

    rememberSignInMethod("passkey");

    removeAdminIdentityQueries(queryClient);
    removeUserIdentityQueries(queryClient);

    await invalidateSession(queryClient);
    await router.navigate(
      internalDestination(
        await termsAwareDestination(queryClient, destination()),
      ),
    );

    return undefined;
  };
};

export const startSsoAction: SSOSelectProvider = async providerId => {
  const result = await authTransport().startSso({ providerId });

  if (!result.ok) return ssoStartFeedback(result);

  globalThis.location.assign(result.url);

  return undefined;
};

export const useCompleteSsoAction = (params: null | SsoCallbackInput) => {
  const queryClient = useQueryClient();

  return async (): Promise<SSOCallbackResult> => {
    if (!params) return { failure: "unknown" };

    const result = await authTransport().completeSso(params);

    if (result.ok) {
      rememberSignInMethod(ssoSignInMethod(params.providerId));
      // The same identity boundary the password sign-in above crosses, reached
      // by a different door: a provider has just told this application who the
      // visitor is. Whatever the tab was holding - the AdminCP's privileged
      // entries, and the previous visitor's own files and devices - belonged to
      // whoever was here before them.
      removeAdminIdentityQueries(queryClient);
      removeUserIdentityQueries(queryClient);
      await invalidateSession(queryClient);
    }

    return ssoCallbackResult(result);
  };
};

export const useLinkSsoAction = ({
  onDeletionHold,
  onMfaRequired,
  onSignedIn,
  providerId,
}: {
  onDeletionHold?: OnDeletionHold;
  onMfaRequired?: OnMfaRequired;
  onSignedIn: () => void;
  providerId: string;
}): SSOLinkSubmit => {
  const queryClient = useQueryClient();

  return async ({ password, token }) => {
    const result = await authTransport().linkSso({
      password,
      providerId,
      token,
    });

    if (!result.ok && result.reason === "mfa_required" && onMfaRequired) {
      onMfaRequired({
        ...result.challenge,
        method: ssoSignInMethod(providerId),
      });

      return undefined;
    }

    if (
      !result.ok &&
      result.reason === "account_deletion_pending" &&
      onDeletionHold
    ) {
      onDeletionHold({ ...result.hold, method: ssoSignInMethod(providerId) });

      return undefined;
    }

    if (!result.ok) return ssoLinkFormResult(result);

    rememberSignInMethod(ssoSignInMethod(providerId));

    removeAdminIdentityQueries(queryClient);
    removeUserIdentityQueries(queryClient);
    await invalidateSession(queryClient);
    onSignedIn();

    return undefined;
  };
};

/**
 * The email step of an SSO sign-in whose provider shared no verified address:
 * email a confirmation link to the address the visitor types.
 */
export const ssoEmailCompletionActions = (
  providerId: string,
): SSOEmailCompletionActions => ({
  sendLink: async email =>
    await sendSsoEmailLinkInBrowser({ email, providerId }),
});

/**
 * Confirms an emailed SSO link. A confirmation that signs the visitor in
 * crosses the same identity boundary as any other sign-in.
 */
export const useConfirmSsoEmailAction = (providerId: string) => {
  const queryClient = useQueryClient();

  return async (token: string): Promise<SSOConfirmEmailResult> => {
    const result = await confirmSsoEmailInBrowser({ providerId, token });

    if (result.ok) {
      removeAdminIdentityQueries(queryClient);
      removeUserIdentityQueries(queryClient);
      await invalidateSession(queryClient);
    }

    return result;
  };
};

/**
 * Finishes a sign-in that needed a second factor. A public sign-in crosses the
 * same identity boundary as any other; an AdminCP one (`admin`) only drops the
 * AdminCP's entries, as the AdminCP password sign-in does.
 */
export const useMfaSignInAction = ({
  admin = false,
  onDeletionHold,
  onSignedIn,
}: {
  admin?: boolean;
  onDeletionHold?: OnDeletionHold;
  onSignedIn: () => Promise<void> | void;
}): MfaCodeSubmit => {
  const queryClient = useQueryClient();

  return async (challenge, code) => {
    const result = await authTransport().finishMfaSignIn({
      challengeToken: challenge.challengeToken,
      code,
    });

    if (!result.ok && result.reason === "account_deletion_pending") {
      if (!onDeletionHold) return { failure: "server_error" };
      onDeletionHold({ ...result.hold, method: challenge.method });

      return { recoveryCodesLeft: null };
    }
    if (!result.ok) {
      return result.reason === "locked"
        ? { failure: "locked", retryAt: result.retryAt }
        : { failure: result.reason };
    }

    removeAdminIdentityQueries(queryClient);
    if (admin) {
      markAdminTabAlive();
    } else {
      rememberSignInMethod(challenge.method);
      removeUserIdentityQueries(queryClient);
      await invalidateSession(queryClient);
    }
    await onSignedIn();

    return { recoveryCodesLeft: result.recoveryCodesLeft };
  };
};

export const useCancelDeletionSignInAction = ({
  onSignedIn,
}: {
  onSignedIn: () => Promise<void> | void;
}): CancelDeletionSignInSubmit => {
  const queryClient = useQueryClient();

  return async ({ method, token }: { method: SignInMethod; token: string }) => {
    const result = await authTransport().cancelDeletionSignIn({ token });

    if (!result.ok) return result.reason;

    rememberSignInMethod(method);
    removeAdminIdentityQueries(queryClient);
    removeUserIdentityQueries(queryClient);
    await invalidateSession(queryClient);
    await onSignedIn();

    return undefined;
  };
};

export const useSignOutAction = () => {
  const queryClient = useQueryClient();
  const router = useRouter();

  return async ({ isAdmin = false }: { isAdmin?: boolean } = {}) => {
    const result = await authTransport().signOut({ isAdmin });

    if (!result.ok) return result;

    const current = queryClient.getQueryData(sessionQueryOptions().queryKey);
    if (current) setSessionData(queryClient, anonymousSession(current));

    removeAdminIdentityQueries(queryClient);
    removeUserIdentityQueries(queryClient);

    await invalidateSession(queryClient);
    await router.invalidate();

    return result;
  };
};

export const useSignUpAction = ({
  destination,
}: {
  destination: () => string;
}): SignUpSubmit => {
  const queryClient = useQueryClient();
  const router = useRouter();
  // The account starts in the language the visitor signed up in.
  const language = useLocale();

  return async values => {
    const result = await authTransport().signUp({ ...values, language });

    if (shouldRefreshSessionAfterSignUp(result)) {
      // A verified sign-up mints a session, so somebody new is now the visitor
      // this tab belongs to - the same identity boundary the login form crosses,
      // and the same response, in both halves. The unverified path deliberately
      // does not reach here: no session was minted, so nothing about who this
      // browser holds data for has changed.
      removeAdminIdentityQueries(queryClient);
      removeUserIdentityQueries(queryClient);
      await invalidateSession(queryClient);
      await router.navigate(internalDestination(destination()));
    }

    return signUpFormResult(result);
  };
};

export const requestPasswordResetAction: PasswordResetSubmit = async values =>
  passwordResetFormResult(await authTransport().requestPasswordReset(values));

export const changePasswordFromResetAction: ChangePasswordSubmit =
  async values =>
    changePasswordFormResult(
      await authTransport().changePasswordFromReset(values),
    );

export const confirmEmailAction =
  (token: string): ConfirmEmailSubmit =>
  async () =>
    confirmEmailResult(await authTransport().verifyEmail({ token }));

export const resendEmailVerificationAction: ResendVerificationSubmit =
  async values =>
    resendVerificationFormResult(
      await authTransport().resendEmailVerification(values),
    );
