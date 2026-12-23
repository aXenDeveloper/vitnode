import type { PgColumn } from "drizzle-orm/pg-core";
import type { Context } from "hono";

import { z } from "@hono/zod-openapi";
import {
  contentPublicItemTag,
  contentPublicListTag,
  zodContentPublicAttribution,
  zodContentPublicPerson,
} from "@vitnode/api/content";
import {
  contentContainerScopeResources,
  createContentAccess,
  isContentBaseRowPublic,
  recordContentActivity,
  resolveContentRowContainer,
} from "@vitnode/api/content/server";
import { resolveStaffPermissions } from "@vitnode/api/lib/check-staff-permission";
import { invalidatePageCacheTags } from "@vitnode/api/lib/page-cache";
import { hasStaffPermission } from "@vitnode/api/lib/staff-permission";
import { and, eq, inArray, isNotNull, sql } from "drizzle-orm";

import {
  forumTopicSolutionClearedEvent,
  forumTopicSolutionSelectedEvent,
} from "@/api/event-definitions";
import { forumSolutionNotification } from "@/api/lib/solution-notification";
import { invalidateForumStats } from "@/api/lib/stats-cache";
import { forumRef } from "@/content/refs";
import { commentContent } from "@/database/comments";
import { forum_topic_solutions } from "@/database/solutions";
import { topicContent } from "@/database/topics";
import { manifest } from "@/manifest.gen";

import { excerptOf } from "./feed-replies";
import {
  isEligibleAnswer,
  loadEffectiveSolutions,
  readSolutionForumIds,
  solutionForumIds,
} from "./solution-eligibility";
import {
  decideSolutionChange,
  isAllowedAnswerAuthor,
  solutionRole,
} from "./solution-policy";
import { iso } from "./stats";

/** How long the plain-text excerpt in a topic's solution summary may be. */
export const SOLUTION_EXCERPT_LENGTH = 240;

/** One topic's solution as every reader sees it. Shared-cache safe. */
export const zodTopicSolution = z.object({
  /** Whether the topic's forum takes solutions. */
  enabled: z.boolean(),
  solution: z
    .object({
      author: zodContentPublicPerson.nullable(),
      authorAttribution: zodContentPublicAttribution.nullable(),
      commentId: z.number(),
      /** A short plain-text excerpt of the reply. */
      excerpt: z.string(),
      publishedAt: z.string().nullable(),
      /** When it was marked as the solution. */
      selectedAt: z.string(),
      /** The reply's slug; its permalink is `/forum/comments/{slug}`. */
      slug: z.string(),
    })
    .nullable(),
});

export type TopicSolution = z.infer<typeof zodTopicSolution>;

/** What the viewer may do with a topic's solution. Private. */
export const zodSolutionControls = z.object({
  /** May choose, replace or clear the answer right now. */
  canManage: z.boolean(),
  /** Acts as a moderator: replacements and clears are logged. */
  moderator: z.boolean(),
  /** The stored answer the viewer would replace, `null` when none. */
  commentId: z.number().nullable(),
  /** Send it back as `expectedVersion`; `0` before the first choice. */
  version: z.number().int(),
});

export type SolutionControls = z.infer<typeof zodSolutionControls>;

interface TopicRow extends Record<string, unknown> {
  author: null | number;
  closedAt: Date | null | string;
  forum: number;
  id: number;
  title: string;
}

const topicSelection = () => {
  const topics = topicContent.table;
  // `close: true` adds the column; the table type does not list it.
  const { closedAt } = topicContent.columns as Record<string, PgColumn>;

  return {
    author: topics.author,
    closedAt: closedAt as typeof topics.publishedAt,
    forum: topics.forum,
    hiddenAt: topics.hiddenAt,
    id: topics.id,
    publishedAt: topics.publishedAt,
    status: topics.status,
    title: topics.title,
  };
};

type Database = Parameters<typeof resolveContentRowContainer>[1];

/** Whether the signed-in user holds `can_manage_solutions` for the topic's forum. */
const isSolutionModerator = async (
  c: Context,
  db: Database,
  row: TopicRow,
): Promise<boolean> => {
  const user = c.get("user");
  if (!user) return false;
  const container = await resolveContentRowContainer(
    c,
    db,
    topicContent.definition,
    row,
  );
  if (!container) return false;
  const set = await resolveStaffPermissions(c, { type: "moderator", user });

  return contentContainerScopeResources(container.chain).some(id =>
    hasStaffPermission(set, {
      module: "solutions",
      permission: "can_manage_solutions",
      plugin: manifest.id,
      resource: { family: forumRef.id, id },
    }),
  );
};

/** A public topic the viewer may read, or `null` (a `404`). */
export const loadSolutionTopic = async (
  c: Context,
  topicId: number,
): Promise<null | TopicRow> => {
  const [row] = await c
    .get("db")
    .select(topicSelection())
    .from(topicContent.table)
    .where(eq(topicContent.table.id, topicId))
    .limit(1);
  if (!row || !isContentBaseRowPublic(row)) return null;
  const access = createContentAccess(c);
  if (!(await access.canRecord(topicContent, topicId, "read"))) return null;

  return row;
};

/**
 * A topic's effective solution with a short excerpt, its author and slug -
 * read with the viewer's access, so a reply they cannot see is never named.
 * One read of the answer by id; the thread itself is not loaded.
 */
export const readTopicSolution = async (
  c: Context,
  topic: { forum: number; id: number },
): Promise<TopicSolution> => {
  const forumIds = await solutionForumIds(c);
  const enabled = forumIds.has(topic.forum);
  if (!enabled) return { enabled, solution: null };

  const commentId = (await loadEffectiveSolutions(c, [topic.id])).get(topic.id);
  if (commentId === undefined) return { enabled, solution: null };

  const service = commentContent.publicService?.(c);
  const [selected, found] = await Promise.all([
    c
      .get("db")
      .select({ selectedAt: forum_topic_solutions.selectedAt })
      .from(forum_topic_solutions)
      .where(eq(forum_topic_solutions.topicId, topic.id))
      .limit(1),
    service?.findManyByIds ? service.findManyByIds([commentId]) : [],
  ]);
  const comment = found.at(0);
  const selectedAt = iso(selected.at(0)?.selectedAt ?? null);
  if (!comment || !selectedAt) return { enabled, solution: null };

  return {
    enabled,
    solution: {
      author: comment.author,
      authorAttribution: comment.authorAttribution,
      commentId: comment.id,
      excerpt: excerptOf(comment.body, SOLUTION_EXCERPT_LENGTH),
      publishedAt: iso(comment.publishedAt),
      selectedAt,
      slug: comment.slug,
    },
  };
};

/** The viewer's controls for one readable topic. */
export const readSolutionControls = async (
  c: Context,
  topic: TopicRow,
): Promise<SolutionControls> => {
  const db = c.get("db");
  const user = c.get("user");
  const [stored] = await db
    .select({
      commentId: forum_topic_solutions.commentId,
      version: forum_topic_solutions.version,
    })
    .from(forum_topic_solutions)
    .where(eq(forum_topic_solutions.topicId, topic.id))
    .limit(1);
  const effective = (await loadEffectiveSolutions(c, [topic.id])).get(topic.id);
  const base = {
    commentId: effective ?? null,
    version: stored?.version ?? 0,
  };
  const forums = await solutionForumIds(c);
  if (!user || !forums.has(topic.forum)) {
    return { ...base, canManage: false, moderator: false };
  }

  const isModerator = await isSolutionModerator(c, db, topic);
  const role = solutionRole({
    closed: topic.closedAt !== null,
    isModerator,
    isOwner: topic.author === user.id,
  });

  return {
    ...base,
    canManage: role !== "none",
    moderator: role === "moderator",
  };
};

export type SolutionChangeResult =
  | { code: string; kind: "forbidden" }
  | { controls: SolutionControls; kind: "conflict" }
  | { controls: SolutionControls; kind: "done" }
  | { kind: "ineligible" }
  | { kind: "not_found" }
  | { kind: "unauthenticated" };

interface Change {
  actorId: number;
  byModerator: boolean;
  commentId: null | number;
  forumId: number;
  previousCommentId: null | number;
  title: string;
  topicId: number;
  version: number;
}

/**
 * Sets, replaces or clears a topic's solution in one transaction: the topic
 * row is locked for update, the candidate reply is locked for share (so a
 * hide waits and its cleanup sees this choice), the forum's setting, the
 * actor's role and the expected version are read inside it. Choosing the
 * reply that is already the answer, or clearing an empty one, is a no-op
 * whatever version was sent. Effects run only after the commit.
 */
export const changeTopicSolution = async (
  c: Context,
  {
    commentId,
    expectedVersion,
    topicId,
  }: {
    /** The new answer, or `null` to clear it. */
    commentId: null | number;
    /** The version the client last saw; `0` when there was none. */
    expectedVersion: number;
    topicId: number;
  },
): Promise<SolutionChangeResult> => {
  const user = c.get("user");
  if (!user) return { kind: "unauthenticated" };
  // A reader who cannot see the topic learns nothing about it.
  if (!(await loadSolutionTopic(c, topicId))) return { kind: "not_found" };

  const db = c.get("db");
  const outcome = await db.transaction(async tx => {
    const [topic] = await tx
      .select(topicSelection())
      .from(topicContent.table)
      .where(eq(topicContent.table.id, topicId))
      .for("update");
    if (!topic || !isContentBaseRowPublic(topic)) {
      return { kind: "not_found" } as const;
    }
    // One connection under the topic's lock: these reads run in order.
    const forums = await readSolutionForumIds(tx);
    // react-doctor-disable-next-line react-doctor/server-sequential-independent-await
    const isModerator = await isSolutionModerator(c, tx, topic);
    const closed = topic.closedAt !== null;
    const role = solutionRole({
      closed,
      isModerator,
      isOwner: topic.author === user.id,
    });
    const [stored] = await tx
      .select({
        commentId: forum_topic_solutions.commentId,
        version: forum_topic_solutions.version,
      })
      .from(forum_topic_solutions)
      .where(eq(forum_topic_solutions.topicId, topicId))
      .limit(1);
    const current = {
      commentId: stored?.commentId ?? null,
      version: stored?.version ?? 0,
    };
    const controls = (commentIdNow: null | number, version: number) => ({
      canManage: true,
      commentId: commentIdNow,
      moderator: role === "moderator",
      version,
    });

    const decision = decideSolutionChange({
      closed,
      current,
      expectedVersion,
      forumEnabled: forums.has(topic.forum),
      requested: commentId,
      role,
      starterIsActor: topic.author === user.id,
    });
    if (decision.kind === "forbidden") return decision;
    if (decision.kind === "noop") {
      return {
        controls: controls(current.commentId, current.version),
        kind: "done",
      } as const;
    }
    if (decision.kind === "conflict") {
      return {
        controls: controls(current.commentId, current.version),
        kind: "conflict",
      } as const;
    }

    if (commentId !== null) {
      // Locked for share: a hide of this reply waits for the commit, so its
      // cleanup listener sees (and clears) this choice.
      const [candidate] = await tx
        .select({ author: commentContent.table.author })
        .from(commentContent.table)
        .where(
          and(
            eq(commentContent.table.id, commentId),
            eq(commentContent.table.topic, topicId),
          ),
        )
        .for("share");
      if (
        !candidate ||
        !isAllowedAnswerAuthor({
          answerAuthorId: candidate.author,
          starterId: topic.author,
        }) ||
        !(await isEligibleAnswer(tx, { commentId, topicId }))
      ) {
        return { kind: "ineligible" } as const;
      }
    }

    const { version } = decision;
    const values = {
      commentId,
      selectedAt: new Date(),
      selectedById: user.id,
      version,
    };
    await tx
      .insert(forum_topic_solutions)
      .values({ ...values, topicId })
      .onConflictDoUpdate({
        set: values,
        target: forum_topic_solutions.topicId,
      });

    // Everyone reading the topic sees who chose or removed its answer.
    await recordContentActivity(c, {
      action: commentId === null ? "solution_cleared" : "solution_selected",
      actorId: user.id,
      contentTypeId: topicContent.definition.id,
      data: { commentId: commentId ?? current.commentId },
      itemId: topicId,
      pluginId: manifest.id,
      tx,
    });

    const change: Change = {
      actorId: user.id,
      byModerator: role === "moderator",
      commentId,
      forumId: topic.forum,
      previousCommentId: current.commentId,
      title: topic.title,
      topicId,
      version,
    };
    // Moderator corrections go to the moderator log, scoped to the forum.
    if (change.byModerator) {
      await c.get("audit").record(
        {
          action: `solution.${decision.action}`,
          area: "moderator",
          metadata: {
            commentId,
            previousCommentId: current.commentId,
            version,
          },
          pluginId: manifest.id,
          scope: { family: forumRef.id, id: topic.forum },
          target: { id: topicId, label: topic.title, type: "topic" },
        },
        { tx },
      );
    }

    return {
      change,
      controls: controls(commentId, version),
      kind: "changed",
    } as const;
  });

  if (outcome.kind === "changed") {
    await solutionChangeEffects(c, outcome.change);

    return { controls: outcome.controls, kind: "done" };
  }

  return outcome;
};

/** Expires every cached place a topic's solution shows. */
const expireSolutionCaches = async (
  c: Context,
  topicIds: number[],
): Promise<void> => {
  // The feed ranking and its Solved/Unsolved filters key on the stats
  // generation; topic pages and the solution route carry the topic's tag.
  await invalidateForumStats(c);
  await invalidatePageCacheTags(
    [
      contentPublicListTag(topicContent.definition.id),
      ...topicIds.map(id =>
        contentPublicItemTag(topicContent.definition.id, id),
      ),
    ],
    { mode: "soft" },
  );
};

/** Caches, the event and the answer author's notification, after the commit. */
const solutionChangeEffects = async (
  c: Context,
  change: Change,
): Promise<void> => {
  await expireSolutionCaches(c, [change.topicId]);
  const payload = {
    actorId: change.actorId,
    byModerator: change.byModerator,
    commentId: change.commentId,
    forumId: change.forumId,
    previousCommentId: change.previousCommentId,
    topicId: change.topicId,
    version: change.version,
  };
  await c
    .get("events")
    .emit(
      change.commentId === null
        ? forumTopicSolutionClearedEvent
        : forumTopicSolutionSelectedEvent,
      payload,
    );
  if (change.commentId === null) return;

  const [answer] = await c
    .get("db")
    .select({
      author: commentContent.table.author,
      slug: commentContent.table.slug,
    })
    .from(commentContent.table)
    .where(eq(commentContent.table.id, change.commentId))
    .limit(1);
  // Nobody to tell, or the starter answering themselves.
  if (!answer?.author || answer.author === change.actorId) return;

  await c.get("notifications").publish({
    actorId: change.actorId,
    data: {
      commentSlug: answer.slug,
      contentId: String(change.commentId),
      contentTypeId: commentContent.definition.id,
      rootId: String(change.topicId),
      topicTitle: change.title,
    },
    // One notice per reply and topic: choosing it again after a replace,
    // or a retried request, never notifies twice.
    idempotencyKey: `forum.solution:${change.topicId}:${change.commentId}`,
    recipients: [answer.author],
    subject: { id: change.commentId, type: "forum.comment" },
    type: forumSolutionNotification,
  });
};

/**
 * Clears every solution whose answer is one of `commentIds`, as the forum
 * itself, after the reply was hidden, unpublished, deleted or moved to
 * another topic. Readers stopped seeing it the moment that change committed;
 * this makes it final, so restoring the reply does not bring the solution
 * back. Emits `forum.topic.solution_cleared` for each topic.
 */
export const clearSolutionsForComments = async (
  c: Context,
  commentIds: number[],
): Promise<number> => {
  if (commentIds.length === 0) return 0;
  const db = c.get("db");
  const stored = await db
    .select({
      commentId: forum_topic_solutions.commentId,
      topicId: forum_topic_solutions.topicId,
    })
    .from(forum_topic_solutions)
    .where(inArray(forum_topic_solutions.commentId, commentIds));
  if (stored.length === 0) return 0;
  const previous = new Map(stored.map(row => [row.topicId, row.commentId]));

  const rows = await db
    .update(forum_topic_solutions)
    .set({
      commentId: null,
      selectedAt: new Date(),
      selectedById: null,
      version: sql`${forum_topic_solutions.version} + 1`,
    })
    .where(
      and(
        isNotNull(forum_topic_solutions.commentId),
        inArray(forum_topic_solutions.commentId, commentIds),
      ),
    )
    .returning({
      topicId: forum_topic_solutions.topicId,
      version: forum_topic_solutions.version,
    });
  if (rows.length === 0) return 0;

  const topics = await db
    .select({ forum: topicContent.table.forum, id: topicContent.table.id })
    .from(topicContent.table)
    .where(
      inArray(
        topicContent.table.id,
        rows.map(row => row.topicId),
      ),
    );
  const forumOf = new Map(topics.map(topic => [topic.id, topic.forum]));
  await expireSolutionCaches(
    c,
    rows.map(row => row.topicId),
  );
  // Independent topics: one event each, in no particular order.
  await Promise.all(
    rows.flatMap(row => {
      const forumId = forumOf.get(row.topicId);
      if (forumId === undefined) return [];

      return [
        c.get("events").emit(forumTopicSolutionClearedEvent, {
          actorId: null,
          byModerator: false,
          commentId: null,
          forumId,
          previousCommentId: previous.get(row.topicId) ?? null,
          topicId: row.topicId,
          version: row.version,
        }),
      ];
    }),
  );

  return rows.length;
};
