import { buildPlugin } from "@vitnode/core/lib/plugin";

import messages from "./locales";
import { manifest } from "./manifest.gen";
import { demoAnalyticsBrowserIntegration } from "./privacy/browser-integration";
import { routes } from "./routes";

export const paymentsDemoPlugin = () =>
  buildPlugin({
    manifest,
    localeFiles: {
      en: "payments-demo/locales/en.json",
    },
    messages,
    // Loaded only after a visitor allows analytics and an administrator
    // enabled "Demo analytics" in AdminCP → System → Cookies & privacy.
    privacyIntegrations: [demoAnalyticsBrowserIntegration],
    routes,
  });
