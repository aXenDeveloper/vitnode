import React from "react";

import { createStore, useStore } from "@/client/store";
import { onViewerChange } from "@/client/viewer";

const SECOND_MS = 1000;

/** When each conversation accepts the viewer's next message, in this device's time. */
const store = createStore<ReadonlyMap<number, number>>(new Map());
onViewerChange(() => {
  store.set(new Map());
});

/** Holds the composer until `until`: after a post in slow mode, or a refusal with a time. */
export const startCooldown = (conversationId: number, until: number): void => {
  store.set(state => new Map(state).set(conversationId, until));
};

/** Whole seconds left before the next message, `0` when there is no wait. */
export const useCooldown = (conversationId: null | number): number => {
  const until = useStore(
    store,
    state => (conversationId === null ? 0 : (state.get(conversationId) ?? 0)),
    0,
  );
  const secondsLeft = () =>
    Math.max(0, Math.ceil((until - Date.now()) / SECOND_MS));
  const [left, setLeft] = React.useState(secondsLeft);

  React.useEffect(() => {
    const tick = () => {
      const next = Math.max(0, Math.ceil((until - Date.now()) / SECOND_MS));
      setLeft(next);
      if (next === 0) clearInterval(timer);
    };
    const timer = setInterval(tick, SECOND_MS);
    tick();

    return () => {
      clearInterval(timer);
    };
  }, [until]);

  return left;
};
