import { createProcessSignal } from "./process-signal";

/**
 * A process-wide signal that the published General settings changed: the
 * API raises it after a save commits, and the web's revalidation endpoint
 * raises it when a separate API announces one. Holders of an in-process copy
 * - the runtime `/site.webmanifest` - drop it. Kept on `globalThis`, so a
 * second copy of this module in one process shares the same listeners.
 */
const signal = createProcessSignal("vitnode.site-settings.changed");

/**
 * Runs `listener` after every General settings change in this process.
 * Returns the unsubscribe function. Server-only by intent.
 */
export const onSiteSettingsChanged = signal.subscribe;

/** Tells this process's listeners that the settings changed. */
export const notifySiteSettingsChanged = signal.notify;
