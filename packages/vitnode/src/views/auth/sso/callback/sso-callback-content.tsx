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
import { SSOEmailCompletion } from "../email/sso-email-completion";
import { SSOLinkFormContent } from "../link/sso-link-form-content";
import { SsoNotice, SsoPending } from "./sso-status";

interface CallbackProps {
  captcha?: z.infer<typeof routeMiddlewareSchema>["captcha"];
  emailCompletion?: SSOEmailCompletionActions;
  errorActions?: React.ReactNode;
  onLink: SSOLinkSubmit;
  onRequestReset?: PasswordResetSubmit;
  providerId: string;
  providers: readonly SSOProvider[];
  showResetPassword?: boolean;
  signInHref?: string;
  state: SSOCallbackState;
}

export const SSOCallbackContent = ({
  accountHoldStep,
  mfaStep,
  providers,
  providerId,
  ...props
}: CallbackProps & {
  /** Replaces the callback's own step, like `mfaStep`. */
  accountHoldStep?: React.ReactNode;
  mfaStep?: React.ReactNode;
}) => {
  const provider = providers.find(one => one.id === providerId) ?? {
    id: providerId,
    name: providerId,
  };
  const replacement = accountHoldStep ?? mfaStep;

  return (
    <AuthMarkContext value={<SsoProviderMark heading provider={provider} />}>
      <AuthFrame>
        <StepSwap step={replacement ? "replacement" : props.state.kind}>
          {replacement ?? <CallbackStep {...props} provider={provider} />}
        </StepSwap>
      </AuthFrame>
    </AuthMarkContext>
  );
};

const FailureNotice = ({
  actions,
  kind,
  providerName,
  signInHref,
}: {
  actions?: React.ReactNode;
  kind: "access_denied" | "error" | "expired" | "provider_error";
  providerName: () => React.ReactNode;
  signInHref: string;
}) => {
  const t = useTranslations("core.auth.sso");
  if (kind === "expired" || kind === "provider_error") {
    return (
      <SsoNotice
        actions={actions}
        description={t.rich(`${kind}.desc`, { provider: providerName })}
        signInHref={signInHref}
        title={t.rich(`${kind}.title`, { provider: providerName })}
      />
    );
  }

  return (
    <SsoNotice
      actions={actions}
      description={
        kind === "access_denied" ? t("access_denied") : t("failed.desc")
      }
      signInHref={signInHref}
      title={t("failed.title")}
    />
  );
};

const CallbackStep = ({
  captcha,
  emailCompletion,
  errorActions,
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
        className="text-foreground decoration-primary relative font-semibold underline underline-offset-4 hover:decoration-2 pointer-coarse:after:absolute pointer-coarse:after:-inset-x-1 pointer-coarse:after:-inset-y-3.5"
        replace
        to={signInHref}
      >
        {text}
      </Link>
    ),
  });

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

  if (
    state.kind === "access_denied" ||
    state.kind === "error" ||
    state.kind === "expired" ||
    state.kind === "provider_error"
  ) {
    return (
      <FailureNotice
        actions={errorActions}
        kind={state.kind}
        providerName={providerName}
        signInHref={signInHref}
      />
    );
  }

  return <SsoPending provider={provider} />;
};
