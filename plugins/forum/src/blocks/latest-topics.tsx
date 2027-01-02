import {
  ChatIcon,
  ChatsIcon,
  CheckCircleIcon,
  LockIcon,
  NotePencilIcon,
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
import { HrefLink } from "@vitnode/core/tanstack/link";
import { PageBlock, PageBlockHeader } from "@vitnode/core/tanstack/page-block";
import { sharedItemPart } from "@vitnode/core/tanstack/view-transitions";
import { useFormatter, useLocale, useTranslations } from "use-intl";

import type { ForumFeedSort } from "@/feed-sorts";
import type { Forum } from "@/pages/forum-data";

import { indexBy } from "@/pages/forum-data";
import { feedHref, topicHref, topicNewHref } from "@/pages/forum-links";
import { ForumIcon, TimeAgo } from "@/pages/forum-ui";
import { canStartTopic } from "@/pages/topic-destinations";

import type { BlockTopic } from "./block-queries";

import {
  blockForumsQueryOptions,
  blockLimit,
  blockTopicsQueryOptions,
} from "./block-queries";
import { BlockRowsSkeleton } from "./block-skeleton";

/** Props of {@link LatestTopics}. */
export interface LatestTopicsProps {
  className?: string;
  /** How many topics to list, from 1 to 25. Defaults to 5. */
  limit?: number;
  /**
   * Which topics come first: `new` (the default), `active` for the latest
   * reply, or `hot`, `top` and `views` as on `/forum`.
   */
  sort?: ForumFeedSort;
  /** The heading, "Latest topics" by default. `null` hides the whole header. */
  title?: React.ReactNode;
}

const TopicRow = ({
  forum,
  showsActivity,
  topic,
}: {
  forum: Forum | undefined;
  showsActivity: boolean;
  topic: BlockTopic;
}) => {
  const t = useTranslations("@vitnode/forum.blocks");
  const format = useFormatter();
  const href = topicHref(topic.slug);
  const date = showsActivity
    ? (topic.lastActivityAt ?? topic.publishedAt)
    : topic.publishedAt;

  return (
    <li className="group/topic hover:bg-muted/60 has-[a:focus-visible]:ring-ring relative flex items-center gap-3 px-4 py-3 transition-colors duration-150 ease-out has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-inset">
      <span aria-hidden="true" className="relative shrink-0">
        <ForumIcon
          className="size-10 rounded-lg"
          color={forum?.metadata.color}
          icon={forum?.metadata.icon}
        />
        {topic.author ? (
          <Avatar
            alt=""
            className="ring-card dark:ring-popover absolute -end-1 -bottom-1 size-5 rounded-full ring-2"
            size={20}
            user={topic.author}
          />
        ) : null}
      </span>

      <div className="flex min-w-0 flex-1 flex-col">
        <h3 className="text-foreground flex min-w-0 items-center gap-1.5 text-base leading-snug font-medium">
          {topic.closed ? (
            <LockIcon
              aria-label={t("closed")}
              className="text-muted-foreground size-4 shrink-0"
              role="img"
              weight="duotone"
            />
          ) : null}
          <HrefLink
            className="line-clamp-2 min-w-0 wrap-anywhere underline-offset-4 group-hover/topic:underline after:absolute after:inset-0 focus-visible:outline-none @lg/block:line-clamp-1"
            href={href}
            {...sharedItemPart(href, "title")}
          >
            {topic.title}
          </HrefLink>
          {topic.solved ? (
            <CheckCircleIcon
              aria-label={t("solved")}
              className="text-success size-4 shrink-0"
              role="img"
              weight="duotone"
            />
          ) : null}
        </h3>
        <p className="text-muted-foreground flex min-w-0 items-center gap-x-1 text-sm leading-relaxed">
          <span className="min-w-0 truncate">
            {topic.author ? (
              <UserFormat format user={topic.author} />
            ) : (
              <AuthorAttribution attribution={topic.authorAttribution} />
            )}
            {forum ? (
              <>
                <span aria-hidden="true"> · </span>
                {forum.name}
              </>
            ) : null}
          </span>
          {date ? (
            <span className="shrink-0">
              <span aria-hidden="true">· </span>
              <TimeAgo date={date} />
            </span>
          ) : null}
        </p>
      </div>

      <span className="text-muted-foreground flex shrink-0 items-center gap-1.5 text-sm tabular-nums">
        <ChatIcon aria-hidden="true" className="size-4" weight="duotone" />
        <span aria-hidden="true">{format.number(topic.commentCount)}</span>
        <span className="sr-only">
          {t("comments", { count: topic.commentCount })}
        </span>
      </span>
    </li>
  );
};

const LatestTopicsContent = ({
  limit,
  sort,
  title,
}: Pick<LatestTopicsProps, "title"> & {
  limit: number;
  sort: ForumFeedSort;
}) => {
  const t = useTranslations("@vitnode/forum.blocks");
  const locale = useLocale();
  const [{ data: topics }, { data: forums }] = useSuspenseQueries({
    queries: [
      blockTopicsQueryOptions({ limit, sort }),
      blockForumsQueryOptions(locale),
    ],
  });
  const forumsById = indexBy(forums, forum => forum.id);
  const canStart = forums.some(canStartTopic);

  return (
    <>
      <PageBlockHeader
        href={feedHref({ sort })}
        linkLabel={t("latest_topics.all")}
        title={title === undefined ? t("latest_topics.title") : title}
      />
      {topics.length === 0 ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia illustration="post" variant="icon">
              <ChatsIcon aria-hidden="true" weight="duotone" />
            </EmptyMedia>
            <EmptyTitle render={<h3 />}>
              {t("latest_topics.empty.title")}
            </EmptyTitle>
            <EmptyDescription>
              {t(
                canStart
                  ? "latest_topics.empty.desc"
                  : "latest_topics.empty.desc_no_create",
              )}
            </EmptyDescription>
          </EmptyHeader>
          {canStart ? (
            <EmptyContent>
              <HrefLink
                className={buttonVariants({ variant: "outline" })}
                href={topicNewHref()}
              >
                <NotePencilIcon aria-hidden="true" weight="duotone" />
                {t("latest_topics.empty.action")}
              </HrefLink>
            </EmptyContent>
          ) : null}
        </Empty>
      ) : (
        <Card>
          <CardPanel render={<ul />}>
            {topics.map(topic => (
              <TopicRow
                forum={forumsById.get(topic.forum)}
                key={topic.id}
                showsActivity={sort === "active"}
                topic={topic}
              />
            ))}
          </CardPanel>
        </Card>
      )}
    </>
  );
};

/**
 * The newest topics of every forum the visitor may read, one row each: the
 * forum's icon with the author's avatar, the title, the forum and the number
 * of comments. Loads its own data and texts, so it needs no route loader.
 *
 * @example
 * ```tsx
 * import { LatestTopics } from "@vitnode/forum/blocks";
 *
 * <LatestTopics limit={5} />;
 * ```
 */
export const LatestTopics = ({
  className,
  limit = 5,
  sort = "new",
  title,
}: LatestTopicsProps) => {
  const count = blockLimit(limit);

  return (
    <PageBlock
      className={className}
      fallback={<BlockRowsSkeleton hasHeader={title !== null} rows={count} />}
      namespaces={["@vitnode/forum.blocks"]}
    >
      <LatestTopicsContent limit={count} sort={sort} title={title} />
    </PageBlock>
  );
};
