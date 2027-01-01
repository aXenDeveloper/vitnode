import type { QueryClient } from "@tanstack/react-query";

import { queryOptions } from "@tanstack/react-query";
import { redirect } from "@tanstack/react-router";
import { zodContentTagSummary } from "@vitnode/api/content/tags/schema";
import {
  CONTENT_HIDDEN_HEADER,
  contentTarget,
  zodRichTextDocument,
} from "@vitnode/core/content";
import { richTextPreview } from "@vitnode/core/content/rich-text";
import { LOADER_DATA_QUERY_META } from "@vitnode/core/lib/query-client";
import { sessionQueryOptions } from "@vitnode/core/tanstack/auth";
import {
  autoTranslateItem,
  loadAutoTranslateSnapshot,
} from "@vitnode/core/tanstack/auto-translate";
import { contentCommentRecords } from "@vitnode/core/tanstack/comments";
import { contentPageItem } from "@vitnode/core/tanstack/content";
import { createPageFetcher, fetcher } from "@vitnode/core/tanstack/fetcher";
import { queryContentFollow } from "@vitnode/core/tanstack/follow";
import { localizeHref } from "@vitnode/core/tanstack/i18n";
import { localeAlternateLinks } from "@vitnode/core/tanstack/metadata";
import { isSharedRenderRequest } from "@vitnode/core/tanstack/plugin-routes";
import { queryReactions } from "@vitnode/core/tanstack/reactions";
import {
  loadPageWidgets,
  pageLayoutQueryKey,
} from "@vitnode/core/tanstack/widgets";
import { z } from "zod";

import { commentRef, topicRef } from "@/content/refs";
import { forumTopicPage } from "@/editable-pages/forum-topic";
import { manifest } from "@/manifest.gen";

import { forumBranchSummary } from "./forum-cover";
import { indexBy, zodAttribution, zodPerson } from "./forum-data";
import { topicHref } from "./forum-links";
import { queryTopicPermissions } from "./forum-permissions";
import {
  forumQueryKeys,
  forumStatsQueryOptions,
  isSharedResponse,
  queryForum,
  TOPIC_STALE_TIME,
  topicLastReadQueryOptions,
  topicPinnedQueryOptions,
} from "./forum-queries";
import {
  hasPollControls,
  loadPollManage,
  loadTopicPoll,
} from "./poll/lazy-topic-poll";
import {
  mayHaveHiddenPoll,
  pollDescriptorQueryOptions,
  pollViewerQueryOptions,
} from "./poll/poll-queries";
import { topicPrefixQueryOptions } from "./prefix-queries";
import {
  queryTopicCommentPermissions,
  topicCommentAutoTranslateItem,
  topicCommentsActivityQueryOptions,
  topicCommentsQueryOptions,
} from "./topic-comments";
import { topicFollowConfig } from "./topic-follow-button";
import {
  queryCommentsThroughAnswer,
  topicSolutionControlsQueryOptions,
  topicSolutionQueryOptions,
} from "./topic-solution-data";
import { topicStaffQueryOptions } from "./topic-staff";

const DESCRIPTION_MAX_LENGTH = 160;

const zodTopic = z.object({
  author: zodPerson,
  authorAttribution: zodAttribution,
  body: zodRichTextDocument,
  topicAnswers: z.string().nullish(),
  /** When the topic was closed to new comments, or `null` while it is open. */
  closedAt: z.string().nullable(),
  createdAt: z.string(),
  forum: z.number(),
  id: z.number(),
  publishedAt: z.string().nullable(),
  slug: z.string(),
  /** A prefix id; its badge comes from `topicPrefixQueryOptions`. */
  prefix: z.number().nullable().catch(null),
  /** The topic's active tags; empty for an untagged topic. */
  tags: z.array(zodContentTagSummary).catch([]),
  title: z.string(),
  updatedAt: z.string(),
});

const excerptOf = (text: string): string => {
  if (text.length <= DESCRIPTION_MAX_LENGTH) return text;
  const cut = text.slice(0, DESCRIPTION_MAX_LENGTH - 1);
  const lastSpace = cut.lastIndexOf(" ");

  return `${(lastSpace > 0 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`;
};

const topicQueryOptions = (slug: string, read = fetcher) =>
  queryOptions({
    meta: LOADER_DATA_QUERY_META,
    queryFn: async () => {
      const res = await read({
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
        if (resolution.status !== 200) {
          throw new Error(`Resolving the topic "${slug}" failed.`);
        }
        const resolved = await resolution.json();

        return {
          redirect: resolved.type === "redirect" ? resolved : null,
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
        // Only its author and moderators get a hidden topic; readers a 404.
        hidden: res.headers.get(CONTENT_HIDDEN_HEADER) === "true",
        shared: isSharedResponse(res),
        topic: zodTopic.parse(await res.json()),
      };
    },
    queryKey: forumQueryKeys.topic(slug),
    staleTime: ({ state }) => (state.data?.shared ? TOPIC_STALE_TIME : 0),
  });

const topicOgImageQueryOptions = (id: number, read = fetcher) =>
  queryOptions({
    meta: LOADER_DATA_QUERY_META,
    queryFn: async () => {
      const res = await read({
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
  // Server renders already use the in-process API and need its original cache
  // tags. Browser navigations combine only a loader's cache misses.
  const page =
    typeof window === "undefined"
      ? undefined
      : createPageFetcher(fetcher, async () => {
          const res = await fetcher({
            plugin: manifest.id,
            module: "forum",
            method: "get",
            path: "/topics/page/{slug}",
            args: {
              params: { slug: encodeURIComponent(slug) },
              query: {
                locale,
                stats: queryClient.getQueryData(forumQueryKeys.forumStats())
                  ? "0"
                  : "1",
                layout: queryClient.getQueryData(
                  pageLayoutQueryKey(forumTopicPage.id),
                )
                  ? "0"
                  : "1",
              },
            },
          });
          return res.status === 200 ? (await res.json()).parts : [];
        });
  const read = page?.fetcher ?? fetcher;
  let viewer: ReturnType<typeof createPageFetcher> | undefined;
  try {
    const loaded = await queryClient.query(topicQueryOptions(slug, read));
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

    if (page) {
      viewer = createPageFetcher(fetcher, async () => {
        const res = await fetcher({
          plugin: manifest.id,
          module: "forum",
          method: "get",
          path: "/topics/{id}/viewer",
          args: { params: { id: topic.id } },
        });
        return res.status === 200 ? (await res.json()).parts : [];
      });
    }
    const controls = viewer?.fetcher ?? fetcher;
    const shared = isSharedRenderRequest();
    const user = shared
      ? null
      : (await queryClient.query(sessionQueryOptions()).catch(() => null))
          ?.user;
    const userId = user?.id ?? null;
    const loadPoll = async () => {
      // The descriptor is the same for every reader and safe in shared HTML;
      // it holds a closed poll's totals. The viewer's own ballot and an open
      // poll's totals are never warmed for one.
      const poll = await queryClient
        .query(pollDescriptorQueryOptions(topic.id))
        .catch(() => null);
      let hasPoll = poll !== null;
      let managesPoll = false;
      // Started beside the reads; the route's `loadComponents` waits for it.
      if (hasPoll) void loadTopicPoll();
      if (
        !shared &&
        (poll || mayHaveHiddenPoll(user, topic.author?.id ?? null))
      ) {
        const state = await queryClient
          .query(pollViewerQueryOptions(topic.id, userId))
          .catch(() => null);
        hasPoll ||= !!state?.poll;
        managesPoll = !!state?.viewer && hasPollControls(state.viewer);
        if (managesPoll) void loadPollManage();
      }

      return { hasPoll, managesPoll, poll };
    };
    const [
      forum,
      ,
      comments,
      ogImage,
      ,
      forumStats,
      ,
      ,
      { hasPoll, managesPoll, poll },
    ] = await Promise.all([
      queryForum(queryClient, String(topic.forum), locale, read).catch(
        () => null,
      ),
      // The pin endpoint also returns canPin. TopicLabels reads it after
      // hydration when the HTML must be safe for everyone.
      shared
        ? undefined
        : queryClient
            .query(topicPinnedQueryOptions(topic.id, controls))
            .catch(() => false),
      // A failure leaves the section to show its own error instead of breaking
      // the page.
      queryClient
        .infiniteQuery(topicCommentsQueryOptions(topic.id, read))
        // The answer renders in its place, never behind Load more comments.
        .then(async first => {
          const answer = await queryClient
            .query(topicSolutionQueryOptions(topic.id, read))
            .catch(() => null);
          return (
            (await queryCommentsThroughAnswer(
              queryClient,
              topicCommentsQueryOptions(topic.id, read),
              answer?.solution?.commentId ?? null,
            )) ?? first
          );
        })
        .then(async loaded => {
          // In the server HTML: a moderator's checkboxes and Select all, and
          // the Staff badges. The browser retries badges that failed here.
          await Promise.all([
            queryTopicCommentPermissions(
              queryClient,
              topic.id,
              loaded.pages,
              controls,
            ),
            queryClient
              .query(
                topicStaffQueryOptions(
                  topic.id,
                  contentCommentRecords(loaded.pages),
                  read,
                ),
              )
              .catch(() => null),
          ]);

          return loaded;
        })
        .catch(() => null),
      queryClient
        .query(topicOgImageQueryOptions(topic.id, read))
        .catch(() => null),
      // The same for every reader: the timeline between the replies is in
      // the first HTML instead of pushing replies down after it loads.
      queryClient
        .query(topicCommentsActivityQueryOptions(topic.id, locale, read))
        .catch(() => null),
      // Shared with /forum and cached: the rail's forum counts and cover. A
      // failure leaves the card without them.
      queryClient.query(forumStatsQueryOptions(read)).catch(() => null),
      // The visitor's own actions and composer (a closed topic stays open to
      // moderators), so they render on the server instead of swapping in.
      queryTopicPermissions(queryClient, [topic.id], controls),
      // The viewer's Follow, so a member sees it on the server instead of a
      // skeleton; skipped for guests and shared renders.
      queryContentFollow(queryClient, topicFollowConfig(topic.id, controls)),
      loadPoll(),
      // Never throws: without a layout the page renders without its zones.
      loadPageWidgets(queryClient, forumTopicPage, read),
      // The answer's summary is the same for every reader, so it renders on
      // the server; a failure leaves the page without it.
      queryClient
        .query(topicSolutionQueryOptions(topic.id, read))
        .catch(() => null),
      // The badge before the title; a failure leaves the title alone.
      queryClient
        .query(topicPrefixQueryOptions(topic.id, read))
        .catch(() => null),
      // The member's own solution buttons, only outside shared renders.
      userId === null
        ? null
        : queryClient
            .query(
              topicSolutionControlsQueryOptions(userId, topic.id, controls),
            )
            .catch(() => null),
      // Fresh on every visit, before the page marks the topic read: where
      // the Unread comments line goes. A failure draws no line.
      userId === null
        ? null
        : queryClient
            .query({
              ...topicLastReadQueryOptions(userId, topic.id, controls),
              staleTime: 0,
            })
            .catch(() => null),
    ]);

    const trail = forum ? [...forum.ancestors, forum.container] : [];
    const forumSummary =
      forum && forumStats
        ? forumBranchSummary(
            { ...forum.container, children: forum.children },
            indexBy(forumStats, item => item.forumId),
          )
        : null;
    const commentRecords = shared ? [] : contentCommentRecords(comments?.pages);
    const [translations] = await Promise.all([
      loadAutoTranslateSnapshot(queryClient, {
        items: () => [
          autoTranslateItem(topicRef.id, topic.id, {
            title: topic.title,
            body: topic.body,
          }),
          ...commentRecords.map(topicCommentAutoTranslateItem),
        ],
        locale,
      }),
      // Shared renders leave the catalog and summaries to ReactionBar.
      queryReactions(queryClient, [
        topicTarget(topic.id),
        ...commentRecords.map(record =>
          contentTarget(manifest.id, commentRef, record.id),
        ),
      ]),
    ]);

    const path = topicHref(topic.slug);
    const canonicalUrl =
      localeAlternateLinks({ alternates: { [locale]: path }, locale }).find(
        link => link.rel === "canonical",
      )?.href ?? path;

    return {
      accessRequired: false as const,
      canComment: forum?.container.access.canComment ?? true,
      canonicalUrl,
      commentCount: comments?.pages.at(-1)?.replyCount ?? 0,
      description: excerptOf(
        richTextPreview(topic.body, DESCRIPTION_MAX_LENGTH + 1),
      ),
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
      /** Hidden from readers: a notice says so to the author or moderator. */
      hidden: "hidden" in loaded && loaded.hidden === true,
      locale,
      ogImage,
      /** Whether this viewer sees a poll, one hidden from readers included. */
      hasPoll,
      /** Whether this viewer gets Manage poll; never set in shared HTML. */
      managesPoll,
      /** The topic's poll as every reader sees it, or `null`. */
      poll,
      topic,
      trail: trail.map(({ id, name, slug: forumSlug }) => ({
        id,
        name,
        slug: forumSlug,
      })),
      translations,
    };
  } finally {
    page?.release();
    viewer?.release();
  }
};

export type TopicPageData = Awaited<ReturnType<typeof loadTopic>>;

export const topicTarget = (topicId: number) =>
  contentTarget(manifest.id, topicRef, topicId);
