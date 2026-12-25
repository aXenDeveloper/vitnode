import React from "react";

import type { Receipt } from "@/contract/conversations";
import type { ChatsClientMessage } from "@/contract/live";

import { TYPING_EXPIRE_MS, TYPING_RENEW_MS } from "@/contract/values";

import { createStore, useStore } from "./store";
import { onViewerChange } from "./viewer";

/**
 * What the socket tells that is not worth keeping: who is typing and how far
 * others have read. Written only by the live controller.
 */
interface LiveState {
  /** New for every opened connection; `null` while there is none. */
  connectionId: null | string;
  receipts: ReadonlyMap<number, readonly Receipt[]>;
  /** Conversations this viewer just lost access to. */
  revoked: ReadonlySet<number>;
  /** Member ids by conversation, in the order they started. */
  typing: ReadonlyMap<number, readonly number[]>;
}

const EMPTY: LiveState = {
  connectionId: null,
  receipts: new Map(),
  revoked: new Set(),
  typing: new Map(),
};
const NOBODY: readonly number[] = [];
const NO_RECEIPTS: readonly Receipt[] = [];

const store = createStore<LiveState>(EMPTY);
const typingTimers = new Map<string, ReturnType<typeof setTimeout>>();

// ---- typing ----------------------------------------------------------------

const setTypists = (
  conversationId: number,
  change: (ids: readonly number[]) => readonly number[],
): void => {
  store.set(state => {
    const before = state.typing.get(conversationId) ?? NOBODY;
    const after = change(before);
    if (after === before) return state;
    const typing = new Map(state.typing);
    if (after.length === 0) typing.delete(conversationId);
    else typing.set(conversationId, after);

    return { ...state, typing };
  });
};

/** A member stopped typing, or the message they were typing arrived. */
export const clearTyping = (conversationId: number, userId: number): void => {
  const key = `${conversationId}:${userId}`;
  clearTimeout(typingTimers.get(key));
  typingTimers.delete(key);
  setTypists(conversationId, ids =>
    ids.includes(userId) ? ids.filter(id => id !== userId) : ids,
  );
};

/** Notes that a member started or stopped typing; a start runs out by itself. */
export const noteTyping = (event: {
  conversationId: number;
  isTyping: boolean;
  userId: number;
}): void => {
  const { conversationId, isTyping, userId } = event;
  if (!isTyping) {
    clearTyping(conversationId, userId);

    return;
  }
  const key = `${conversationId}:${userId}`;
  clearTimeout(typingTimers.get(key));
  // Counted from now rather than to `expiresAt`: this device's clock may be off.
  typingTimers.set(
    key,
    setTimeout(() => clearTyping(conversationId, userId), TYPING_EXPIRE_MS),
  );
  setTypists(conversationId, ids =>
    ids.includes(userId) ? ids : [...ids, userId],
  );
};

/** Ids of the members typing in a conversation, longest first. Never the viewer. */
export const useTyping = (conversationId: number): readonly number[] =>
  useStore(store, state => state.typing.get(conversationId) ?? NOBODY, NOBODY);

// ---- receipts --------------------------------------------------------------

const mergeReceipts = (
  first: readonly Receipt[],
  second: readonly Receipt[],
): Receipt[] => {
  const byUser = new Map(first.map(item => [item.userId, item]));
  for (const item of second) {
    const known = byUser.get(item.userId);
    byUser.set(item.userId, {
      deliveredSequence: Math.max(
        item.deliveredSequence,
        known?.deliveredSequence ?? 0,
      ),
      readSequence: Math.max(item.readSequence, known?.readSequence ?? 0),
      userId: item.userId,
    });
  }

  return [...byUser.values()];
};

export const noteReceipt = (conversationId: number, receipt: Receipt): void => {
  store.set(state => ({
    ...state,
    receipts: new Map(state.receipts).set(
      conversationId,
      mergeReceipts(state.receipts.get(conversationId) ?? NO_RECEIPTS, [
        receipt,
      ]),
    ),
  }));
};

/**
 * How far others have received and read, live. Pass the conversation's own
 * `receipts`; only members in it are returned, so someone who stopped sharing
 * disappears with the next read. Always empty for the global chat.
 */
export const useReceipts = (
  conversationId: number,
  loaded: readonly Receipt[],
): readonly Receipt[] => {
  const live = useStore(
    store,
    state => state.receipts.get(conversationId) ?? NO_RECEIPTS,
    NO_RECEIPTS,
  );

  return React.useMemo(() => {
    const sharing = new Set(loaded.map(item => item.userId));

    return mergeReceipts(
      loaded,
      live.filter(item => sharing.has(item.userId)),
    );
  }, [live, loaded]);
};

// ---- access ----------------------------------------------------------------

export const noteRevoked = (conversationId: number): void => {
  store.set(state => ({
    ...state,
    revoked: new Set(state.revoked).add(conversationId),
  }));
};

/** The viewer is in the conversation again, such as after a new invitation. */
export const clearRevoked = (conversationId: number): void => {
  store.set(state => {
    if (!state.revoked.has(conversationId)) return state;
    const revoked = new Set(state.revoked);
    revoked.delete(conversationId);

    return { ...state, revoked };
  });
};

export const revokedIds = (): number[] => [...store.get().revoked];

/** The viewer lost access while the conversation was open: show that instead of it. */
export const useIsRevoked = (conversationId: number): boolean =>
  useStore(store, state => state.revoked.has(conversationId), false);

/** Runs when the viewer loses access to conversations, with all of them. */
export const onRevoked = (
  listener: (revoked: ReadonlySet<number>) => void,
): (() => void) => {
  let last = store.get().revoked;

  return store.subscribe(() => {
    const { revoked } = store.get();
    if (revoked === last) return;
    last = revoked;
    listener(revoked);
  });
};

// ---- connection ------------------------------------------------------------

type Send = (message: ChatsClientMessage) => void;
let socketSend: null | Send = null;

/** Written by the live controller: the open connection, or `null`. */
export const setLiveConnection = (
  connectionId: null | string,
  send: null | Send,
): void => {
  socketSend = connectionId === null ? null : send;
  store.set(state =>
    state.connectionId === connectionId ? state : { ...state, connectionId },
  );
};

/**
 * Sends over the shared socket if it is open. Nothing is queued: a typing
 * signal that arrives late is wrong.
 */
export const sendLive = (message: ChatsClientMessage): boolean => {
  if (!socketSend) return false;
  socketSend(message);

  return true;
};

/** Changes with every new connection; `null` without one. */
export const useLiveConnection = (): null | string =>
  useStore(store, state => state.connectionId, null);

/** Reports the viewer's own typing in one conversation. */
export interface TypingSignal {
  /** Call on real input that leaves text in the field. */
  input: () => void;
  /** Call on blur, clear, send and unmount. Does nothing when not typing. */
  stop: () => void;
}

/**
 * A signal for one composer. It renews at most every 3 seconds however fast the
 * member types, and never carries text. Create none while the member has typing
 * indicators off; the server drops them as well.
 */
export const createTypingSignal = (conversationId: number): TypingSignal => {
  let sentAt = 0;

  return {
    input: () => {
      const now = Date.now();
      if (now - sentAt < TYPING_RENEW_MS) return;
      if (sendLive({ conversationId, isTyping: true, type: "typing" })) {
        sentAt = now;
      }
    },
    stop: () => {
      if (sentAt === 0) return;
      sentAt = 0;
      sendLive({ conversationId, isTyping: false, type: "typing" });
    },
  };
};

onViewerChange(() => {
  for (const timer of typingTimers.values()) clearTimeout(timer);
  typingTimers.clear();
  store.set(state => ({ ...EMPTY, connectionId: state.connectionId }));
});
