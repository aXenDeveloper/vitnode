import type { Context } from "hono";

import type {
  ContentLiveResetReason,
  ContentLiveRoomRef,
} from "@/content/live/protocol";

import { runWithConcurrency } from "@/lib/run-with-concurrency";

import { broadcastContentLive } from "./broadcast";

const liveHook = <T>(propagateErrors = false) => {
  type Listener = (args: T) => Promise<void> | void;
  const listeners = new Set<Listener>();
  return {
    hasListeners: () => listeners.size > 0,
    on: (listener: Listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    emit: async (args: T) => {
      await Promise.all(
        [...listeners].map(async listener => {
          try {
            await listener(args);
          } catch (error) {
            if (propagateErrors) throw error;
            // oxlint-disable-next-line no-console
            console.error("Content live listener error:", error);
          }
        }),
      );
    },
  };
};

interface Room {
  c: Context;
  room: ContentLiveRoomRef;
}
const reset = liveHook<Room & { reason: ContentLiveResetReason }>();
const deleted = liveHook<{ c: Context; fileIds: number[] }>(true);
const single = liveHook<{ c: Context; fileId: number }>();

export const { on: onContentLiveUserLeft, emit: contentLiveUserLeft } =
  liveHook<Room & { userId: number }>();
export const onContentLiveReset = reset.on;
export const onContentLiveFilesDeleted = deleted.on;
export const onContentLiveFileDeleted = single.on;

export const resetContentLiveRecord = async (
  c: Context,
  room: ContentLiveRoomRef,
  reason: ContentLiveResetReason,
): Promise<void> => {
  await reset.emit({ c, reason, room });
  broadcastContentLive(room, { reason, room, type: "reset" });
};

export const contentLiveFileDeleted = async (
  c: Context,
  ids: Iterable<number> | number,
): Promise<void> => {
  const fileIds = typeof ids === "number" ? [ids] : [...ids];
  if (!fileIds.length) return;
  try {
    await deleted.emit({ c, fileIds });
  } finally {
    // A failed live patch must still notify legacy listeners in order.
    if (single.hasListeners())
      await runWithConcurrency(fileIds, 1, async fileId =>
        single.emit({ c, fileId }),
      );
  }
};
