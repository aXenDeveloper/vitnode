import type { WSMessageReceive } from "hono/ws";

import { CONTENT_LIVE_MAX_UPDATE_BYTES } from "@/content/const";

/** How long a new connection may wait for its session check. */
export const WS_SESSION_CHECK_TIMEOUT_MS = 10_000;

/** Messages kept for a connection whose session is still being checked. */
export const WS_PENDING_MAX_MESSAGES = 256;

/**
 * Their total size: room for one of the largest frames, a live editing update
 * as base64 inside JSON.
 */
export const WS_PENDING_MAX_SIZE = CONTENT_LIVE_MAX_UPDATE_BYTES * 2;

const sizeOf = (data: WSMessageReceive): number => {
  if (typeof data === "string") return data.length;

  return data instanceof Blob ? data.size : data.byteLength;
};

/** The first messages of a connection, in the order they arrived. */
export const createMessageBacklog = () => {
  let messages: MessageEvent<WSMessageReceive>[] = [];
  let size = 0;

  const take = (): MessageEvent<WSMessageReceive>[] => {
    const taken = messages;
    messages = [];
    size = 0;

    return taken;
  };

  return {
    /** `false` when the message does not fit any more; it is not kept. */
    add: (event: MessageEvent<WSMessageReceive>): boolean => {
      const total = size + sizeOf(event.data);
      if (
        messages.length >= WS_PENDING_MAX_MESSAGES ||
        total > WS_PENDING_MAX_SIZE
      ) {
        return false;
      }
      messages.push(event);
      size = total;

      return true;
    },
    /** Empties the backlog and returns what it held. */
    take,
  };
};

/**
 * Resolves `check`, or rejects once it took longer than
 * {@link WS_SESSION_CHECK_TIMEOUT_MS}. The result of a late check is dropped.
 */
export const withSessionCheckTimeout = async <T>(
  check: Promise<T>,
): Promise<T> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error("The session check timed out."));
    }, WS_SESSION_CHECK_TIMEOUT_MS);
  });

  try {
    return await Promise.race([check, timeout]);
  } finally {
    clearTimeout(timer);
  }
};
