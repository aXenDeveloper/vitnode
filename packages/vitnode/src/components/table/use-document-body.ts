import * as React from "react";

const subscribeToNothing = () => () => undefined;

/** `document.body`, or `null` on the server and while hydrating. */
export const useDocumentBody = (): HTMLElement | null =>
  React.useSyncExternalStore(
    subscribeToNothing,
    () => document.body,
    () => null,
  );
