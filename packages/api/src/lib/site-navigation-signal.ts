import { createProcessSignal } from "./process-signal";

/**
 * A process-wide signal that the published menus changed: the API raises it
 * after a Navigation save commits, and the web's revalidation endpoint raises
 * it when a separate API announces one. Holders of an in-process copy - the
 * middleware that serves prerendered pages - drop it. Kept on `globalThis`, so
 * the server bundle and Nitro's own bundle in one process share listeners.
 */
const signal = createProcessSignal("vitnode.site-navigation.changed");

/**
 * Runs `listener` after every Navigation save in this process. Returns the
 * unsubscribe function. Server-only by intent.
 */
export const onSiteNavigationChanged = signal.subscribe;

/** Tells this process's listeners that the published menus changed. */
export const notifySiteNavigationChanged = signal.notify;
