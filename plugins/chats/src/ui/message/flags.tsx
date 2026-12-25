import React from "react";

export interface MessageFlags {
  has: (flag: string) => boolean;
  subscribe: (notify: () => void) => () => void;
  toggle: (flag: string, on?: boolean) => void;
}

/**
 * What a member opened inside a thread: spoilers, ignored messages, originals.
 * Kept outside the rows, because the virtualized list unmounts them on scroll.
 */
export const createMessageFlags = (): MessageFlags => {
  const flags = new Set<string>();
  const listeners = new Set<() => void>();

  return {
    has: flag => flags.has(flag),
    subscribe: notify => {
      listeners.add(notify);

      return () => {
        listeners.delete(notify);
      };
    },
    toggle: (flag, on = !flags.has(flag)) => {
      if (on) flags.add(flag);
      else flags.delete(flag);
      for (const notify of listeners) notify();
    },
  };
};

const FlagsContext = React.createContext<MessageFlags | null>(null);

export const MessageFlagsProvider = FlagsContext.Provider;

/** One flag as state. Outside a thread it lives as long as the component. */
export const useMessageFlag = (
  flag: string,
): [boolean, (on?: boolean) => void] => {
  const shared = React.use(FlagsContext);
  const [local] = React.useState(createMessageFlags);
  const flags = shared ?? local;
  const isOn = React.useSyncExternalStore(
    flags.subscribe,
    () => flags.has(flag),
    () => false,
  );
  const toggle = React.useCallback(
    (on?: boolean) => {
      flags.toggle(flag, on);
    },
    [flag, flags],
  );

  return [isOn, toggle];
};
