import type { PublicCookieConsentConfig } from "@vitnode/api/lib/cookie-consent";
import type {
  CookieConsentAction,
  CookieConsentReceipt,
  OptionalCookieConsentPurpose,
  ResolvedCookieConsent,
} from "@vitnode/api/lib/cookie-consent-state";

import {
  COOKIE_CONSENT_CHANNEL,
  COOKIE_CONSENT_COOKIE_NAME,
  decodeCookieConsentReceipt,
  resolveCookieConsent,
} from "@vitnode/api/lib/cookie-consent-state";

import { expireDocumentCookie, readDocumentCookie } from "./browser-storage";

/**
 * Where the config read stands: `idle` before hydration (and on the server),
 * `ready` once read, `error` when it failed - then nothing optional runs.
 */
export type CookieConsentConfigStatus = "error" | "idle" | "ready";

/** A choice waiting for (or refused by) the server. */
export interface PendingCookieConsentChoice {
  action: CookieConsentAction;
  failed: boolean;
  granted: readonly OptionalCookieConsentPurpose[];
  purposes?: Partial<Record<OptionalCookieConsentPurpose, boolean>>;
  source: "banner" | "settings";
}

/** One immutable state of the browser's cookie preferences. */
export interface CookieConsentSnapshot {
  config: null | PublicCookieConsentConfig;
  configStatus: CookieConsentConfigStatus;
  /** Whether the preferences dialog is requested. */
  dialogOpen: boolean;
  /**
   * Bumped on every change of what is allowed. Asynchronous work started
   * under an older generation must not act on its result.
   */
  generation: number;
  /** The allowed purposes right now: empty unless a current decision grants them. */
  granted: readonly OptionalCookieConsentPurpose[];
  /**
   * A choice sent to the server and not confirmed yet, or one that narrows
   * what is allowed and failed. Only purposes both the cookie and this
   * choice allow run meanwhile; `failed` offers the visitor a retry.
   */
  pendingChoice: null | PendingCookieConsentChoice;
  resolved: ResolvedCookieConsent;
  /** Whether the visitor should be asked (active purposes without an answer). */
  shouldAsk: boolean;
}

const NEUTRAL: ResolvedCookieConsent = {
  granted: [],
  pending: [],
  receipt: null,
  stale: false,
  state: "unknown",
};

const INITIAL: CookieConsentSnapshot = {
  config: null,
  configStatus: "idle",
  dialogOpen: false,
  generation: 0,
  granted: [],
  pendingChoice: null,
  resolved: NEUTRAL,
  shouldAsk: false,
};

type Listener = () => void;

const sameList = <T>(a: readonly T[], b: readonly T[]) =>
  a.length === b.length && a.every((value, index) => value === b[index]);

/**
 * The browser's cookie preferences as a small external store: the public
 * config, the decision read from this browser's own cookie, and what that
 * allows. Framework-free; React reads it with `useSyncExternalStore`. Tabs
 * share changes through a `BroadcastChannel`, and the cookie is read again
 * when a tab becomes visible.
 *
 * Its server snapshot is always neutral - no config, nothing allowed - so
 * shared HTML never depends on a visitor.
 */
export const createCookieConsentStore = ({
  now = () => Date.now(),
  readCookie = () => readDocumentCookie(COOKIE_CONSENT_COOKIE_NAME),
}: {
  now?: () => number;
  readCookie?: () => null | string;
} = {}) => {
  let snapshot = INITIAL;
  const listeners = new Set<Listener>();
  let channel: BroadcastChannel | null = null;

  const emit = () => {
    for (const listener of listeners) listener();
  };

  const readReceipt = (): CookieConsentReceipt | null => {
    try {
      return decodeCookieConsentReceipt(readCookie());
    } catch {
      // Cookies blocked: behave as if nothing was chosen.
      return null;
    }
  };

  /** Recomputes from the cookie; bumps the generation when what is allowed changed. */
  const recompute = (patch: Partial<CookieConsentSnapshot> = {}) => {
    const next = { ...snapshot, ...patch };
    const resolved = next.config
      ? resolveCookieConsent(
          readReceipt(),
          next.config,
          Math.floor(now() / 1000),
        )
      : NEUTRAL;
    const pending = next.pendingChoice;
    const granted =
      next.configStatus === "ready"
        ? resolved.granted.filter(
            purpose => !pending || pending.granted.includes(purpose),
          )
        : [];
    const shouldAsk =
      next.configStatus === "ready" &&
      !pending &&
      (next.config?.purposes.length ?? 0) > 0 &&
      resolved.pending.length > 0;
    const changed = !sameList(granted, snapshot.granted);

    snapshot = {
      ...next,
      generation: changed ? snapshot.generation + 1 : snapshot.generation,
      granted,
      resolved,
      shouldAsk,
    };
    emit();
  };

  const broadcast = () => {
    try {
      channel?.postMessage({ type: "changed" });
    } catch {
      // A closed channel; the other tabs re-read on focus.
    }
  };

  return {
    getSnapshot: (): CookieConsentSnapshot => snapshot,
    /** The neutral snapshot shared HTML is rendered with. */
    getServerSnapshot: (): CookieConsentSnapshot => INITIAL,

    subscribe: (listener: Listener) => {
      listeners.add(listener);

      return () => {
        listeners.delete(listener);
      };
    },

    /**
     * Starts listening to other tabs and to visibility changes. Idempotent;
     * returns a function that stops listening. Browser-only.
     */
    connect: (): (() => void) => {
      if (typeof window === "undefined" || channel) return () => undefined;
      const onMessage = () => {
        recompute();
      };
      const onVisible = () => {
        if (document.visibilityState === "visible") recompute();
      };
      if (typeof BroadcastChannel === "function") {
        channel = new BroadcastChannel(COOKIE_CONSENT_CHANNEL);
        channel.addEventListener("message", onMessage);
      }
      document.addEventListener("visibilitychange", onVisible);

      return () => {
        channel?.removeEventListener("message", onMessage);
        channel?.close();
        channel = null;
        document.removeEventListener("visibilitychange", onVisible);
      };
    },

    /** Applies a freshly read config. */
    setConfig: (config: PublicCookieConsentConfig) => {
      recompute({ config, configStatus: "ready" });
    },

    /**
     * The config could not be read: nothing optional may run, and no banner
     * is shown. A failed read never enables anything.
     */
    setConfigError: () => {
      recompute({ configStatus: "error" });
    },

    /** Re-reads this browser's cookie, e.g. after the server set a new one. */
    refresh: () => {
      recompute();
    },

    /**
     * Applies a choice before the server answers: purposes it does not allow
     * stop at once (the generation moves, so pending work is ignored), and
     * none it adds starts until the server confirms.
     */
    beginChoice: (choice: Omit<PendingCookieConsentChoice, "failed">) => {
      recompute({ pendingChoice: { ...choice, failed: false } });
    },

    /** The server confirmed: re-read the new cookie and tell other tabs. */
    confirmChoice: () => {
      recompute({ pendingChoice: null });
      broadcast();
    },

    /**
     * The server did not save a choice. One that only added purposes is
     * dropped. One that took purposes away stays in force here and offers a
     * retry, and the old decision cookie is expired in this browser, so
     * neither this page nor the server relies on the stale grant.
     */
    failChoice: () => {
      const pending = snapshot.pendingChoice;
      if (!pending) return;
      const narrows = snapshot.resolved.granted.some(
        purpose => !pending.granted.includes(purpose),
      );
      if (!narrows) {
        recompute({ pendingChoice: null });

        return;
      }
      expireDocumentCookie(COOKIE_CONSENT_COOKIE_NAME);
      recompute({ pendingChoice: { ...pending, failed: true } });
      broadcast();
    },

    setDialogOpen: (dialogOpen: boolean) => {
      if (snapshot.dialogOpen === dialogOpen) return;
      snapshot = { ...snapshot, dialogOpen };
      emit();
    },
  };
};

export type CookieConsentStore = ReturnType<typeof createCookieConsentStore>;

/** The page's one store. */
export const cookieConsentStore = createCookieConsentStore();

/**
 * Whether `purpose` is allowed in this browser right now. `false` on the
 * server, before the config is read, after a failed read and while a refusal
 * is pending. Synchronous, for code that writes optional storage.
 *
 * @example
 * ```ts
 * if (hasCookieConsent("preferences")) localStorage.setItem("recent", value);
 * ```
 */
export const hasCookieConsent = (
  purpose: OptionalCookieConsentPurpose,
): boolean => cookieConsentStore.getSnapshot().granted.includes(purpose);

/** Opens the cookie preferences dialog from anywhere: a footer link, a settings card. */
export const openCookieSettings = (): void => {
  cookieConsentStore.setDialogOpen(true);
};

/**
 * Whether the integration `id` may run in this browser right now: enabled in
 * AdminCP → System → Cookies & privacy, its configuration present, and every
 * purpose it declares allowed. Use it to gate optional storage a feature
 * writes itself. Synchronous; `false` on the server.
 */
export const canUseCookieConsentIntegration = (id: string): boolean => {
  const { config, granted } = cookieConsentStore.getSnapshot();
  const entry = config?.integrations.find(integration => integration.id === id);

  return !!entry && entry.purposes.every(purpose => granted.includes(purpose));
};
