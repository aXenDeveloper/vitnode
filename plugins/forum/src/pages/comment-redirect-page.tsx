import type { QueryClient } from "@tanstack/react-query";

import { queryOptions } from "@tanstack/react-query";
import { redirect } from "@tanstack/react-router";
import { LOADER_DATA_QUERY_META } from "@vitnode/core/lib/query-client";
import { contentPageItem } from "@vitnode/core/tanstack/content";
import { fetcher } from "@vitnode/core/tanstack/fetcher";
import { localizeHref } from "@vitnode/core/tanstack/i18n";
import { defineRoute } from "@vitnode/core/tanstack/plugin-routes";
import { z } from "zod";

import { manifest } from "@/manifest.gen";

import { zodRelationId } from "./forum-data";
import { commentAnchorId, topicHref } from "./forum-links";
import {
  forumQueryKeys,
  isSharedResponse,
  TOPIC_STALE_TIME,
} from "./forum-queries";

const zodCommentLink = z.object({ slug: z.string(), topic: zodRelationId });

const commentLinkQueryOptions = (slug: string) =>
  queryOptions({
    meta: LOADER_DATA_QUERY_META,
    queryFn: async () => {
      const comment = await fetcher({
        plugin: manifest.id,
        method: "get",
        module: "content/comments",
        path: "/{slug}",
        args: { params: { slug: encodeURIComponent(slug) } },
      });

      if (comment.status === 404) return { link: null, shared: false };
      if (comment.status !== 200) {
        throw new Error(`Resolving the comment "${slug}" failed.`);
      }

      const record = zodCommentLink.parse(await comment.json());

      const topic = await fetcher({
        plugin: manifest.id,
        method: "get",
        module: "forum",
        path: "/topics/{id}/slug",
        args: { params: { id: record.topic } },
      });

      if (topic.status === 404) return { link: null, shared: false };
      if (topic.status !== 200) {
        throw new Error(`Resolving the topic of the comment "${slug}" failed.`);
      }

      return {
        link: { comment: record.slug, topic: (await topic.json()).slug },
        shared: isSharedResponse(comment),
      };
    },
    queryKey: forumQueryKeys.commentLink(slug),
    staleTime: ({ state }) => (state.data?.shared ? TOPIC_STALE_TIME : 0),
  });

/** A comment has no page of its own: its permalink is its place in the thread. */
const resolveComment = async (
  queryClient: QueryClient,
  { locale, slug }: { locale: string; slug: string },
): Promise<never> => {
  const { comment, topic } = contentPageItem(
    (await queryClient.query(commentLinkQueryOptions(slug))).link,
  );

  // oxlint-disable-next-line typescript/only-throw-error
  throw redirect({
    href: `${localizeHref(topicHref(topic), locale)}#${commentAnchorId(comment)}`,
    statusCode: 302,
  });
};

export const route = defineRoute({
  load: async ({ context, params }) =>
    await resolveComment(context.queryClient, {
      locale: context.locale,
      slug: params.slug,
    }),

  head: ({ t }) => ({
    robots: "noindex, nofollow",
    title: t("@vitnode/forum.comments.permalink"),
  }),
});

const CommentRedirectPage = () => null;

export default CommentRedirectPage;
