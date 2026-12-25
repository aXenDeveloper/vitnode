import type { ContentPublicPerson } from "@vitnode/api/content/public-person";

import type { ContentReference } from "@/contract/messages";

import { readDraft, writeDraft } from "./drafts";
import { createStore, useStore } from "./store";
import { boundViewer, onViewerChange } from "./viewer";

/** One conversation held in the dock. Exactly one of the two ids is set. */
export interface DockWindow {
  conversationId: null | number;
  isMinimized: boolean;
  /** Stable while the window lives, also when a new conversation gets its id. */
  key: string;
  /** A member the viewer has no conversation with yet. */
  memberId: null | number;
  /** That member, when the place it was opened from knows them. */
  person?: ContentPublicPerson;
}

export type DockOrigin = "inbox" | "page";

export interface DockState {
  /** The window that was used last: it stays on screen when others no longer fit. */
  activeKey: null | string;
  /** Grows each time a window is opened to be typed in, so it can take the focus. */
  focusRequest: number;
  /** Where the active window was opened from, which is where "back" goes on a phone. */
  origin: DockOrigin;
  /** In screen order, the first at the end of the row (bottom right). */
  windows: readonly DockWindow[];
}

const EMPTY: DockState = {
  activeKey: null,
  focusRequest: 0,
  origin: "page",
  windows: [],
};
/** More conversations than this in the dock and the oldest minimized ones leave it. */
const MAX_WINDOWS = 12;

const store = createStore<DockState>(EMPTY);

let nextKey = 0;
const newKey = (): string => `w${++nextKey}`;

export type DockTarget = Pick<
  DockWindow,
  "conversationId" | "memberId" | "person"
>;
type Interceptor = (target: DockTarget) => boolean;
interface OpenOptions {
  /** Puts the focus in the composer. Defaults to `true`. */
  focus?: boolean;
  from?: DockOrigin;
}
let intercept: Interceptor | null = null;

const patch = (
  state: DockState,
  key: string,
  change: Partial<DockWindow>,
): DockState => ({
  ...state,
  windows: state.windows.map(item =>
    item.key === key ? { ...item, ...change } : item,
  ),
});

const matches =
  (target: DockTarget) =>
  (item: DockWindow): boolean =>
    target.conversationId === null
      ? item.memberId === target.memberId && item.conversationId === null
      : item.conversationId === target.conversationId;

/** Drops the oldest minimized windows past the limit; never one that is open. */
const trim = (windows: readonly DockWindow[]): readonly DockWindow[] => {
  const extra = windows.length - MAX_WINDOWS;
  if (extra <= 0) return windows;
  const dropped = new Set(
    windows
      .filter(item => item.isMinimized)
      .slice(-extra)
      .map(item => item.key),
  );

  return windows.filter(item => !dropped.has(item.key));
};

const open = (
  target: DockTarget,
  { focus = true, from = "page" }: OpenOptions,
): void => {
  if (intercept?.(target)) return;
  store.set(state => {
    const known = state.windows.find(matches(target));
    const window: DockWindow = known
      ? { ...known, isMinimized: false }
      : { ...target, isMinimized: false, key: newKey() };

    return {
      activeKey: window.key,
      focusRequest: state.focusRequest + (focus ? 1 : 0),
      origin: from,
      windows: known
        ? state.windows.map(item => (item.key === window.key ? window : item))
        : trim([window, ...state.windows]),
    };
  });
};

/**
 * Opens a conversation at the bottom of the page, or brings its window back.
 * On the chats pages it goes to the conversation's page instead. Only for
 * something the member did: an incoming message must never call it.
 */
export const openConversation = (
  id: number,
  options: OpenOptions = {},
): void => {
  open({ conversationId: id, memberId: null }, options);
};

/**
 * Opens a composer for a member. If the two already have a conversation, that
 * one opens. Nothing is created on the server before the first message is sent.
 */
export const openMember = (
  userId: number,
  {
    context,
    from,
    person,
  }: {
    context?: ContentReference;
    from?: DockOrigin;
    /** Puts their name and picture in the window right away. */
    person?: ContentPublicPerson;
  } = {},
): void => {
  if (context) {
    const target = { memberId: userId };
    writeDraft(target, { body: null, ...readDraft(target), context });
  }
  open({ conversationId: null, memberId: userId, person }, { from });
};

/** A new conversation got its id, or the member turned out to have one already. */
export const attachConversation = (
  key: string,
  conversationId: number,
): void => {
  store.set(state => {
    const window = state.windows.find(item => item.key === key);
    if (!window || window.memberId === null) return state;
    const from = { memberId: window.memberId };
    const draft = readDraft(from);
    if (draft && !readDraft({ conversationId })) {
      writeDraft({ conversationId }, draft);
    }
    writeDraft(from, null);
    const windows = state.windows.filter(
      item => item.key === key || item.conversationId !== conversationId,
    );

    return patch({ ...state, windows }, key, {
      conversationId,
      memberId: null,
    });
  });
};

export const minimize = (key: string): void => {
  store.set(state => {
    const next = patch(state, key, { isMinimized: true });
    if (state.activeKey !== key) return next;

    return {
      ...next,
      activeKey: next.windows.find(item => !item.isMinimized)?.key ?? null,
    };
  });
};

export const restore = (
  key: string,
  { focus = true }: { focus?: boolean } = {},
): void => {
  store.set(state => ({
    ...patch(state, key, { isMinimized: false }),
    activeKey: key,
    origin: "page",
    focusRequest: state.focusRequest + (focus ? 1 : 0),
  }));
};

export const close = (key: string): void => {
  store.set(state => {
    const windows = state.windows.filter(item => item.key !== key);

    return {
      ...state,
      activeKey:
        state.activeKey === key
          ? (windows.find(item => !item.isMinimized)?.key ?? null)
          : state.activeKey,
      windows,
    };
  });
};

/** Folds every window away, such as when a phone shows another page. */
export const minimizeAll = (): void => {
  store.set(state =>
    state.windows.every(item => item.isMinimized)
      ? state
      : {
          ...state,
          activeKey: null,
          windows: state.windows.map(item => ({ ...item, isMinimized: true })),
        },
  );
};

/** Removes a conversation's window, after the viewer left it or lost access. */
export const closeConversationWindow = (conversationId: number): void => {
  const window = store
    .get()
    .windows.find(item => item.conversationId === conversationId);
  if (window) close(window.key);
};

/** The window was used: it is the last one to be folded away. */
export const activate = (key: string): void => {
  store.set(state =>
    state.activeKey === key ? state : { ...state, activeKey: key },
  );
};

/** Moves a window by `offset` places; positive is towards the start of the row. */
export const move = (key: string, offset: number): void => {
  store.set(state => {
    const from = state.windows.findIndex(item => item.key === key);
    const to = Math.min(state.windows.length - 1, Math.max(0, from + offset));
    if (from === -1 || from === to) return state;
    const windows = [...state.windows];
    const [window] = windows.splice(from, 1);
    windows.splice(to, 0, window);

    return { ...state, windows };
  });
};

export const dockState = (): DockState => store.get();
export const useDock = (): DockState => useStore(store, state => state, EMPTY);

/**
 * Lets the chats pages answer an "open this conversation" themselves, by
 * navigating. Return `false` to let the dock open it. Returns an undo.
 */
export const interceptOpen = (handler: Interceptor): (() => void) => {
  intercept = handler;

  return () => {
    if (intercept === handler) intercept = null;
  };
};

// ---- after a refresh -------------------------------------------------------

const STORAGE_PREFIX = "vitnode-chats-dock:";
const storageKey = (viewerId: number): string => `${STORAGE_PREFIX}${viewerId}`;

const storage = (): null | Storage => {
  try {
    return typeof window === "undefined" ? null : window.sessionStorage;
  } catch {
    // Blocked by the browser: windows are then forgotten on a refresh.
    return null;
  }
};

const isStoredWindow = (
  value: unknown,
): value is { id: number; minimized: boolean } =>
  typeof value === "object" &&
  value !== null &&
  "id" in value &&
  Number.isSafeInteger(value.id) &&
  "minimized" in value &&
  typeof value.minimized === "boolean";

const readStored = (viewerId: number): readonly DockWindow[] => {
  try {
    const stored: unknown = JSON.parse(
      storage()?.getItem(storageKey(viewerId)) ?? "[]",
    );

    return (Array.isArray(stored) ? stored : [])
      .filter(isStoredWindow)
      .slice(0, MAX_WINDOWS)
      .map(item => ({
        conversationId: item.id,
        isMinimized: item.minimized,
        key: newKey(),
        memberId: null,
      }));
  } catch {
    return [];
  }
};

/** Only ids and order: no names, no text. */
const persist = (): void => {
  const viewerId = boundViewer();
  if (viewerId === null) return;
  const windows = store
    .get()
    .windows.flatMap(item =>
      item.conversationId === null
        ? []
        : [{ id: item.conversationId, minimized: item.isMinimized }],
    );
  try {
    storage()?.setItem(storageKey(viewerId), JSON.stringify(windows));
  } catch {
    // Full or blocked: the same as no storage.
  }
};

const forgetOthers = (viewerId: null | number): void => {
  const area = storage();
  if (!area) return;
  const own = viewerId === null ? null : storageKey(viewerId);
  for (const key of Object.keys(area)) {
    if (key.startsWith(STORAGE_PREFIX) && key !== own) {
      area.removeItem(key);
    }
  }
};

onViewerChange(viewerId => {
  forgetOthers(viewerId);
  const windows = viewerId === null ? [] : readStored(viewerId);
  store.set({
    ...EMPTY,
    activeKey: windows.find(item => !item.isMinimized)?.key ?? null,
    windows,
  });
});
store.subscribe(persist);
