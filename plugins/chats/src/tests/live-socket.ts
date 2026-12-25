import { act } from "@testing-library/react";
import { vi } from "vitest";

import type { ChatsServerMessage } from "@/contract/live";

import { chatsChannel } from "@/contract/live";

type ServerMessage = ChatsServerMessage extends infer Message
  ? Message extends { eventId: string }
    ? Omit<Message, "eventId"> & { eventId?: string }
    : never
  : never;

/** The site's shared socket, played by the test. */
export interface LiveSocket {
  /** The connection drops; the browser opens the next one by itself. */
  drop: () => void;
  open: () => void;
  push: (message: ServerMessage) => void;
  /** What the browser sent on this channel, on any connection. */
  sent: unknown[];
}

/** Stubs `WebSocket` for `VitNodeWebSocketProvider`. */
export const stubSocket = (): LiveSocket => {
  let current: FakeSocket | null = null;
  let events = 0;
  const sent: unknown[] = [];
  class FakeSocket {
    static CLOSED = 3;
    static CONNECTING = 0;
    static OPEN = 1;
    onclose: (() => void) | null = null;
    onmessage: ((event: { data: string }) => void) | null = null;
    onopen: (() => void) | null = null;
    readyState = 0;

    constructor() {
      // oxlint-disable-next-line typescript/no-this-alias -- the test plays the server of the newest one.
      current = this;
    }

    close() {
      this.readyState = 3;
    }

    send(text: string) {
      const { data, id } = JSON.parse(text) as { data: unknown; id: string };
      if (id === chatsChannel.id) sent.push(data);
    }
  }
  vi.stubGlobal("WebSocket", FakeSocket);
  vi.stubGlobal("BroadcastChannel", undefined);
  vi.stubEnv("VITNODE_EMBEDDED_WEBSOCKET", "true");
  const socket = (): FakeSocket => {
    if (!current) throw new Error("No socket was opened.");

    return current;
  };

  return {
    drop: () => {
      act(() => {
        socket().readyState = 3;
        socket().onclose?.();
      });
    },
    open: () => {
      act(() => {
        socket().readyState = 1;
        socket().onopen?.();
      });
    },
    push: message => {
      events += 1;
      const data = { eventId: `event-${events}`, ...message };
      act(() => {
        socket().onmessage?.({
          data: JSON.stringify({ data, id: chatsChannel.id }),
        });
      });
    },
    sent,
  };
};
