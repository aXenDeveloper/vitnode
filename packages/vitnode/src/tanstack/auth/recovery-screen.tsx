import { useRouter } from "@tanstack/react-router";

import { AuthFrame } from "@/views/auth/auth-card";
import { ChangePasswordFormContent } from "@/views/auth/password-reset/change-password-form/change-password-form-content";

import type { PasswordResetSearch } from "./recovery";

import { RouteMessages } from "../i18n/route-messages";
import {
  changePasswordFromResetAction,
  requestPasswordResetAction,
} from "./actions";
import { useMiddlewareConfigQuery } from "./middleware-config";
import { passwordResetMode } from "./recovery";
import { LOGIN_PATH, parseInternalDestination } from "./redirects";

export { NotFound as PasswordRecoveryNotFound } from "../layout/not-found";

const CHANGED_PASSWORD_DESTINATION = {
  ...parseInternalDestination(LOGIN_PATH),
  replace: true,
};

export interface PasswordResetRouteProps {
  namespaces: readonly string[];
  search: PasswordResetSearch;
}

export const PasswordResetRouteContent = ({
  namespaces,
  search,
}: PasswordResetRouteProps) => {
  const router = useRouter();
  const mode = passwordResetMode(search);
  const { data: config } = useMiddlewareConfigQuery();

  return (
    <RouteMessages namespaces={namespaces}>
      <AuthFrame>
        {mode.mode === "change" ? (
          <ChangePasswordFormContent
            captcha={config.captcha}
            key={mode.link.token}
            link={mode.link}
            onChanged={() => {
              void router.navigate(CHANGED_PASSWORD_DESTINATION);
            }}
            onChangePassword={changePasswordFromResetAction}
            onRequestReset={requestPasswordResetAction}
          />
        ) : null}
      </AuthFrame>
    </RouteMessages>
  );
};
