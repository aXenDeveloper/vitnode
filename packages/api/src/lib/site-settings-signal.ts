/**
 * A process-wide signal that the published General settings changed: the
 * API raises it after a save commits, and the web's revalidation endpoint
 * raises it when a separate API announces one. Holders of an in-process copy
 * - the runtime `/site.webmanifest` - drop it. Kept on `globalThis`, so a
 * second copy of this module in one process shares the same listeners.
 */

type Listener = () => void;

const KEY = Symbol.for("vitnode.site-settings.changed");

const listeners = (): Set<Listener> => {
  const holder = globalThis as { [KEY]?: Set<Listener> };
  holder[KEY] ??= new Set();

  return holder[KEY];
};

/**
 * Runs `listener` after every General settings change in this process.
 * Returns the unsubscribe function. Server-only by intent.
 */
export const onSiteSettingsChanged = (listener: Listener): (() => void) => {
  const set = listeners();
  set.add(listener);

  return () => {
    set.delete(listener);
  };
};

/** Tells this process's listeners that the settings changed. */
export const notifySiteSettingsChanged = (): void => {
  for (const listener of listeners()) {
    try {
      listener();
    } catch {
      // A listener only drops a copy; one failing must not stop the rest.
    }
  }
};
