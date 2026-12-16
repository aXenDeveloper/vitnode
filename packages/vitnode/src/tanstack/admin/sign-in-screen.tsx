import { useRouter } from "@tanstack/react-router";
import React from "react";

import type { MfaChallenge } from "@/views/auth/sign-in/mfa/schema";

import { SignInAdminContent } from "@/views/admin/sign-in/sign-in-admin-content";
import { SignInFormContent } from "@/views/auth/sign-in/form/sign-in-form-content";
import { MfaCodeStep } from "@/views/auth/sign-in/mfa/mfa-code-step";
import { PasskeySignInButton } from "@/views/auth/sign-in/passkey/passkey-sign-in-button";

import { useMfaSignInAction } from "../auth/actions";
import { useMiddlewareConfigQuery } from "../auth/middleware-config";
import { internalDestination } from "../auth/navigation";
import { RouteMessages } from "../i18n/route-messages";
import { useAdminPasskeySignInAction, useAdminSignInAction } from "./actions";
import { sanitizeAdminReturnTo } from "./return-to";
import { ADMIN_SIGN_IN_NAMESPACES } from "./sign-in-route";

export interface AdminSignInRouteProps {
  /** Where the administrator was heading before the guard sent them here. */
  returnTo?: string;
}

export const AdminSignInRouteContent = ({
  returnTo,
}: AdminSignInRouteProps) => {
  const { data: config } = useMiddlewareConfigQuery();
  const router = useRouter();
  const [mfa, setMfa] = React.useState<MfaChallenge | null>(null);
  const destination = () => sanitizeAdminReturnTo(returnTo);
  const signIn = useAdminSignInAction({ destination, onMfaRequired: setMfa });
  const passkeySignIn = useAdminPasskeySignInAction({
    destination,
    onMfaRequired: setMfa,
  });
  const mfaSignIn = useMfaSignInAction({
    admin: true,
    onSignedIn: async () => {
      await router.navigate(internalDestination(destination()));
    },
  });

  return (
    <RouteMessages namespaces={ADMIN_SIGN_IN_NAMESPACES}>
      <main>
        <SignInAdminContent
          form={<SignInFormContent onSignIn={signIn} />}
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
          passkey={
            config.passkeys ? (
              <PasskeySignInButton onSignIn={passkeySignIn} />
            ) : undefined
          }
        />
      </main>
    </RouteMessages>
  );
};
