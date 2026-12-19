import type {
  CookieConsentEventDefinition,
  CookieConsentEventPayload,
} from "@vitnode/api/lib/cookie-consent";

/** What the page needs from the lazily loaded runtime. */
interface PageRuntime {
  track: <T extends CookieConsentEventDefinition>(
    event: T,
    payload: CookieConsentEventPayload<T>,
  ) => number;
}

let pageRuntime: null | PageRuntime = null;

export const setPageCookieConsentRuntime = (runtime: PageRuntime): void => {
  pageRuntime = runtime;
};

/**
 * Sends a consent-aware event from the browser: a button click, a checkout
 * step. Delivered only to integrations that are enabled, running and allowed
 * every purpose they declare; dropped - not queued - when the event's purpose
 * is not allowed or before the runtime has loaded, and dropped when the
 * payload does not match its schema. Returns how many integrations received
 * it. Browser-only; a no-op on the server.
 *
 * @example
 * ```tsx
 * import { trackCookieConsentEvent } from "@vitnode/core/tanstack/cookie-consent";
 *
 * <Button onClick={() => trackCookieConsentEvent(checkoutStarted, { productId })}>
 *   Buy
 * </Button>
 * ```
 */
export const trackCookieConsentEvent = <T extends CookieConsentEventDefinition>(
  event: T,
  payload: CookieConsentEventPayload<T>,
): number => pageRuntime?.track(event, payload) ?? 0;
