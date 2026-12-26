import { z } from "@hono/zod-openapi";
import { core_users_deletions as deletions } from "@vitnode/api/database/account-deletions";
import {
  core_reactions as reactions,
  core_reactions_entries as entries,
} from "@vitnode/api/database/reactions";
import { core_user_blocks as blocks } from "@vitnode/api/database/user-blocks";
import { core_users as users } from "@vitnode/api/database/users";
import { OPEN_ACCOUNT_DELETION_STATUSES } from "@vitnode/api/lib/account-deletion/requests";
import {
  and,
  count,
  desc,
  eq,
  gt,
  gte,
  inArray,
  isNull,
  sql,
} from "drizzle-orm";

import { buildRoute } from "@/api/builders";
import { topicRef } from "@/content/refs";
import { forum_comments as comments } from "@/database/comments";
import { forum_topic_solutions as solutions } from "@/database/solutions";
import { forum_topics as topics } from "@/database/topics";
import { FORUM_FEED_TOP_WINDOWS } from "@/feed-sorts";
import { metrics, ranked } from "@/leaderboards";
import { manifest } from "@/manifest.gen";

import { TOP_WINDOW_INTERVALS } from "../lib/feed";
import { json } from "../lib/json-response";
import { publicTopic } from "../lib/public-condition";
import {
  effectiveSolutionsQuery,
  solutionForumIds,
} from "../lib/solution-eligibility";
import { readableForumIds } from "./list-forum-stats.route";

const member = z.object({
  id: z.number().int(),
  name: z.string(),
  nameCode: z.string(),
  score: z.number(),
  rank: z.number().int(),
});

export const leaderboardRoute = buildRoute({
  route: {
    method: "get",
    path: "/leaderboards",
    description: "The top 25 members in forums this viewer can read.",
    request: {
      query: z.object({
        metric: z.enum(metrics),
        period: z.enum(FORUM_FEED_TOP_WINDOWS),
      }),
    },
    responses: { 200: json(z.array(member), "Ranked members, with ties") },
  },
  handler: async c => {
    const { metric, period } = c.req.valid("query");
    const db = c.get("db");
    const viewerId = c.get("user")?.id;
    const headers = { "Cache-Control": "private, no-store" };
    const [allowed, enabled] = await Promise.all([
      readableForumIds(c),
      metric === "solutions" ? solutionForumIds(c) : undefined,
    ]);
    if (allowed?.size === 0) return c.json([], 200, headers);
    const from =
      period === "all"
        ? null
        : sql`now() - cast(${TOP_WINDOW_INTERVALS[period]} as interval)`;
    const pendingDeletion = and(
      eq(deletions.userId, users.id),
      inArray(deletions.status, OPEN_ACCOUNT_DELETION_STATUSES),
    );
    const ignored = viewerId
      ? and(eq(blocks.userId, viewerId), eq(blocks.blockedUserId, users.id))
      : sql`false`;
    const eligible = and(isNull(deletions.id), isNull(blocks.userId));
    const profile = {
      id: users.id,
      name: users.name,
      nameCode: users.nameCode,
    };
    // Always scope before aggregating, never filter an already ranked list.
    if (enabled) {
      const visible = new Set(
        [...enabled].filter(id => !allowed || allowed.has(id)),
      );
      if (!visible.size) return c.json([], 200, headers);
      const effective = effectiveSolutionsQuery(db, { forumIds: visible }).as(
        "visible_answers",
      );
      const rows = await db
        .select({ ...profile, score: count() })
        .from(effective)
        .innerJoin(solutions, eq(solutions.topicId, effective.topicId))
        .innerJoin(comments, eq(comments.id, effective.commentId))
        .innerJoin(users, eq(users.id, comments.author))
        .leftJoin(deletions, pendingDeletion)
        .leftJoin(blocks, ignored)
        .where(
          and(eligible, from ? gte(solutions.selectedAt, from) : undefined),
        )
        .groupBy(users.id)
        .orderBy(desc(count()), users.id)
        .limit(25);
      return c.json(ranked(rows), 200, headers);
    }
    const visibleTopic = and(
      publicTopic(),
      allowed ? inArray(topics.forum, [...allowed]) : undefined,
    );
    if (metric === "points") {
      const points = sql<number>`sum(${reactions.points})`.mapWith(Number);
      const rows = await db
        .select({ ...profile, score: points })
        .from(entries)
        .innerJoin(reactions, eq(reactions.id, entries.reactionId))
        .innerJoin(
          topics,
          eq(entries.targetId, sql`cast(${topics.id} as varchar)`),
        )
        .innerJoin(
          users,
          and(
            eq(users.id, entries.targetAuthorId),
            eq(users.id, topics.author),
          ),
        )
        .leftJoin(deletions, pendingDeletion)
        .leftJoin(blocks, ignored)
        .where(
          and(
            eligible,
            visibleTopic,
            eq(entries.pluginId, manifest.id),
            eq(entries.targetType, topicRef.id),
            eq(reactions.enabled, true),
            from ? gte(entries.createdAt, from) : undefined,
          ),
        )
        .groupBy(users.id)
        .having(gt(points, 0))
        .orderBy(desc(points), users.id)
        .limit(25);
      return c.json(ranked(rows), 200, headers);
    }
    const rows = await db
      .select({ ...profile, score: count() })
      .from(topics)
      .innerJoin(users, eq(users.id, topics.author))
      .leftJoin(deletions, pendingDeletion)
      .leftJoin(blocks, ignored)
      .where(
        and(
          eligible,
          visibleTopic,
          from ? gte(topics.publishedAt, from) : undefined,
        ),
      )
      .groupBy(users.id)
      .orderBy(desc(count()), users.id)
      .limit(25);
    return c.json(ranked(rows), 200, headers);
  },
});
