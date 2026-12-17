import type { QueryClient } from "@tanstack/react-query";

import { queryOptions } from "@tanstack/react-query";
import { redirect } from "@tanstack/react-router";
import {
  contentTarget,
  richTextToPlainText,
  zodRichTextDocument,
} from "@vitnode/core/content";
import { LOADER_DATA_QUERY_META } from "@vitnode/core/lib/query-client";
import {
  autoTranslateItem,
  loadAutoTranslateSnapshot,
} from "@vitnode/core/tanstack/auto-translate";
import {
  contentPageItem,
  contentViewCountsQueryOptions,
} from "@vitnode/core/tanstack/content";
import { fetcher } from "@vitnode/core/tanstack/fetcher";
import { queryContentFollow } from "@vitnode/core/tanstack/follow";
import { localizeHref } from "@vitnode/core/tanstack/i18n";
import { localeAlternateLinks } from "@vitnode/core/tanstack/metadata";
import { isSharedRenderRequest } from "@vitnode/core/tanstack/plugin-routes";
import { queryReactions } from "@vitnode/core/tanstack/reactions";
import { loadPageWidgets } from "@vitnode/core/tanstack/widgets";
import { z } from "zod";

import { commentContentType } from "@/content/comment";
import { topicContentType } from "@/content/topic";
import { forumTopicPage } from "@/editable-pages/forum-topic";
import { manifest } from "@/manifest.gen";

import { forumBranchSummary } from "./forum-cover";
import { zodPerson } from "./forum-data";
import { topicHref } from "./forum-links";
import { queryTopicPermissions } from "./forum-permissions";
import {
  forumQueryKeys,
  forumStatsQueryOptions,
  isSharedResponse,
  queryForum,
  TOPIC_STALE_TIME,
  topicPinnedQueryOptions,
} from "./forum-queries";
import {
  topicCommentAutoTranslateItem,
  topicCommentsQueryOptions,
} from "./topic-comments";
import { topicFollowConfig } from "./topic-follow-button";

const DESCRIPTION_MAX_LENGTH = 160;

const zodTopic = z.object({
  author: zodPerson,
  body: zodRichTextDocument,
  /** When the topic was closed to new comments, or `null` while it is open. */
  closedAt: z.string().nullable(),
  createdAt: z.string(),
  forum: z.number(),
  id: z.number(),
  publishedAt: z.string().nullable(),
  slug: z.string(),
  title: z.string(),
  updatedAt: z.string(),
});

const excerptOf = (text: string): string => {
  if (text.length <= DESCRIPTION_MAX_LENGTH) return text;
  const cut = text.slice(0, DESCRIPTION_MAX_LENGTH - 1);
  const lastSpace = cut.lastIndexOf(" ");

  return `${(lastSpace > 0 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`;
};

const topicQueryOptions = (slug: string) =>
  queryOptions({
    meta: LOADER_DATA_QUERY_META,
    queryFn: async () => {
      const res = await fetcher({
        plugin: manifest.id,
        method: "get",
        module: "content/topics",
        path: "/{slug}",
        args: { params: { slug: encodeURIComponent(slug) } },
      });

      // An unknown slug may still name a topic: an old title, or the id alone.
      if (res.status === 404) {
        const resolution = await fetcher({
          plugin: manifest.id,
          method: "get",
          module: "content/topics",
          path: "/delivery/resolve/{slug}",
          args: { params: { slug: encodeURIComponent(slug) } },
        });
        const resolved =
          resolution.status === 200 ? await resolution.json() : null;

        return {
          redirect: resolved?.type === "redirect" ? resolved : null,
          shared: false,
          topic: null,
        };
      }
      // In a forum the viewer may see but not read: no topic, only the fact.
      if (res.status === 403) {
        return { accessRequired: true as const, shared: false, topic: null };
      }
      if (res.status !== 200) {
        throw new Error(`Loading the topic "${slug}" failed.`);
      }

      return {
        shared: isSharedResponse(res),
        topic: zodTopic.parse(await res.json()),
      };
    },
    queryKey: forumQueryKeys.topic(slug),
    staleTime: ({ state }) => (state.data?.shared ? TOPIC_STALE_TIME : 0),
  });

const topicOgImageQueryOptions = (id: number) =>
  queryOptions({
    meta: LOADER_DATA_QUERY_META,
    queryFn: async () => {
      const res = await fetcher({
        plugin: manifest.id,
        method: "get",
        module: "content/topics",
        path: "/delivery/item/{id}",
        args: { params: { id } },
      });
      if (res.status !== 200) return null;

      return (await res.json()).openGraph?.image ?? null;
    },
    queryKey: [...forumQueryKeys.topic(String(id)), "og-image"],
    staleTime: TOPIC_STALE_TIME,
  });

export const loadTopic = async (
  queryClient: QueryClient,
  { locale, slug }: { locale: string; slug: string },
) => {
  const loaded = await queryClient.query(topicQueryOptions(slug));
  if ("accessRequired" in loaded) return { accessRequired: true as const };
  if ("redirect" in loaded && loaded.redirect) {
    // oxlint-disable-next-line typescript/only-throw-error
    throw redirect({
      // Topics are not localized, so the resolver answers in the default
      // locale. An `href` skips the router's locale rewrite, so put the
      // viewer's own locale back on it here.
      href: localizeHref(loaded.redirect.location, locale),
      statusCode: loaded.redirect.status,
    });
  }
  const topic = contentPageItem(loaded.topic);

  const shared = isSharedRenderRequest();
  const [forum, , comments, ogImage, viewCounts, forumStats] =
    await Promise.all([
      queryForum(queryClient, String(topic.forum), locale).catch(() => null),
      // The pin endpoint also returns canPin. TopicLabels reads it after
      // hydration when the HTML must be safe for everyone.
      shared
        ? undefined
        : queryClient
            .query(topicPinnedQueryOptions(topic.id))
            .catch(() => false),
      // A failure leaves the section to show its own error instead of breaking
      // the page.
      queryClient
        .infiniteQuery(topicCommentsQueryOptions(topic.id))
        .catch(() => null),
      queryClient.query(topicOgImageQueryOptions(topic.id)).catch(() => null),
      // GET /views is private. useContentView gets the live count with the
      // browser's visit, so shared pages need no separate request for it.
      shared
        ? undefined
        : queryClient
            .query(
              contentViewCountsQueryOptions({
                contentTypeId: topicContentType.id,
                ids: [topic.id],
                locale,
              }),
            )
            .catch(() => null),
      // Shared with /forum and cached: the rail's forum counts and cover. A
      // failure leaves the card without them.
      queryClient.query(forumStatsQueryOptions()).catch(() => null),
      // The visitor's own actions and composer (a closed topic stays open to
      // moderators), so they render on the server instead of swapping in.
      queryTopicPermissions(queryClient, [topic.id]),
      // The viewer's Follow, so a member sees it on the server instead of a
      // skeleton; skipped for guests and shared renders.
      queryContentFollow(queryClient, topicFollowConfig(topic.id)),
      // Never throws: without a layout the page renders without its zones.
      loadPageWidgets(queryClient, forumTopicPage),
    ]);

  const trail = forum ? [...forum.ancestors, forum.container] : [];
  const forumSummary =
    forum && forumStats
      ? forumBranchSummary(
          {
            ...forum.container,
            children: forum.children.map(child => ({ ...child, children: [] })),
          },
          new Map(forumStats.map(item => [item.forumId, item])),
        )
      : null;
  const commentRecords = shared
    ? []
    : (comments?.pages ?? []).flatMap(commentPage =>
        commentPage.items.flatMap(node => (node.record ? [node.record] : [])),
      );
  const [translations] = await Promise.all([
    loadAutoTranslateSnapshot(queryClient, {
      items: () => [
        autoTranslateItem(topicContentType.id, topic.id, {
          title: topic.title,
          body: topic.body,
        }),
        ...commentRecords.map(record => topicCommentAutoTranslateItem(record)),
      ],
      locale,
    }),
    // Shared renders leave the catalog and summaries to ReactionBar.
    queryReactions(queryClient, [
      topicTarget(topic.id),
      ...commentRecords.map(record =>
        contentTarget(manifest.id, commentContentType, record.id),
      ),
    ]),
  ]);

  const path = topicHref(topic.slug);
  const canonicalUrl =
    localeAlternateLinks({ alternates: { [locale]: path }, locale }).find(
      link => link.rel === "canonical",
    )?.href ?? path;

  const plainText = richTextToPlainText(topic.body).replace(/\s+/g, " ");

  return {
    accessRequired: false as const,
    canComment: forum?.container.access.canComment ?? true,
    canonicalUrl,
    commentCount: comments?.pages.at(-1)?.replyCount ?? 0,
    description: excerptOf(plainText),
    /** The forum's color and icon, for the header's tile and glow. */
    forumMetadata: forum?.container.metadata ?? null,
    /** The forum's counts and cover, as its own page header shows them. */
    forumStats: forumSummary
      ? {
          comments: forumSummary.comments,
          cover: forumSummary.cover,
          topics: forumSummary.topics,
        }
      : null,
    locale,
    ogImage,
    topic,
    trail: trail.map(({ id, name, slug: forumSlug }) => ({
      id,
      name,
      slug: forumSlug,
    })),
    translations,
    /** The view count when the page loaded, before this visit is counted. */
    viewCount: viewCounts?.get(String(topic.id)),
  };
};

export type TopicPageData = Awaited<ReturnType<typeof loadTopic>>;

export const topicTarget = (topicId: number) =>
  contentTarget(manifest.id, topicContentType, topicId);
