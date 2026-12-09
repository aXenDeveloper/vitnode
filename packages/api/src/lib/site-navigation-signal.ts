/**
 * A process-wide signal that the published menus changed: the API raises it
 * after a Navigation save commits, and the web's revalidation endpoint raises
 * it when a separate API announces one. Holders of an in-process copy - the
 * middleware that serves prerendered pages - drop it. Kept on `globalThis`, so
 * the server bundle and Nitro's own bundle in one process share listeners.
 */

type Listener = () => void;

const KEY = Symbol.for("vitnode.site-navigation.changed");

const listeners = (): Set<Listener> => {
  const holder = globalThis as { [KEY]?: Set<Listener> };
  holder[KEY] ??= new Set();

  return holder[KEY];
};

/**
 * Runs `listener` after every Navigation save in this process. Returns the
 * unsubscribe function. Server-only by intent.
 */
export const onSiteNavigationChanged = (listener: Listener): (() => void) => {
  const set = listeners();
  set.add(listener);

  return () => {
    set.delete(listener);
  };
};

/** Tells this process's listeners that the published menus changed. */
export const notifySiteNavigationChanged = (): void => {
  for (const listener of listeners()) {
    try {
      listener();
    } catch {
      // A listener only drops a copy; one failing must not stop the rest.
    }
  }
};
