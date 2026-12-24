type Listener = () => void;

/**
 * A signal without a payload. Its listeners are kept on `globalThis` under
 * `key`, so every copy of the calling module in one process shares them.
 * Server-only by intent.
 */
export const createProcessSignal = (key: string) => {
  const holder = globalThis as unknown as Record<
    symbol,
    Set<Listener> | undefined
  >;
  const listeners = (): Set<Listener> =>
    (holder[Symbol.for(key)] ??= new Set());

  return {
    notify: (): void => {
      for (const listener of listeners()) {
        try {
          listener();
        } catch {
          // A listener only drops a copy; one failing must not stop the rest.
        }
      }
    },
    /** Returns the unsubscribe function. */
    subscribe: (listener: Listener): (() => void) => {
      const set = listeners();
      set.add(listener);

      return () => {
        set.delete(listener);
      };
    },
  };
};
