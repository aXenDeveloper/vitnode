import type { Context } from "hono";

import { z } from "zod";

import { buildQueueTask } from "@/api/builders";

import type { Db } from "./viewer";

import { deliverChange } from "./deliver";

const CONVERSATIONS_PER_TASK = 100;

export const announceChangesTask = buildQueueTask({
  name: "announce-changes",
  description:
    "Has open chats read their messages again after a member's account was erased",
  payload: z.object({
    conversationIds: z
      .array(z.number().int().positive())
      .min(1)
      .max(CONVERSATIONS_PER_TASK),
  }),
  handler: async (c, { conversationIds }) => {
    for (const conversationId of conversationIds) {
      await deliverChange(c, { conversationId, isNew: false, isReload: true });
    }
  },
});

/** Queues the news with the change itself, for one whose commit is out of this plugin's sight. */
export const queueAnnouncement = async (
  c: Context,
  tx: Db,
  conversationIds: readonly number[],
): Promise<void> => {
  const ids = [...new Set(conversationIds)];
  for (let start = 0; start < ids.length; start += CONVERSATIONS_PER_TASK) {
    await c
      .get("queue")
      .dispatch(
        announceChangesTask,
        { conversationIds: ids.slice(start, start + CONVERSATIONS_PER_TASK) },
        { tx },
      );
  }
};
