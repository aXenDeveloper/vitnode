import type {
  ContentDatabase,
  ContentHistoricalAction,
  ContentHistoricalMaintenance,
} from "@vitnode/api/content/server";
import type { Context } from "hono";

import { core_content_activity } from "@vitnode/api/database/content-activity";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";

import { writeTopicPin } from "@/api/modules/forum/lib/pins";
import { forum_topic_pins } from "@/database/pins";
import { topicContent } from "@/database/topics";
import { manifest } from "@/manifest.gen";

import {
  assertHistoryContext,
  assertMember,
  assertNotBefore,
  assertNotInFuture,
  lockMembers,
  lockTopic,
  parseHistory,
  topicMaintenance,
  writeHistory,
  zodAction,
  zodId,
} from "./shared";

/**
 * A pin of another system: `at` is when the topic was pinned, `by` the member
 * who did it, or `null` when nobody knows. The newest pin is listed first.
 */
export interface HistoricalPin extends ContentHistoricalAction {
  topicId: number;
}

/**
 * - `applied`: the topic is pinned. Dispatch `maintenance` in the same
 *   transaction.
 * - `unchanged`: it had this very pin already.
 * - `conflict`: nothing was written. `pinned` means that it has another pin,
 *   `unpinned` that somebody pinned it before and took the pin away, and
 *   `topic_gone` that there is no such topic.
 */
export type HistoricalPinResult =
  | { maintenance: ContentHistoricalMaintenance; status: "applied" }
  | { reason: "pinned" | "topic_gone" | "unpinned"; status: "conflict" }
  | { status: "unchanged" };

const inputSchema = z.strictObject({ ...zodAction, topicId: zodId });

/** Whether the topic's timeline has a pin or an unpin. */
const wasPinnedBefore = async (
  tx: ContentDatabase,
  topicId: number,
): Promise<boolean> => {
  const [entry] = await tx
    .select({ id: core_content_activity.id })
    .from(core_content_activity)
    .where(
      and(
        eq(core_content_activity.contentTypeId, topicContent.definition.id),
        eq(core_content_activity.itemId, String(topicId)),
        eq(core_content_activity.pluginId, manifest.id),
        inArray(core_content_activity.action, ["pinned", "unpinned"]),
      ),
    )
    .limit(1);

  return entry !== undefined;
};

/**
 * Pins a topic to the top of its forum with its original date, inside the
 * caller's transaction. For trusted server code, such as an import script: it
 * checks no permission. Server-only.
 *
 * The topic can be a draft or hidden, as for a moderator. The pin stays with it
 * when it moves to another forum. The timeline under its replies gets the entry,
 * dated `at`.
 *
 * A pin that exists is never replaced, and a topic that a moderator unpinned is
 * not pinned again, so repeating a call is safe.
 *
 * Nobody hears about it: no `forum.topic.pinned` event, and no Activity Logs
 * entry, which an ordinary pin doesn't write either.
 *
 * @throws {ForumHistoryError} Nothing was written.
 *
 * @example
 * ```ts
 * import { insertHistoricalPin } from "@vitnode/forum/api/history/pins";
 *
 * const pin = await insertHistoricalPin(c, tx, {
 *   at: pinnedAt,
 *   by: null,
 *   topicId,
 * });
 * if (pin.status === "applied") {
 *   await dispatchContentHistoricalMaintenance(c, [pin.maintenance], { tx });
 * }
 * ```
 */
export const insertHistoricalPin = async (
  c: Context,
  tx: ContentDatabase,
  input: HistoricalPin,
): Promise<HistoricalPinResult> => {
  assertHistoryContext(c, tx);
  const { at, by, topicId } = parseHistory(inputSchema, input);
  assertNotInFuture("at", at);

  // Members before the record, like every content write.
  const members = await lockMembers(tx, [by]);
  const topic = await lockTopic(tx, topicId);
  if (!topic) return { reason: "topic_gone", status: "conflict" };

  const [pin] = await tx
    .select({ pinnedAt: forum_topic_pins.pinnedAt })
    .from(forum_topic_pins)
    .where(eq(forum_topic_pins.topicId, topicId))
    .limit(1);
  if (pin) {
    return pin.pinnedAt.getTime() === at.getTime()
      ? { status: "unchanged" }
      : { reason: "pinned", status: "conflict" };
  }
  if (await wasPinnedBefore(tx, topicId)) {
    return { reason: "unpinned", status: "conflict" };
  }

  assertNotBefore("at", at, {
    date: topic.createdAt,
    name: 'the topic\'s "createdAt"',
  });
  assertMember(members, "by", by);

  await writeHistory(async () => {
    await writeTopicPin(c, tx, { actorId: by, at, topicId });
  });

  return { maintenance: topicMaintenance(topicId), status: "applied" };
};
