import React from "react";

/** The page keeps at least this much room beside a pinned global chat. */
export const ROOM_TO_PIN = "(min-width: 80rem)";

/** Whether a media query matches. `false` on the server and in the first render. */
export const useMedia = (query: string): boolean =>
  React.useSyncExternalStore(
    React.useCallback(
      (notify: () => void) => {
        const list = window.matchMedia(query);
        list.addEventListener("change", notify);

        return () => {
          list.removeEventListener("change", notify);
        };
      },
      [query],
    ),
    () => window.matchMedia(query).matches,
    () => false,
  );
