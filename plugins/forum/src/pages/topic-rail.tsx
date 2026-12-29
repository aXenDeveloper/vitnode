import {
  ArrowRightIcon,
  ChatIcon,
  ChatsIcon,
  EyeIcon,
  RowsIcon,
  ShareNetworkIcon,
} from "@phosphor-icons/react/ssr";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Avatar } from "@vitnode/core/components/avatar";
import { lazyDrawer } from "@vitnode/core/components/lazy-drawer";
import { SharePopover } from "@vitnode/core/components/share-popover";
import { Button } from "@vitnode/core/components/ui/button";
import {
  Card,
  CardContent,
  CardFooter,
} from "@vitnode/core/components/ui/card";
import { ContainerIcon } from "@vitnode/core/components/ui/container-icon";
import { SlidingNumber } from "@vitnode/core/components/ui/sliding-number";
import { UserPreview } from "@vitnode/core/components/user-preview";
import { contentTarget } from "@vitnode/core/content";
import { ContentBookmarkButton } from "@vitnode/core/tanstack/bookmarks";
import { HrefLink } from "@vitnode/core/tanstack/link";
import { ReactionPoints } from "@vitnode/core/tanstack/reactions";
import { sharedItemPart } from "@vitnode/core/tanstack/view-transitions";
import { cn } from "cn";
import { useId, useMemo, useRef, useState } from "react";
import { useFormatter, useTranslations, useLocale } from "use-intl";

import { topicRef } from "@/content/refs";
import { manifest } from "@/manifest.gen";

import type { Forum, ForumPerson, ForumStats } from "./forum-data";

import { ForumCover, ForumCounts, ForumIconTile } from "./forum-cover";
import { forumHref, topicHref } from "./forum-links";
import { topicCommentsQueryOptions } from "./topic-comments";
import { TopicPoints } from "./topic-points";

/**
 * Slots in the rail's single row of faces. With more people the last slot
 * counts the rest (`+5`) instead of showing a face.
 */
const FACE_SLOTS = 8;

type Person = NonNullable<ForumPerson>;

export interface TopicRailProps {
  /** The forum's color for the card's wash; the primary color when `null`. */
  color: null | string;
  commentCount: number;
  /** The topic's Follow button, rendered as wide as the rail. */
  follow: React.ReactNode;
  /**
   * The forum's metadata, for its icon tile and description; `null` hides
   * both.
   */
  forumMetadata: Forum["metadata"] | null;
  /**
   * The forum's counts (subforums included) and cover picture for the rail's
   * card; `null` shows the card without them.
   */
  forumStats: null | {
    comments: number;
    cover: ForumStats["cover"];
    topics: number;
  };
  /** Scrolls to the comments, as the page's own `#comments` link does. */
  onCommentsClick: (event: React.MouseEvent<HTMLAnchorElement>) => void;
  /** Scrolls to the post's reactions, the `#reactions` target. */
  onReactionsClick: (event: React.MouseEvent<HTMLAnchorElement>) => void;
  starter: ForumPerson;
  topicId: number;
  topicSlug: string;
  /** The text share targets prefill next to the link. */
  topicTitle: string;
  /** The forums from the top level down to the topic's own. */
  trail: { id: number; name: string; slug: string }[];
  /** `undefined` until the count is known; the tile keeps its room. */
  viewCount: number | undefined;
}

/**
 * Everyone who wrote in the topic, the starter first, from the comments
 * already loaded in the cache - no request of its own.
 */
const useTopicParticipants = (
  topicId: number,
  starter: ForumPerson,
): Person[] => {
  const { data } = useInfiniteQuery(topicCommentsQueryOptions(topicId));
  const people = new Map<number, Person>();
  if (starter) people.set(starter.id, starter);
  for (const page of data?.pages ?? []) {
    for (const node of page.items) {
      const author = node.record?.author;
      if (author && !people.has(author.id)) people.set(author.id, author);
    }
  }

  return [...people.values()];
};

const StatTile = ({
  children,
  label,
}: {
  children: React.ReactNode;
  label: string;
}) => (
  <div className="flex h-full flex-col items-center gap-1 py-2">
    <span className="flex h-11 flex-col items-center justify-between text-lg font-semibold tracking-tight tabular-nums">
      {children}
    </span>
    <span className="text-muted-foreground text-center text-xs">{label}</span>
  </div>
);

/**
 * A tile's number in the same compact notation as Points (`1.3M`), so seven
 * digits still fit a third of the rail; the exact number is in the tooltip.
 */
const CompactCount = ({
  className,
  value,
}: {
  className?: string;
  value: number;
}) => {
  const format = useFormatter();
  const locale = useLocale();
  const formatter = useMemo(
    () => new Intl.NumberFormat(locale, { notation: "compact" }),
    [locale],
  );

  return (
    <SlidingNumber
      className={className}
      title={format.number(value)}
      formatter={formatter}
      value={value}
    />
  );
};

const TopicShareButton = ({
  className,
  topicSlug,
  topicTitle,
  variant,
}: Pick<TopicRailProps, "topicSlug" | "topicTitle"> & {
  className?: string;
  variant: "ghost" | "outline";
}) => {
  const t = useTranslations("core.global.share");

  return (
    <SharePopover align="end" title={topicTitle} url={topicHref(topicSlug)}>
      <Button className={className} size="sm" variant={variant}>
        <ShareNetworkIcon aria-hidden="true" weight="duotone" />
        {t("title")}
      </Button>
    </SharePopover>
  );
};

/**
 * The topic's forum in the rail, as a small copy of the forum page's header:
 * the optional cover, the forum icon, the name, the description and the
 * counts. The name is the link, stretched over the whole card.
 */
const ForumCoverCard = ({
  color,
  forumMetadata,
  forumStats,
  trail,
}: Pick<
  TopicRailProps,
  "color" | "forumMetadata" | "forumStats" | "trail"
>) => {
  const forum = trail.at(-1);
  if (!forum || !forumMetadata) {
    return (
      <ForumCard color={color} forumMetadata={forumMetadata} trail={trail} />
    );
  }
  const parent = trail.length > 1 ? trail.at(-2) : null;
  const forumColor = color ?? "var(--primary)";
  return (
    <Card className="group has-[a:focus-visible]:ring-ring hover:ring-foreground/20 relative isolate has-[a:focus-visible]:ring-2">
      <CardContent className="p-0">
        <ForumCover
          className="h-24 rounded-t-lg"
          color={forumColor}
          media={forumStats?.cover ?? null}
        />
        <div className="-mt-8 flex min-w-0 flex-col gap-2 px-4 pb-4">
          <ForumIconTile
            className="bg-card dark:bg-popover relative size-16"
            forum={{ metadata: forumMetadata }}
            {...sharedItemPart(forumHref(forum.slug), "avatar")}
          />
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            {parent ? (
              <span className="text-muted-foreground truncate text-xs">
                {parent.name}
              </span>
            ) : null}
            <HrefLink
              className="text-foreground flex items-center justify-between gap-1.5 text-base font-semibold tracking-tight outline-none after:absolute after:inset-0"
              data-page-transition="back"
              href={forumHref(forum.slug)}
            >
              <span
                className="truncate"
                {...sharedItemPart(forumHref(forum.slug), "title")}
              >
                {forum.name}
              </span>
              <ArrowRightIcon
                aria-hidden="true"
                className="text-muted-foreground group-hover:text-foreground size-4 shrink-0 transition-[color,translate] duration-150 ease-out motion-safe:group-hover:translate-x-0.5 motion-reduce:transition-none rtl:rotate-180"
              />
            </HrefLink>
          </div>
          {forumMetadata.description ? (
            <p
              className="text-muted-foreground line-clamp-2 leading-relaxed text-pretty"
              title={forumMetadata.description}
            >
              {forumMetadata.description}
            </p>
          ) : null}
        </div>
      </CardContent>
      {forumStats ? (
        <CardFooter>
          <ForumCounts
            comments={forumStats.comments}
            topics={forumStats.topics}
          />
        </CardFooter>
      ) : null}
    </Card>
  );
};

/**
 * The topic's forum as a card washed in the forum's color, with its
 * description in two lines under the name. The name is the link, stretched
 * over the whole card, so the link reads as the forum's name alone.
 */
export const ForumCard = ({
  color,
  forumMetadata,
  trail,
}: Pick<TopicRailProps, "color" | "forumMetadata" | "trail">) => {
  const forum = trail.at(-1);
  if (!forum) return null;
  const parent = trail.length > 1 ? trail.at(-2) : null;
  const description = forumMetadata?.description;

  return (
    <div
      className={cn(
        "group bg-card has-[a:focus-visible]:ring-ring has-[a:active]:bg-muted/60 relative isolate flex gap-3 overflow-hidden rounded-lg border p-3 transition-[border-color,background-color] duration-150 ease-out hover:border-[color-mix(in_oklch,var(--forum)_40%,var(--border))] has-[a:focus-visible]:ring-2",
        description ? "items-start" : "items-center",
      )}
      style={{ "--forum": color ?? "var(--primary)" } as React.CSSProperties}
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 bg-[linear-gradient(to_right,color-mix(in_oklch,var(--forum)_16%,transparent),transparent_70%)] select-none"
      />
      {forumMetadata ? (
        <span
          aria-hidden="true"
          className="flex size-8 shrink-0 items-center justify-center text-[color-mix(in_oklch,var(--forum)_85%,var(--foreground))]"
          {...sharedItemPart(forumHref(forum.slug), "avatar")}
        >
          <ContainerIcon
            className="size-7 rounded-md text-2xl"
            fallback={
              <ChatsIcon aria-hidden className="size-6" weight="duotone" />
            }
            value={forumMetadata.icon}
          />
        </span>
      ) : null}
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        {parent ? (
          <span className="text-muted-foreground truncate text-xs">
            {parent.name}
          </span>
        ) : null}
        <HrefLink
          className="w-fit max-w-full truncate text-sm font-semibold outline-none after:absolute after:inset-0"
          data-page-transition="back"
          href={forumHref(forum.slug)}
          {...sharedItemPart(forumHref(forum.slug), "title")}
        >
          {forum.name}
        </HrefLink>
        {description ? (
          <span
            className="text-muted-foreground line-clamp-2 text-sm leading-relaxed text-pretty"
            title={description}
          >
            {description}
          </span>
        ) : null}
      </span>
      {/* Level with the name once the description pushes it off center. */}
      <ArrowRightIcon
        aria-hidden="true"
        className={cn(
          "text-muted-foreground group-hover:text-foreground size-4 shrink-0 transition-[color,translate] duration-150 ease-out motion-safe:group-hover:translate-x-0.5 motion-reduce:transition-none rtl:rotate-180",
          description && (parent ? "mt-5" : "mt-0.5"),
        )}
      />
    </div>
  );
};

/**
 * The topic's facts beside the post and its comments: the forum, the points,
 * replies and views, everyone who wrote in it and Follow. The page renders it
 * in its 20rem column from `lg` up, and in the Details drawer below that.
 */
export const TopicRail = ({
  inDrawer,
  ...props
}: TopicRailProps & {
  /** In the Details drawer, whose trigger already has Share beside it. */
  inDrawer?: boolean;
}) => {
  const t = useTranslations("@vitnode/forum.topics.detail.rail");
  const format = useFormatter();
  const participants = useTopicParticipants(props.topicId, props.starter);
  const overflows = participants.length > FACE_SLOTS;
  const faces = participants.slice(0, overflows ? FACE_SLOTS - 1 : FACE_SLOTS);
  const hiddenCount = participants.length - faces.length;

  return (
    <div className="flex flex-col gap-4 text-sm">
      <ForumCoverCard
        color={props.color}
        forumMetadata={props.forumMetadata}
        forumStats={props.forumStats}
        trail={props.trail}
      />

      <Card>
        <CardContent className="grid grid-cols-3 gap-1 p-1">
          <a
            className="hover:bg-muted/40 active:bg-muted/60 rounded-lg transition-colors duration-150 ease-out"
            href="#reactions"
            onClick={props.onReactionsClick}
          >
            <StatTile label={t("points")}>
              <TopicPoints layout="tile" topicId={props.topicId} />
            </StatTile>
          </a>
          <a
            className="hover:bg-muted/40 active:bg-muted/60 rounded-lg transition-colors duration-150 ease-out"
            href="#comments"
            onClick={props.onCommentsClick}
          >
            <StatTile label={t("replies")}>
              <ChatIcon
                aria-hidden="true"
                weight="duotone"
                className="text-muted-foreground size-5"
              />
              <CompactCount value={props.commentCount} />
            </StatTile>
          </a>
          <StatTile label={t("views")}>
            <EyeIcon
              aria-hidden="true"
              weight="duotone"
              className="text-muted-foreground size-5"
            />
            <CompactCount
              className={cn(props.viewCount === undefined && "invisible")}
              value={props.viewCount ?? 0}
            />
          </StatTile>
        </CardContent>

        <section className="flex flex-col gap-2 p-3">
          <h2 className="text-muted-foreground text-xs font-semibold">
            {t("people", { count: participants.length })}
          </h2>
          <ul className="flex flex-wrap gap-1">
            {faces.map(person => (
              <li key={person.id}>
                {/* Each face links to the profile and previews it on hover, a
                tap on touch screens. Named by the avatar's alt text. */}
                <UserPreview
                  className="flex items-center justify-center rounded-full transition-[scale] duration-150 ease-out motion-safe:active:scale-97 pointer-coarse:size-11"
                  nameCode={person.nameCode}
                >
                  <Avatar
                    alt={person.name}
                    className="size-8"
                    size={32}
                    user={person}
                  />
                </UserPreview>
              </li>
            ))}
            {hiddenCount > 0 ? (
              <li
                aria-label={t("others", { count: hiddenCount })}
                className="bg-muted text-muted-foreground flex size-8 items-center justify-center rounded-full text-xs font-medium tabular-nums"
                title={t("others", { count: hiddenCount })}
              >
                <span aria-hidden="true">
                  +{format.number(hiddenCount, { notation: "compact" })}
                </span>
              </li>
            ) : null}
          </ul>
        </section>

        <div className="flex flex-col gap-2 border-t p-3">
          <div className="flex gap-2">
            {/* Only the Follow segment stretches; the follower count and the
            delivery menu of a member's split button keep their width. */}
            <div className="flex min-w-0 flex-1 *:w-full [&>[data-slot=button-group]>*:first-child]:flex-1 [&>a]:justify-center [&>button]:justify-center">
              {props.follow}
            </div>
            {/* Private and independent of Follow: saving never notifies. */}
            <ContentBookmarkButton
              contentTypeId={topicRef.id}
              display="icon"
              itemId={props.topicId}
            />
            {inDrawer ? null : (
              <TopicShareButton
                topicSlug={props.topicSlug}
                topicTitle={props.topicTitle}
                variant="outline"
              />
            )}
          </div>
          <p className="text-muted-foreground text-xs leading-relaxed text-pretty">
            {t("follow_hint")} {t("bookmark_hint")}
          </p>
        </div>
      </Card>
    </div>
  );
};

const { Drawer: DetailsDrawer, prepare: prepareDetails } = lazyDrawer(
  async () => (await import("./topic-details-drawer")).TopicDetailsDrawer,
);

/**
 * Below `lg`, show points, replies and sharing in the post footer.
 * Details opens the forum and the full set of stats in a drawer.
 */
export const TopicDetails = ({
  className,
  ...props
}: TopicRailProps & { className?: string }) => {
  const t = useTranslations("@vitnode/forum.topics.detail");
  const [open, setOpen] = useState<boolean | null>(null);
  const id = useId();
  const finalFocus = useRef<HTMLElement>(null);

  // A handled jump closes the drawer and leaves focus at the destination.
  // Modified clicks keep the browser's own navigation and the drawer open.
  const follow =
    (handler: TopicRailProps["onCommentsClick"]) =>
    (event: React.MouseEvent<HTMLAnchorElement>) => {
      handler(event);
      if (!event.defaultPrevented) return;
      finalFocus.current = document.getElementById(
        event.currentTarget.hash.slice(1),
      );
      setOpen(false);
    };

  return (
    <div className={cn("flex flex-col gap-3", className)}>
      {/* Each link reaches 44px tall on touch screens, as buttons do. */}
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-2">
        <a
          className="hover:bg-muted/60 active:bg-muted relative -my-1 rounded-md px-1.5 py-1 transition-colors duration-150 ease-out pointer-coarse:after:absolute pointer-coarse:after:inset-x-0 pointer-coarse:after:-inset-y-1"
          href="#reactions"
          onClick={props.onReactionsClick}
        >
          <ReactionPoints
            target={contentTarget(manifest.id, topicRef, props.topicId)}
          />
        </a>
        <a
          className="text-muted-foreground hover:text-foreground active:text-foreground relative -my-2 inline-flex items-center gap-1.5 py-2 text-sm tabular-nums transition-colors duration-150 pointer-coarse:after:absolute pointer-coarse:after:inset-x-0 pointer-coarse:after:-inset-y-1"
          href="#comments"
          onClick={props.onCommentsClick}
        >
          <ChatIcon aria-hidden="true" className="size-4" weight="duotone" />
          {t("replies", { count: props.commentCount })}
        </a>
        <span className="ms-auto flex gap-1">
          <TopicShareButton
            topicSlug={props.topicSlug}
            topicTitle={props.topicTitle}
            variant="ghost"
          />
          <Button
            aria-controls={open ? id : undefined}
            aria-expanded={!!open}
            aria-haspopup="dialog"
            onClick={event => {
              finalFocus.current = event.currentTarget;
              setOpen(true);
            }}
            onFocus={prepareDetails}
            onPointerDown={prepareDetails}
            size="sm"
            variant="ghost"
          >
            <RowsIcon aria-hidden="true" weight="duotone" />
            {t("rail.details")}
          </Button>
          {open !== null && (
            <DetailsDrawer
              finalFocus={finalFocus}
              id={id}
              onOpenChange={setOpen}
              open={open}
            >
              <TopicRail
                {...props}
                inDrawer
                onCommentsClick={follow(props.onCommentsClick)}
                onReactionsClick={follow(props.onReactionsClick)}
              />
            </DetailsDrawer>
          )}
        </span>
      </div>
    </div>
  );
};
