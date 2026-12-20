import type { Context } from "hono";

import { signalContentThreadExtension } from "@vitnode/api/content/server";
import { invalidatePageCacheTags } from "@vitnode/api/lib/page-cache";

import { commentRef } from "@/content/refs";
import { FORUM_POLL_LIVE_KEY } from "@/polls/read-contract";

/** What a topic page's cached HTML holds of a poll: its descriptor only. */
export const pollPageCacheTag = (topicId: number): string =>
  `forum-poll:${topicId}`;

/**
 * After a committed poll change: expire the cached topic pages that show the
 * poll's descriptor (only when it changed, not for a ballot), and tell open
 * topic pages to read the poll again. The signal goes to the topic's thread
 * room, which only readers allowed in the topic can join, and carries nothing
 * but its key. Best effort.
 */
export const afterPollChange = async (
  c: Context,
  { descriptor, topicId }: { descriptor: boolean; topicId: number },
): Promise<void> => {
  if (descriptor) {
    await invalidatePageCacheTags([pollPageCacheTag(topicId)], {
      mode: "soft",
    });
  }
  signalContentThreadExtension(
    { contentTypeId: commentRef.id, rootId: topicId },
    FORUM_POLL_LIVE_KEY,
  );
};
