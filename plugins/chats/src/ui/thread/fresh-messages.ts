/** Long enough for the row to mount, short enough that scrolling back never replays it. */
const FRESH_MS = 600;

const arrivedAt = new Map<string, number>();

/**
 * Marks rows whose message was just sent or received, so only those play the
 * bubble entrance. History, reconnects and remounts stay still.
 */
export const markFresh = (key: string) => {
  arrivedAt.set(key, Date.now());
  setTimeout(() => {
    arrivedAt.delete(key);
  }, FRESH_MS);
};

/** The server's copy takes the place of a row that already played its entrance. */
export const unmarkFresh = (key: string) => {
  arrivedAt.delete(key);
};

export const isFresh = (key: string): boolean => arrivedAt.has(key);
