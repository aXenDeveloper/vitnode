import { useQuery } from "@tanstack/react-query";
import { useLocation, useRouter } from "@tanstack/react-router";
import {
  REMEMBERED_INTEGRATION_ID,
  REMEMBERED_STORAGE_KEYS,
} from "@vitnode/api/lib/cookie-consent-state";
import React from "react";

import type { CookieConsentRuntime } from "@/lib/cookie-consent/runtime";
import type { CookieConsentBrowserIntegration } from "@/lib/cookie-consent/types";

import { clearDeclaredStorage } from "@/lib/cookie-consent/browser-storage";
import {
  canUseCookieConsentIntegration,
  cookieConsentStore,
} from "@/lib/cookie-consent/store";
import { getVitNodeConfig } from "@/vitnode.config";

import { RouteMessages } from "../i18n/route-messages";
import { useCookieConsent } from "./hooks";
import { cookieConsentConfigQueryOptions } from "./query";

const COOKIE_NAMESPACES = ["core.cookies"] as const;

const CookieBanner = React.lazy(async () => await import("./banner"));
const CookiePreferencesDialog = React.lazy(
  async () => await import("./preferences-dialog"),
);

/**
 * Flows the banner must not cover: the AdminCP, signing in or up, two-factor
 * setup and the Terms acceptance screen. The footer link still opens the
 * dialog there.
 */
const NO_BANNER_PATH =
  /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?(?:admin|login|register|two-factor-setup|terms\/accept)(?:\/|$)/i;

/** Every browser integration: the app's, then each plugin's. */
const registeredBrowserIntegrations = (): CookieConsentBrowserIntegration[] => {
  try {
    const config = getVitNodeConfig();

    return [
      ...(config.privacy?.integrations ?? []),
      ...config.plugins.flatMap(plugin => plugin.privacyIntegrations ?? []),
    ];
  } catch {
    return [];
  }
};

/**
 * Starts the integration runtime once the config is known and at least one
 * integration is registered, and reports committed navigations. The runtime
 * module (schemas included) is loaded on demand, never in the shared bundle.
 */
const useIntegrationRuntime = () => {
  const router = useRouter();
  const { config, configStatus } = useCookieConsent();
  const [runtime, setRuntime] = React.useState<CookieConsentRuntime | null>(
    null,
  );
  const integrations = React.useMemo(() => registeredBrowserIntegrations(), []);
  // Only an enabled integration with browser code needs the runtime.
  const ready =
    configStatus === "ready" &&
    integrations.some(integration =>
      config?.integrations.some(
        entry => entry.id === integration.descriptor.id,
      ),
    );

  React.useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    void import("@/lib/cookie-consent/runtime").then(
      ({ ensureCookieConsentRuntime }) => {
        if (!cancelled) setRuntime(ensureCookieConsentRuntime(integrations));
      },
    );

    return () => {
      cancelled = true;
    };
  }, [integrations, ready]);

  React.useEffect(() => {
    if (!runtime) return;
    const locale = () => document.documentElement.lang || undefined;
    // The page the runtime starts on counts once when analytics is already
    // allowed (a returning visitor); otherwise it is not replayed later.
    const { granted } = cookieConsentStore.getSnapshot();
    if (granted.includes("analytics")) {
      runtime.pageView(window.location.pathname, locale());
    } else {
      runtime.skipPageView(window.location.pathname);
    }
    let wasAllowed = granted.includes("analytics");
    const unsubscribeStore = cookieConsentStore.subscribe(() => {
      const allowed = cookieConsentStore
        .getSnapshot()
        .granted.includes("analytics");
      if (allowed && !wasAllowed)
        runtime.skipPageView(window.location.pathname);
      wasAllowed = allowed;
    });
    // `onResolved` fires for committed navigations only: never for preloads.
    const unsubscribeRouter = router.subscribe("onResolved", event => {
      runtime.pageView(event.toLocation.pathname, locale());
    });

    return () => {
      unsubscribeStore();
      unsubscribeRouter();
    };
  }, [router, runtime]);
};

/** The client half of {@link CookieConsentHost}, loaded after hydration. */
const ClientCookieConsent = () => {
  const { configStatus, dialogOpen, generation, pendingChoice, shouldAsk } =
    useCookieConsent();
  const { pathname } = useLocation();
  const config = useQuery(cookieConsentConfigQueryOptions());

  React.useEffect(() => cookieConsentStore.connect(), []);

  React.useEffect(() => {
    if (config.data) cookieConsentStore.setConfig(config.data);
    else if (config.isError) cookieConsentStore.setConfigError();
  }, [config.data, config.isError]);

  useIntegrationRuntime();

  // Core's own remembered searches and sign-in method: removed whenever they
  // are not allowed, without loading the runtime.
  React.useEffect(() => {
    if (configStatus === "idle") return;
    if (canUseCookieConsentIntegration(REMEMBERED_INTEGRATION_ID)) return;
    clearDeclaredStorage(
      REMEMBERED_STORAGE_KEYS.map(name => ({
        duration: "persistent" as const,
        kind: "localStorage" as const,
        name,
        party: "first" as const,
      })),
    );
  }, [configStatus, generation]);

  // A refusal the server did not save keeps the banner up with a retry.
  const showBanner =
    (shouldAsk || pendingChoice?.failed === true) &&
    !dialogOpen &&
    !NO_BANNER_PATH.test(pathname);
  const [dialogRequested, setDialogRequested] = React.useState(false);
  if (dialogOpen && !dialogRequested) setDialogRequested(true);

  if (!showBanner && !dialogRequested) return null;

  return (
    <React.Suspense fallback={null}>
      <RouteMessages namespaces={COOKIE_NAMESPACES}>
        {showBanner ? <CookieBanner /> : null}
        {dialogRequested ? <CookiePreferencesDialog /> : null}
      </RouteMessages>
    </React.Suspense>
  );
};

export default ClientCookieConsent;
