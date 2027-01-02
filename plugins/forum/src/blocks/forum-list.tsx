import {
  ArrowSquareOutIcon,
  ChatsIcon,
  LockIcon,
  PlusIcon,
} from "@phosphor-icons/react/ssr";
import { useSuspenseQueries } from "@tanstack/react-query";
import { AuthorAttribution } from "@vitnode/core/components/author-attribution";
import { Avatar } from "@vitnode/core/components/avatar";
import { buttonVariants } from "@vitnode/core/components/ui/button";
import { Card, CardPanel } from "@vitnode/core/components/ui/card";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@vitnode/core/components/ui/empty";
import { UserFormat } from "@vitnode/core/components/user-format";
import { contentContainerTree } from "@vitnode/core/content";
import { useSessionQuery } from "@vitnode/core/tanstack/auth";
import { HrefLink } from "@vitnode/core/tanstack/link";
import { PageBlock, PageBlockHeader } from "@vitnode/core/tanstack/page-block";
import { sharedItemPart } from "@vitnode/core/tanstack/view-transitions";
import React from "react";
import { useLocale, useTranslations } from "use-intl";

import type { ForumTreeNode } from "@/pages/forum-cover";
import type { ForumTreeStats } from "@/pages/forum-data";

import { forumBranchSummary } from "@/pages/forum-cover";
import { indexBy } from "@/pages/forum-data";
import {
  commentPermalink,
  FORUM_HREF,
  forumHref,
  topicHref,
} from "@/pages/forum-links";
import { forumRedirect } from "@/pages/forum-redirect";
import { ForumIcon, TimeAgo } from "@/pages/forum-ui";

import {
  blockForumsQueryOptions,
  blockForumStatsQueryOptions,
} from "./block-queries";
import { BlockRowsSkeleton } from "./block-skeleton";

/** Props of {@link ForumList}. */
export interface ForumListProps {
  className?: string;
  /** The heading, "Forums" by default. `null` hides the whole header. */
  title?: React.ReactNode;
}

/** The newest post of a forum and its subforums, on wide layouts. */
const LastPost = ({
  post,
}: {
  post: NonNullable<ForumTreeStats["lastPost"]>;
}) => (
  <div className="relative z-1 hidden w-60 shrink-0 items-center gap-3 @2xl/block:flex">
    {post.author ? (
      <Avatar
        alt=""
        className="size-8 shrink-0 rounded-full"
        size={32}
        user={post.author}
      />
    ) : (
      <span
        aria-hidden="true"
        className="bg-muted size-8 shrink-0 rounded-full"
      />
    )}
    <div className="flex min-w-0 flex-col text-sm leading-relaxed">
      <HrefLink
        className="text-foreground focus-visible:ring-ring truncate rounded-sm font-medium underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:outline-none"
        href={
          post.commentSlug
            ? commentPermalink(post.commentSlug)
            : topicHref(post.topic.slug)
        }
        title={post.topic.title}
      >
        {post.topic.title}
      </HrefLink>
      <span className="text-muted-foreground flex min-w-0 items-center gap-1.5">
        <span className="truncate">
          {post.author ? (
            <UserFormat format user={post.author} />
          ) : (
            <AuthorAttribution attribution={post.authorAttribution} />
          )}
        </span>
        {post.publishedAt ? (
          <span className="shrink-0">
            <span aria-hidden="true">· </span>
            <TimeAgo date={post.publishedAt} />
          </span>
        ) : null}
      </span>
    </div>
  </div>
);

const ForumRow = ({
  forum,
  stats,
}: {
  forum: ForumTreeNode;
  stats: null | ReadonlyMap<number, ForumTreeStats>;
}) => {
  const t = useTranslations("@vitnode/forum.blocks");
  const locale = useLocale();
  const destination = forumRedirect(forum, locale);
  const { canRead } = forum.access;
  const summary =
    stats && canRead && !destination ? forumBranchSummary(forum, stats) : null;
  const href = destination ?? forumHref(forum.slug);

  return (
    <li className="group/forum hover:bg-muted/60 has-[[data-row-link]:focus-visible]:ring-ring relative flex items-center gap-3 px-4 py-3 transition-colors duration-150 ease-out has-[[data-row-link]:focus-visible]:ring-2 has-[[data-row-link]:focus-visible]:ring-inset @2xl/block:gap-4">
      <ForumIcon
        className="size-10 self-start rounded-lg"
        color={forum.metadata.color}
        icon={forum.metadata.icon}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <h3 className="text-foreground flex min-w-0 items-center gap-1.5 text-base leading-snug font-medium">
          <HrefLink
            className="min-w-0 wrap-anywhere underline-offset-4 group-hover/forum:underline after:absolute after:inset-0 focus-visible:outline-none"
            data-row-link=""
            href={href}
            {...sharedItemPart(forumHref(forum.slug), "title")}
          >
            {forum.name}
          </HrefLink>
          {destination ? (
            <ArrowSquareOutIcon
              aria-label={t("forums.external")}
              className="text-muted-foreground size-4 shrink-0"
              role="img"
            />
          ) : canRead ? null : (
            <LockIcon
              aria-label={t("forums.members_only")}
              className="text-muted-foreground size-4 shrink-0"
              role="img"
              weight="duotone"
            />
          )}
        </h3>
        {canRead && forum.metadata.description ? (
          <p className="text-muted-foreground line-clamp-2 text-sm leading-relaxed text-pretty wrap-anywhere">
            {forum.metadata.description}
          </p>
        ) : null}
        {summary ? (
          <p className="text-muted-foreground text-sm leading-relaxed tabular-nums">
            {t("topics", { count: summary.topics })}
            <span aria-hidden="true"> · </span>
            {t("comments", { count: summary.comments })}
          </p>
        ) : null}
        {forum.children.length > 0 ? (
          <ul
            aria-label={t("forums.subforums", { name: forum.name })}
            className="relative z-1 flex w-fit flex-wrap gap-x-4 pt-1"
          >
            {forum.children.map(child => (
              <li className="min-w-0" key={child.id}>
                <HrefLink
                  className="text-foreground focus-visible:ring-ring flex min-h-7 min-w-0 items-center gap-1.5 rounded-sm text-sm underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:outline-none pointer-coarse:min-h-9"
                  href={forumRedirect(child, locale) ?? forumHref(child.slug)}
                >
                  <ForumIcon
                    className="size-5 rounded-md *:size-3 *:text-xs"
                    color={child.metadata.color}
                    icon={child.metadata.icon}
                  />
                  <span className="truncate">{child.name}</span>
                </HrefLink>
              </li>
            ))}
          </ul>
        ) : null}
      </div>

      {summary?.lastPost ? <LastPost post={summary.lastPost} /> : null}
    </li>
  );
};

const ForumListContent = ({ title }: Pick<ForumListProps, "title">) => {
  const t = useTranslations("@vitnode/forum.blocks");
  const locale = useLocale();
  const { data: session } = useSessionQuery();
  const [{ data: forums }, { data: statsList }] = useSuspenseQueries({
    queries: [blockForumsQueryOptions(locale), blockForumStatsQueryOptions()],
  });
  const tree = React.useMemo(() => contentContainerTree(forums), [forums]);
  const stats = statsList && indexBy(statsList, item => item.forumId);

  return (
    <>
      <PageBlockHeader
        href={FORUM_HREF}
        linkLabel={t("forums.all")}
        title={title === undefined ? t("forums.title") : title}
      />
      {tree.length === 0 ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia illustration="discussion" variant="icon">
              <ChatsIcon aria-hidden="true" weight="duotone" />
            </EmptyMedia>
            <EmptyTitle render={<h3 />}>{t("forums.empty.title")}</EmptyTitle>
            <EmptyDescription>{t("forums.empty.desc")}</EmptyDescription>
          </EmptyHeader>
          {session?.user?.isAdmin ? (
            <EmptyContent>
              <HrefLink
                className={buttonVariants({ variant: "outline" })}
                href="/admin/forum/forums"
              >
                <PlusIcon aria-hidden="true" />
                {t("forums.empty.action")}
              </HrefLink>
            </EmptyContent>
          ) : null}
        </Empty>
      ) : (
        <Card>
          <CardPanel render={<ul />}>
            {tree.map(forum => (
              <ForumRow forum={forum} key={forum.id} stats={stats} />
            ))}
          </CardPanel>
        </Card>
      )}
    </>
  );
};

/**
 * The top-level forums the visitor may see, one row each: icon, name,
 * description, counts, subforums and, where there is room, the newest post.
 * Loads its own data and texts, so it needs no route loader.
 *
 * @example
 * ```tsx
 * import { ForumList } from "@vitnode/forum/blocks";
 *
 * <ForumList title="Browse by game" />;
 * ```
 */
export const ForumList = ({ className, title }: ForumListProps) => (
  <PageBlock
    className={className}
    fallback={<BlockRowsSkeleton hasHeader={title !== null} rows={4} />}
    namespaces={["@vitnode/forum.blocks"]}
  >
    <ForumListContent title={title} />
  </PageBlock>
);
