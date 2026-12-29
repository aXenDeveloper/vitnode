import type {
  AnalyticsItemLabel,
  AnalyticsSection,
  AnalyticsViewer,
} from "@vitnode/api/analytics";
import type { SQL } from "drizzle-orm";
import type { Context } from "hono";

import { defineAnalyticsSource } from "@vitnode/api/analytics";
import {
  contentDeliveryInternalPath,
  parseContentIdOf,
} from "@vitnode/api/content";
import {
  contentAccessAllowedScopes,
  contentAccessCondition,
  createContentContainerService,
  findContentAccessFamily,
} from "@vitnode/api/content/server";
import { and, asc, eq, exists, inArray, sql } from "drizzle-orm";

import {
  publicComment,
  publicTopic,
} from "@/api/modules/forum/lib/public-condition";
import {
  eligibleAnswersQuery,
  solutionForumIds,
} from "@/api/modules/forum/lib/solution-eligibility";
import { forumContainers } from "@/content/forums";
import { commentContent } from "@/database/comments";
import { forum_topic_solutions } from "@/database/solutions";
import { topicContent } from "@/database/topics";
import { manifest } from "@/manifest.gen";

// Never aliased: the shared conditions name these tables.
const topics = topicContent.table;
const comments = commentContent.table;

/** Public topics in the forums `viewer` may read. */
const topicCondition = async (
  c: Context,
  viewer: AnalyticsViewer,
): Promise<SQL | undefined> =>
  and(
    publicTopic(),
    viewer.all
      ? undefined
      : await contentAccessCondition(c, topicContent, "read", viewer.actor),
  );

/** The forums `viewer` may read, in the order the forum index shows them. */
const readForums = async (
  c: Context,
  viewer: AnalyticsViewer,
): Promise<{ restricted: boolean; sections: AnalyticsSection[] }> => {
  const family = findContentAccessFamily(c, forumContainers.id);
  if (!family) throw new Error("Forums are an access scope family.");
  const service = createContentContainerService(c, {
    definition: forumContainers,
    pluginId: manifest.id,
  });
  const [forums, allowed] = await Promise.all([
    service.list(),
    viewer.all
      ? null
      : contentAccessAllowedScopes(c, {
          action: "read",
          actor: viewer.actor,
          family,
        }),
  ]);
  const readable = allowed && new Set(allowed.ids);
  const locale = c.get("i18n").resolveLocale(c.req.query("locale"));

  return {
    restricted: allowed ? !allowed.all : false,
    sections: forums
      .filter(forum => !readable || readable.has(String(forum.id)))
      .map(forum => {
        const { name, slug } = service.toPublic(forum, locale);

        return {
          href: `/forum/${encodeURIComponent(slug)}`,
          id: String(forum.id),
          label: name,
        };
      }),
  };
};

const topicIdsOf = (ids: readonly string[]): number[] =>
  ids.flatMap(id => parseContentIdOf(topicContent.definition, id) ?? []);

const commentIdsOf = (ids: readonly string[]): number[] =>
  ids.flatMap(id => parseContentIdOf(commentContent.definition, id) ?? []);

/** Public topics enriched only when opening the forum quality report. */
export const topicQuestions = async (c: Context, viewer: AnalyticsViewer) => {
  const db = c.get("db");
  const [where, answerForums] = await Promise.all([
    topicCondition(c, viewer),
    solutionForumIds(c),
  ]);
  const sectionIds = sql`array[${topics.forum}::text]`;
  // A public reply counts even under a removed one: the thread still shows it.
  // The index on (topic, publishedAt, id) ends the search at the first match.
  const firstReplyAt = db
    .select({ publishedAt: comments.publishedAt })
    .from(comments)
    .where(
      and(
        eq(comments.topic, topics.id),
        publicComment(),
        // An erased author and an erased replier may be one person.
        sql`${comments.author} is distinct from ${topics.author}`,
      ),
    )
    .orderBy(asc(comments.publishedAt), asc(comments.id))
    .limit(1);
  const answerable = inArray(topics.forum, [...answerForums]);
  const solved = exists(
    eligibleAnswersQuery(db, reply =>
      and(
        eq(reply.topic, topics.id),
        eq(
          reply.id,
          db
            .select({ commentId: forum_topic_solutions.commentId })
            .from(forum_topic_solutions)
            .where(eq(forum_topic_solutions.topicId, topics.id)),
        ),
      ),
    ),
  );

  return sql`(select ${topics.id} as "itemId", ${topics.publishedAt} as "publishedAt", ${sectionIds} as "sectionIds", ${firstReplyAt} as "firstReplyAt", ${answerable} as "answerable", (${answerable} and ${solved}) as "solved" from ${topics} where ${where})`;
};

const topicsSource = defineAnalyticsSource({
  id: "topics",
  contentTypeId: topicContent.definition.id,
  kind: "root",
  sectionsKey: "forums",

  read: async (c, viewer) => {
    const [where, forums] = await Promise.all([
      topicCondition(c, viewer),
      readForums(c, viewer),
    ]);
    const sectionIds = sql`array[${topics.forum}::text]`;
    return {
      ...forums,
      items: sql`(select ${topics.id} as "itemId", ${topics.publishedAt} as "publishedAt", array_remove(array[${topics.author}], null) as "authorIds", ${sectionIds} as "sectionIds" from ${topics} where ${where})`,
    };
  },

  describe: async (c, { ids, viewer }) => {
    const rows = await c
      .get("db")
      .select({ id: topics.id, slug: topics.slug, title: topics.title })
      .from(topics)
      .where(
        and(
          inArray(topics.id, topicIdsOf(ids)),
          await topicCondition(c, viewer),
        ),
      );

    return new Map<string, AnalyticsItemLabel>(
      rows.map(({ id, slug, title }) => [
        String(id),
        {
          href: contentDeliveryInternalPath({
            definition: topicContent.definition,
            slug,
          }),
          title,
        },
      ]),
    );
  },
});

const repliesSource = defineAnalyticsSource({
  id: "replies",
  contentTypeId: commentContent.definition.id,
  kind: "reply",
  sectionsKey: "forums",

  read: async (c, viewer) => {
    const [where, forums] = await Promise.all([
      topicCondition(c, viewer),
      readForums(c, viewer),
    ]);

    return {
      ...forums,
      items: sql`(select ${comments.id} as "itemId", ${comments.publishedAt} as "publishedAt", array_remove(array[${comments.author}], null) as "authorIds", array[${topics.forum}::text] as "sectionIds" from ${comments} inner join ${topics} on ${topics.id} = ${comments.topic} where ${and(publicComment(), where)})`,
    };
  },

  /** A reply has no title of its own: it goes by its topic's. */
  describe: async (c, { ids, viewer }) => {
    const rows = await c
      .get("db")
      .select({ id: comments.id, slug: comments.slug, title: topics.title })
      .from(comments)
      .innerJoin(topics, eq(topics.id, comments.topic))
      .where(
        and(
          inArray(comments.id, commentIdsOf(ids)),
          publicComment(),
          await topicCondition(c, viewer),
        ),
      );

    return new Map<string, AnalyticsItemLabel>(
      rows.map(({ id, slug, title }) => [
        String(id),
        { href: `/forum/comments/${encodeURIComponent(slug)}`, title },
      ]),
    );
  },
});

/**
 * What Advanced Analytics counts in the forum, by the rules its public pages
 * follow. Every date is the first publication: the Content Engine never
 * rewrites `publishedAt`, so an edit, a move, or hiding and restoring a post
 * does not count it again.
 */
export const forumAnalyticsSources = [topicsSource, repliesSource];
