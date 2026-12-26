import type { InfiniteData, QueryClient } from "@tanstack/react-query";

import { useQueryClient } from "@tanstack/react-query";
import { useContentLiveRefresh } from "@vitnode/core/tanstack/content";
import { useOptionalVitNodeWebSocketContext } from "@vitnode/core/ws/provider";
import React from "react";

import { commentRef } from "@/content/refs";
import { forumFeedLiveChannel } from "@/live";

import type { FeedTopic } from "./forum-data";
import type { FeedPage, FeedRequest } from "./forum-queries";

import { indexBy } from "./forum-data";
import { fetchFeedLive, fetchFeedPage, forumQueryKeys } from "./forum-queries";

/** A card counts as seen after this long on screen; scrolling past joins nothing. */
const SEEN_AFTER_MS = 1_000;
/** Live signals for several cards are gathered this long into one request. */
const BATCH_MS = 400;
/** A card that rejoins after this long re-reads, to catch what it missed. */
const STALE_AFTER_MS = 30_000;
/** The most topics one live request reads (the route's limit). */
const MAX_IDS = 100;

const subscribeVisibility = (onChange: () => void) => {
  document.addEventListener("visibilitychange", onChange);

  return () => {
    document.removeEventListener("visibilitychange", onChange);
  };
};

/** Whether the tab is in front. `false` on the server. */
const usePageVisible = (): boolean =>
  React.useSyncExternalStore(
    subscribeVisibility,
    () => document.visibilityState === "visible",
    () => false,
  );

/** Whether `ref` has been on screen for {@link SEEN_AFTER_MS}, until it leaves. */
const useSeen = (ref: React.RefObject<HTMLElement | null>): boolean => {
  const [seen, setSeen] = React.useState(false);

  React.useEffect(() => {
    const element = ref.current;
    if (!element) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const observer = new IntersectionObserver(([entry]) => {
      clearTimeout(timer);
      if (entry?.isIntersecting) {
        timer = setTimeout(() => {
          setSeen(true);
        }, SEEN_AFTER_MS);
      } else {
        setSeen(false);
      }
    });
    observer.observe(element);

    return () => {
      clearTimeout(timer);
      observer.disconnect();
    };
  }, [ref]);

  return seen;
};

type LiveItem = Awaited<ReturnType<typeof fetchFeedLive>>[number];

/** Keep untouched pages and topic lists by reference, including revealed cards. */
export const mapChanged = <T>(items: T[], patch: (item: T) => T): T[] => {
  let next = items;
  for (let index = 0; index < items.length; index++) {
    const item = items[index];
    const updated = patch(item);
    if (updated === item) continue;
    if (next === items) next = items.slice();
    next[index] = updated;
  }
  return next;
};

const patchTopic = (topic: FeedTopic, items: Map<number, LiveItem>) => {
  const item = items.get(topic.id);

  return item ? { ...topic, ...item } : topic;
};

/**
 * Gathers the topics whose cards got a live signal, reads their live parts in
 * one request, and writes them into every cached feed (and to `listeners`, for
 * topics a feed shows outside its cache).
 */
const createLivePatcher = (queryClient: QueryClient) => {
  const queue = new Set<number>();
  const refreshedAt = new Map<number, number>();
  const listeners = new Set<(items: Map<number, LiveItem>) => void>();
  let timer: ReturnType<typeof setTimeout> | undefined;

  const flush = async () => {
    timer = undefined;
    const ids = [...queue].slice(0, MAX_IDS);
    for (const id of ids) queue.delete(id);
    if (queue.size > 0) timer = setTimeout(() => void flush(), BATCH_MS);

    let items: Map<number, LiveItem>;
    try {
      items = indexBy(await fetchFeedLive(ids), item => item.id);
    } catch {
      // Live data is a bonus: the next signal or visit tries again.
      return;
    }
    const now = Date.now();
    for (const id of ids) refreshedAt.set(id, now);

    queryClient.setQueriesData<InfiniteData<FeedPage>>(
      { queryKey: forumQueryKeys.topicFeeds() },
      old => {
        if (!old) return;
        const pages = mapChanged(old.pages, page => {
          const topics = mapChanged(page.topics, topic =>
            patchTopic(topic, items),
          );
          return topics === page.topics ? page : { ...page, topics };
        });
        // Skip the cache write entirely for feeds the update didn't touch.
        return pages === old.pages ? undefined : { ...old, pages };
      },
    );
    for (const listener of listeners) listener(items);
  };

  return {
    listen: (listener: (items: Map<number, LiveItem>) => void) => {
      listeners.add(listener);

      return () => {
        listeners.delete(listener);
      };
    },
    refreshedAt: (id: number) => refreshedAt.get(id) ?? 0,
    request: (id: number) => {
      queue.add(id);
      // A window, not a debounce: steady traffic cannot hold a batch back.
      timer ??= setTimeout(() => void flush(), BATCH_MS);
    },
  };
};

const patchers = new WeakMap<
  QueryClient,
  ReturnType<typeof createLivePatcher>
>();

const useLivePatcher = () => {
  const queryClient = useQueryClient();
  let patcher = patchers.get(queryClient);
  if (!patcher) {
    patcher = createLivePatcher(queryClient);
    patchers.set(queryClient, patcher);
  }

  return patcher;
};

/**
 * Keeps one feed card's comment count and reply preview live - only while
 * the card is on screen (for a second) and the tab is in front. It follows
 * the topic's comment thread over the shared WebSocket, with the same access
 * check as reading it, and re-reads the card over HTTP on each signal.
 * Reactions and points are live on their own (`ReactionBar`).
 */
export const useTopicLive = (
  topicId: number,
  ref: React.RefObject<HTMLElement | null>,
  /** When the card's data was loaded, to tell whether a rejoin must re-read. */
  loadedAt: number,
) => {
  const patcher = useLivePatcher();
  const seen = useSeen(ref);
  const visible = usePageVisible();

  useContentLiveRefresh(
    seen && visible
      ? {
          contentTypeId: commentRef.id,
          kind: "thread",
          rootId: topicId,
        }
      : null,
    {
      onSignal: () => {
        patcher.request(topicId);
      },
      onSubscribed: () => {
        const freshAt = Math.max(loadedAt, patcher.refreshedAt(topicId));
        if (Date.now() - freshAt > STALE_AFTER_MS) patcher.request(topicId);
      },
    },
  );
};

/** Live updates of topics a feed holds outside its query cache. */
export const useLivePatches = (
  apply: (patch: (topic: FeedTopic) => FeedTopic) => void,
) => {
  const patcher = useLivePatcher();

  React.useEffect(
    () =>
      patcher.listen(items => {
        apply(topic => patchTopic(topic, items));
      }),
    [apply, patcher],
  );
};

/**
 * New topics for an open feed: when the forum says a topic was published, the
 * feed reads the newest topics of its scope (all forums, or one) with the
 * reader's access and keeps those it has not shown. Checks wait while the tab
 * is in the background, and run once after a reconnect. `reveal` moves them
 * into the feed. Without a WebSocket nothing happens.
 */
export const useNewTopics = (
  request: FeedRequest,
  shownIds: ReadonlySet<number>,
  latestIds: readonly number[] | undefined,
) => {
  const socket = useOptionalVitNodeWebSocketContext();
  const visible = usePageVisible();
  const { forumId, prefix, solution } = request;
  // The newest topics of the same subset: a Solved feed never offers a topic
  // nobody has answered yet.
  const scope = React.useMemo<FeedRequest>(
    () => ({
      ...(forumId === undefined ? {} : { forumId }),
      ...(prefix ? { prefix } : {}),
      ...(solution ? { solution } : {}),
      sort: "new",
    }),
    [forumId, prefix, solution],
  );
  const scopeKey = JSON.stringify(scope);
  // Tagged with the scope they were found for, so another sort or forum
  // starts with none.
  const [found, setFound] = React.useState<{
    key: string;
    topics: FeedTopic[];
  }>({ key: scopeKey, topics: [] });
  const pending = found.key === scopeKey ? found.topics : [];
  // Ids that were already out when the feed opened, or already shown.
  const known = React.useRef<null | Set<number>>(null);
  const dirty = React.useRef(false);
  const shownRef = React.useRef(shownIds);
  React.useEffect(() => {
    shownRef.current = shownIds;
  }, [shownIds]);

  const check = React.useCallback(
    async (verify = false) => {
      const baseline = known.current;
      let page: FeedPage;
      try {
        if (verify && baseline) {
          // Publications between SSR and the first subscription are not replayed.
          // Fetch cards only when the server sees ids we have yet to show.
          const { latestIds: current } = await fetchFeedPage(scope, 1, true);
          if (
            baseline !== known.current ||
            current?.every(id => baseline.has(id) || shownRef.current.has(id))
          )
            return;
        }
        page = await fetchFeedPage(scope, 1);
      } catch {
        return;
      }
      if (baseline !== known.current) return;
      if (!baseline) {
        known.current = new Set(page.topics.map(topic => topic.id));

        return;
      }
      setFound({
        key: scopeKey,
        topics: page.topics.filter(
          topic => !baseline.has(topic.id) && !shownRef.current.has(topic.id),
        ),
      });
    },
    [scope, scopeKey],
  );

  // Capture the baseline once for each forum, including on a cached remount.
  const baselineOf = React.useEffectEvent(() => latestIds);
  React.useEffect(() => {
    const baseline = baselineOf();
    known.current = baseline ? new Set(baseline) : null;
  }, [scopeKey]);

  const connectionId = socket?.connectionId ?? null;

  const subscribe = socket?.subscribe;
  React.useEffect(() => {
    if (!subscribe) return;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const unsubscribe = subscribe(forumFeedLiveChannel.id, () => {
      if (document.visibilityState !== "visible") {
        dirty.current = true;

        return;
      }
      // A burst of publishes becomes one check.
      clearTimeout(timer);
      timer = setTimeout(() => void check(), 1_000);
    });

    return () => {
      clearTimeout(timer);
      unsubscribe();
    };
  }, [check, subscribe]);

  // Subscribe first so a publication during reconciliation is also observed.
  React.useEffect(() => {
    if (connectionId && subscribe) void check(true);
  }, [check, connectionId, subscribe]);

  React.useEffect(() => {
    if (!visible || !dirty.current) return;
    dirty.current = false;
    void check();
  }, [check, visible]);

  /** Marks the pending topics shown: they stop counting as new. */
  const acknowledge = React.useCallback((topics: FeedTopic[]) => {
    for (const topic of topics) known.current?.add(topic.id);
    setFound(previous => ({ ...previous, topics: [] }));
  }, []);

  return { acknowledge, pending };
};
