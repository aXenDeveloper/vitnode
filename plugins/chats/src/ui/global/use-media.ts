import React from "react";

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
