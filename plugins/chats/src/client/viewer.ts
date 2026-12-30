import { useSessionQuery } from "@vitnode/core/tanstack/auth";

import { createStore, useStore } from "./store";

/**
 * Everything chats keeps outside React and the query cache (open windows,
 * drafts, typing, focus) belongs to one signed-in member. Each store registers
 * how to empty itself, and all of them run in the same tick the member changes,
 * so nothing of the previous account is ever drawn for the next one.
 */
type Reset = (viewerId: null | number) => void;

const resets = new Set<Reset>();
const bound = createStore<null | number>(null);

/** Registers a store's reset; it also runs when nobody is signed in any more. */
export const onViewerChange = (reset: Reset): (() => void) => {
  resets.add(reset);
  // A store whose code loads after the member is known catches up at once.
  if (bound.get() !== null) reset(bound.get());

  return () => {
    resets.delete(reset);
  };
};

/** The member the stores hold data for, or `null` before one is known. */
export const boundViewer = (): null | number => bound.get();

/** Whether the stores already hold this member's data. Draw nothing of them before. */
export const useIsBound = (viewerId: number): boolean =>
  useStore(bound, current => current === viewerId, false);

let isBinding = false;

/** Tells the stores who is signed in, before anything of them is drawn. */
export const bindViewer = (viewerId: null | number): void => {
  if (isBinding || viewerId === bound.get()) return;
  isBinding = true;
  try {
    bound.set(viewerId);
    for (const reset of resets) reset(viewerId);
  } finally {
    isBinding = false;
  }
};

/** The signed-in member's id, or `null` for a guest or while the session loads. */
export const useViewerId = (): null | number =>
  useSessionQuery().data?.user?.id ?? null;
