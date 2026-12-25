import React from "react";

import type { ChatsRequestError } from "@/client/api";
import type {
  ChatFile,
  ChatMessage,
  SendMessageInput,
} from "@/contract/messages";

import { onViewerChange } from "@/client/viewer";

/** A message on its way to the server, or one that did not get there. */
export interface OutgoingMessage {
  clientId: string;
  createdAt: string;
  error: ChatsRequestError | null;
  files: ChatFile[];
  input: SendMessageInput;
  replyTo: ChatMessage["replyTo"];
  status: "failed" | "sending";
}

type Deliver = (input: SendMessageInput) => Promise<void>;

const EMPTY: readonly OutgoingMessage[] = [];
const queues = new Map<string, readonly OutgoingMessage[]>();
const running = new Map<string, Promise<void>>();
const listeners = new Set<() => void>();

const notify = () => {
  for (const listener of listeners) listener();
};

const write = (key: string, items: readonly OutgoingMessage[]) => {
  if (items.length > 0) queues.set(key, items);
  else queues.delete(key);
  notify();
};

const patch = (
  key: string,
  clientId: string,
  change: Partial<OutgoingMessage>,
) => {
  write(
    key,
    (queues.get(key) ?? EMPTY).map(item =>
      item.clientId === clientId ? { ...item, ...change } : item,
    ),
  );
};

/** Keyed by viewer, so a message never shows up under another account. */
export const outboxKey = (viewerId: number, conversationId: number) =>
  `${viewerId}:${conversationId}`;

const deliverNext = (key: string, clientId: string, deliver: Deliver) => {
  // One at a time per conversation, so messages arrive in the order written.
  const run = (running.get(key) ?? Promise.resolve()).then(async () => {
    const item = queues.get(key)?.find(entry => entry.clientId === clientId);
    if (!item) return;
    try {
      await deliver(item.input);
      discardOutgoing(key, clientId);
    } catch (error) {
      patch(key, clientId, {
        error: error as ChatsRequestError,
        status: "failed",
      });
    }
  });
  running.set(key, run);
};

/**
 * Queues a message and sends it. `deliver` must put the server's answer in the
 * thread before it resolves, so the optimistic row is replaced in one step.
 */
export const sendOutgoing = (
  key: string,
  message: Pick<OutgoingMessage, "files" | "input" | "replyTo">,
  deliver: Deliver,
) => {
  const { clientId } = message.input;
  write(key, [
    ...(queues.get(key) ?? EMPTY),
    {
      ...message,
      clientId,
      createdAt: new Date().toISOString(),
      error: null,
      status: "sending",
    },
  ]);
  deliverNext(key, clientId, deliver);
};

/** Sends a failed message again under the same client id, which the server deduplicates. */
export const retryOutgoing = (
  key: string,
  clientId: string,
  deliver: Deliver,
) => {
  patch(key, clientId, { error: null, status: "sending" });
  deliverNext(key, clientId, deliver);
};

export const discardOutgoing = (key: string, clientId: string) => {
  write(
    key,
    (queues.get(key) ?? EMPTY).filter(item => item.clientId !== clientId),
  );
};

/** Forgets everything unsent: after sign-out, or once access to a conversation is gone. */
export const clearOutbox = (key?: string) => {
  if (key === undefined) queues.clear();
  else queues.delete(key);
  notify();
};

onViewerChange(() => {
  clearOutbox();
});

const subscribe = (listener: () => void) => {
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
};

export const useOutgoing = (key: string): readonly OutgoingMessage[] =>
  React.useSyncExternalStore(
    subscribe,
    () => queues.get(key) ?? EMPTY,
    () => EMPTY,
  );
