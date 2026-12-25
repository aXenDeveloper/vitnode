import type { SQL } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import type { Context } from "hono";

import {
  publicationColumns,
  publishedCondition,
} from "@vitnode/api/content/server";
import { core_content_containers as containers } from "@vitnode/api/database/content-containers";
import { createRequestMemo } from "@vitnode/api/lib/request-scope";
import { and, asc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import { forumContainers } from "@/content/forums";
import { FORUM_COMMENT_MAX_DEPTH } from "@/content/refs";
import { resolveForumSolutions } from "@/content/solution-settings";
import { commentContent } from "@/database/comments";
import { forum_topic_solutions } from "@/database/solutions";
import { topicContent } from "@/database/topics";

import { publicTopic } from "./public-condition";

type Database = Pick<Context["var"]["db"], "select">;

const forumsMemo = createRequestMemo<Set<number>>();

/**
 * Reads every forum's `solutions` value with its parent and resolves
 * inheritance. Pass the transaction of a write so it sees the live tree.
 */
export const readSolutionForumIds = async (
  db: Database,
): Promise<Set<number>> => {
  const rows = await db
    .select({
      id: containers.id,
      mode: sql<unknown>`${containers.metadata} ->> 'solutions'`,
      parentId: containers.parentId,
    })
    .from(containers)
    .where(eq(containers.definitionId, forumContainers.id));

  return resolveForumSolutions(rows);
};

/**
 * The ids of forums whose topics take solutions, resolved once per request.
 * A forum tree is small; this is one indexed read.
 */
export const solutionForumIds = async (c: Context): Promise<Set<number>> =>
  await forumsMemo.get(
    c,
    "solution-forums",
    async () => await readSolutionForumIds(c.get("db")),
  );

const commentPublic = (table: object) =>
  publishedCondition(
    publicationColumns(
      commentContent.definition,
      table as unknown as Record<string, PgColumn>,
    ),
  );

/**
 * One aliased copy of the comments table per possible ancestor of the answer.
 * Replies nest at most {@link FORUM_COMMENT_MAX_DEPTH} deep, so this walks the
 * whole chain without a recursive query, and the last link has to be a root.
 */
const answer = alias(commentContent.table, "solution_answer");
// One type for every link, so the walk can hold any of them.
type CommentAlias = typeof answer;
const ancestors = Array.from(
  { length: FORUM_COMMENT_MAX_DEPTH },
  (_, index) =>
    alias(
      commentContent.table,
      `solution_parent_${index + 1}`,
    ) as unknown as CommentAlias,
);

/**
 * The single rule every reader-facing surface applies to a stored solution -
 * the topic summary, the comment badge, the feed badge, the Solved and
 * Unsolved filters and their counts, links and live updates:
 *
 * 1. the topic is public, in a forum with solutions on;
 * 2. the answer still belongs to that topic and is public (published, not
 *    hidden, not deleted);
 * 3. every comment above it is public too, up to the root.
 *
 * Anything else is treated as unsolved, even before the cleanup listeners
 * clear the row. Forum read access is the caller's: a feed keeps the forums
 * the viewer may read, a topic route has already resolved the topic.
 */
export const effectiveSolutionsQuery = (
  db: Database,
  {
    forumIds,
    topicIds,
  }: {
    forumIds: ReadonlySet<number>;
    /** Limits the scan; a subquery of ids or a list. */
    topicIds?: number[] | SQL;
  },
) => {
  const solutions = forum_topic_solutions;
  const topics = topicContent.table;
  const enabled = [...forumIds];

  let query = db
    .select({
      commentId: answer.id,
      topicId: solutions.topicId,
    })
    .from(solutions)
    .innerJoin(topics, eq(topics.id, solutions.topicId))
    .innerJoin(
      answer,
      and(eq(answer.id, solutions.commentId), eq(answer.topic, topics.id)),
    )
    .$dynamic();

  let child: CommentAlias = answer;
  for (const parent of ancestors) {
    query = query.leftJoin(parent, eq(parent.id, child.parent));
    child = parent;
  }

  return query.where(
    and(
      enabled.length > 0 ? inArray(topics.forum, enabled) : sql`false`,
      topicIds === undefined
        ? undefined
        : Array.isArray(topicIds)
          ? topicIds.length > 0
            ? inArray(solutions.topicId, topicIds)
            : sql`false`
          : inArray(solutions.topicId, topicIds),
      publicTopic(),
      commentPublic(answer),
      ...ancestors.map(parent => or(isNull(parent.id), commentPublic(parent))),
      // Deeper than the walk reaches: never trust what was not checked.
      isNull(child.parent),
    ),
  );
};

/**
 * The ids of topics with an effective solution, as a subquery for
 * `inArray`/`notInArray` - what the Solved and Unsolved feed filters use.
 */
export const solvedTopicIdsQuery = (
  db: Database,
  forumIds: ReadonlySet<number>,
) => {
  const rows = effectiveSolutionsQuery(db, { forumIds }).as("solved_topics");

  return db.select({ id: rows.topicId }).from(rows);
};

/** `topicId -> commentId` of the effective solutions among `topicIds`. */
export const loadEffectiveSolutions = async (
  c: Context,
  topicIds: number[],
): Promise<Map<number, number>> => {
  if (topicIds.length === 0) return new Map();
  const forumIds = await solutionForumIds(c);
  if (forumIds.size === 0) return new Map();
  const rows = await effectiveSolutionsQuery(c.get("db"), {
    forumIds,
    topicIds,
  });

  return new Map(rows.map(row => [row.topicId, row.commentId]));
};

/**
 * The publication dates, earliest first, of the replies matching `where` that
 * stand in public: the reply and every comment above it, up to the root, are
 * public. `where` may name a column of an enclosing query, so this also works
 * as a correlated subquery.
 */
export const visibleRepliesQuery = (
  db: Database,
  where: (reply: CommentAlias) => SQL | undefined,
) => {
  let query = db
    .select({ publishedAt: answer.publishedAt })
    .from(answer)
    .$dynamic();
  let child: CommentAlias = answer;
  for (const parent of ancestors) {
    query = query.leftJoin(parent, eq(parent.id, child.parent));
    child = parent;
  }

  return query
    .where(
      and(
        where(answer),
        commentPublic(answer),
        ...ancestors.map(parent =>
          or(isNull(parent.id), commentPublic(parent)),
        ),
        isNull(child.parent),
      ),
    )
    .orderBy(asc(answer.publishedAt), asc(answer.id));
};

/**
 * Whether one comment may become the solution of one topic: the same rule
 * as {@link effectiveSolutionsQuery}, for a candidate that is not stored yet.
 */
export const isEligibleAnswer = async (
  db: Database,
  { commentId, topicId }: { commentId: number; topicId: number },
): Promise<boolean> => {
  const [row] = await visibleRepliesQuery(db, reply =>
    and(eq(reply.id, commentId), eq(reply.topic, topicId)),
  ).limit(1);

  return row !== undefined;
};
