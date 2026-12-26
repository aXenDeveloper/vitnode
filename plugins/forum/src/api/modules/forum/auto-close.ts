import type { PgColumn } from "drizzle-orm/pg-core";

import {
  contentPublicStateOf,
  emitContentEvent,
} from "@vitnode/api/content/server";
import { core_content_activity as activity } from "@vitnode/api/database/content-activity";
import { core_content_containers as forums } from "@vitnode/api/database/content-containers";
import { buildCron } from "@vitnode/api/lib/cron";
import { and, eq, inArray, isNull, lte, notExists, sql } from "drizzle-orm";

import { forumRef, topicRef } from "@/content/refs";
import { forum_comments as comments } from "@/database/comments";
import { forum_topic_pins as pins } from "@/database/pins";
import { forum_topics as topics, topicContent } from "@/database/topics";
import { manifest } from "@/manifest.gen";

import { publicComment, publicTopic } from "./lib/public-condition";

// No interval for absent, disabled or malformed settings. A new forum
// does not silently opt in when its parent is edited.
export const autoCloseDays = (setting: unknown) => {
  switch (setting) {
    case "week":
      return 7;
    case "month":
      return 30;
    case "quarter":
      return 90;
    case "year":
      return 365;
    default:
      return null;
  }
};

const columns = topicContent.columns as Record<string, PgColumn>;

export const autoCloseCron = buildCron({
  name: "auto-close",
  description: "Close inactive topics in forums with automatic closing enabled",
  schedule: "*/15 * * * *",
  handler: async c => {
    const db = c.get("db");
    const configured = await db
      .select({ id: forums.id, metadata: forums.metadata })
      .from(forums)
      .where(
        and(
          eq(forums.definitionId, forumRef.id),
          eq(forums.pluginId, manifest.id),
          sql`${forums.metadata} ? 'autoClose' and ${forums.metadata}->>'autoClose' <> 'off'`,
        ),
      );
    const groups = new Map<number, number[]>();
    for (const forum of configured) {
      const days = autoCloseDays(forum.metadata.autoClose);
      if (!days) continue;
      const ids = groups.get(days) ?? [];
      ids.push(forum.id);
      groups.set(days, ids);
    }

    for (const [days, ids] of groups) {
      const cutoff = new Date(Date.now() - days * 86_400_000);
      const closedAt = new Date();
      const closed = await db.transaction(async tx => {
        const idle = and(
          inArray(topics.forum, ids),
          isNull(columns.closedAt),
          publicTopic(),
          lte(topics.publishedAt, cutoff),
          notExists(
            tx
              .select({ id: pins.topicId })
              .from(pins)
              .where(eq(pins.topicId, topics.id)),
          ),
          notExists(
            tx
              .select({ id: comments.id })
              .from(comments)
              .where(
                and(
                  eq(comments.topic, topics.id),
                  publicComment(),
                  sql`${comments.publishedAt} > ${cutoff.toISOString()}::timestamp`,
                ),
              ),
          ),
          notExists(
            tx
              .select({ id: activity.id })
              .from(activity)
              .where(
                and(
                  eq(activity.contentTypeId, topicRef.id),
                  eq(activity.action, "reopened"),
                  eq(activity.pluginId, "@vitnode/core"),
                  eq(activity.itemId, sql`${topics.id}::text`),
                  sql`${activity.createdAt} > ${cutoff.toISOString()}::timestamp`,
                ),
              ),
          ),
        );
        const batch = await tx
          .select({ id: topics.id })
          .from(topics)
          .where(idle)
          .orderBy(topics.publishedAt, topics.id)
          .limit(25)
          .for("update", { skipLocked: true });
        if (!batch.length) return [];
        // Check for replies again after acquiring the topic locks.
        return await tx
          .update(topics)
          .set({
            ...{ closedAt, closedBy: null },
            updatedAt: sql`${topics.updatedAt}`,
          })
          .where(
            and(
              inArray(
                topics.id,
                batch.map(row => row.id),
              ),
              idle,
            ),
          )
          .returning();
      });

      for (const row of closed) {
        await emitContentEvent(
          c,
          topicContent.definition,
          "closed",
          {
            actorUserId: null,
            closedAt,
            contentId: row.id,
          },
          {
            pluginId: manifest.id,
            publicState: contentPublicStateOf(
              topicContent.definition,
              row,
              row,
            ),
            row,
          },
        );
      }
    }
  },
});
