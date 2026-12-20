import React from "react";

import type { CookieConsentSnapshot } from "@/lib/cookie-consent/store";

import { cookieConsentStore } from "@/lib/cookie-consent/store";

/**
 * This browser's cookie preferences: the state (`unknown`, `chosen`,
 * `expired`, `withdrawn`), the allowed purposes, whether the visitor should
 * be asked, and the public config once read. Neutral during SSR and
 * hydration - nothing allowed, nothing to ask - so rendering it never makes
 * shared HTML viewer-specific. Universal.
 *
 * @example
 * ```tsx
 * const { granted } = useCookieConsent();
 * if (granted.includes("marketing")) return <VendorWidget />;
 * ```
 */
export const useCookieConsent = (): CookieConsentSnapshot =>
  React.useSyncExternalStore(
    cookieConsentStore.subscribe,
    cookieConsentStore.getSnapshot,
    cookieConsentStore.getServerSnapshot,
  );

/** Where the "privacy policy" link points: the configured one, else the published policy. */
export const usePolicyHref = (): string => {
  const { config } = useCookieConsent();

  return config?.policyUrl ?? "/privacy";
};
