import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocale } from "use-intl";

import { SignUpFormContent } from "@/views/auth/sign-up/form/sign-up-form-content";
import { SignUpContent } from "@/views/auth/sign-up/sign-up-content";
import { SSOButtonsContent } from "@/views/auth/sso/buttons/sso-buttons-content";
import {
  LEGAL_QUERY_ROOT,
  legalCurrentQueryOptions,
} from "@/views/legal/legal-query";

import { RouteMessages } from "../i18n/route-messages";
import { startSsoAction, useSignUpAction } from "./actions";
import { authMethodsOf, useMiddlewareConfigQuery } from "./middleware-config";
import { REGISTER_NAMESPACES } from "./namespaces";
import { postAuthDestination } from "./redirects";

export const RegisterRouteContent = () => {
  const locale = useLocale();
  const queryClient = useQueryClient();
  // Not suspending: without published Terms, or after a failed read, the
  // form asks for none. The API still refuses an account without the Terms in
  // effect, and the form then loads them and asks again.
  const { data: terms } = useQuery(legalCurrentQueryOptions("terms", locale));
  const { data: privacy } = useQuery(
    legalCurrentQueryOptions("privacy", locale),
  );
  const { data: config } = useMiddlewareConfigQuery();
  const methods = authMethodsOf(config);
  const signUp = useSignUpAction({
    destination: () => postAuthDestination(undefined),
  });

  return (
    <RouteMessages namespaces={REGISTER_NAMESPACES}>
      <SignUpContent
        form={
          methods.password ? (
            <SignUpFormContent
              captcha={config.captcha}
              isEmail={config.isEmail}
              onSignUp={signUp}
              onTermsChanged={async () => {
                await queryClient.invalidateQueries({
                  queryKey: LEGAL_QUERY_ROOT,
                });
              }}
              privacyHref={privacy?.effective ? "/privacy" : undefined}
              termsDocument={terms?.effective ?? null}
            />
          ) : undefined
        }
        isUnavailable={!methods.signUp}
        sso={
          methods.sso.length > 0 ? (
            <SSOButtonsContent
              onSelectProvider={startSsoAction}
              providers={methods.sso}
            />
          ) : undefined
        }
      />
    </RouteMessages>
  );
};
