import type { routeMiddlewareSchema } from "@vitnode/api/modules/middleware/middleware.schema";
import type { z } from "zod";

import { Link } from "@tanstack/react-router";
import { useTranslations } from "use-intl";

import { StepSwap } from "@/components/step-transition";

import type { PasswordResetSubmit } from "../../password-reset/form/use-password-reset-form";
import type { SSOEmailCompletionActions } from "../email/sso-email-completion";
import type { SSOLinkSubmit } from "../link/sso-link-form-content";
import type { SSOProvider } from "../providers";
import type { SSOCallbackState } from "./use-sso-callback";

import { AuthFrame, AuthMarkContext } from "../../auth-card";
import { AUTH_HREF } from "../../auth-link";
import { SsoProviderMark } from "../../settings/sso/sso-provider-badge";
import { AccountHoldStep } from "../../sign-in/account-hold/account-hold-step";
import { SSOEmailCompletion } from "../email/sso-email-completion";
import { SSOLinkFormContent } from "../link/sso-link-form-content";
import { SsoNotice, SsoPending } from "./sso-status";

interface CallbackProps {
  captcha?: z.infer<typeof routeMiddlewareSchema>["captcha"];
  emailCompletion?: SSOEmailCompletionActions;
  errorActions?: React.ReactNode;
  /** Leaves the account hold screen for the sign-in page. */
  onLeaveHold: () => void;
  onLink: SSOLinkSubmit;
  onRequestReset?: PasswordResetSubmit;
  providerId: string;
  providers: readonly SSOProvider[];
  showResetPassword?: boolean;
  signInHref?: string;
  state: SSOCallbackState;
}

export const SSOCallbackContent = ({
  mfaStep,
  providers,
  providerId,
  ...props
}: CallbackProps & { mfaStep?: React.ReactNode }) => {
  const provider = providers.find(one => one.id === providerId) ?? {
    id: providerId,
    name: providerId,
  };
  return (
    <AuthMarkContext value={<SsoProviderMark heading provider={provider} />}>
      <AuthFrame>
        <StepSwap step={mfaStep ? "challenge" : props.state.kind}>
          {mfaStep ?? <CallbackStep {...props} provider={provider} />}
        </StepSwap>
      </AuthFrame>
    </AuthMarkContext>
  );
};

const CallbackStep = ({
  captcha,
  emailCompletion,
  errorActions,
  onLeaveHold,
  onLink,
  onRequestReset,
  provider,
  showResetPassword = false,
  signInHref = AUTH_HREF.signIn,
  state,
}: Omit<CallbackProps, "providerId" | "providers"> & {
  provider: SSOProvider;
}) => {
  const t = useTranslations("core.auth.sso");
  // The provider's display name, falling back to the id in the URL: a callback
  // can arrive for an adapter that was removed from the deployment, and "you
  // cannot sign in with google" still reads better than an empty sentence.
  const providerName = () => (
    <span className="font-semibold wrap-anywhere">{provider.name}</span>
  );
  const otherAccountFooter = t.rich("link.other_account", {
    link: text => (
      <Link
        className="text-primary relative font-semibold underline-offset-4 hover:underline pointer-coarse:after:absolute pointer-coarse:after:-inset-x-1 pointer-coarse:after:-inset-y-3.5"
        replace
        to={signInHref}
      >
        {text}
      </Link>
    ),
  });

  if (state.kind === "account_on_hold") {
    return <AccountHoldStep onBack={onLeaveHold} />;
  }

  if (state.kind === "email_exists" && state.offer) {
    return (
      <SSOLinkFormContent
        captcha={captcha}
        footer={otherAccountFooter}
        offer={state.offer}
        onLink={onLink}
        onRequestReset={onRequestReset}
        providerName={providerName}
        showResetPassword={showResetPassword}
        signInHref={signInHref}
      />
    );
  }

  if (state.kind === "email_required" && emailCompletion) {
    return (
      <SSOEmailCompletion
        actions={emailCompletion}
        emailSuggestion={state.emailSuggestion}
        footer={otherAccountFooter}
        providerName={providerName}
        signInHref={signInHref}
      />
    );
  }

  if (
    state.kind === "confirm_other_browser" ||
    state.kind === "confirm_invalid"
  ) {
    const key =
      state.kind === "confirm_other_browser" ? "other_browser" : "invalid";

    return (
      <SsoNotice
        description={t.rich(`email_confirm.${key}.desc`, {
          provider: providerName,
        })}
        signInHref={signInHref}
        title={t(`email_confirm.${key}.title`)}
      />
    );
  }

  if (state.kind === "email_unavailable" || state.kind === "email_required") {
    return (
      <SsoNotice
        actions={errorActions}
        description={t.rich("email_unavailable.desc", {
          provider: providerName,
        })}
        signInHref={signInHref}
        title={t("email_unavailable.title")}
      />
    );
  }

  if (state.kind === "email_exists") {
    return (
      <SsoNotice
        description={t.rich("email_exists.desc", { provider: providerName })}
        signInHref={signInHref}
        title={t.rich("email_exists.title", { provider: providerName })}
      />
    );
  }

  if (state.kind === "access_denied" || state.kind === "error") {
    return (
      <SsoNotice
        actions={errorActions}
        description={
          state.kind === "access_denied" ? t("access_denied") : t("failed.desc")
        }
        signInHref={signInHref}
        title={t("failed.title")}
      />
    );
  }

  return <SsoPending provider={provider} />;
};
