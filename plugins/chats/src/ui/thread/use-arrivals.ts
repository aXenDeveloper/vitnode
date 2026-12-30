import React from "react";

import type { ChatMessage } from "@/contract/messages";

import { markFresh } from "./fresh-messages";
import { messageKey } from "./thread-rows";

/** More than this at once is catching up after a break, which does not animate. */
const MAX_FRESH = 3;

interface Known {
  newest: number;
  windowKey: string;
}

/**
 * Tells messages that just arrived from history that was loaded: only those
 * play their entrance, are announced and are counted below the screen.
 */
export const useArrivals = ({
  isLoaded,
  isNewestWindow,
  lastSequence,
  messages,
  viewerId,
  windowKey,
}: {
  isLoaded: boolean;
  isNewestWindow: boolean;
  /** The newest message there is, which this window may not have loaded yet. */
  lastSequence: number;
  messages: readonly ChatMessage[];
  viewerId: number;
  windowKey: string;
}) => {
  const [known, setKnown] = React.useState<Known | null>(null);
  const [latest, setLatest] = React.useState<ChatMessage | null>(null);
  /** The newest message when the reader left the end, `null` while they are there. */
  const [leftAt, setLeftAt] = React.useState<null | number>(null);
  const newest = messages.at(-1)?.sequence ?? 0;

  if (isLoaded && (known?.windowKey !== windowKey || newest !== known.newest)) {
    const isSameWindow = known?.windowKey === windowKey;
    setKnown({ newest, windowKey });
    if (isSameWindow && isNewestWindow && newest > known.newest) {
      const arrived = messages.filter(
        message =>
          message.sequence > known.newest &&
          message.senderId !== viewerId &&
          !message.system,
      );
      if (arrived.length <= MAX_FRESH) {
        for (const message of arrived) markFresh(messageKey(message));
      }
      const last = arrived.at(-1);
      if (last) setLatest(last);
    }
  }

  const count =
    leftAt === null
      ? 0
      : messages.filter(
          message =>
            message.sequence > leftAt &&
            message.senderId !== viewerId &&
            !message.system,
        ).length;

  return {
    /** Messages from others below the screen since the reader left the end. */
    countBelow: count,
    /** The last message someone else sent while this was open. */
    latest,
    onEndChange: (isAtEnd: boolean) => {
      setLeftAt(isAtEnd ? null : Math.max(newest, lastSequence));
    },
  };
};
