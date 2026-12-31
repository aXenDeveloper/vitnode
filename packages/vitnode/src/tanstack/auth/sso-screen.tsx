import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { ssoConnectionIntentOfState } from "@vitnode/api/lib/shared/sso-profile";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import type { HeldSignIn } from "@/views/auth/sign-in/deletion-hold/schema";
import type { MfaChallenge } from "@/views/auth/sign-in/mfa/schema";
import type { SSOCallbackState } from "@/views/auth/sso/callback/use-sso-callback";
import type { SSOProvider } from "@/views/auth/sso/providers";

import { AuthFrame } from "@/views/auth/auth-card";
import { AUTH_HREF } from "@/views/auth/auth-link";
import { ssoSignInMethod } from "@/views/auth/last-sign-in-method";
import { ssoConnectionCallbackTarget } from "@/views/auth/settings/sso/connection-callback";
import { useSsoConnectionNotice } from "@/views/auth/settings/sso/connection-notice";
import { completeSsoConnectionInBrowser } from "@/views/auth/settings/sso/sso-connections-mutations";
import { SSO_CONNECTIONS_IDENTITY_ROOT } from "@/views/auth/settings/sso/sso-connections-query";
import { AccountHoldStep } from "@/views/auth/sign-in/account-hold/account-hold-step";
import { AccountDeletionHoldStep } from "@/views/auth/sign-in/deletion-hold/account-deletion-hold-step";
import { SSOCallbackContent } from "@/views/auth/sso/callback/sso-callback-content";
import { SsoPending } from "@/views/auth/sso/callback/sso-status";
import { useSSOCallback } from "@/views/auth/sso/callback/use-sso-callback";
import { useSSOEmailConfirm } from "@/views/auth/sso/callback/use-sso-email-confirm";

import { RouteMessages } from "../i18n/route-messages";
import { isIntegrationState, providerNameOf } from "../integrations/contract";
import {
  completeIntegration,
  INTEGRATION_QUERY_ROOT,
} from "../integrations/query";
import { termsAwareDestination } from "../legal/terms-gate";
import { ssoSettingsHref } from "../sso-connections/route-search";
import {
  requestPasswordResetAction,
  ssoEmailCompletionActions,
  useCancelDeletionSignInAction,
  useCompleteSsoAction,
  useConfirmSsoEmailAction,
  useLinkSsoAction,
} from "./actions";
import { parseSsoCallback, providerIdSchema } from "./contract";
import { MfaSignInStep } from "./mfa-sign-in-step";
import {
  authMethodsOf,
  ssoProvidersOf,
  useMiddlewareConfigQuery,
} from "./middleware-config";
import { SSO_CALLBACK_NAMESPACES } from "./namespaces";
import { parseInternalDestination, postAuthDestination } from "./redirects";
import { invalidateSession } from "./session-query";

export interface SsoCallbackRouteProps {
  /** Overrides the default sign-in link on provider and callback failures. */
  errorActions?: React.ReactNode;
  providerId: string;
  search: {
    code?: string;
    /** The token of an emailed SSO confirmation link. */
    confirm?: string;
    error?: string;
    /** An OpenID 2.0 answer in one parameter. */
    openid?: string;
    state?: string;
    user?: string;
  };
}

const SSO_CONNECTION_CALLBACK_NAMESPACES = [
  ...SSO_CALLBACK_NAMESPACES,
  "core.auth.settings",
] as const;

/**
 * Takes the provider's one-time answer out of the address once the page has it,
 * so it stays in no history entry and no reload sends it again. Goes past the
 * router, which patches `history.replaceState` and would load the page anew
 * without the answer.
 */
const useOneTimeAddress = () => {
  React.useEffect(() => {
    if (window.location.search === "") return;
    History.prototype.replaceState.call(
      window.history,
      window.history.state,
      "",
      window.location.pathname,
    );
  }, []);
};

const SsoConnectionCallbackRunner = ({
  provider,
  search,
}: Pick<SsoCallbackRouteProps, "search"> & {
  provider: SSOProvider;
}) => {
  const router = useRouter();
  const queryClient = useQueryClient();
  const providerId = provider.id;
  const notify = useSsoConnectionNotice(provider.name);
  useOneTimeAddress();

  useQuery({
    queryFn: async () => {
      const target = await ssoConnectionCallbackTarget({
        complete: completeSsoConnectionInBrowser,
        providerId,
        search,
      });

      queryClient.removeQueries({ queryKey: SSO_CONNECTIONS_IDENTITY_ROOT });
      queryClient.removeQueries({ queryKey: INTEGRATION_QUERY_ROOT });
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

  return (
    <AuthFrame>
      <SsoPending provider={provider} />
    </AuthFrame>
  );
};

const SsoConnectionCallbackRoute = ({
  providerId,
  search,
}: Pick<SsoCallbackRouteProps, "providerId" | "search">) => {
  const { data: config } = useMiddlewareConfigQuery();
  const provider = ssoProvidersOf(config).find(
    one => one.id === providerId,
  ) ?? { id: providerId, name: providerId };

  return (
    <RouteMessages namespaces={SSO_CONNECTION_CALLBACK_NAMESPACES}>
      <SsoConnectionCallbackRunner provider={provider} search={search} />
    </RouteMessages>
  );
};

const IntegrationCallback = ({
  providerId,
  search,
  state,
}: SsoCallbackRouteProps & { state: string }) => {
  const router = useRouter();
  const client = useQueryClient();
  const t = useTranslations("core.auth.settings.integrations");
  const { data: config } = useMiddlewareConfigQuery();
  const provider = ssoProvidersOf(config).find(
    one => one.id === providerId,
  ) ?? { id: providerId, name: providerNameOf(providerId) };
  useOneTimeAddress();

  useQuery({
    queryFn: async () => {
      const success = await completeIntegration({
        provider: providerId,
        state,
        ...(!search.error && search.code ? { code: search.code } : {}),
      }).catch((error: unknown) => {
        // oxlint-disable-next-line no-console
        console.error("[auth] completing the integration failed", error);

        return false;
      });
      client.removeQueries({ queryKey: INTEGRATION_QUERY_ROOT });
      const outcome = success
        ? "success"
        : search.error === "access_denied"
          ? "denied"
          : "error";
      toast[success ? "success" : "error"](
        t(success ? "update.success" : "update.error"),
        {
          description: t(`update.${outcome}_desc`, { provider: provider.name }),
        },
      );
      await router.navigate({
        ...parseInternalDestination(ssoSettingsHref({})),
        replace: true,
      });
      return success;
    },
    queryKey: ["core.integrations.callback", providerId, state],
    retry: false,
    staleTime: Infinity,
  });

  return (
    <AuthFrame>
      <SsoPending provider={provider} />
    </AuthFrame>
  );
};

/** Handles sign-in, account linking and scoped integration consent separately. */
export const SsoCallbackRouteContent = (props: SsoCallbackRouteProps) => {
  // The id is whatever the link says, and the branches below put it in a request
  // path. The sign-in screen refuses a malformed one without sending anything.
  if (!providerIdSchema.safeParse(props.providerId).success) {
    return <SsoSignInCallbackRoute {...props} />;
  }

  if (isIntegrationState(props.search.state)) {
    return (
      <RouteMessages namespaces={SSO_CONNECTION_CALLBACK_NAMESPACES}>
        <IntegrationCallback {...props} state={props.search.state} />
      </RouteMessages>
    );
  }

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
  const queryClient = useQueryClient();

  // The front page, through the same rule the login form uses. There is no
  // `returnTo` to honour here and there must not be: this URL is built by the
  // provider (or emailed) from what the API registered, so anything in its
  // query came from outside.
  return () => {
    void termsAwareDestination(
      queryClient,
      postAuthDestination(undefined),
    ).then(async target => {
      await router.navigate(parseInternalDestination(target));
    });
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

  const step = hold ? (
    <AccountDeletionHoldStep
      hold={hold}
      key={hold.token}
      onBack={() => {
        void router.navigate({
          ...parseInternalDestination(AUTH_HREF.signIn),
          replace: true,
        });
      }}
      onConfirm={confirm}
    />
  ) : null;

  return { onDeletionHold: setLinkHold, step };
};

/**
 * The account hold screen of an SSO sign-in, from the callback (`state`) or
 * from the link form (`onAccountHold`), which answers later.
 */
const useSsoAccountHold = (state: SSOCallbackState) => {
  const [isLinkOnHold, setIsLinkOnHold] = React.useState(false);
  const router = useRouter();
  const step =
    isLinkOnHold || state.kind === "account_on_hold" ? (
      <AccountHoldStep
        onBack={() => {
          void router.navigate({
            ...parseInternalDestination(AUTH_HREF.signIn),
            replace: true,
          });
        }}
      />
    ) : null;

  return {
    onAccountHold: () => {
      setIsLinkOnHold(true);
    },
    step,
  };
};

/**
 * The second-factor step of an SSO sign-in, from the callback or emailed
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
  const challenge =
    linkChallenge ??
    (state.kind === "mfa_required" && !isDone
      ? { ...state.challenge, method: ssoSignInMethod(providerId) }
      : null);

  const step = challenge ? (
    <MfaSignInStep
      challenge={challenge}
      onCancel={() => {
        void router.navigate({
          ...parseInternalDestination(AUTH_HREF.signIn),
          replace: true,
        });
      }}
      onDeletionHold={hold => {
        setLinkChallenge(null);
        setIsDone(true);
        onDeletionHold(hold);
      }}
      onSignedIn={onSignedIn}
    />
  ) : null;

  return { onMfaRequired: setLinkChallenge, step };
};

const SsoEmailConfirmRoute = ({
  errorActions,
  providerId,
  token,
}: SsoCallbackRouteProps & { token: string }) => {
  const onSignedIn = useSignedInDestination();
  const confirm = useConfirmSsoEmailAction(providerId);

  const state = useSSOEmailConfirm({
    onConfirm: confirm,
    onSignedIn,
    providerId,
    token,
  });
  return (
    <SsoSignInSteps
      errorActions={errorActions}
      onSignedIn={onSignedIn}
      providerId={providerId}
      state={state}
    />
  );
};

const SsoSignInCallbackRoute = ({
  errorActions,
  providerId,
  search,
}: SsoCallbackRouteProps) => {
  const parsed = parseSsoCallback({ providerId, query: search });
  useOneTimeAddress();
  const completeSso = useCompleteSsoAction(parsed.ok ? parsed.params : null);
  const onSignedIn = useSignedInDestination();

  const state = useSSOCallback({
    attempt: parsed.ok ? parsed.params.state : "",
    oauthError: search.error,
    onCallback: completeSso,
    onSignedIn,
    providerId,
  });
  return (
    <SsoSignInSteps
      errorActions={errorActions}
      onSignedIn={onSignedIn}
      providerId={providerId}
      state={state}
    />
  );
};

const SsoSignInSteps = ({
  errorActions,
  onSignedIn,
  providerId,
  state,
}: Pick<SsoCallbackRouteProps, "errorActions" | "providerId"> & {
  onSignedIn: () => void;
  state: SSOCallbackState;
}) => {
  const { data: config } = useMiddlewareConfigQuery();
  const accountHold = useSsoAccountHold(state);
  const deletionHold = useSsoDeletionHold({ onSignedIn, providerId, state });
  const mfa = useSsoMfa({
    onDeletionHold: deletionHold.onDeletionHold,
    onSignedIn,
    providerId,
    state,
  });
  const linkSso = useLinkSsoAction({
    onAccountHold: accountHold.onAccountHold,
    onDeletionHold: deletionHold.onDeletionHold,
    onMfaRequired: mfa.onMfaRequired,
    onSignedIn,
    providerId,
  });

  return (
    <RouteMessages namespaces={SSO_CALLBACK_NAMESPACES}>
      {deletionHold.step ?? (
        <SSOCallbackContent
          accountHoldStep={accountHold.step}
          captcha={config.captcha}
          emailCompletion={ssoEmailCompletionActions(providerId)}
          errorActions={errorActions}
          mfaStep={mfa.step}
          onLink={linkSso}
          onRequestReset={requestPasswordResetAction}
          providerId={providerId}
          providers={ssoProvidersOf(config)}
          showResetPassword={authMethodsOf(config).resetPassword}
          state={state}
        />
      )}
    </RouteMessages>
  );
};
