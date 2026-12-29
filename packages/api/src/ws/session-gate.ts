import type { WSMessageReceive } from "hono/ws";

import { CONTENT_LIVE_MAX_UPDATE_BYTES } from "@/content/const";

/** How long a new connection may wait for its session check. */
export const WS_SESSION_CHECK_TIMEOUT_MS = 10_000;

/** Messages kept for a connection whose session is still being checked. */
export const WS_PENDING_MAX_MESSAGES = 256;

/**
 * The largest message of a signed-in connection, the hub's
 * `VITNODE_HUB_MAX_FRAME_BYTES`: room for a live editing update as base64
 * inside JSON.
 */
export const WS_MAX_MESSAGE_SIZE = CONTENT_LIVE_MAX_UPDATE_BYTES * 2;

/** The largest message of a guest, who never sends live editing updates. */
export const WS_GUEST_MAX_MESSAGE_SIZE = 64 * 1024;

/** The total size of the messages kept for a connection being checked. */
export const WS_PENDING_MAX_SIZE = WS_MAX_MESSAGE_SIZE;

/** How long one message budget lasts. */
const WS_BUDGET_WINDOW_MS = 10_000;

/**
 * Messages a signed-in connection may send per window. All tabs of a browser
 * share the connection, and live editing sends one per keystroke and caret move.
 */
const WS_MAX_MESSAGES = 3_000;

/** Messages a guest may send per window: room for every tab to rejoin at once. */
const WS_GUEST_MAX_MESSAGES = 300;

const sizeOf = (data: WSMessageReceive): number => {
  if (typeof data === "string") return data.length;

  return data instanceof Blob ? data.size : data.byteLength;
};

/**
 * What one connection may send: `check` answers the close code and reason of
 * a message that is too large (`1009`) or one too many (`1008`), or `null`
 * when it may be read.
 */
export const createMessageLimit = ({ guest }: { guest: boolean }) => {
  const maxSize = guest ? WS_GUEST_MAX_MESSAGE_SIZE : WS_MAX_MESSAGE_SIZE;
  const maxMessages = guest ? WS_GUEST_MAX_MESSAGES : WS_MAX_MESSAGES;
  let count = 0;
  let windowEndsAt = 0;

  return {
    check: (
      data: WSMessageReceive,
    ): null | { code: number; reason: string } => {
      if (sizeOf(data) > maxSize) {
        return { code: 1009, reason: "Message too big" };
      }

      const now = Date.now();
      if (now >= windowEndsAt) {
        count = 0;
        windowEndsAt = now + WS_BUDGET_WINDOW_MS;
      }
      count += 1;

      return count > maxMessages
        ? { code: 1008, reason: "Too many messages" }
        : null;
    },
  };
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
