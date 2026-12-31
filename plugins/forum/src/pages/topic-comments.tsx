import type { QueryClient } from "@tanstack/react-query";
import type {
  ContentCommentsActivityRender,
  ContentCommentsThreadPage,
} from "@vitnode/core/tanstack/comments";

import {
  ArrowClockwiseIcon,
  ArrowsMergeIcon,
  ArrowsSplitIcon,
  CheckCircleIcon,
  PushPinIcon,
  PushPinSlashIcon,
  SealCheckIcon,
  XCircleIcon,
} from "@phosphor-icons/react/ssr";
import { useQuery } from "@tanstack/react-query";
import { useAuthorAttributionName } from "@vitnode/core/components/author-attribution";
import { RichTextContent } from "@vitnode/core/components/rich-text";
import { Badge } from "@vitnode/core/components/ui/badge";
import { Button } from "@vitnode/core/components/ui/button";
import { contentTarget, zodRichTextDocument } from "@vitnode/core/content";
import { useSessionQuery } from "@vitnode/core/tanstack/auth";
import {
  autoTranslateItem,
  AutoTranslateNote,
  useAutoTranslation,
} from "@vitnode/core/tanstack/auto-translate";
import {
  CONTENT_COMMENT_ANCHOR_PREFIX,
  ContentComments,
  contentCommentsActivityQueryOptions,
  contentCommentsQueryOptions,
  queryContentCommentPermissions,
  useContentComments,
} from "@vitnode/core/tanstack/comments";
import { fetcher } from "@vitnode/core/tanstack/fetcher";
import { HrefLink } from "@vitnode/core/tanstack/link";
import { lazy, Suspense } from "react";
import { useLocale, useTranslations } from "use-intl";
import { z } from "zod";

import { commentRef, FORUM_COMMENT_MAX_DEPTH } from "@/content/refs";
import { manifest } from "@/manifest.gen";

import { zodAttribution, zodPerson, zodRelationId } from "./forum-data";
import { topicHref } from "./forum-links";
import {
  forumQueryKeys,
  invalidateForumCounts,
  topicLastReadQueryOptions,
} from "./forum-queries";
import { PersonRole } from "./forum-ui";
import { useSolutionComments } from "./topic-solution";
import { useTopicStaff } from "./topic-staff";

export { zodRelationId };

// Public visitors and moderators who only read never load the template picker.
const ReplyTemplates = lazy(async () => await import("./reply-templates"));

const zodTopicComment = z.object({
  author: zodPerson,
  authorAttribution: zodAttribution,
  body: zodRichTextDocument,
  createdAt: z.string(),
  id: z.number(),
  parent: zodRelationId.nullable(),
  publishedAt: z.string().nullable(),
  slug: z.string(),
  topic: zodRelationId,
  updatedAt: z.string(),
});

type TopicComment = z.infer<typeof zodTopicComment>;

export const topicCommentAutoTranslateItem = (comment: TopicComment) =>
  autoTranslateItem(commentRef.id, comment.id, {
    body: comment.body,
  });

const TranslatedCommentBody = ({ comment }: { comment: TopicComment }) => {
  const { elementRef, ...translation } = useAutoTranslation({
    contentTypeId: commentRef.id,
    fields: { body: comment.body },
    id: comment.id,
  });

  return (
    <div className="flex flex-col gap-1" ref={elementRef}>
      <RichTextContent
        className="text-foreground text-base leading-relaxed text-pretty"
        content={translation.values.body}
      />
      <AutoTranslateNote className="text-xs" translation={translation} />
    </div>
  );
};

/** The thread under one topic, shared by the page's loader and its section. */
const topicCommentsThread = (topicId: number, read = fetcher) => ({
  queryKey: forumQueryKeys.thread(topicId),
  record: zodTopicComment,
  thread: async ({ after, first }: { after: null | string; first: number }) =>
    await read({
      plugin: manifest.id,
      method: "get",
      module: "content/comments",
      path: "/thread",
      args: {
        query: { root: String(topicId), first, ...(after ? { after } : {}) },
      },
    }),
  permissions: async (ids: number[]) =>
    await read({
      plugin: manifest.id,
      method: "get",
      module: "content/comments",
      path: "/permissions",
      args: { query: { ids: ids.join(",") } },
    }),
});

const topicActivity =
  (topicId: number, locale: string, read = fetcher) =>
  async () =>
    await read({
      plugin: manifest.id,
      method: "get",
      module: "content/comments",
      path: "/thread/activity",
      args: { query: { root: String(topicId), locale } },
    });

/** Warms the first page of comments in the topic page's loader. */
export const topicCommentsQueryOptions = (topicId: number, read = fetcher) =>
  contentCommentsQueryOptions(topicCommentsThread(topicId, read));

/**
 * Warms the timeline between the replies - closed, moved, pinned, answer
 * chosen - in the topic page's loader, so it is in the first HTML.
 */
export const topicCommentsActivityQueryOptions = (
  topicId: number,
  locale: string,
  read = fetcher,
) =>
  contentCommentsActivityQueryOptions({
    activity: topicActivity(topicId, locale, read),
    queryKey: forumQueryKeys.thread(topicId),
  });

/**
 * Warms the reader's permissions for the loaded comments, so a moderator's
 * checkboxes and **Select all** render on the server.
 */
export const queryTopicCommentPermissions = async (
  queryClient: QueryClient,
  topicId: number,
  pages: readonly Pick<ContentCommentsThreadPage<unknown, number>, "items">[],
  read = fetcher,
) => {
  await queryContentCommentPermissions(queryClient, {
    ...topicCommentsThread(topicId, read),
    pages,
  });
};

/**
 * The forum's own entries in the timeline between the replies: pins and the
 * chosen answer, linked to the reply when it is loaded.
 */
const useTopicActivity = (
  items: readonly { id: number; record: null | TopicComment }[],
): ContentCommentsActivityRender => {
  const t = useTranslations("@vitnode/forum.topics.activity");
  const attributionName = useAuthorAttributionName();

  return entry => {
    if (entry.pluginId !== manifest.id) return null;
    switch (entry.action) {
      case "merged_into":
      case "merged_from":
      case "split_from":
      case "split_to": {
        const { topicId } = entry.data;
        if (typeof topicId !== "number") return null;
        return {
          icon: entry.action.startsWith("merged")
            ? ArrowsMergeIcon
            : ArrowsSplitIcon,
          text: t.rich(entry.action, {
            link: chunks => (
              <HrefLink
                className="text-foreground font-medium underline-offset-4 hover:underline"
                href={topicHref(String(topicId))}
              >
                {chunks}
              </HrefLink>
            ),
          }),
        };
      }
      case "pinned":
        return { icon: PushPinIcon, text: t("pinned") };
      case "solution_cleared":
      case "solution_selected": {
        const selected = entry.action === "solution_selected";
        const icon = selected ? CheckCircleIcon : XCircleIcon;
        const answer = items.find(
          item => item.id === entry.data.commentId,
        )?.record;
        if (!answer) {
          return {
            icon,
            text: t(selected ? "answer_marked" : "answer_unmarked"),
          };
        }

        return {
          icon,
          text: t.rich(
            selected ? "answer_marked_reply" : "answer_unmarked_reply",
            {
              link: chunks => (
                <a
                  className="text-foreground font-medium underline-offset-4 hover:underline"
                  href={`#${CONTENT_COMMENT_ANCHOR_PREFIX}${answer.slug}`}
                >
                  {chunks}
                </a>
              ),
              name:
                answer.author?.name ??
                attributionName(answer.authorAttribution) ??
                t("deleted_user"),
            },
          ),
        };
      }
      case "unpinned":
        return { icon: PushPinSlashIcon, text: t("unpinned") };
      default:
        return null;
    }
  };
};

/**
 * A topic's comments in the shared Content Engine look - the same cards as
 * blog and news comments - with each comment's points from reactions, the
 * topic starter's **Author** badge, the edit history, the **Unread comments**
 * line above what is new since the member's last visit and, in forums that
 * take solutions, the **Solution** badge and its actions. Writes also refresh the
 * forum's counts, topic lists and the topic's solution.
 */
export const TopicComments = ({
  canComment,
  canCommentClosed,
  closed,
  forumId,
  starterId,
  topicId,
  topicSlug,
  topicTitle,
}: {
  /** Whether the forum's access rules let this reader comment. */
  canComment: boolean;
  /** Whether this reader may still comment while the topic is closed, from `GET /permissions`; `null` while it loads. */
  canCommentClosed: boolean | null;
  /** Whether the topic is closed to new comments. */
  closed: boolean;
  forumId: number;
  starterId: null | number;
  topicId: number;
  topicSlug: string;
  topicTitle: string;
}) => {
  // Hiding, deleting or restoring a reply can change the topic's answer.
  const solution = useSolutionComments({ topicId });
  const locale = useLocale();
  const user = useSessionQuery().data?.user;
  const userId = user?.id;
  // Only what the loader read before the page marked the topic read: asking
  // now would answer with this visit.
  const lastRead = useQuery({
    ...topicLastReadQueryOptions(userId ?? 0, topicId),
    enabled: false,
  });
  const comments = useContentComments({
    ...topicCommentsThread(topicId),
    activity: topicActivity(topicId, locale),
    lastReadAt: lastRead.data ?? null,
    allowed: canComment,
    canCommentClosed,
    closed,
    autoTranslate: topicCommentAutoTranslateItem,
    maxDepth: FORUM_COMMENT_MAX_DEPTH,
    branches: async ids =>
      await fetcher({
        plugin: manifest.id,
        method: "get",
        module: "content/comments",
        path: "/thread/branches",
        args: {
          query: {
            root: String(topicId),
            ...(ids.length > 0 ? { ids: ids.join(",") } : {}),
          },
        },
      }),
    uploadContentType: commentRef.id,
    replyTools: user?.isModerator
      ? append => (
          <Suspense fallback={null}>
            <ReplyTemplates
              append={append}
              forumId={forumId}
              userId={user.id}
              key={forumId}
            />
          </Suspense>
        )
      : undefined,
    live: { contentTypeId: commentRef.id, rootId: topicId },
    onChanged: async queryClient => {
      await Promise.all([
        invalidateForumCounts(queryClient),
        solution.refresh(),
      ]);
    },
    create: async ({ body, parentId }) =>
      await fetcher({
        plugin: manifest.id,
        method: "post",
        module: "content/comments",
        path: "/",
        args: { body: { values: { body, parent: parentId, topic: topicId } } },
      }),
    edit: {
      load: async id =>
        await fetcher({
          plugin: manifest.id,
          method: "get",
          module: "content/comments",
          path: "/{id}/edit",
          args: { params: { id } },
        }),
      // Comments keep revisions, so a stale version gets the conflict alert.
      save: async (id, { body, expectedVersion = 0 }) =>
        await fetcher({
          plugin: manifest.id,
          method: "patch",
          module: "content/comments",
          path: "/{id}",
          args: { params: { id }, body: { values: { body }, expectedVersion } },
        }),
    },
    history: {
      list: async id =>
        await fetcher({
          plugin: manifest.id,
          method: "get",
          module: "content/comments",
          path: "/{id}/history",
          args: { params: { id } },
        }),
      entry: async (id, revisionId) =>
        await fetcher({
          plugin: manifest.id,
          method: "get",
          module: "content/comments",
          path: "/{id}/history/{revisionId}",
          args: { params: { id, revisionId } },
        }),
    },
    delete: async id =>
      await fetcher({
        plugin: manifest.id,
        method: "post",
        module: "content/comments",
        path: "/{id}/delete",
        args: { params: { id } },
      }),
    visibility: {
      hide: async (id, { reason }) =>
        await fetcher({
          plugin: manifest.id,
          method: "post",
          module: "content/comments",
          path: "/{id}/hide",
          args: { params: { id }, body: reason ? { reason } : {} },
        }),
      unhide: async id =>
        await fetcher({
          plugin: manifest.id,
          method: "post",
          module: "content/comments",
          path: "/{id}/unhide",
          args: { params: { id } },
        }),
    },
    report: id => contentTarget(manifest.id, commentRef, id),
    reactions: id => contentTarget(manifest.id, commentRef, id),
  });

  const activity = useTopicActivity(comments.items);
  const t = useTranslations("@vitnode/forum.topics.detail");
  const staff = useTopicStaff(
    topicId,
    comments.items.map(item => item.record),
  );

  return (
    <>
      {solution.dialog}
      <ContentComments
        activity={activity}
        anchorKey={comment => comment.slug}
        authorIds={starterId === null ? [] : [starterId]}
        cardVariant="default"
        comments={comments}
        // The lock by the title and the timeline already say it is closed.
        hideClosedNotice
        // The rail and the Details line already show how many replies there are.
        hideTitle
        // The topic page's wrapper carries `id="comments"`.
        id={null}
        // The answer stays in its place, outlined.
        outlinedIds={solution.answerId === null ? [] : [solution.answerId]}
        permalink={anchorId => `${topicHref(topicSlug)}#${anchorId}`}
        points
        render={{
          leading: solution.actions,
          authorMeta: comment => (
            <>
              <PersonRole person={comment.author} />
              {staff.isStaff(comment.author) ? (
                <Badge variant="info">
                  <SealCheckIcon
                    aria-hidden="true"
                    data-icon="inline-start"
                    weight="duotone"
                  />
                  {t("staff_badge")}
                </Badge>
              ) : null}
            </>
          ),
          body: comment => <TranslatedCommentBody comment={comment} />,
          meta: solution.meta,
        }}
        shareTitle={topicTitle}
      />
      {/* Below the replies, so it moves none of them. */}
      {staff.isError ? (
        <div
          className="mt-6 flex flex-wrap items-center gap-x-3 gap-y-2"
          role="status"
        >
          <p className="text-muted-foreground text-sm leading-relaxed text-pretty">
            {t("staff_failed")}
          </p>
          <Button
            isLoading={staff.isRetrying}
            onClick={staff.retry}
            size="sm"
            variant="ghost"
          >
            <ArrowClockwiseIcon aria-hidden="true" />
            {t("staff_retry")}
          </Button>
        </div>
      ) : null}
    </>
  );
};
