import { useHydrated } from "@tanstack/react-router";
import React from "react";

// Everything but the tiny store loads after hydration, outside the shared bundle.
const ClientCookieConsent = React.lazy(async () => await import("./client"));

/**
 * Cookie preferences for the whole app: reads the public config after
 * hydration, shows the first-visit banner when a choice is needed, mounts
 * the preferences dialog when `openCookieSettings()` asks for it, and runs
 * registered integrations only while their purposes are allowed. Renders
 * nothing on the server and during hydration, so shared HTML stays neutral.
 * `VitNodeRootProviders` mounts it; render it once.
 */
export const CookieConsentHost = () =>
  useHydrated() ? (
    <React.Suspense fallback={null}>
      <ClientCookieConsent />
    </React.Suspense>
  ) : null;
