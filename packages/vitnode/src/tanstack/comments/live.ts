import type {
  InfiniteData,
  QueryCacheNotifyEvent,
  QueryClient,
  QueryKey,
} from "@tanstack/react-query";
import type { ContentId } from "@vitnode/api/content/ids";
import type { ContentRefreshSignal } from "@vitnode/api/content/live/refresh";

import { hashKey } from "@tanstack/react-query";
import {
  CONTENT_REFRESH_DEBOUNCE_MS,
  CONTENT_REFRESH_MAX_WAIT_MS,
  CONTENT_THREAD_BRANCHES_MAX,
} from "@vitnode/api/content/live/refresh";

import { createCoalescer } from "@/lib/coalesce";

import type {
  ContentCommentNode,
  ContentCommentsBranches,
  ContentCommentsThreadPage,
} from "./thread";

/** A thread read that did not answer `2xx`, with the status it answered. */
export class ContentCommentsRequestError extends Error {
  constructor(status: number, message: string) {
    super(message);
    this.name = "ContentCommentsRequestError";
    this.status = status;
  }

  readonly status: number;
}

/** `401`, `403` and `404`: the reader may no longer see this thread at all. */
export const isContentCommentsAccessError = (error: unknown): boolean =>
  error instanceof ContentCommentsRequestError &&
  (error.status === 401 || error.status === 403 || error.status === 404);

export type ContentCommentsData<TRecord, TId extends ContentId> = InfiniteData<
  ContentCommentsThreadPage<TRecord, TId>,
  null | string
>;

/** Concurrent `GET /thread/branches` requests one thread sends at most. */
export const CONTENT_COMMENTS_MAX_BRANCH_REQUESTS = 2;

/** Spreads the reads of every viewer of a busy thread after a server restart. */
const RECONNECT_JITTER_MS = 1_500;
const OWN_POST_HOLD_MS = 15_000;

const keyOf = (id: ContentId): string => String(id);

/**
 * Puts nodes the reader is typing in back into a branch that lost them, as
 * `removed` with their old record, so the open editor keeps its text and can
 * say why it can no longer be sent. Pure.
 */
const keepDrafts = <TRecord, TId extends ContentId>(
  before: ContentCommentNode<TRecord, TId>[],
  after: ContentCommentNode<TRecord, TId>[],
  drafts: ReadonlySet<string>,
): ContentCommentNode<TRecord, TId>[] => {
  const next = [...after];

  for (const node of before) {
    const key = keyOf(node.id);
    if (!drafts.has(key) || node.record === null) continue;

    const index = next.findIndex(item => keyOf(item.id) === key);
    const current = index === -1 ? undefined : next[index];
    if (current && current.record !== null) continue;
    const kept = { ...node, removed: true };
    if (current) {
      next[index] = kept;
      continue;
    }
    const parentKey = node.parentId === null ? null : keyOf(node.parentId);
    const parentIndex =
      parentKey === null
        ? -1
        : next.findIndex(item => keyOf(item.id) === parentKey);
    next.splice(parentIndex === -1 ? next.length : parentIndex + 1, 0, kept);
  }

  return next;
};

/**
 * Replaces each answered top-level branch where it sits in the loaded pages
 * and drops the `gone` ones, keeping every other page, item and page param
 * as it was - so cursors stay valid and nothing moves across a page
 * boundary. Branches that are not loaded are left alone; the counts of every
 * page take the answer's. Pure.
 */
export const mergeContentCommentBranches = <TRecord, TId extends ContentId>(
  data: ContentCommentsData<TRecord, TId>,
  result: ContentCommentsBranches<TRecord, TId>,
  {
    drafts = new Set<string>(),
    skip = () => false,
  }: {
    /** Ids with an open editor, see `keepDrafts`. */
    drafts?: ReadonlySet<string>;
    /** Branches a newer answer already replaced. */
    skip?: (branchKey: string) => boolean;
  } = {},
): ContentCommentsData<TRecord, TId> => {
  const answers = new Map<string, (typeof result.branches)[number]>();
  for (const branch of result.branches) {
    const key = keyOf(branch.id);
    if (!skip(key)) answers.set(key, branch);
  }

  const pages = data.pages.map(page => {
    const items: ContentCommentNode<TRecord, TId>[] = [];
    let start = 0;
    for (let index = 0; index < page.items.length; index++) {
      const item = page.items[index];
      if (item.depth !== 1) continue;
      const answer = answers.get(keyOf(item.id));
      if (!answer) continue;

      items.push(...page.items.slice(start, index));
      start = index + 1;
      while (start < page.items.length && page.items[start].depth > 1) start++;
      const next = answer.status === "ok" ? answer.items : [];
      items.push(
        ...(drafts.size
          ? keepDrafts(page.items.slice(index, start), next, drafts)
          : next),
      );
      index = start - 1;
    }
    const changed = start > 0;
    if (changed) items.push(...page.items.slice(start));

    return {
      ...page,
      items: changed ? items : page.items,
      pageInfo: { ...page.pageInfo, totalCount: result.pageInfo.totalCount },
      replyCount: result.replyCount,
      truncated: page.truncated || (changed && result.truncated),
    };
  });

  return { ...data, pages };
};

/** Every top-level id on the loaded pages. */
const indexBranches = <TRecord, TId extends ContentId>(
  data: ContentCommentsData<TRecord, TId> | undefined,
): ReadonlySet<string> => {
  const keys = new Set<string>();
  for (const page of data?.pages ?? []) {
    for (const item of page.items) {
      if (item.depth === 1) keys.add(keyOf(item.id));
    }
  }
  return keys;
};

/**
 * Appends the comments that came after the last loaded one as a new page,
 * leaving out branches already on screen. An empty thread's only page is
 * replaced instead. Pure.
 */
export const appendContentCommentsTail = <TRecord, TId extends ContentId>(
  data: ContentCommentsData<TRecord, TId>,
  tail: ContentCommentsThreadPage<TRecord, TId>,
  after: null | string,
): ContentCommentsData<TRecord, TId> => {
  if (after === null) {
    return { pageParams: [null], pages: [tail] };
  }

  const counted = data.pages.map(page => ({
    ...page,
    pageInfo: { ...page.pageInfo, totalCount: tail.pageInfo.totalCount },
    replyCount: tail.replyCount,
  }));
  const loaded = indexBranches(data);
  const items: ContentCommentNode<TRecord, TId>[] = [];
  let skipping = false;
  for (const item of tail.items) {
    if (item.depth === 1) skipping = loaded.has(keyOf(item.id));
    if (!skipping) items.push(item);
  }
  if (items.length === 0 && !tail.pageInfo.hasNextPage) {
    return { ...data, pages: counted };
  }

  return {
    pageParams: [...data.pageParams, after],
    pages: [...counted, { ...tail, items }],
  };
};

/** The last cursor of the loaded pages, `null` before any comment. */
const tailCursor = <TRecord, TId extends ContentId>(
  data: ContentCommentsData<TRecord, TId>,
): null | string =>
  data.pages.findLast(page => page.pageInfo.endCursor !== null)?.pageInfo
    .endCursor ?? null;

export interface ContentCommentsLiveSnapshot {
  arrived: readonly string[];
  /** A background refresh failed; what is on screen may be out of date. */
  refreshError: boolean;
}

/** How a live thread reads, installed with `setSource` once mounted. */
export interface ContentCommentsLiveSource<TRecord, TId extends ContentId> {
  /** Called right before the loaded thread changes, to hold the scroll position. */
  beforeChange?: () => void;
  /** `GET /thread/branches` - throws `ContentCommentsRequestError` on a refusal. */
  readBranches: (ids: TId[]) => Promise<ContentCommentsBranches<TRecord, TId>>;
  /** `GET /thread` after a cursor - throws `ContentCommentsRequestError` on a refusal. */
  readPage: (
    after: null | string,
  ) => Promise<ContentCommentsThreadPage<TRecord, TId>>;
}

export interface ContentCommentsLiveOptions {
  debounceMs?: number;
  maxRequests?: number;
  maxWaitMs?: number;
  /** The permissions cache prefix, refreshed for every branch that changed. */
  permissionsKey: QueryKey;
  queryClient: QueryClient;
  /** The thread's infinite query key. */
  threadKey: QueryKey;
}

const DETACHED = async (): Promise<never> =>
  await Promise.reject(
    new ContentCommentsRequestError(0, "The live thread has no source yet."),
  );

/**
 * Keeps a loaded comment thread current from live signals, at a predictable
 * cost:
 *
 * - A change in a loaded branch re-reads only that branch, through
 *   `/thread/branches`, and merges it in place. Changes to the same branches
 *   within `debounceMs` (at most `maxWaitMs`) share one request; at most
 *   `maxRequests` run at once, never two for the same branch.
 * - A change in a branch that is not loaded is not fetched before the end of
 *   the thread - "Load more" will read it anyway. At the end, it reads only
 *   what follows the last loaded comment and appends it right away, listing
 *   the new top-level comments in `arrived`.
 * - Nothing is merged while the thread query fetches - an infinite fetch
 *   writes back the pages it started from - and an answer that started
 *   before a full refetch is dropped and asked again.
 * - `reconcile()` re-reads the loaded pages, for a (re)join, a root change
 *   and a revoked subscription. A `401`, `403` or `404` from any read resets
 *   the thread, so nothing the reader lost access to stays on screen.
 *
 * Framework-free; `useContentComments` drives it. Browser-only in practice.
 */
export const createContentCommentsLive = <TRecord, TId extends ContentId>({
  debounceMs = CONTENT_REFRESH_DEBOUNCE_MS,
  maxRequests = CONTENT_COMMENTS_MAX_BRANCH_REQUESTS,
  maxWaitMs = CONTENT_REFRESH_MAX_WAIT_MS,
  permissionsKey,
  queryClient,
  threadKey,
}: ContentCommentsLiveOptions) => {
  type Data = ContentCommentsData<TRecord, TId>;

  let source: ContentCommentsLiveSource<TRecord, TId> = {
    readBranches: DETACHED,
    readPage: DETACHED,
  };
  const beforeChange = (): void => {
    source.beforeChange?.();
  };

  const threadHash = hashKey(threadKey);
  const ids = new Map<string, TId>();
  const dirty = new Set<string>();
  const inFlight = new Map<string, Promise<void>>();
  const applied = new Map<string, number>();
  const removals = new Map<string, Set<string>>();
  const failed = new Set<string>();
  const newBranches = new Set<string>();
  const drafts = new Map<string, number>();
  const idleWaiters: (() => void)[] = [];
  const listeners = new Set<() => void>();
  let snapshot: ContentCommentsLiveSnapshot = {
    arrived: [],
    refreshError: false,
  };
  let epoch = 0;
  let sequence = 0;
  let active = 0;
  let disposed = false;
  let reconcileTimer: ReturnType<typeof setTimeout> | undefined;
  let ownPosts = 0;

  const setSnapshot = (next: Partial<ContentCommentsLiveSnapshot>): void => {
    const merged = { ...snapshot, ...next };
    if (
      merged.arrived === snapshot.arrived &&
      merged.refreshError === snapshot.refreshError
    ) {
      return;
    }
    snapshot = merged;
    listeners.forEach(listener => listener());
  };

  const query = () => queryClient.getQueryCache().get(threadHash);
  const data = (): Data | undefined =>
    queryClient.getQueryData<Data>(threadKey);
  const isFetching = (): boolean => query()?.state.fetchStatus === "fetching";

  // Signals in a burst share the same immutable query snapshot. A refetch,
  // page append or branch replacement automatically gets a fresh index.
  const indexes = new WeakMap<Data, ReadonlySet<string>>();
  const loadedBranches = (current = data()): ReadonlySet<string> => {
    const cached = current && indexes.get(current);
    if (cached) return cached;
    const keys = indexBranches(current);
    if (current) indexes.set(current, keys);
    return keys;
  };

  /** Resolves once the thread query is not fetching. */
  const idle = async (): Promise<void> => {
    if (!isFetching()) return;
    await new Promise<void>(resolve => {
      idleWaiters.push(resolve);
    });
  };

  const draftKeys = (): Set<string> => new Set(drafts.keys());

  /** Index one snapshot per operation, including bulk writes across pages. */
  const loadedNodes = () => {
    const nodes = new Map<string, ContentCommentNode<TRecord, TId>>();
    for (const page of data()?.pages ?? [])
      for (const node of page.items) nodes.set(keyOf(node.id), node);
    return nodes;
  };

  const branchOf = (nodes: ReturnType<typeof loadedNodes>, key: string) => {
    let node = nodes.get(key);
    for (let hop = 0; node && hop < 64; hop++) {
      if (node.depth === 1 || node.parentId === null) return node;
      node = nodes.get(keyOf(node.parentId));
    }
    return null;
  };

  const loseAccess = async (): Promise<void> => {
    dirty.clear();
    removals.clear();
    failed.clear();
    newBranches.clear();
    setSnapshot({ arrived: [], refreshError: false });
    beforeChange();
    await queryClient.resetQueries({ exact: true, queryKey: threadKey });
  };

  /** Takes removed comments off screen when their branch could not be read. */
  const applyRemovals = (keys: string[]): void => {
    const gone = new Set(keys.flatMap(key => [...(removals.get(key) ?? [])]));
    if (gone.size === 0) return;
    beforeChange();
    queryClient.setQueryData<Data>(threadKey, old =>
      old
        ? {
            ...old,
            pages: old.pages.map(page => ({
              ...page,
              items: page.items.flatMap(item => {
                const key = keyOf(item.id);
                if (!gone.has(key)) return [item];
                const hasReplies = page.items.some(
                  child =>
                    child.parentId !== null && keyOf(child.parentId) === key,
                );

                return hasReplies
                  ? [
                      {
                        ...item,
                        deleted: null,
                        hidden: false,
                        hiddenReason: null,
                        record: null,
                        removed: true,
                      },
                    ]
                  : [];
              }),
            })),
          }
        : old,
    );
  };

  const refreshPermissions = (keys: Set<string>): void => {
    if (keys.size === 0) return;
    void queryClient.invalidateQueries({
      predicate: candidate => {
        const batch = candidate.queryKey.at(-1);

        return (
          typeof batch === "object" &&
          batch !== null &&
          "ids" in batch &&
          Array.isArray(batch.ids) &&
          batch.ids.some(id => keys.has(keyOf(id as ContentId)))
        );
      },
      queryKey: permissionsKey,
    });
  };

  const apply = (
    keys: string[],
    result: ContentCommentsBranches<TRecord, TId>,
    request: number,
  ): void => {
    const before = data();
    if (!before) return;
    const touched = new Set<string>();
    const answered = new Set(result.branches.map(branch => keyOf(branch.id)));
    for (const page of before.pages) {
      let branch: null | string = null;
      for (const item of page.items) {
        if (item.depth === 1) branch = keyOf(item.id);
        if (branch !== null && answered.has(branch)) {
          touched.add(keyOf(item.id));
        }
      }
    }
    for (const branch of result.branches) {
      if (branch.status === "ok") {
        branch.items.forEach(item => touched.add(keyOf(item.id)));
      }
    }

    if (touched.size > 0) beforeChange();
    queryClient.setQueryData<Data>(threadKey, old =>
      old
        ? mergeContentCommentBranches(old, result, {
            drafts: draftKeys(),
            skip: key => (applied.get(key) ?? 0) > request,
          })
        : old,
    );
    for (const key of keys) {
      if ((applied.get(key) ?? 0) > request) continue;
      applied.set(key, request);
      removals.delete(key);
      failed.delete(key);
    }
    if (failed.size === 0) setSnapshot({ refreshError: false });
    refreshPermissions(touched);
  };

  /** One `/thread/branches` request; resolves once its answer is merged. */
  const request = async (keys: string[]): Promise<void> => {
    const current = ++sequence;
    const startedIn = epoch;
    active++;
    const task = (async () => {
      try {
        const result = await source.readBranches(
          keys.flatMap(key => {
            const id = ids.get(key);

            return id === undefined ? [] : [id];
          }),
        );
        await idle();
        if (disposed) return;
        if (startedIn !== epoch) {
          // A full refetch began meanwhile and may have newer rows.
          keys.forEach(key => dirty.add(key));

          return;
        }
        apply(keys, result, current);
      } catch (error) {
        if (disposed) return;
        if (isContentCommentsAccessError(error)) {
          await loseAccess();

          return;
        }
        keys.forEach(key => failed.add(key));
        applyRemovals(keys);
        setSnapshot({ refreshError: true });
      }
    })();
    keys.forEach(key => inFlight.set(key, task));
    try {
      await task;
    } finally {
      active--;
      keys.forEach(key => {
        if (inFlight.get(key) === task) inFlight.delete(key);
      });
      if (dirty.size > 0) coalescer.schedule();
    }
  };

  const pump = (): void => {
    if (disposed || isFetching()) return;
    while (active < maxRequests) {
      const batch: string[] = [];
      for (const key of dirty) {
        if (!inFlight.has(key)) batch.push(key);
        if (batch.length === CONTENT_THREAD_BRANCHES_MAX) break;
      }
      if (batch.length === 0) return;
      batch.forEach(key => dirty.delete(key));
      void request(batch);
    }
  };

  const coalescer = createCoalescer({
    debounceMs,
    maxWaitMs,
    run: async () => {
      await idle();
      pump();
    },
  });

  const markDirty = (id: ContentId): void => {
    const key = keyOf(id);
    ids.set(key, id as TId);
    dirty.add(key);
  };

  const runReconcile = async (): Promise<void> => {
    // The refetch below reads every loaded branch, so nothing queued before
    // it needs its own request; signals that land during it queue again.
    dirty.clear();
    await queryClient.refetchQueries({
      exact: true,
      queryKey: threadKey,
      type: "active",
    });
    const state = query()?.state;
    if (state?.status === "error") {
      if (isContentCommentsAccessError(state.error)) {
        await loseAccess();
      } else {
        applyRemovals([...removals.keys()]);
        setSnapshot({ refreshError: true });
      }

      return;
    }
    removals.clear();
    failed.clear();
    const loaded = loadedBranches();
    for (const key of newBranches) if (loaded.has(key)) newBranches.delete(key);
    setSnapshot({ refreshError: false });
  };

  let reconciling: null | Promise<void> = null;

  /** One re-read of the loaded pages at a time; callers meanwhile share it. */
  const reconcileNow = async (): Promise<void> => {
    // Nothing loaded - or access was just lost and the reset reads again.
    if (disposed || !data()) return;
    reconciling ??= runReconcile().finally(() => {
      reconciling = null;
    });
    await reconciling;
  };

  const showNew = async (attempt = 0): Promise<boolean> => {
    await idle();
    const current = data();
    if (!current || disposed) return false;
    const after = tailCursor(current);
    const startedIn = epoch;

    let tail: ContentCommentsThreadPage<TRecord, TId>;
    try {
      tail = await source.readPage(after);
    } catch (error) {
      if (isContentCommentsAccessError(error)) await loseAccess();

      return false;
    }
    await idle();
    if (disposed) return false;
    if (startedIn !== epoch) {
      return attempt < 1 ? await showNew(attempt + 1) : false;
    }

    beforeChange();
    const loadedBefore = loadedBranches();
    queryClient.setQueryData<Data>(threadKey, old =>
      old ? appendContentCommentsTail(old, tail, tailCursor(old)) : old,
    );
    refreshPermissions(new Set(tail.items.map(item => keyOf(item.id))));

    const loaded = loadedBranches();
    const appended = tail.items
      .filter(item => item.depth === 1)
      .map(item => keyOf(item.id))
      .filter(key => loaded.has(key) && !loadedBefore.has(key));
    const missing = [...newBranches].some(key => !loaded.has(key));
    newBranches.clear();
    setSnapshot({
      ...(appended.length > 0
        ? { arrived: [...snapshot.arrived, ...appended] }
        : {}),
      refreshError: false,
    });
    // Published long after it was written, so it sits among loaded ones.
    if (missing) await reconcileNow();

    return true;
  };

  let autoShowing: null | Promise<void> = null;
  let showAgain = false;

  const pendingAtEnd = (): boolean => {
    if (!newBranches.size) return false;
    const current = data();
    if (!current || current.pages.at(-1)?.pageInfo.hasNextPage !== false) {
      return false;
    }
    const loaded = loadedBranches(current);

    return [...newBranches].some(key => !loaded.has(key));
  };

  const showArrived = (): void => {
    if (disposed || ownPosts > 0) return;
    if (autoShowing) {
      showAgain = true;

      return;
    }
    autoShowing = (async () => {
      if (!(await showNew()) && !disposed && pendingAtEnd()) {
        setSnapshot({ refreshError: true });
      }
    })().finally(() => {
      autoShowing = null;
      if (showAgain) {
        showAgain = false;
        if (pendingAtEnd()) showArrived();
      }
    });
  };

  const onCacheEvent = (event: QueryCacheNotifyEvent): void => {
    if (event.type !== "updated" || event.query.queryHash !== threadHash) {
      return;
    }
    const { action } = event;
    if (action.type === "fetch" && !action.meta?.fetchMore) epoch++;
    if (
      (action.type === "success" || action.type === "error") &&
      event.query.state.fetchStatus === "idle"
    ) {
      idleWaiters.splice(0).forEach(resolve => resolve());
      if (dirty.size > 0) coalescer.schedule();
    }
  };

  return {
    /**
     * Starts following the thread query; the returned function stops it and
     * drops scheduled work. Can be called again after stopping.
     */
    attach: (): (() => void) => {
      disposed = false;
      const unsubscribe = queryClient.getQueryCache().subscribe(onCacheEvent);

      return () => {
        disposed = true;
        clearTimeout(reconcileTimer);
        coalescer.cancel();
        unsubscribe();
        idleWaiters.splice(0).forEach(resolve => resolve());
      };
    },
    getSnapshot: (): ContentCommentsLiveSnapshot => snapshot,
    /** Installs how it reads and what to call before it changes the thread. */
    setSource: (next: ContentCommentsLiveSource<TRecord, TId>): void => {
      source = next;
    },
    /** Re-reads the loaded pages - after a (re)join, a root change or a revoke. */
    reconcile: ({ jitter = false }: { jitter?: boolean } = {}): void => {
      clearTimeout(reconcileTimer);
      if (!jitter) {
        void reconcileNow();

        return;
      }
      reconcileTimer = setTimeout(
        () => void reconcileNow(),
        Math.random() * RECONNECT_JITTER_MS,
      );
    },
    /**
     * Re-reads the branches of these comments now - after the reader's own
     * write - and resolves once they are merged. With no ids, only the counts
     * are read.
     */
    refresh: async (commentIds: ContentId[]): Promise<void> => {
      const branches = new Set<string>();
      if (commentIds.length) {
        const nodes = loadedNodes();
        for (const id of commentIds) {
          const top = branchOf(nodes, keyOf(id));
          if (!top) continue;
          const key = keyOf(top.id);
          ids.set(key, top.id);
          branches.add(key);
        }
      }
      const keys = [...branches];
      keys.forEach(key => dirty.delete(key));
      await Promise.all(keys.map(async key => await inFlight.get(key)));
      await idle();
      if (!disposed) await request(keys);
    },
    /** Reads what follows the last loaded comment, after the reader's own post. */
    refreshTail: async (): Promise<boolean> => {
      const current = data();
      const last = current?.pages.at(-1);
      if (!current || !last) return false;
      if (last.pageInfo.hasNextPage) {
        await request([]);

        return true;
      }

      return await showNew();
    },
    /**
     * Asks again for every branch whose last refresh failed - or re-reads the
     * loaded pages when that is what failed - and resolves once it is done.
     */
    retry: async (): Promise<void> => {
      if (failed.size === 0 && pendingAtEnd()) {
        await showNew();

        return;
      }
      if (failed.size === 0) {
        await reconcileNow();

        return;
      }
      const keys = [...failed];
      failed.clear();
      keys.forEach(key => dirty.delete(key));
      await idle();
      for (
        let start = 0;
        start < keys.length;
        start += CONTENT_THREAD_BRANCHES_MAX
      ) {
        if (disposed) return;
        // One read of the thread at a time, and none once disposed.
        // react-doctor-disable-next-line react-doctor/async-await-in-loop
        await request(keys.slice(start, start + CONTENT_THREAD_BRANCHES_MAX));
      }
    },
    holdNew: (): (() => void) => {
      ownPosts++;
      let held = true;
      const release = (): void => {
        if (!held) return;
        held = false;
        clearTimeout(timer);
        ownPosts--;
        const loaded = loadedBranches();
        for (const key of newBranches) {
          if (loaded.has(key)) newBranches.delete(key);
        }
        if (ownPosts === 0 && pendingAtEnd()) showArrived();
      };
      const timer = setTimeout(release, OWN_POST_HOLD_MS);

      return release;
    },
    /** One signal from the thread's live room. */
    signal: (signal: ContentRefreshSignal): void => {
      if (disposed) return;
      if (signal.kind === "thread") {
        void reconcileNow();

        return;
      }
      if (signal.kind !== "branch") return;

      const key = keyOf(signal.branchId);
      const current = data();
      if (current && loadedBranches(current).has(key)) {
        if (signal.removedId !== undefined) {
          const removed = removals.get(key) ?? new Set<string>();
          removed.add(keyOf(signal.removedId));
          removals.set(key, removed);
        }
        markDirty(signal.branchId);
        coalescer.schedule();

        return;
      }
      if (current && current.pages.at(-1)?.pageInfo.hasNextPage === false) {
        newBranches.add(key);
        showArrived();
      }
    },
    subscribe: (listener: () => void): (() => void) => {
      listeners.add(listener);

      return () => {
        listeners.delete(listener);
      };
    },
    /**
     * Marks a comment with an open edit or reply form: if a refresh removes
     * it, it stays on screen as `removed` with its text until the form
     * closes, and is refreshed then.
     */
    trackDraft: (id: ContentId, open: boolean): void => {
      const key = keyOf(id);
      const count = (drafts.get(key) ?? 0) + (open ? 1 : -1);
      if (count > 0) {
        drafts.set(key, count);

        return;
      }
      drafts.delete(key);
      const nodes = loadedNodes();
      const node = nodes.get(key);
      if (node?.removed && node.record !== null) {
        const top = branchOf(nodes, key);
        if (top) {
          markDirty(top.id);
          coalescer.flush();
        }
      }
    },
  };
};

export type ContentCommentsLive<TRecord, TId extends ContentId> = ReturnType<
  typeof createContentCommentsLive<TRecord, TId>
>;
