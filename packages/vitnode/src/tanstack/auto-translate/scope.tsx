import type {
  AutoTranslateResponse,
  AutoTranslateSettings,
} from "@vitnode/api/content/auto-translate";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { translationReadyChannel } from "@vitnode/api/content/auto-translate";
import React from "react";

import { useOptionalVitNodeWebSocketContext } from "@/ws/provider";

import type { AutoTranslateItemRequest } from "./query";

import { useSessionQuery } from "../auth/session-query";
import { useLocale } from "../i18n/locale";
import {
  AUTO_TRANSLATE_DISABLED,
  autoTranslateSettingsQueryOptions,
  chunkAutoTranslateItems,
  lookupAutoTranslations,
  requestAutoTranslations,
} from "./query";
import { autoTranslateItemKey, AutoTranslateStore } from "./store";
import { watchTranslations } from "./watch";

/** How long a record must stay on screen before it is translated. */
export const AUTO_TRANSLATE_VISIBLE_MS = 300;
const BATCH_WINDOW_MS = 80;

/** What a loader read for the page, so saved translations show on the first render. */
export interface AutoTranslateSnapshot {
  items: AutoTranslateItemRequest[];
  locale: string;
  response: AutoTranslateResponse | null;
  settings: AutoTranslateSettings;
}

interface AutoTranslateContextValue {
  /** Whether automatic mode is on for this reader right now. */
  auto: boolean;
  locale: string;
  /** Starts watching an element; translation is requested once it stays visible. */
  observe: (element: Element, item: string) => () => void;
  /**
   * Loads the saved translations of records about to render, and queues the
   * missing ones, in one request per 30 records - so a reader with automatic
   * translation on sees them translated on the first render. Call it before
   * the records render, e.g. in the query that loads them. Does nothing when
   * automatic translation is off, and never throws.
   */
  prime: (items: AutoTranslateItemRequest[]) => Promise<void>;
  /** Keeps the latest fingerprints of a rendered record, for requests and polling. */
  register: (target: AutoTranslateItemRequest) => () => void;
  settings: AutoTranslateSettings;
  store: AutoTranslateStore;
  translate: (
    target: AutoTranslateItemRequest,
  ) => Promise<AutoTranslateResponse | null>;
}

const AutoTranslateContext =
  React.createContext<AutoTranslateContextValue | null>(null);

export const useAutoTranslateContext = () =>
  React.useContext(AutoTranslateContext);

interface Observed {
  item: string;
  timer: null | ReturnType<typeof setTimeout>;
  visible: boolean;
}

/**
 * Translates the records rendered inside it as the reader scrolls. Saved
 * translations from `initial` show on the first render; records that become
 * visible for 300 ms are batched into one request, and pending ones are
 * refreshed on a completion hint or by polling for up to a minute. With
 * automatic mode off, only manual requests are followed. Leaving the page
 * stops polling. Late answers never apply to a different language or version.
 *
 * @example
 * ```tsx
 * import { AutoTranslateScope } from "@vitnode/core/tanstack/auto-translate";
 *
 * <AutoTranslateScope initial={loaderData.translations}>
 *   <TopicList topics={topics} />
 * </AutoTranslateScope>;
 * ```
 */
export const AutoTranslateScope = ({
  children,
  initial,
}: {
  children: React.ReactNode;
  /**
   * From `loadAutoTranslateSnapshot()` in the route's loader. A new snapshot,
   * such as the next record when the route stays mounted, is merged in before
   * paint, so the scope needs no `key`.
   */
  initial?: AutoTranslateSnapshot | null;
}) => {
  const locale = useLocale();
  const queryClient = useQueryClient();
  const { data: session, isPending } = useSessionQuery();
  const viewerId = session?.user?.id ?? null;
  const settingsOptions = autoTranslateSettingsQueryOptions(viewerId);
  // A shared page has no session snapshot. Wait for the browser to identify
  // the viewer before putting preferences under a user or guest key.
  const { data } = useQuery({ ...settingsOptions, enabled: !isPending });
  const settings =
    data ??
    (initial && initial.locale === locale ? initial.settings : null) ??
    AUTO_TRANSLATE_DISABLED;
  const auto = settings.enabled && settings.auto;

  const [store] = React.useState(() => {
    const created = new AutoTranslateStore();
    if (initial?.response) created.ingest(initial.response, initial.items);

    return created;
  });
  const ingestedSnapshot = React.useRef(initial);
  React.useLayoutEffect(() => {
    if (ingestedSnapshot.current === initial) return;
    ingestedSnapshot.current = initial;
    if (initial?.response) store.ingest(initial.response, initial.items);
  }, [initial, store]);

  const live = React.useRef({ auto, locale, viewerId });
  React.useEffect(() => {
    live.current = { auto, locale, viewerId };
  }, [auto, locale, viewerId]);
  const targets = React.useRef(new Map<string, AutoTranslateItemRequest>());
  const batch = React.useRef(new Map<string, AutoTranslateItemRequest>());
  const flushTimer = React.useRef<null | ReturnType<typeof setTimeout>>(null);
  const watcher = React.useRef<ReturnType<typeof watchTranslations> | null>(
    null,
  );
  const subscribe = useOptionalVitNodeWebSocketContext()?.subscribe;

  const send = React.useCallback(
    async (items: AutoTranslateItemRequest[]) => {
      const requestedLocale = live.current.locale;
      const response = await requestAutoTranslations({
        items,
        locale: requestedLocale,
        mode: "automatic",
      }).catch(() => null);
      if (!response) {
        for (const item of items) store.release(requestedLocale, item);

        return;
      }
      store.ingest(response, items);
    },
    [store],
  );

  const flush = React.useCallback(async () => {
    flushTimer.current = null;
    const items = [...batch.current.values()];
    batch.current.clear();
    await Promise.all(
      chunkAutoTranslateItems(items).map(async chunk => await send(chunk)),
    );
  }, [send]);

  const prime = React.useCallback(
    async (items: AutoTranslateItemRequest[]) => {
      if (items.length === 0) return;
      const { locale: primeLocale, viewerId: primeViewer } = live.current;
      const current = await queryClient
        .query(autoTranslateSettingsQueryOptions(primeViewer))
        .catch(() => null);
      if (!current?.enabled || !current.auto) return;

      const claimed = current.canGenerate
        ? items.flatMap(item => store.claimMissing(primeLocale, item) ?? [])
        : items.filter(item => {
            const key = autoTranslateItemKey(item.contentTypeId, item.id);

            return item.fields.some(
              field =>
                store.get(primeLocale, key, field.name, field.fingerprint) ===
                undefined,
            );
          });
      await Promise.all(
        chunkAutoTranslateItems(claimed).map(async chunk => {
          const response = await (
            current.canGenerate
              ? requestAutoTranslations({
                  items: chunk,
                  locale: primeLocale,
                  mode: "automatic",
                })
              : lookupAutoTranslations({ items: chunk, locale: primeLocale })
          ).catch(() => null);
          if (response) {
            store.ingest(response, chunk);

            return;
          }
          if (current.canGenerate) {
            for (const item of chunk) store.release(primeLocale, item);
          }
        }),
      );
    },
    [queryClient, store],
  );

  const enqueue = React.useCallback(
    (item: string) => {
      if (!live.current.auto) return;
      const target = targets.current.get(item);
      if (!target) return;
      const missing = store.claimMissing(live.current.locale, target);
      if (!missing) return;
      batch.current.set(item, missing);
      flushTimer.current ??= setTimeout(() => void flush(), BATCH_WINDOW_MS);
    },
    [flush, store],
  );

  const observed = React.useRef(new Map<Element, Observed>());
  const observer = React.useRef<IntersectionObserver | null>(null);
  const startTimer = React.useCallback(
    (state: Observed) => {
      // Cleared when the element stops being observed and by the unmount effect below.
      // react-doctor-disable-next-line react-doctor/effect-needs-cleanup
      state.timer ??= setTimeout(() => {
        state.timer = null;
        if (state.visible) enqueue(state.item);
      }, AUTO_TRANSLATE_VISIBLE_MS);
    },
    [enqueue],
  );

  const getObserver = React.useCallback(() => {
    if (observer.current || typeof IntersectionObserver === "undefined") {
      return observer.current;
    }
    observer.current = new IntersectionObserver(entries => {
      for (const entry of entries) {
        const state = observed.current.get(entry.target);
        if (!state) continue;
        state.visible = entry.isIntersecting;
        if (entry.isIntersecting) {
          if (live.current.auto) startTimer(state);
        } else if (state.timer) {
          clearTimeout(state.timer);
          state.timer = null;
        }
      }
    });

    return observer.current;
  }, [startTimer]);

  React.useEffect(
    () => () => {
      observer.current?.disconnect();
      observer.current = null;
      for (const state of observed.current.values()) {
        if (state.timer) clearTimeout(state.timer);
      }
      observed.current.clear();
      if (flushTimer.current) clearTimeout(flushTimer.current);
      flushTimer.current = null;
    },
    [],
  );

  React.useEffect(() => {
    const unsent = batch.current;
    for (const state of observed.current.values()) {
      if (state.timer) clearTimeout(state.timer);
      state.timer = null;
      // Restarts the visibility timers when the mode or locale changes.
      if (auto && state.visible) startTimer(state);
    }

    return () => {
      // Claimed but never sent: left claimed, they are never requested again.
      for (const item of unsent.values()) store.release(locale, item);
      unsent.clear();
    };
  }, [auto, locale, startTimer, store]);

  React.useEffect(() => {
    if (!settings.enabled) return;
    const current = watchTranslations(store, targets.current, locale, auto);
    watcher.current = current;
    const unsubscribe = subscribe?.(translationReadyChannel.id, data => {
      if (
        data &&
        typeof data === "object" &&
        "locale" in data &&
        data.locale === locale
      ) {
        current.schedule(true);
      }
    });
    return () => {
      unsubscribe?.();
      current.stop();
      watcher.current = null;
    };
  }, [auto, locale, settings.enabled, store, subscribe, viewerId]);

  const value = React.useMemo<AutoTranslateContextValue>(
    () => ({
      auto,
      locale,
      observe: (element, item) => {
        const io = getObserver();
        if (!io) return () => undefined;
        observed.current.set(element, { item, timer: null, visible: false });
        io.observe(element);

        return () => {
          const state = observed.current.get(element);
          if (state?.timer) clearTimeout(state.timer);
          observed.current.delete(element);
          io.unobserve(element);
        };
      },
      prime,
      register: target => {
        const key = autoTranslateItemKey(target.contentTypeId, target.id);
        targets.current.set(key, target);
        watcher.current?.changed();
        if (live.current.auto) {
          for (const state of observed.current.values()) {
            if (state.item === key && state.visible) startTimer(state);
          }
        }

        return () => {
          if (targets.current.get(key) === target) {
            targets.current.delete(key);
            watcher.current?.changed();
          }
        };
      },
      settings,
      store,
      translate: async target => {
        const key = autoTranslateItemKey(target.contentTypeId, target.id);
        store.setManual(locale, key);
        const ready = target.fields.every(
          field =>
            store.get(locale, key, field.name, field.fingerprint)?.state ===
            "ready",
        );
        if (ready) return null;

        const response = await requestAutoTranslations({
          items: [target],
          locale,
          mode: "manual",
          signal: AbortSignal.timeout(10_000),
        }).catch(() => null);
        if (response) store.ingest(response, [target]);
        else store.failPending(locale, target);

        return response;
      },
    }),
    [auto, getObserver, locale, prime, settings, startTimer, store],
  );

  return (
    <AutoTranslateContext.Provider value={value}>
      {children}
    </AutoTranslateContext.Provider>
  );
};
