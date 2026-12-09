import type { routeMiddlewareSchema } from "@vitnode/api/modules/middleware/middleware.schema";
import type { z } from "zod";

import { Link } from "@tanstack/react-router";
import { useTranslations } from "use-intl";

import { Button } from "@/components/ui/button";
import { Card, CardDescription } from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import { ErrorContent } from "@/views/error/error-content";

import type { PasswordResetSubmit } from "../../password-reset/form/use-password-reset-form";
import type { SSOEmailCompletionActions } from "../email/sso-email-completion";
import type { SSOLinkSubmit } from "../link/sso-link-form-content";
import type { SSOProvider } from "../providers";
import type { SSOCallbackState } from "./use-sso-callback";

import { AUTH_HREF } from "../../auth-link";
import { SSOEmailCompletion } from "../email/sso-email-completion";
import { SSOLinkFormContent } from "../link/sso-link-form-content";

const SSOCallbackCard = ({
  children,
  description,
  footer,
  title,
}: {
  children: React.ReactNode;
  description?: React.ReactNode;
  footer?: React.ReactNode;
  title?: React.ReactNode;
}) => (
  <div className="mx-auto flex max-w-md flex-col justify-center px-4 py-16 md:min-h-[calc(100svh-4rem)]">
    <Card className="bg-muted gap-0 p-0">
      <div className="bg-card rounded-xl p-6">
        {title ? (
          <div className="mb-10 flex flex-col gap-2 text-center">
            <h1 className="text-2xl leading-none font-semibold tracking-tight text-balance">
              {title}
            </h1>
            <CardDescription className="text-pretty">
              {description}
            </CardDescription>
          </div>
        ) : null}

        {children}
      </div>

      {footer ? (
        <div className="text-accent-foreground p-6 text-center text-sm">
          {footer}
        </div>
      ) : null}
    </Card>
  </div>
);

export const SSOCallbackContent = ({
  captcha,
  emailCompletion,
  errorActions,
  onLink,
  onRequestReset,
  providerId,
  providers,
  showResetPassword = false,
  signInHref = AUTH_HREF.signIn,
  state,
}: {
  captcha?: z.infer<typeof routeMiddlewareSchema>["captcha"];
  /** The calls behind the email step, for providers that share no verified address. */
  emailCompletion?: SSOEmailCompletionActions;
  errorActions?: React.ReactNode;
  onLink: SSOLinkSubmit;
  onRequestReset?: PasswordResetSubmit;
  providerId: string;
  providers: readonly SSOProvider[];
  showResetPassword?: boolean;
  signInHref?: string;
  state: SSOCallbackState;
}) => {
  const t = useTranslations("core.auth.sso");
  const tGlobal = useTranslations("core.global");
  const provider = providers.find(one => one.id === providerId);
  // The provider's display name, falling back to the id in the URL: a callback
  // can arrive for an adapter that was removed from the deployment, and "you
  // cannot sign in with google" still reads better than an empty sentence.
  const providerName = () => (
    <span className="font-semibold">{provider?.name ?? providerId}</span>
  );
  const otherAccountFooter = t.rich("link.other_account", {
    link: text => (
      <Link
        className="text-primary relative font-semibold underline-offset-4 hover:underline pointer-coarse:after:absolute pointer-coarse:after:-inset-x-1 pointer-coarse:after:-inset-y-3.5"
        to={signInHref}
      >
        {text}
      </Link>
    ),
  });

  if (state.kind === "access_denied") {
    return (
      <ErrorContent
        actions={errorActions}
        code={403}
        description={t("access_denied")}
        title={tGlobal("errors.403.title")}
      />
    );
  }

  if (state.kind === "email_exists" && state.offer) {
    return (
      <SSOCallbackCard
        description={t.rich("link.desc", { provider: providerName })}
        footer={otherAccountFooter}
        title={t.rich("link.title", { provider: providerName })}
      >
        <SSOLinkFormContent
          captcha={captcha}
          offer={state.offer}
          onLink={onLink}
          onRequestReset={onRequestReset}
          providerName={providerName}
          showResetPassword={showResetPassword}
          signInHref={signInHref}
        />
      </SSOCallbackCard>
    );
  }

  if (state.kind === "email_required" && emailCompletion) {
    return (
      <SSOCallbackCard footer={otherAccountFooter}>
        <SSOEmailCompletion
          actions={emailCompletion}
          emailSuggestion={state.emailSuggestion}
          providerName={providerName}
          signInHref={signInHref}
        />
      </SSOCallbackCard>
    );
  }

  if (
    state.kind === "confirm_other_browser" ||
    state.kind === "confirm_invalid"
  ) {
    const key =
      state.kind === "confirm_other_browser" ? "other_browser" : "invalid";

    return (
      <ErrorContent
        actions={
          <Button
            nativeButton={false}
            render={<Link to={signInHref} />}
            size="lg"
          >
            {t("email_completion.start_again")}
          </Button>
        }
        code={400}
        description={t.rich(`email_confirm.${key}.desc`, {
          provider: providerName,
        })}
        title={t(`email_confirm.${key}.title`)}
      />
    );
  }

  if (state.kind === "email_unavailable" || state.kind === "email_required") {
    return (
      <ErrorContent
        actions={errorActions}
        code={400}
        description={t.rich("email_unavailable.desc", {
          provider: providerName,
        })}
        title={t("email_unavailable.title")}
      />
    );
  }

  if (state.kind === "email_exists") {
    return (
      <ErrorContent
        actions={
          <Button
            nativeButton={false}
            render={<Link to={signInHref} />}
            size="lg"
          >
            {t("email_exists.sign_in")}
          </Button>
        }
        code={409}
        description={t.rich("email_exists.desc", { provider: providerName })}
        title={t.rich("email_exists.title", { provider: providerName })}
      />
    );
  }

  if (state.kind === "error") {
    return (
      <ErrorContent
        actions={errorActions}
        code={500}
        description={tGlobal("errors.500.desc")}
        title={tGlobal("errors.500.title")}
      />
    );
  }

  return (
    <div className="container mx-auto flex items-center justify-center p-4">
      <div className="flex items-center justify-center">
        <Spinner size="xl" />
      </div>
    </div>
  );
};
