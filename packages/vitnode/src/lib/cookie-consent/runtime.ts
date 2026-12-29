import type {
  CookieConsentEventDefinition,
  CookieConsentEventPayload,
  PublicCookieConsentIntegration,
} from "@vitnode/api/lib/cookie-consent";

import {
  isCookieConsentIntegrationAllowed,
  pageViewedCookieConsentEvent,
  pageViewPathOf,
} from "@vitnode/api/lib/cookie-consent";

import type { CookieConsentStore } from "./store";
import type {
  CookieConsentBrowserAdapter,
  CookieConsentBrowserEvent,
  CookieConsentBrowserIntegration,
} from "./types";

import { clearDeclaredStorage } from "./browser-storage";
import { setPageCookieConsentRuntime } from "./holder";
import { cookieConsentStore } from "./store";

interface ActiveRun {
  adapter?: CookieConsentBrowserAdapter;
  controller: AbortController;
  /** The store generation the grant was made under. */
  generation: number;
  /** Events sent under a valid grant while the SDK was still loading. */
  queue: CookieConsentBrowserEvent[];
  status: "running" | "starting";
}

type RunState = ActiveRun | { status: "idle" };

/** Events kept while an allowed integration loads; never before a grant. */
const STARTUP_QUEUE_LIMIT = 20;

/**
 * Runs registered browser integrations against the store: starts each one
 * once its purposes are allowed and it is enabled, stops it and clears its
 * storage as soon as they are not. Every transition is synchronous for new
 * events; a slow `load` or `start` that finishes after a withdrawal is
 * ignored by comparing generations. Framework-free.
 */
export const createCookieConsentRuntime = ({
  integrations,
  // Reported like an uncaught error, without breaking the page.
  onError = error => {
    globalThis.reportError?.(error);
  },
  store = cookieConsentStore,
}: {
  integrations: readonly CookieConsentBrowserIntegration[];
  onError?: (error: unknown) => void;
  store?: CookieConsentStore;
}) => {
  const runs = new Map<string, RunState>();
  let lastPath: null | string = null;
  let hasSweptLeftovers = false;

  const enabledById = () =>
    new Map<string, PublicCookieConsentIntegration>(
      (store.getSnapshot().config?.integrations ?? []).map(entry => [
        entry.id,
        entry,
      ]),
    );

  const isAllowed = (integration: CookieConsentBrowserIntegration) => {
    const snapshot = store.getSnapshot();

    return (
      snapshot.configStatus === "ready" &&
      enabledById().has(integration.descriptor.id) &&
      isCookieConsentIntegrationAllowed(
        integration.descriptor,
        snapshot.granted,
      )
    );
  };

  const stop = (integration: CookieConsentBrowserIntegration) => {
    const run = runs.get(integration.descriptor.id);
    runs.set(integration.descriptor.id, { status: "idle" });
    if (run && run.status !== "idle") {
      run.controller.abort();
      run.queue.length = 0;
      if (run.adapter?.stop) {
        Promise.resolve()
          .then(async () => await run.adapter?.stop?.())
          .catch(onError);
      }
    }
    clearDeclaredStorage(integration.descriptor.storage);
  };

  const start = (
    integration: CookieConsentBrowserIntegration,
    publicEntry: PublicCookieConsentIntegration,
  ) => {
    const generation = store.getSnapshot().generation;
    const controller = new AbortController();
    const run: ActiveRun = {
      controller,
      generation,
      queue: [],
      status: "starting",
    };
    runs.set(integration.descriptor.id, run);
    const current = () =>
      runs.get(integration.descriptor.id) === run && !controller.signal.aborted;

    void (async () => {
      try {
        const { default: adapter } = await integration.load();
        if (!current()) return;
        run.adapter = adapter;
        await adapter.start({
          integration: publicEntry,
          signal: controller.signal,
        });
        if (!current()) {
          // Withdrawn while starting: the stop already ran before the adapter
          // existed, so undo what `start` did now.
          await adapter.stop?.();
          clearDeclaredStorage(integration.descriptor.storage);

          return;
        }
        run.status = "running";
        const queued = run.queue.splice(0);
        for (const event of queued) adapter.handle(event);
      } catch (error) {
        if (current()) runs.set(integration.descriptor.id, { status: "idle" });
        onError(error);
      }
    })();
  };

  /** Brings every integration in line with what is allowed now. */
  const reconcile = () => {
    const enabled = enabledById();
    for (const integration of integrations) {
      const run = runs.get(integration.descriptor.id) ?? { status: "idle" };
      const allowed = isAllowed(integration);
      if (allowed && run.status === "idle") {
        const entry = enabled.get(integration.descriptor.id);
        if (entry) start(integration, entry);
      } else if (!allowed && run.status !== "idle") {
        stop(integration);
      }
    }
    // Storage left by integrations that are not allowed - written before a
    // withdrawal in another tab, or before this feature existed - goes once
    // the config is known.
    if (!hasSweptLeftovers && store.getSnapshot().configStatus !== "idle") {
      hasSweptLeftovers = true;
      for (const integration of integrations) {
        if (!isAllowed(integration)) {
          clearDeclaredStorage(integration.descriptor.storage);
        }
      }
    }
  };

  /**
   * Sends an event to every running integration that accepts it, only while
   * its purpose is allowed. Validated against the event's payload schema;
   * an invalid payload is dropped. Nothing is queued or replayed from before
   * a grant. Returns how many integrations it was delivered or queued to.
   */
  const track = <T extends CookieConsentEventDefinition>(
    event: T,
    payload: CookieConsentEventPayload<T>,
  ): number => {
    const { granted } = store.getSnapshot();
    if (!granted.includes(event.purpose)) return 0;
    const parsed = event.payload.safeParse(payload);
    if (!parsed.success) return 0;

    const message = { name: event.name, payload: parsed.data };
    let delivered = 0;
    for (const integration of integrations) {
      const run = runs.get(integration.descriptor.id);
      if (
        !run ||
        run.status === "idle" ||
        !integration.descriptor.events.includes(event.name) ||
        !isAllowed(integration)
      ) {
        continue;
      }
      if (run.status === "running" && run.adapter) {
        try {
          run.adapter.handle(message);
        } catch (error) {
          onError(error);
        }
        delivered += 1;
      } else if (run.queue.length < STARTUP_QUEUE_LIMIT) {
        run.queue.push(message);
        delivered += 1;
      }
    }

    return delivered;
  };

  /**
   * Reports a committed router navigation as `page.viewed`: pathname only,
   * never AdminCP or credential flows, and never the same path twice in a
   * row (hydration, retries and search-only changes do not count).
   */
  const pageView = (href: string, locale?: string): number => {
    const path = pageViewPathOf(href);
    if (path === null || path === lastPath) return 0;
    lastPath = path;

    return track(pageViewedCookieConsentEvent, {
      path,
      ...(locale ? { locale } : {}),
    });
  };

  /**
   * Marks `href` as already seen without reporting it: the page a visitor
   * was on when they first allowed analytics is not replayed.
   */
  const skipPageView = (href: string) => {
    lastPath = pageViewPathOf(href);
  };

  const unsubscribe = store.subscribe(reconcile);
  reconcile();

  return {
    pageView,
    reconcile,
    skipPageView,
    /** Stops every integration and stops following the store. */
    dispose: () => {
      unsubscribe();
      for (const integration of integrations) {
        const run = runs.get(integration.descriptor.id);
        if (run && run.status !== "idle") {
          run.controller.abort();
          runs.set(integration.descriptor.id, { status: "idle" });
        }
      }
    },
    /** Each integration's status, for tests and debugging. */
    statusOf: (id: string) => runs.get(id)?.status ?? "idle",
    track,
  };
};

export type CookieConsentRuntime = ReturnType<
  typeof createCookieConsentRuntime
>;

let pageRuntime: CookieConsentRuntime | null = null;

/**
 * Creates the page's runtime once. Strict-mode re-mounts and repeated calls
 * get the same instance, so nothing starts twice. Browser-only.
 */
export const ensureCookieConsentRuntime = (
  integrations: readonly CookieConsentBrowserIntegration[],
): CookieConsentRuntime => {
  pageRuntime ??= createCookieConsentRuntime({ integrations });
  setPageCookieConsentRuntime(pageRuntime);

  return pageRuntime;
};
