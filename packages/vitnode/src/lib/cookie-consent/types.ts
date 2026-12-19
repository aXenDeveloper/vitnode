import type {
  CookieConsentIntegrationDescriptor,
  PublicCookieConsentIntegration,
} from "@vitnode/api/lib/cookie-consent";

/** An event as an adapter receives it: allowlisted, validated, consented. */
export interface CookieConsentBrowserEvent {
  name: string;
  payload: Record<string, unknown>;
}

/**
 * The browser code of an integration, loaded only once its purposes are
 * allowed. It owns its SDK: inject scripts, open connections and write
 * storage in `start`, never at import time.
 */
export interface CookieConsentBrowserAdapter {
  /** Receives each allowlisted event while the integration runs. */
  handle: (event: CookieConsentBrowserEvent) => void;
  /**
   * Starts the SDK. Honour `signal`: when it aborts (the visitor withdrew
   * while it was loading), stop and leave nothing behind. Called at most once
   * per grant.
   */
  start: (context: {
    integration: PublicCookieConsentIntegration;
    signal: AbortSignal;
  }) => Promise<void> | void;
  /**
   * Stops the SDK: removes injected elements and listeners and its own
   * storage that the declared items cannot cover (IndexedDB, other domains).
   * Called on withdrawal; the runtime then clears the declared first-party
   * storage.
   */
  stop?: () => Promise<void> | void;
}

/**
 * An integration's browser half, registered in the web config's
 * `privacy.integrations` or a plugin's `privacyIntegrations`. `load` is a
 * dynamic `import()`, so no byte of the SDK ships before consent.
 */
export interface CookieConsentBrowserIntegration {
  descriptor: Readonly<CookieConsentIntegrationDescriptor>;
  load: () => Promise<{ default: CookieConsentBrowserAdapter }>;
}

/**
 * Declares an integration's browser half. Pass the result to
 * `buildConfig({ privacy: { integrations } })` or a plugin's
 * `buildPlugin({ privacyIntegrations })`. Universal.
 *
 * @example
 * ```ts
 * export const statsBrowser = defineCookieConsentBrowserIntegration({
 *   descriptor: statsIntegration,
 *   load: async () => await import("./stats-adapter"),
 * });
 * ```
 */
export const defineCookieConsentBrowserIntegration = (
  integration: CookieConsentBrowserIntegration,
): CookieConsentBrowserIntegration => integration;
