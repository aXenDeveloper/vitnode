import { defineCookieConsentBrowserIntegration } from "@vitnode/core/lib/cookie-consent/types";

import { demoAnalyticsIntegration } from "./integration";

/** The demo's browser half; its adapter is fetched only after consent. */
export const demoAnalyticsBrowserIntegration =
  defineCookieConsentBrowserIntegration({
    descriptor: demoAnalyticsIntegration,
    load: async () => await import("./browser"),
  });
