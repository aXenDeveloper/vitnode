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
import type { MfaRotatedSignIn, MfaRotationResult } from "./mfa-contract";

import { removeAdminIdentityQueries } from "../admin/queries";
import { markAdminTabAlive } from "../admin/tab-presence";
import { termsAwareDestination } from "../legal/terms-gate";
import { internalDestination } from "./navigation";
import { refreshIdentity } from "./queries";
import {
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
import { shouldRefreshSessionAfterSignUp } from "./sign-up-session";
import { authTransport } from "./transport";

export { useSignOutAction } from "./sign-out";

export type OnDeletionHold = (hold: HeldSignIn) => void;

/** Called when a sign-in step needs a second factor before any session. */
export type OnMfaRequired = (challenge: MfaChallenge) => void;

interface SignInOptions {
  destination: () => string;
  /** Called when the visitor proved the account is theirs and it is on hold. */
  onAccountHold?: () => void;
  onDeletionHold?: OnDeletionHold;
  onMfaRequired?: OnMfaRequired;
}

const useFinishSignIn = (destination: SignInOptions["destination"]) => {
  const queryClient = useQueryClient();
  const router = useRouter();

  return async (method: SignInMethod) => {
    rememberSignInMethod(method);
    await refreshIdentity(queryClient);
    await router.navigate(
      internalDestination(
        await termsAwareDestination(queryClient, destination()),
      ),
    );
  };
};

export const useSignInAction = ({
  destination,
  onAccountHold,
  onDeletionHold,
  onMfaRequired,
}: SignInOptions): SignInSubmit => {
  const finish = useFinishSignIn(destination);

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

    if (!result.ok && result.reason === "account_on_hold" && onAccountHold) {
      onAccountHold();

      return undefined;
    }

    if (!result.ok) return signInFormResult(result);

    await finish("password");

    return undefined;
  };
};

export const usePasskeySignInAction = ({
  destination,
  onAccountHold,
  onDeletionHold,
  onMfaRequired,
}: SignInOptions): PasskeySignInSubmit => {
  const finish = useFinishSignIn(destination);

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

    if (!result.ok && result.reason === "account_on_hold") {
      if (!onAccountHold) return "rejected";

      onAccountHold();

      return undefined;
    }

    if (!result.ok) {
      return result.reason === "access_denied" ? "rejected" : result.reason;
    }

    await finish("passkey");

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
      await refreshIdentity(queryClient);
    }

    return ssoCallbackResult(result);
  };
};

export const useLinkSsoAction = ({
  onAccountHold,
  onDeletionHold,
  onMfaRequired,
  onSignedIn,
  providerId,
}: {
  onAccountHold?: () => void;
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

    if (!result.ok && result.reason === "account_on_hold" && onAccountHold) {
      onAccountHold();

      return undefined;
    }

    if (!result.ok) return ssoLinkFormResult(result);

    rememberSignInMethod(ssoSignInMethod(providerId));

    await refreshIdentity(queryClient);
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
      rememberSignInMethod(ssoSignInMethod(providerId));
      await refreshIdentity(queryClient);
    }

    return result;
  };
};

interface SecondFactorOptions {
  admin?: boolean;
  onDeletionHold?: OnDeletionHold;
  onSignedIn: () => Promise<void> | void;
}

/** What follows the session a second factor started. */
const useSecondFactorSignedIn = ({
  admin = false,
  onSignedIn,
}: SecondFactorOptions) => {
  const queryClient = useQueryClient();

  return async (method: SignInMethod) => {
    if (admin) {
      removeAdminIdentityQueries(queryClient);
      markAdminTabAlive();
    } else {
      rememberSignInMethod(method);
      await refreshIdentity(queryClient);
    }
    await onSignedIn();
  };
};

/**
 * Finishes a sign-in that needed a second factor. A public sign-in crosses the
 * same identity boundary as any other; an AdminCP one (`admin`) only drops the
 * AdminCP's entries, as the AdminCP password sign-in does.
 */
export const useMfaSignInAction = (
  options: SecondFactorOptions,
): MfaCodeSubmit => {
  const { onDeletionHold } = options;
  const signedIn = useSecondFactorSignedIn(options);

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
    if (!result.ok && result.reason === "rotation_required") {
      return { rotation: result.rotation };
    }
    if (!result.ok) {
      return result.reason === "locked"
        ? { failure: "locked", retryAt: result.retryAt }
        : { failure: result.reason };
    }

    await signedIn(challenge.method);

    return { recoveryCodesLeft: result.recoveryCodesLeft };
  };
};

export interface MfaRotationActions {
  /**
   * Goes on with the sign-in, once the member saved the recovery codes.
   * `false` when no session was started and they have to sign in again.
   */
  finish: (signIn: MfaRotatedSignIn) => Promise<boolean>;
  /** Replaces the imported authenticator with the first code of the new one. */
  rotate: (rotationToken: string, code: string) => Promise<MfaRotationResult>;
}

/**
 * The step after {@link useMfaSignInAction} answered `rotation`. The session
 * cookie is set by `rotate`, but the page learns about it in `finish`, so
 * nothing takes the member away from their recovery codes.
 */
export const useMfaRotationAction = ({
  method,
  ...options
}: SecondFactorOptions & { method: SignInMethod }): MfaRotationActions => {
  const { onDeletionHold } = options;
  const signedIn = useSecondFactorSignedIn(options);

  return {
    finish: async signIn => {
      if (signIn.status === "deletion_hold" && onDeletionHold) {
        onDeletionHold({ ...signIn.hold, method });

        return true;
      }
      if (signIn.status !== "signed_in") return false;
      await signedIn(method);

      return true;
    },
    rotate: async (rotationToken, code) =>
      await authTransport().finishMfaRotation({ code, rotationToken }),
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
    await refreshIdentity(queryClient);
    await onSignedIn();

    return undefined;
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
      // An unverified sign-up does not change the current visitor.
      await refreshIdentity(queryClient);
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
