import type { Context } from "hono";

import { z } from "@hono/zod-openapi";
import {
  CONTENT_PERMISSIONS,
  CONTENT_SERIAL_MAX,
  contentPublicListTag,
} from "@vitnode/api/content";
import {
  canModerateContent,
  createContentAccess,
  isContentBaseRowPublic,
  recordContentActivity,
  resolveContentRowContainer,
} from "@vitnode/api/content/server";
import { invalidatePageCacheTags } from "@vitnode/api/lib/page-cache";
import { eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import { buildRoute } from "@/api/builders";
import {
  forumTopicPinnedEvent,
  forumTopicUnpinnedEvent,
} from "@/api/event-definitions";
import { invalidateForumPins } from "@/api/lib/stats-cache";
import { forum_topic_pins } from "@/database/pins";
import { topicContent } from "@/database/topics";
import { manifest } from "@/manifest.gen";

import { json } from "../lib/json-response";
import { writeTopicPin } from "../lib/pins";

const PRIVATE = { "Cache-Control": "private, no-store" };

const zodParams = z.object({
  id: z.coerce
    .number()
    .int()
    .positive()
    .max(CONTENT_SERIAL_MAX)
    .openapi({ example: 1 }),
});

const zodPinState = z.object({
  /** Whether the viewer may pin and unpin this topic. */
  canPin: z.boolean(),
  pinned: z.boolean(),
});

/**
 * The topic, whether it is pinned, and whether the viewer may pin it: a
 * moderator holding the topic's `can_edit` for its forum (or above it), the
 * same grant that lets them edit any topic there. `null` when there is no
 * such topic, or the viewer could not see it anyway: the forum's read rules
 * come first, moderators included.
 */
const loadPinAccess = async (c: Context, id: number) => {
  const db = c.get("db");
  const topics = topicContent.table;
  const [row] = await db
    .select({
      forum: topics.forum,
      hiddenAt: topics.hiddenAt,
      id: topics.id,
      pinnedAt: forum_topic_pins.pinnedAt,
      publishedAt: topics.publishedAt,
      status: topics.status,
    })
    .from(topics)
    .leftJoin(forum_topic_pins, eq(forum_topic_pins.topicId, topics.id))
    .where(eq(topics.id, id))
    .limit(1);
  if (!row) return null;
  if (!(await createContentAccess(c).canRecord(topicContent, id, "read"))) {
    return null;
  }

  const container = await resolveContentRowContainer(
    c,
    db,
    topicContent.definition,
    row,
  );
  const canPin = await canModerateContent(c, {
    container,
    definition: topicContent.definition,
    permission: CONTENT_PERMISSIONS.edit,
    pluginId: manifest.id,
  });
  // Only moderators learn anything about a topic readers cannot see.
  if (!canPin && !isContentBaseRowPublic(row)) return null;

  return { canPin, forumId: row.forum, pinned: row.pinnedAt !== null };
};

/** Whether a topic is pinned, and whether the viewer may change that. */
export const topicPinRoute = buildRoute({
  route: {
    method: "get",
    path: "/topics/{id}/pin",
    description:
      "Whether a topic is pinned to the top of its forum, and whether the viewer may pin or unpin it",
    request: { params: zodParams },
    responses: {
      200: json(zodPinState, "The topic's pin state"),
      400: { description: "Invalid topic id" },
      404: { description: "No topic the viewer may see" },
    },
  },
  handler: async c => {
    const access = await loadPinAccess(c, c.req.valid("param").id);
    if (!access) throw new HTTPException(404, { message: "Topic not found." });

    return c.json(
      // Pinned is no secret: the forum's own feed lists the topic on top.
      { canPin: access.canPin, pinned: access.pinned },
      200,
      PRIVATE,
    );
  },
});

/**
 * Pins a topic to the top of its forum's feed, or unpins it, as a moderator
 * with `can_edit` on topics in that forum. Saving the state the topic already
 * has changes nothing and emits nothing.
 */
export const updateTopicPinRoute = buildRoute({
  route: {
    method: "put",
    path: "/topics/{id}/pin",
    description:
      "Pin a topic to the top of its forum, or unpin it, as a moderator who may edit topics there",
    request: {
      params: zodParams,
      body: {
        content: {
          "application/json": { schema: z.object({ pinned: z.boolean() }) },
        },
        required: true,
      },
    },
    responses: {
      200: json(zodPinState, "The topic's new pin state"),
      400: { description: "Invalid topic id or body" },
      401: { description: "Not signed in" },
      403: { description: "Not a moderator of the topic's forum" },
      404: { description: "No topic the viewer may see" },
    },
  },
  handler: async c => {
    const user = c.get("user");
    if (!user) throw new HTTPException(401);
    const { id } = c.req.valid("param");
    const { pinned } = c.req.valid("json");

    const access = await loadPinAccess(c, id);
    if (!access) throw new HTTPException(404, { message: "Topic not found." });
    if (!access.canPin) throw new HTTPException(403);

    // Two moderators may click at once: only the write that changed it counts.
    const changed =
      access.pinned !== pinned &&
      (await c.get("db").transaction(async tx => {
        if (pinned) {
          return await writeTopicPin(c, tx, { actorId: user.id, topicId: id });
        }
        const [removed] = await tx
          .delete(forum_topic_pins)
          .where(eq(forum_topic_pins.topicId, id))
          .returning({ topicId: forum_topic_pins.topicId });
        if (!removed) return false;

        // The timeline under the topic's replies; its cache goes with the
        // topics' public list below.
        await recordContentActivity(c, {
          action: "unpinned",
          actorId: user.id,
          contentTypeId: topicContent.definition.id,
          itemId: id,
          pluginId: manifest.id,
          tx,
        });

        return true;
      }));

    if (changed) {
      // Only feeds that include this forum rank its pins. Shared feed
      // pages are tagged with the topics' public list.
      await invalidateForumPins(c, access.forumId);
      await invalidatePageCacheTags(
        [contentPublicListTag(topicContent.definition.id)],
        { mode: "soft" },
      );
      await c
        .get("events")
        .emit(pinned ? forumTopicPinnedEvent : forumTopicUnpinnedEvent, {
          actorId: user.id,
          forumId: access.forumId,
          topicId: id,
        });
    }

    return c.json({ canPin: true, pinned }, 200, PRIVATE);
  },
});
