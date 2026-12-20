import type { CookieConsentBrowserAdapter } from "@vitnode/core/lib/cookie-consent/types";

/** One event the demo sink received, as `window.__vitnodeDemoAnalytics` lists them. */
export interface DemoAnalyticsEntry {
  at: string;
  name: string;
  payload: Record<string, unknown>;
}

declare global {
  interface Window {
    __vitnodeDemoAnalytics?: DemoAnalyticsEntry[];
  }
}

const VISITOR_KEY = "demo_analytics_visitor";
const SINK_LIMIT = 200;

/** A stand-in for a vendor SDK that takes a moment to load; settles early on abort. */
const loadSdk = async (signal: AbortSignal) =>
  await new Promise<void>(resolve => {
    const timer = setTimeout(resolve, 400);
    signal.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true },
    );
  });

let started = false;

const record = (name: string, payload: Record<string, unknown>) => {
  const sink = (window.__vitnodeDemoAnalytics ??= []);
  sink.push({ at: new Date().toISOString(), name, payload });
  if (sink.length > SINK_LIMIT) sink.splice(0, sink.length - SINK_LIMIT);
  window.dispatchEvent(new CustomEvent("vitnode:demo-analytics"));
};

/** The demo's browser adapter: loaded with `import()` only after consent. */
const adapter: CookieConsentBrowserAdapter = {
  start: async ({ signal }) => {
    await loadSdk(signal);
    if (signal.aborted) return;
    try {
      if (!localStorage.getItem(VISITOR_KEY)) {
        localStorage.setItem(VISITOR_KEY, crypto.randomUUID());
      }
    } catch {
      // Storage blocked: count without an id.
    }
    started = true;
    record("sdk.started", {});
  },
  handle: ({ name, payload }) => {
    if (started) record(name, payload);
  },
  stop: () => {
    started = false;
    record("sdk.stopped", {});
  },
};

export default adapter;
