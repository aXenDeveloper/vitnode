import { AuthFrame } from "@/views/auth/auth-card";
import { ConfirmEmailContent } from "@/views/auth/verify-email/confirm-email-content";
import { ResendVerificationFormContent } from "@/views/auth/verify-email/resend-verification-form-content";

import type { VerifyEmailSearch } from "./verify-email";

import { RouteMessages } from "../i18n/route-messages";
import { confirmEmailAction, resendEmailVerificationAction } from "./actions";
import { useMiddlewareConfigQuery } from "./middleware-config";
import { VERIFY_EMAIL_NAMESPACES, verifyEmailMode } from "./verify-email";

export interface VerifyEmailRouteProps {
  search: VerifyEmailSearch;
}

export const VerifyEmailRouteContent = ({ search }: VerifyEmailRouteProps) => {
  const { data: config } = useMiddlewareConfigQuery();
  const mode = verifyEmailMode(search);

  return (
    <RouteMessages namespaces={VERIFY_EMAIL_NAMESPACES}>
      <AuthFrame>
        {mode.mode === "confirm" ? (
          <ConfirmEmailContent
            key={mode.token}
            onConfirm={confirmEmailAction(mode.token)}
          />
        ) : (
          <ResendVerificationFormContent
            captcha={config.captcha}
            onResend={resendEmailVerificationAction}
          />
        )}
      </AuthFrame>
    </RouteMessages>
  );
};
