import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import React from "react";

import type { HeldSignIn } from "@/views/auth/sign-in/deletion-hold/schema";
import type { MfaChallenge } from "@/views/auth/sign-in/mfa/schema";

import {
  ssoProviderOfMethod,
  useLastSignInMethod,
} from "@/views/auth/last-sign-in-method";
import { AccountHoldStep } from "@/views/auth/sign-in/account-hold/account-hold-step";
import { AccountDeletionHoldStep } from "@/views/auth/sign-in/deletion-hold/account-deletion-hold-step";
import { MfaCodeStep } from "@/views/auth/sign-in/mfa/mfa-code-step";
import { PasskeySignInButton } from "@/views/auth/sign-in/passkey/passkey-sign-in-button";
import { SignInContent } from "@/views/auth/sign-in/sign-in-content";
import { SSOButtonsContent } from "@/views/auth/sso/buttons/sso-buttons-content";

import { RouteMessages } from "../i18n/route-messages";
import { termsAwareDestination } from "../legal/terms-gate";
import {
  requestPasswordResetAction,
  startSsoAction,
  useCancelDeletionSignInAction,
  useMfaSignInAction,
  usePasskeySignInAction,
  useSignInAction,
} from "./actions";
import {
  authMethodsOf,
  hasSignInMethod,
  useMiddlewareConfigQuery,
} from "./middleware-config";
import { LOGIN_NAMESPACES } from "./namespaces";
import { internalDestination } from "./navigation";
import { postAuthDestination } from "./redirects";

export interface LoginRouteProps {
  /** Where the visitor was heading before a guard sent them here. */
  returnTo?: string;
}

const useAccountHoldStep = () => {
  const [isOnHold, setIsOnHold] = React.useState(false);

  return {
    onAccountHold: () => {
      setIsOnHold(true);
    },
    step: isOnHold ? (
      <AccountHoldStep
        onBack={() => {
          setIsOnHold(false);
        }}
      />
    ) : undefined,
  };
};

export const LoginRouteContent = ({ returnTo }: LoginRouteProps) => {
  const { data: config } = useMiddlewareConfigQuery();
  const methods = authMethodsOf(config);
  const lastMethod = useLastSignInMethod();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [hold, setHold] = React.useState<HeldSignIn | null>(null);
  const [mfa, setMfa] = React.useState<MfaChallenge | null>(null);
  const accountHold = useAccountHoldStep();
  const signIn = useSignInAction({
    destination: () => postAuthDestination(returnTo),
    onAccountHold: accountHold.onAccountHold,
    onDeletionHold: setHold,
    onMfaRequired: setMfa,
  });
  const mfaSignIn = useMfaSignInAction({
    onDeletionHold: held => {
      setMfa(null);
      setHold(held);
    },
    onSignedIn: async () => {
      await router.navigate(
        internalDestination(
          await termsAwareDestination(
            queryClient,
            postAuthDestination(returnTo),
          ),
        ),
      );
    },
  });
  const passkeySignIn = usePasskeySignInAction({
    destination: () => postAuthDestination(returnTo),
    onAccountHold: accountHold.onAccountHold,
    onDeletionHold: setHold,
    onMfaRequired: setMfa,
  });
  const cancelDeletionSignIn = useCancelDeletionSignInAction({
    onSignedIn: async () => {
      await router.navigate(
        internalDestination(
          await termsAwareDestination(
            queryClient,
            postAuthDestination(returnTo),
          ),
        ),
      );
    },
  });

  return (
    <RouteMessages namespaces={LOGIN_NAMESPACES}>
      {hold ? (
        <AccountDeletionHoldStep
          hold={hold}
          key={hold.token}
          onBack={() => {
            setHold(null);
          }}
          onConfirm={cancelDeletionSignIn}
        />
      ) : (
        <SignInContent
          accountHold={accountHold.step}
          captcha={config.captcha}
          isUnavailable={!hasSignInMethod(methods)}
          mfa={
            mfa ? (
              <MfaCodeStep
                challenge={mfa}
                onCancel={() => {
                  setMfa(null);
                }}
                onSubmit={mfaSignIn}
              />
            ) : undefined
          }
          onRequestReset={
            methods.resetPassword ? requestPasswordResetAction : undefined
          }
          onSignIn={methods.password ? signIn : undefined}
          passkey={
            methods.passkey && !mfa ? (
              <PasskeySignInButton
                isLastUsed={lastMethod === "passkey"}
                onSignIn={passkeySignIn}
              />
            ) : undefined
          }
          showSignUp={methods.signUp && !mfa}
          sso={
            methods.sso.length > 0 && !mfa ? (
              <SSOButtonsContent
                lastUsedProviderId={ssoProviderOfMethod(lastMethod)}
                onSelectProvider={startSsoAction}
                providers={methods.sso}
              />
            ) : undefined
          }
        />
      )}
    </RouteMessages>
  );
};
