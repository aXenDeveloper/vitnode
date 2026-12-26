import type { ContentDatabase } from "@vitnode/api/content/server";
import type { PgColumn } from "drizzle-orm/pg-core";
import type { Context } from "hono";

import {
  CONTENT_PERMISSIONS,
  contentPublicItemTag,
  contentPublicListTag,
} from "@vitnode/api/content";
import { richTextExcerpt } from "@vitnode/api/content/rich-text";
import {
  canModerateContent,
  contentPlainWriteEffects,
  createContentAccess,
  createContentPublicWriteService,
  emitContentEvent,
  isContentBaseRowPublic,
  recordContentActivity,
  resolveContentRowContainer,
  throwContentPublicWriteError,
} from "@vitnode/api/content/server";
import { core_content_submissions as submissions } from "@vitnode/api/database/content-submissions";
import { invalidatePageCacheTags } from "@vitnode/api/lib/page-cache";
import { and, eq, inArray, sql } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import {
  forumTopicsMergedEvent,
  forumTopicSplitEvent,
} from "@/api/event-definitions";
import { forumRef } from "@/content/refs";
import {
  commentContent,
  forum_comments as comments,
} from "@/database/comments";
import { forum_polls } from "@/database/polls";
import { forum_topic_reads } from "@/database/reads";
import { forum_topic_solutions } from "@/database/solutions";
import { forum_topics as topics, topicContent } from "@/database/topics";
import { manifest } from "@/manifest.gen";

import { loadSolutionTopic } from "./solutions";

const pluginId = manifest.id;
const topicFields = topicContent.columns as Record<string, PgColumn>;
const commentFields = commentContent.columns as Record<string, PgColumn>;
const LIMIT = 100;

export type TopicChange = {
  expected: { id: number; version: number }[];
} & (
  | { action: "merge"; destinationId: number }
  | { action: "split"; roots: number[]; title: string; introduction: string }
);

const conflict = () => new HTTPException(409);

const authorize = async (
  c: Context,
  db: ContentDatabase,
  topic: { forum: number; id: number },
  merge: boolean,
) => {
  const container = await resolveContentRowContainer(
    c,
    db,
    topicContent.definition,
    topic,
  );
  if (!container) throw new HTTPException(403);
  const grant = { container, definition: topicContent.definition, pluginId };
  if (
    !(await canModerateContent(c, {
      ...grant,
      permission: CONTENT_PERMISSIONS.move,
    })) ||
    !(await canModerateContent(c, {
      ...grant,
      definition: commentContent.definition,
      permission: CONTENT_PERMISSIONS.edit,
    })) ||
    (merge &&
      !(await canModerateContent(c, {
        ...grant,
        permission: CONTENT_PERMISSIONS.close,
      })))
  ) {
    throw new HTTPException(403);
  }
};

const readSource = async (c: Context, id: number, merge: boolean) => {
  if (!c.get("user")) throw new HTTPException(401);
  const topic = await loadSolutionTopic(c, id);
  if (!topic) throw new HTTPException(404);
  await authorize(c, c.get("db"), topic, merge);
  return topic;
};

const readBranches = async (
  db: ContentDatabase,
  topicId: number,
  lock: boolean,
) => {
  const query = db
    .select({
      id: comments.id,
      parent: comments.parent,
      version: commentFields.version as typeof comments.id,
      publishedAt: comments.publishedAt,
      status: comments.status,
      hiddenAt: comments.hiddenAt,
    })
    .from(comments)
    .where(eq(comments.topic, topicId))
    .orderBy(comments.id)
    .limit(LIMIT + 1);
  const rows = lock ? await query.for("update") : await query;
  // Never expose an excerpt of a hidden ancestor, or let moving a branch
  // make a previously hidden descendant public.
  if (
    !rows.length ||
    rows.length > LIMIT ||
    !rows.every(row => isContentBaseRowPublic(row))
  )
    throw conflict();
  return rows;
};

/** A selection means a complete branch, even for replies not on the current page. */
export const selectBranches = (
  rows: { id: number; parent: null | number }[],
  roots: number[],
) => {
  const selected = new Set(roots);
  if (
    selected.size !== roots.length ||
    !roots.length ||
    !roots.every(id => rows.some(row => row.id === id && row.parent === null))
  )
    throw conflict();
  const byId = new Map(rows.map(row => [row.id, row]));
  const count = new Map(roots.map(id => [id, 0]));
  const ids: number[] = [];
  for (const row of rows) {
    let root = row;
    let depth = 0;
    while (root.parent !== null) {
      const parent = byId.get(root.parent);
      if (!parent || ++depth >= rows.length) throw conflict();
      root = parent;
    }
    if (!selected.has(root.id)) continue;
    ids.push(row.id);
    count.set(root.id, (count.get(root.id) ?? 0) + 1);
  }
  return { ids, count };
};

export const previewBranches = async (c: Context, id: number) => {
  await readSource(c, id, false);
  const db = c.get("db");
  const rows = await readBranches(db, id, false);
  const roots = rows.filter(row => row.parent === null).map(row => row.id);
  const { count } = selectBranches(rows, roots);
  const items = await db
    .select({
      id: comments.id,
      body: comments.body,
      hiddenAt: comments.hiddenAt,
      status: comments.status,
      publishedAt: comments.publishedAt,
    })
    .from(comments)
    .where(and(eq(comments.topic, id), inArray(comments.id, roots)))
    .orderBy(comments.id);
  if (
    items.length !== roots.length ||
    !items.every(row => isContentBaseRowPublic(row))
  )
    throw conflict();
  return {
    expected: rows.map(({ id: replyId, version }) => ({
      id: replyId,
      version,
    })),
    branches: items.map(item => ({
      id: item.id,
      count: count.get(item.id) ?? 1,
      excerpt: richTextExcerpt(item.body, 120),
    })),
  };
};

const transfer = async (
  c: Context,
  tx: ContentDatabase,
  source: { id: number; forum: number },
  destinationId: number,
  change: TopicChange,
  actorId: number,
) => {
  const merge = change.action === "merge";
  // A pair always locks in numeric order, even for opposite concurrent merges.
  const locked = await tx
    .select({
      id: topics.id,
      forum: topics.forum,
      title: topics.title,
      status: topics.status,
      hiddenAt: topics.hiddenAt,
      publishedAt: topics.publishedAt,
      closedAt: topicFields.closedAt as typeof topics.publishedAt,
    })
    .from(topics)
    .where(inArray(topics.id, merge ? [source.id, destinationId] : [source.id]))
    .orderBy(topics.id)
    .for("update");
  const from = locked.find(item => item.id === source.id);
  if (!from || from.forum !== source.forum || !isContentBaseRowPublic(from))
    throw conflict();
  await authorize(c, tx, from, merge);
  if (merge) {
    const target = locked.find(item => item.id === destinationId);
    if (
      !target ||
      !isContentBaseRowPublic(target) ||
      target.forum !== from.forum
    )
      throw new HTTPException(404);
    if (from.closedAt != null || target.closedAt != null) throw conflict();
    const [poll] = await tx
      .select({ id: forum_polls.id })
      .from(forum_polls)
      .where(eq(forum_polls.topicId, from.id))
      .limit(1);
    if (poll) throw conflict();
  }
  const rows = await readBranches(tx, source.id, true);
  if (
    rows.length !== change.expected.length ||
    rows.some(
      ({ id, version }, index) =>
        id !== change.expected[index]?.id ||
        version !== change.expected[index]?.version,
    )
  )
    throw conflict();
  const roots =
    change.action === "split"
      ? change.roots
      : rows.filter(row => row.parent === null).map(row => row.id);
  const { ids } = selectBranches(rows, roots);
  const [answer] = await tx
    .select({ id: forum_topic_solutions.commentId })
    .from(forum_topic_solutions)
    .where(eq(forum_topic_solutions.topicId, source.id))
    .limit(1);
  if (answer?.id != null && ids.includes(answer.id)) throw conflict();
  const [pending] = await tx
    .select({ id: submissions.id })
    .from(submissions)
    .where(
      and(
        eq(submissions.contentTypeId, commentContent.definition.id),
        inArray(submissions.itemId, ids.map(String)),
        eq(submissions.status, "pending"),
      ),
    )
    .limit(1);
  if (pending) throw conflict();

  // Every parent and its descendants change root in the same statement.
  // This is placement metadata, not a rewrite of the author's contribution.
  const moved = await tx
    .update(comments)
    .set({
      topic: destinationId,
      updatedAt: sql`${comments.updatedAt}`,
      version: sql`${commentFields.version} + 1`,
    })
    .where(and(eq(comments.topic, source.id), inArray(comments.id, ids)))
    .returning();
  if (moved.length !== ids.length) throw conflict();
  await tx
    .delete(forum_topic_reads)
    .where(eq(forum_topic_reads.topicId, source.id));

  const closedAt = merge ? new Date() : null;
  if (closedAt) {
    // The moderation columns are generated by the topic definition.
    const closure = {
      closedAt,
      closedBy: actorId,
      updatedAt: sql`${topics.updatedAt}`,
    };
    await tx.update(topics).set(closure).where(eq(topics.id, source.id));
  }
  const activity = {
    actorId,
    contentTypeId: topicContent.definition.id,
    pluginId,
    tx,
  };
  await recordContentActivity(c, {
    ...activity,
    action: merge ? "merged_into" : "split_to",
    itemId: source.id,
    data: { topicId: destinationId },
  });
  await recordContentActivity(c, {
    ...activity,
    action: merge ? "merged_from" : "split_from",
    itemId: destinationId,
    data: { topicId: source.id },
  });
  await c.get("audit").record(
    {
      action: merge ? "topic.merged" : "topic.split",
      area: "moderator",
      metadata: { destinationId, replyIds: ids },
      pluginId,
      scope: { family: forumRef.id, id: source.forum },
      target: { id: source.id, label: from.title, type: "topic" },
    },
    { tx },
  );

  return { closedAt, destinationId, moved };
};

/** Moves complete reply trees in one forum, retaining their IDs and permalinks. */
export const restructureTopic = async (
  c: Context,
  id: number,
  change: TopicChange,
) => {
  const user = c.get("user");
  if (!user) throw new HTTPException(401);
  const source = await readSource(c, id, change.action === "merge");
  const apply = async () => {
    if (change.action === "merge") {
      if (change.destinationId === id) throw conflict();
      if (
        !(await createContentAccess(c).canRecord(
          topicContent,
          change.destinationId,
          "read",
        ))
      )
        throw new HTTPException(404);
      return await c
        .get("db")
        .transaction(
          async tx =>
            await transfer(
              c,
              tx,
              source,
              change.destinationId,
              change,
              user.id,
            ),
        );
    }
    const results: Awaited<ReturnType<typeof transfer>>[] = [];
    try {
      await createContentPublicWriteService({
        c,
        model: topicContent,
        pluginId,
      }).create(
        {
          title: change.title,
          forum: source.forum,
          body: {
            type: "doc",
            content: [
              {
                type: "paragraph",
                content: [{ type: "text", text: change.introduction }],
              },
            ],
          },
        },
        {
          contribution: {
            write: async (tx, { decision, itemId }) => {
              // A draft topic would strand the moved replies in the approval queue.
              if (decision.status !== "published") throw conflict();
              results.push(
                await transfer(c, tx, source, Number(itemId), change, user.id),
              );
              return undefined;
            },
          },
        },
      );
    } catch (error) {
      if (error instanceof HTTPException) throw error;
      return throwContentPublicWriteError(error, {
        action: "create",
        contentTypeId: topicContent.definition.id,
      });
    }
    return results[0];
  };
  const { closedAt, destinationId, moved } = await apply();
  await invalidatePageCacheTags(
    [
      contentPublicListTag(topicContent.definition.id),
      contentPublicItemTag(topicContent.definition.id, id),
      contentPublicItemTag(topicContent.definition.id, destinationId),
    ],
    { mode: "hard" },
  );
  if (closedAt)
    await emitContentEvent(
      c,
      topicContent.definition,
      "closed",
      { contentId: id, actorUserId: user.id, closedAt },
      { pluginId },
    );
  for (let offset = 0; offset < moved.length; offset += 4) {
    await Promise.all(
      moved.slice(offset, offset + 4).map(
        async row =>
          await contentPlainWriteEffects(c, commentContent, {
            pluginId,
            row,
            operation: "update",
            changedFields: ["topic"],
          }),
      ),
    );
  }
  const payload = {
    actorId: user.id,
    forumId: source.forum,
    topicId: id,
    destinationId,
    replyCount: moved.length,
  };
  await c
    .get("events")
    .emit(closedAt ? forumTopicsMergedEvent : forumTopicSplitEvent, payload);
  return { destinationId, count: moved.length };
};
