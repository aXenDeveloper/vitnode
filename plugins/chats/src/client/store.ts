import React from "react";

/** A value outside React that components can read. */
export interface Store<State> {
  get: () => State;
  set: (next: ((state: State) => State) | State) => void;
  subscribe: (listener: () => void) => () => void;
}

export const createStore = <State>(initial: State): Store<State> => {
  let state = initial;
  const listeners = new Set<() => void>();

  return {
    get: () => state,
    set: next => {
      const value =
        typeof next === "function"
          ? (next as (state: State) => State)(state)
          : next;
      if (Object.is(value, state)) return;
      state = value;
      for (const listener of listeners) listener();
    },
    subscribe: listener => {
      listeners.add(listener);

      return () => {
        listeners.delete(listener);
      };
    },
  };
};

/**
 * Reads part of a store. `select` must return the same reference for the same
 * state: pick an existing value, never build one.
 */
export const useStore = <State, Selected = State>(
  store: Store<State>,
  select: (state: State) => Selected,
  /** What the server and the first client render see. */
  server: Selected,
): Selected =>
  React.useSyncExternalStore(
    store.subscribe,
    () => select(store.get()),
    () => server,
  );
