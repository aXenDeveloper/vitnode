import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { ssoConnectionIntentOfState } from "@vitnode/api/lib/shared/sso-profile";
import React from "react";
import { useTranslations } from "use-intl";

import type { HeldSignIn } from "@/views/auth/sign-in/deletion-hold/schema";
import type { MfaChallenge } from "@/views/auth/sign-in/mfa/schema";
import type { SSOCallbackState } from "@/views/auth/sso/callback/use-sso-callback";

import { Spinner } from "@/components/ui/spinner";
import { AUTH_HREF } from "@/views/auth/auth-link";
import { ssoSignInMethod } from "@/views/auth/last-sign-in-method";
import { ssoConnectionCallbackTarget } from "@/views/auth/settings/sso/connection-callback";
import { useSsoConnectionNotice } from "@/views/auth/settings/sso/connection-notice";
import { completeSsoConnectionInBrowser } from "@/views/auth/settings/sso/sso-connections-mutations";
import { SSO_CONNECTIONS_IDENTITY_ROOT } from "@/views/auth/settings/sso/sso-connections-query";
import { AccountDeletionHoldDialog } from "@/views/auth/sign-in/deletion-hold/account-deletion-hold-dialog";
import { MfaChallengeDialog } from "@/views/auth/sign-in/mfa/mfa-challenge-dialog";
import { SSOCallbackContent } from "@/views/auth/sso/callback/sso-callback-content";
import { useSSOCallback } from "@/views/auth/sso/callback/use-sso-callback";
import { useSSOEmailConfirm } from "@/views/auth/sso/callback/use-sso-email-confirm";

import { RouteMessages } from "../i18n/route-messages";
import { ssoSettingsHref } from "../sso-connections/route-search";
import {
  requestPasswordResetAction,
  ssoEmailCompletionActions,
  useCancelDeletionSignInAction,
  useCompleteSsoAction,
  useConfirmSsoEmailAction,
  useLinkSsoAction,
  useMfaSignInAction,
} from "./actions";
import { parseSsoCallback } from "./contract";
import {
  authMethodsOf,
  ssoProvidersOf,
  useMiddlewareConfigQuery,
} from "./middleware-config";
import { parseInternalDestination, postAuthDestination } from "./redirects";
import { invalidateSession } from "./session-query";
import { SSO_CALLBACK_NAMESPACES } from "./sso-route";

export interface SsoCallbackRouteProps {
  /** The "go back" / "go home" pair a host renders on a dead-end screen. */
  errorActions: React.ReactNode;
  providerId: string;
  search: {
    code?: string;
    /** The token of an emailed SSO confirmation link. */
    confirm?: string;
    error?: string;
    state?: string;
    user?: string;
  };
}

const SsoConnectionCallbackPending = ({
  providerName,
}: {
  providerName: string;
}) => {
  const t = useTranslations("core.auth.sso.connection");

  return (
    <div
      aria-live="polite"
      className="container mx-auto flex flex-col items-center justify-center gap-4 p-4"
      role="status"
    >
      <div className="flex items-center justify-center">
        <Spinner size="xl" />
      </div>
      <p className="text-muted-foreground text-sm leading-relaxed">
        {t("pending", { provider: providerName })}
      </p>
    </div>
  );
};

const SSO_CONNECTION_CALLBACK_NAMESPACES = [
  ...SSO_CALLBACK_NAMESPACES,
  "core.auth.settings",
] as const;

const SsoConnectionCallbackRunner = ({
  providerId,
  providerName,
  search,
}: Pick<SsoCallbackRouteProps, "providerId" | "search"> & {
  providerName: string;
}) => {
  const router = useRouter();
  const queryClient = useQueryClient();
  const notify = useSsoConnectionNotice(providerName);

  useQuery({
    queryFn: async () => {
      const target = await ssoConnectionCallbackTarget({
        complete: completeSsoConnectionInBrowser,
        providerId,
        search,
      });

      queryClient.removeQueries({ queryKey: SSO_CONNECTIONS_IDENTITY_ROOT });
      if (target.synced) await invalidateSession(queryClient);
      notify(target);
      await router.navigate({
        ...parseInternalDestination(ssoSettingsHref({ import: target.import })),
        replace: true,
      });

      return target;
    },
    queryKey: [
      "core.auth.sso.connection.callback",
      providerId,
      search.code,
      search.state,
    ],
    retry: false,
    staleTime: Infinity,
  });

  return <SsoConnectionCallbackPending providerName={providerName} />;
};

const SsoConnectionCallbackRoute = ({
  providerId,
  search,
}: Pick<SsoCallbackRouteProps, "providerId" | "search">) => {
  const { data: config } = useMiddlewareConfigQuery();
  const providerName =
    ssoProvidersOf(config).find(one => one.id === providerId)?.name ??
    providerId;

  return (
    <RouteMessages namespaces={SSO_CONNECTION_CALLBACK_NAMESPACES}>
      <SsoConnectionCallbackRunner
        providerId={providerId}
        providerName={providerName}
        search={search}
      />
    </RouteMessages>
  );
};

export const SsoCallbackRouteContent = (props: SsoCallbackRouteProps) => {
  if (props.search.confirm) {
    return <SsoEmailConfirmRoute {...props} token={props.search.confirm} />;
  }

  return ssoConnectionIntentOfState(props.search.state) ? (
    <SsoConnectionCallbackRoute
      providerId={props.providerId}
      search={props.search}
    />
  ) : (
    <SsoSignInCallbackRoute {...props} />
  );
};

/** Where an SSO sign-in lands once it is complete. */
const useSignedInDestination = () => {
  const router = useRouter();

  // The front page, through the same rule the login form uses. There is no
  // `returnTo` to honour here and there must not be: this URL is built by the
  // provider (or emailed) from what the API registered, so anything in its
  // query came from outside.
  return () => {
    void router.navigate(
      parseInternalDestination(postAuthDestination(undefined)),
    );
  };
};

const useSsoDeletionHold = ({
  onSignedIn,
  providerId,
  state,
}: {
  onSignedIn: () => void;
  providerId: string;
  state: SSOCallbackState;
}) => {
  const [linkHold, setLinkHold] = React.useState<HeldSignIn | null>(null);
  const confirm = useCancelDeletionSignInAction({ onSignedIn });
  const router = useRouter();
  const hold =
    linkHold ??
    (state.kind === "deletion_pending"
      ? { ...state.hold, method: ssoSignInMethod(providerId) }
      : null);

  const dialog = (
    <AccountDeletionHoldDialog
      hold={hold}
      onConfirm={confirm}
      onKeep={() => {
        setLinkHold(null);
        void router.navigate(parseInternalDestination(AUTH_HREF.signIn));
      }}
    />
  );

  return { dialog, onDeletionHold: setLinkHold };
};

/**
 * The second-factor dialog of an SSO sign-in: from the callback or emailed
 * confirmation (`state`), or from the link form (`onMfaRequired`).
 */
const useSsoMfa = ({
  onDeletionHold,
  onSignedIn,
  providerId,
  state,
}: {
  onDeletionHold: (hold: HeldSignIn) => void;
  onSignedIn: () => void;
  providerId: string;
  state: SSOCallbackState;
}) => {
  const [linkChallenge, setLinkChallenge] = React.useState<MfaChallenge | null>(
    null,
  );
  const [isDone, setIsDone] = React.useState(false);
  const router = useRouter();
  const submit = useMfaSignInAction({
    onDeletionHold: hold => {
      setLinkChallenge(null);
      setIsDone(true);
      onDeletionHold(hold);
    },
    onSignedIn,
  });
  const challenge =
    linkChallenge ??
    (state.kind === "mfa_required" && !isDone
      ? { ...state.challenge, method: ssoSignInMethod(providerId) }
      : null);

  const dialog = (
    <MfaChallengeDialog
      challenge={challenge}
      onCancel={() => {
        setLinkChallenge(null);
        setIsDone(true);
        void router.navigate(parseInternalDestination(AUTH_HREF.signIn));
      }}
      onSubmit={submit}
    />
  );

  return { dialog, onMfaRequired: setLinkChallenge };
};

const SsoEmailConfirmRoute = ({
  errorActions,
  providerId,
  token,
}: SsoCallbackRouteProps & { token: string }) => {
  const { data: config } = useMiddlewareConfigQuery();
  const onSignedIn = useSignedInDestination();
  const confirm = useConfirmSsoEmailAction(providerId);

  const state = useSSOEmailConfirm({
    onConfirm: confirm,
    onSignedIn,
    providerId,
    token,
  });
  const deletionHold = useSsoDeletionHold({ onSignedIn, providerId, state });
  const mfa = useSsoMfa({
    onDeletionHold: deletionHold.onDeletionHold,
    onSignedIn,
    providerId,
    state,
  });
  const linkSso = useLinkSsoAction({
    onDeletionHold: deletionHold.onDeletionHold,
    onMfaRequired: mfa.onMfaRequired,
    onSignedIn,
    providerId,
  });

  return (
    <RouteMessages namespaces={SSO_CALLBACK_NAMESPACES}>
      {deletionHold.dialog}
      {mfa.dialog}
      <SSOCallbackContent
        errorActions={errorActions}
        onLink={linkSso}
        providerId={providerId}
        providers={ssoProvidersOf(config)}
        showResetPassword={authMethodsOf(config).resetPassword}
        state={state}
      />
    </RouteMessages>
  );
};

const SsoSignInCallbackRoute = ({
  errorActions,
  providerId,
  search,
}: SsoCallbackRouteProps) => {
  const { data: config } = useMiddlewareConfigQuery();

  const parsed = parseSsoCallback({ providerId, query: search });
  const completeSso = useCompleteSsoAction(parsed.ok ? parsed.params : null);
  const onSignedIn = useSignedInDestination();

  const state = useSSOCallback({
    code: parsed.ok ? parsed.params.code : "",
    oauthError: search.error,
    onCallback: completeSso,
    onSignedIn,
    providerId,
  });
  const deletionHold = useSsoDeletionHold({ onSignedIn, providerId, state });
  const mfa = useSsoMfa({
    onDeletionHold: deletionHold.onDeletionHold,
    onSignedIn,
    providerId,
    state,
  });
  const linkSso = useLinkSsoAction({
    onDeletionHold: deletionHold.onDeletionHold,
    onMfaRequired: mfa.onMfaRequired,
    onSignedIn,
    providerId,
  });

  return (
    <RouteMessages namespaces={SSO_CALLBACK_NAMESPACES}>
      {deletionHold.dialog}
      {mfa.dialog}
      <SSOCallbackContent
        captcha={config.captcha}
        emailCompletion={ssoEmailCompletionActions(providerId)}
        errorActions={errorActions}
        onLink={linkSso}
        onRequestReset={requestPasswordResetAction}
        providerId={providerId}
        providers={ssoProvidersOf(config)}
        showResetPassword={authMethodsOf(config).resetPassword}
        state={state}
      />
    </RouteMessages>
  );
};
