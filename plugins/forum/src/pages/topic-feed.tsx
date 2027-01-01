import {
  ArrowClockwiseIcon,
  ArrowUpIcon,
  CaretDownIcon,
  CaretRightIcon,
  ChartBarHorizontalIcon,
  ChatIcon,
  ChatsIcon,
  CheckCircleIcon,
  ChecksIcon,
  EyeIcon,
  FlameIcon,
  FunnelSimpleIcon,
  LockIcon,
  NotePencilIcon,
  PulseIcon,
  PushPinIcon,
  QuestionIcon,
  RowsIcon,
  SparkleIcon,
  TrophyIcon,
} from "@phosphor-icons/react/ssr";
import { useSuspenseInfiniteQuery } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { Avatar } from "@vitnode/core/components/avatar";
import { ConfirmActionAlertDialog } from "@vitnode/core/components/confirm-action/confirm-action-alert-dialog";
import { ContentTagLinks } from "@vitnode/core/components/tags/tag-links";
import {
  ActionSwapIcon,
  ActionSwapText,
} from "@vitnode/core/components/ui/action-swap";
import { Badge } from "@vitnode/core/components/ui/badge";
import { Button, buttonVariants } from "@vitnode/core/components/ui/button";
import { Card, CardContent } from "@vitnode/core/components/ui/card";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@vitnode/core/components/ui/empty";
import { Tabs, TabsList, TabsTrigger } from "@vitnode/core/components/ui/tabs";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@vitnode/core/components/ui/tooltip";
import { contentTarget } from "@vitnode/core/content";
import { useWindowVirtualList } from "@vitnode/core/hooks/use-window-virtual-list";
import { lineIcon } from "@vitnode/core/lib/line-icon";
import { useSessionQuery } from "@vitnode/core/tanstack/auth";
import {
  AutoTranslateMark,
  useAutoTranslateContext,
  useAutoTranslation,
} from "@vitnode/core/tanstack/auto-translate";
import { ContentViewCount } from "@vitnode/core/tanstack/content";
import { HrefLink } from "@vitnode/core/tanstack/link";
import { ReactionBar } from "@vitnode/core/tanstack/reactions";
import { sharedItemPart } from "@vitnode/core/tanstack/view-transitions";
import { cn } from "cn";
import React from "react";
// `useChosenTab` commits before the navigation transition would hold it back.
// react-doctor-disable-next-line react-doctor/no-flush-sync
import { flushSync } from "react-dom";
import { useTranslations } from "use-intl";

import type { PrefixLabel, PrefixOptions } from "@/content/prefix";
import type {
  ForumFeedSolutionFilter,
  ForumFeedSort,
  ForumFeedTopWindow,
} from "@/feed-sorts";

import { commentRef, topicRef } from "@/content/refs";
import {
  FORUM_FEED_DEFAULT_SOLUTION_FILTER,
  FORUM_FEED_DEFAULT_SORT,
  FORUM_FEED_DEFAULT_TOP_WINDOW,
  FORUM_FEED_SOLUTION_FILTERS,
  FORUM_FEED_SORTS,
  FORUM_FEED_TOP_WINDOWS,
  isWindowedForumFeedSort,
} from "@/feed-sorts";
import { manifest } from "@/manifest.gen";

import type { FeedReads, TopicReadState } from "./feed-reads";
import type { FeedReply, FeedTopic, Forum } from "./forum-data";
import type { ForumSearch } from "./forum-links";
import type { FeedRequest } from "./forum-queries";

import { useCardOpen } from "./feed-card-open";
import {
  mapChanged,
  useLivePatches,
  useNewTopics,
  useTopicLive,
} from "./feed-live";
import { FeedMedia } from "./feed-media";
import { createFeedNavigation } from "./feed-navigation";
import { useFeedReads } from "./feed-reads";
import {
  feedReplyFields,
  feedTopicFields,
  feedTranslateItems,
  REPLY_EXCERPTS,
  TOPIC_EXCERPTS,
} from "./feed-translations";
import { forumHref, loginHref, topicHref, topicNewHref } from "./forum-links";
import { feedInfiniteQueryOptions } from "./forum-queries";
import { FeedCardSkeleton } from "./forum-skeletons";
import { ForumIcon, PersonAvatar, PersonName, TimeAgo } from "./forum-ui";
import { TopicPoints } from "./topic-points";
import { PrefixSelect, TopicPrefix } from "./topic-prefix";
import { UnreadDot } from "./topic-unread-dot";

const FunnelSimpleLineIcon = lineIcon(FunnelSimpleIcon);

const SORT_ICONS: Record<ForumFeedSort, typeof FlameIcon> = {
  active: lineIcon(PulseIcon),
  hot: FlameIcon,
  new: SparkleIcon,
  top: TrophyIcon,
  views: EyeIcon,
};

const SOLUTION_ICONS: Record<ForumFeedSolutionFilter, typeof FlameIcon> = {
  all: RowsIcon,
  solved: CheckCircleIcon,
  unsolved: QuestionIcon,
};

/** Builds the URL of the same feed with another sort or window. */
export type FeedHref = (search: ForumSearch) => string;

const prefersReducedMotion = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** How far the new feed travels in when its sort changes. */
const FEED_SHIFT_PX = 12;

/**
 * Which way the next feed comes in: +1 from the end side (a tab after the
 * current one), -1 from the start side. Set by the tab, read by the feed as it
 * renders the new sort.
 */
const feedSwitch = { direction: 0 };

/** How long the time range takes to open; closing is quicker. */
const RANGE_OPEN_MS = 200;
const RANGE_CLOSE_MS = 150;

/**
 * Opens another sort or window of the feed, remembering which way it lies so
 * the new feed can enter from that side.
 *
 * Rendering the new feed is one long task, so the navigation waits for the
 * next paint: started in the click's own task, it would hold back the frame
 * that shows the tab picked. Once that frame is out, the indicator's slide
 * runs on the compositor and keeps moving while the feed renders. `wait`
 * holds it back longer for an animation that needs the main thread every
 * frame - the time range opening or closing - while the feed's data already
 * loads.
 */
const useSwitchFeed = () => {
  const router = useRouter();
  const [navigation] = React.useState(createFeedNavigation);
  React.useLayoutEffect(() => navigation.cancel, [navigation]);

  return (href: string, direction: number, wait = 0) => {
    if (wait > 0) {
      // Its types require `to`; `href`, when given, takes its place.
      void router.preloadRoute({ href, to: href });
    }
    navigation.schedule(() => {
      feedSwitch.direction = direction;
      void router.navigate({ href, resetScroll: false });
    }, wait);
  };
};

/**
 * The feed's entrance when its sort or window changes: from half opacity and
 * a short step toward the tab picked, before the new list is first painted.
 * Not a view transition: the feed can be thousands of pixels tall, so two
 * snapshots of it cost a frame or more to capture, and fading one list out
 * before the other is in leaves the area blank for a moment. Starting at half
 * opacity, the area is never empty. Reduced motion keeps the fade only.
 */
const useFeedEntrance = (
  ref: React.RefObject<HTMLElement | null>,
  requestKey: string,
) => {
  const shownKey = React.useRef(requestKey);

  React.useLayoutEffect(() => {
    const element = ref.current;
    if (shownKey.current === requestKey || !element) return;
    shownKey.current = requestKey;
    const direction = feedSwitch.direction;
    feedSwitch.direction = 0;
    // Only a tab switch: a new forum brings its own page transition.
    if (direction === 0) return;

    const sign = document.documentElement.dir === "rtl" ? -1 : 1;
    const shift = prefersReducedMotion() ? 0 : direction * sign * FEED_SHIFT_PX;
    for (const animation of element.getAnimations()) animation.cancel();
    element.animate(
      [
        { opacity: 0.5, translate: `${shift}px 0` },
        { opacity: 1, translate: "0 0" },
      ],
      { duration: 200, easing: "cubic-bezier(0.23, 1, 0.32, 1)" },
    );
  }, [ref, requestKey]);
};

/**
 * The tab just picked, shown as selected before the navigation lands, so the
 * indicator moves on the click rather than once the new feed has loaded. The
 * choice commits at once: the navigation that follows runs as a transition,
 * which would otherwise hold it back until the new feed is ready.
 */
const useChosenTab = <T extends string>(current: T) => {
  const [chosen, setChosen] = React.useState<null | { from: T; value: T }>(
    null,
  );

  // Once navigation lands, Back must not revive the optimistic choice.
  if (chosen && chosen.from !== current) setChosen(null);

  return [
    chosen?.value ?? current,
    (value: T) => {
      flushSync(() => {
        setChosen({ from: current, value });
      });
    },
  ] as const;
};

/** The whole label opens the system picker. Keep its select at 16px to avoid iOS focus zoom. */
const FeedPicker = <T extends string>({
  icon: Icon,
  label,
  value,
  options,
  name,
  caption,
  onChange,
  compact = false,
}: {
  caption?: string;
  compact?: boolean;
  icon?: typeof FlameIcon;
  label: string;
  name: (option: T) => string;
  onChange: (option: T) => void;
  options: readonly T[];
  value: T;
}) => (
  <label className="has-focus-visible:ring-ring/50 hover:bg-foreground/5 active:bg-foreground/10 relative inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-1 rounded-lg px-1.5 text-sm font-medium whitespace-nowrap transition-[background-color,scale] duration-150 ease-out select-none active:scale-97 has-focus-visible:ring-3 motion-reduce:transition-none motion-reduce:active:scale-100 @max-2xs:px-0.5">
    <select
      aria-label={label}
      className="absolute inset-0 z-10 size-full cursor-pointer touch-manipulation appearance-none text-base opacity-0"
      onChange={event => onChange(event.currentTarget.value as T)}
      value={value}
    >
      {options.map(option => (
        <option key={option} value={option}>
          {name(option)}
        </option>
      ))}
    </select>
    <span aria-hidden className="flex items-center gap-1.5">
      {Icon ? (
        <ActionSwapIcon
          className={cn(compact && "@max-xs:hidden")}
          value={value}
        >
          <Icon aria-hidden className="size-4.5" weight="duotone" />
        </ActionSwapIcon>
      ) : null}
      <ActionSwapText value={value}>{caption ?? name(value)}</ActionSwapText>
    </span>
    <CaretDownIcon
      aria-hidden
      className="text-muted-foreground size-3.5 shrink-0"
    />
  </label>
);

/**
 * The prefix a feed link names, also by an earlier slug. One the forum no
 * longer offers still shows, by its slug, so the filter can be cleared.
 */
const shownPrefixOf = (
  slug: string | undefined,
  prefixes: PrefixOptions["prefixes"] = [],
): null | PrefixLabel => {
  if (!slug) return null;

  return (
    prefixes.find(
      prefix => prefix.slug === slug || prefix.aliases.includes(slug),
    ) ?? {
      color: null,
      icon: null,
      id: 0,
      name: [{ languageCode: "en", value: slug }],
      slug,
    }
  );
};

/** A single row of native pickers on phones and tab groups on larger screens. */
export const FeedSortNav = ({
  hrefFor,
  search,
  prefixes,
  solutions = false,
}: {
  hrefFor: FeedHref;
  search: ForumSearch;
  /** The prefixes the forum offers; the filter shows when there are any. */
  prefixes?: PrefixOptions["prefixes"];
  /** Whether a forum of this feed takes solutions: shows All, Solved and Unsolved. */
  solutions?: boolean;
}) => {
  const t = useTranslations("@vitnode/forum.forums.feed");
  const switchFeed = useSwitchFeed();
  const [sort, chooseSort] = useChosenTab(
    search.sort ?? FORUM_FEED_DEFAULT_SORT,
  );
  const [range, chooseRange] = useChosenTab(
    search.t ?? FORUM_FEED_DEFAULT_TOP_WINDOW,
  );
  const [solution, chooseSolution] = useChosenTab<ForumFeedSolutionFilter>(
    search.solution ?? FORUM_FEED_DEFAULT_SOLUTION_FILTER,
  );
  // The filter survives a new sort or range; the sort survives a new filter.
  const kept = {
    prefix: search.prefix,
    ...(solution === "all" ? {} : { solution }),
  };

  const isTop = isWindowedForumFeedSort(sort);
  const showSolution = solutions || solution !== "all";
  const changeSort = (next: ForumFeedSort, animateRange = false) => {
    const opens = isWindowedForumFeedSort(next);
    const togglesRange =
      animateRange && opens !== isTop && !prefersReducedMotion();
    chooseSort(next);
    switchFeed(
      hrefFor({ ...kept, sort: next }),
      Math.sign(
        FORUM_FEED_SORTS.indexOf(next) - FORUM_FEED_SORTS.indexOf(sort),
      ),
      togglesRange ? (opens ? RANGE_OPEN_MS : RANGE_CLOSE_MS) : 0,
    );
  };
  const changeRange = (next: ForumFeedTopWindow) => {
    chooseRange(next);
    switchFeed(
      hrefFor({ ...kept, sort, t: next }),
      Math.sign(
        FORUM_FEED_TOP_WINDOWS.indexOf(next) -
          FORUM_FEED_TOP_WINDOWS.indexOf(range),
      ),
    );
  };
  const changeSolution = (next: ForumFeedSolutionFilter) => {
    if (next === solution) return;
    chooseSolution(next);
    switchFeed(
      hrefFor({
        sort,
        ...(isTop ? { t: range } : {}),
        prefix: search.prefix,
        ...(next === "all" ? {} : { solution: next }),
      }),
      Math.sign(
        FORUM_FEED_SOLUTION_FILTERS.indexOf(next) -
          FORUM_FEED_SOLUTION_FILTERS.indexOf(solution),
      ),
    );
  };

  return (
    <>
      {prefixes?.length || search.prefix ? (
        <PrefixSelect
          label={t("prefix.label")}
          none={t("prefix.all")}
          onChange={prefix => {
            switchFeed(
              hrefFor({ ...kept, sort, t: range, prefix: prefix?.slug }),
              0,
            );
          }}
          options={prefixes ?? []}
          value={shownPrefixOf(search.prefix, prefixes)}
        />
      ) : null}
      <div className="@container -mx-1.5 flex flex-wrap items-center gap-1 sm:hidden">
        <FeedPicker
          caption={sort === "views" ? t("sort.views_short") : undefined}
          compact={isTop && showSolution}
          icon={SORT_ICONS[sort]}
          label={t("sort.label")}
          name={item => t(`sort.${item}`)}
          onChange={changeSort}
          options={FORUM_FEED_SORTS}
          value={sort}
        />
        <div
          aria-hidden={!isTop}
          className="transition-opacity duration-150 ease-out inert:w-0 inert:opacity-0"
          inert={!isTop}
        >
          <FeedPicker
            label={t("window.label")}
            name={item => t(`window.${item}`)}
            onChange={changeRange}
            options={FORUM_FEED_TOP_WINDOWS}
            value={range}
          />
        </div>
        {showSolution ? (
          <div className="ms-auto">
            <FeedPicker
              compact={isTop}
              icon={
                solution === "all"
                  ? FunnelSimpleLineIcon
                  : SOLUTION_ICONS[solution]
              }
              label={t("solution.label")}
              name={item =>
                item === "all"
                  ? t("solution.all_topics")
                  : t(`solution.${item}`)
              }
              onChange={changeSolution}
              options={FORUM_FEED_SOLUTION_FILTERS}
              value={solution}
            />
          </div>
        ) : null}
      </div>
      <div className="hidden min-w-0 flex-col sm:flex">
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
          <Tabs
            className="min-w-0"
            onValueChange={value => changeSort(value as ForumFeedSort, true)}
            value={sort}
          >
            <TabsList
              aria-label={t("sort.label")}
              className="max-w-full justify-start overflow-x-auto"
            >
              {FORUM_FEED_SORTS.map(item => {
                const Icon = SORT_ICONS[item];

                return (
                  <TabsTrigger className="gap-1" key={item} value={item}>
                    <Icon
                      aria-hidden
                      className={cn(showSolution && "@max-3xl/filters:hidden")}
                      weight="duotone"
                    />
                    {t(`sort.${item}`)}
                  </TabsTrigger>
                );
              })}
            </TabsList>
          </Tabs>
          {showSolution ? (
            <Tabs
              className="min-w-0"
              onValueChange={value =>
                changeSolution(value as ForumFeedSolutionFilter)
              }
              value={solution}
            >
              <TabsList
                aria-label={t("solution.label")}
                className="max-w-full justify-start overflow-x-auto"
              >
                {FORUM_FEED_SOLUTION_FILTERS.map(item => {
                  const Icon = SOLUTION_ICONS[item];

                  return (
                    <TabsTrigger className="gap-1" key={item} value={item}>
                      <Icon
                        aria-hidden
                        className="@max-3xl/filters:hidden"
                        weight="duotone"
                      />
                      {t(`solution.${item}`)}
                    </TabsTrigger>
                  );
                })}
              </TabsList>
            </Tabs>
          ) : null}
        </div>

        {/* Expand the desktop time range without pushing the feed down in one frame. */}
        <div
          className="grid -translate-y-1 grid-rows-[0fr] opacity-0 transition-[grid-template-rows,opacity,translate] duration-150 ease-out data-open:translate-y-0 data-open:grid-rows-[1fr] data-open:opacity-100 data-open:duration-200 data-open:ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:translate-y-0 motion-reduce:transition-opacity"
          data-open={isTop ? "" : undefined}
          inert={!isTop}
        >
          <div className="min-h-0 min-w-0 overflow-clip">
            <div className="pt-2">
              <Tabs
                onValueChange={value =>
                  changeRange(value as ForumFeedTopWindow)
                }
                value={range}
              >
                <TabsList
                  aria-label={t("window.label")}
                  className="max-w-full justify-start overflow-x-auto pb-1.5"
                  variant="line"
                >
                  {FORUM_FEED_TOP_WINDOWS.map(item => (
                    <TabsTrigger
                      className="flex-none px-2.5"
                      key={item}
                      value={item}
                    >
                      {t(`window.${item}`)}
                    </TabsTrigger>
                  ))}
                </TabsList>
              </Tabs>
            </div>
          </div>
        </div>
      </div>
    </>
  );
};

/**
 * A feed and the signed-in member's read state for it. The feed grows a page
 * at a time; loaders warm it with `feedInfiniteQueryOptions`.
 */
export const useTopicFeed = (request: FeedRequest) => {
  const options = feedInfiniteQueryOptions(request);
  const feed = useSuspenseInfiniteQuery(options);
  const requestKey = JSON.stringify(options.queryKey);

  // New topics the reader chose to show, above the feed. A new sort or forum
  // starts without them.
  const [revealed, setRevealed] = React.useState<{
    key: string;
    topics: FeedTopic[];
  }>({ key: requestKey, topics: [] });
  const { solution } = request;
  const { fresh, pages, shownIds, topics } = React.useMemo(() => {
    // A live update can solve or unsolve a card after it loaded: in a
    // Solved or Unsolved feed it then leaves, as a reload would drop it.
    const belongs = (topic: FeedTopic) =>
      !solution || topic.solved === (solution === "solved");
    const fresh = (revealed.key === requestKey ? revealed.topics : []).filter(
      belongs,
    );
    const shownIds = new Set<number>();
    for (const topic of fresh) shownIds.add(topic.id);
    // Filter only revealed topics. Copies across ordinary pages stay in place.
    const pages = feed.data.pages.map(page =>
      shownIds.size || solution
        ? page.topics.filter(topic => !shownIds.has(topic.id) && belongs(topic))
        : page.topics,
    );
    const topics = pages.length === 1 ? pages[0] : pages.flat();
    for (const topic of topics) shownIds.add(topic.id);

    return { fresh, pages, shownIds, topics };
  }, [feed.data.pages, revealed, requestKey, solution]);
  const newTopics = useNewTopics(
    request,
    shownIds,
    feed.data.pages[0]?.latestIds,
  );
  const reads = useFeedReads([fresh, ...pages]);

  useLivePatches(
    React.useCallback(patch => {
      setRevealed(previous => {
        const topics = mapChanged(previous.topics, patch);
        return topics === previous.topics ? previous : { ...previous, topics };
      });
    }, []),
  );

  const { acknowledge, pending } = newTopics;
  /** Moves the pending new topics to the top of the feed. */
  const reveal = React.useCallback(() => {
    setRevealed(previous => ({
      key: requestKey,
      topics: [
        ...pending,
        ...(previous.key === requestKey ? previous.topics : []),
      ],
    }));
    acknowledge(pending);
  }, [acknowledge, pending, requestKey]);

  return {
    feed,
    fresh,
    pending,
    reads,
    /** Whether the Solved and Unsolved filters apply to this feed. */
    solutions: feed.data.pages[0]?.solutions ?? false,
    resetFresh: () => setRevealed({ key: requestKey, topics: [] }),
    reveal,
    topics,
  };
};

type TopicFeedState = ReturnType<typeof useTopicFeed>;

/**
 * "Mark all read" behind a confirmation: everything posted until now, in
 * every forum. Nothing for guests.
 */
export const MarkAllReadButton = ({ reads }: { reads: FeedReads }) => {
  const t = useTranslations("@vitnode/forum.forums.feed");
  if (!reads.signedIn) return null;

  return (
    <Tooltip>
      <ConfirmActionAlertDialog
        description={t("mark_all_read.desc")}
        icon={<ChecksIcon aria-hidden />}
        onSubmit={async ({ onClose }) => {
          await reads.markAllRead();
          onClose();
        }}
        submitVariant="default"
        textSubmit={t("mark_all_read.submit")}
        title={t("mark_all_read.title")}
      >
        <TooltipTrigger
          render={
            <Button
              aria-label={t("mark_all_read.button")}
              className="max-sm:size-11 max-sm:px-0"
              size="sm"
              variant="ghost"
            >
              <ChecksIcon aria-hidden="true" />
              <span className="hidden sm:inline">
                {t("mark_all_read.button")}
              </span>
            </Button>
          }
        />
      </ConfirmActionAlertDialog>
      <TooltipContent className="sm:hidden">
        {t("mark_all_read.button")}
      </TooltipContent>
    </Tooltip>
  );
};

/**
 * The topic's header: the forum's icon with the author's avatar on its corner,
 * the forum's name over "author · age". On a forum's own page (no `forum`),
 * the author leads instead.
 */
const FeedHeader = ({
  forum,
  mark,
  topic,
  selectTopic,
}: {
  forum?: Forum;
  /** Beside the age, such as the mark of a translated card. */
  mark?: React.ReactNode;
  selectTopic?: (topic: FeedTopic) => React.ReactNode;
  topic: FeedTopic;
}) => (
  <header className="flex min-w-0 items-center gap-3 px-3 py-2.5">
    {forum ? (
      <span className="relative shrink-0">
        <HrefLink aria-hidden="true" href={forumHref(forum.slug)} tabIndex={-1}>
          <ForumIcon
            className="size-10 rounded-lg"
            color={forum.metadata.color}
            icon={forum.metadata.icon}
            {...sharedItemPart(forumHref(forum.slug), "avatar")}
          />
        </HrefLink>
        <span
          className="ring-card absolute -end-1 -bottom-1 rounded-full ring-2"
          {...sharedItemPart(topicHref(topic.slug), "avatar")}
        >
          <PersonAvatar person={topic.author} size={24} />
        </span>
      </span>
    ) : (
      <span
        className="flex shrink-0 rounded-full"
        {...sharedItemPart(topicHref(topic.slug), "avatar")}
      >
        <PersonAvatar person={topic.author} size={40} />
      </span>
    )}
    <div className="flex min-w-0 flex-1 flex-col">
      {forum ? (
        <HrefLink
          className="text-foreground w-fit max-w-full truncate font-semibold underline-offset-4 hover:underline"
          href={forumHref(forum.slug)}
          {...sharedItemPart(forumHref(forum.slug), "title")}
        >
          {forum.name}
        </HrefLink>
      ) : null}
      <p
        className={cn(
          "text-muted-foreground flex min-w-0 gap-x-1.5 text-sm",
          !forum ? "flex-col items-start" : "flex-wrap items-center",
        )}
      >
        <span
          className={cn(
            "flex max-w-full min-w-0 truncate",
            !forum && "text-foreground",
          )}
        >
          <PersonName
            attribution={topic.authorAttribution}
            person={topic.author}
          />
        </span>
        {topic.publishedAt ? (
          <>
            {forum ? <span aria-hidden="true">·</span> : null}
            <span className="flex max-w-full shrink-0 items-center gap-1.5">
              <TimeAgo date={topic.publishedAt} />
              {mark}
            </span>
          </>
        ) : null}
      </p>
    </div>
    {selectTopic?.(topic)}
    <TopicPoints initial={topic.points} layout="compact" topicId={topic.id} />
  </header>
);

const ReplyBubble = ({ reply }: { reply: FeedReply }) => {
  const { elementRef, ...translation } = useAutoTranslation({
    contentTypeId: commentRef.id,
    excerpts: REPLY_EXCERPTS,
    fields: feedReplyFields(reply),
    id: reply.id,
  });

  return (
    <div className="flex gap-3" ref={elementRef}>
      <PersonAvatar person={reply.author} size={32} />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <p className="flex flex-wrap items-center gap-x-2 text-sm">
          <span className="text-foreground font-semibold">
            <PersonName
              attribution={reply.authorAttribution}
              person={reply.author}
            />
          </span>
          {reply.publishedAt ? (
            <span className="text-muted-foreground">
              <TimeAgo date={reply.publishedAt} />
            </span>
          ) : null}
          <span className="text-muted-foreground flex empty:hidden">
            <AutoTranslateMark translation={translation} />
          </span>
        </p>
        <p className="text-foreground line-clamp-2 text-sm leading-relaxed break-words">
          {translation.values.body}
        </p>
      </div>
    </div>
  );
};

/** A link into the topic's comments that looks like a reply box. */
const ReplyPrompt = ({ topic }: { topic: FeedTopic }) => {
  const t = useTranslations("@vitnode/forum.forums.replies");
  const session = useSessionQuery();
  const user = session.data?.user;
  const comments = `${topicHref(topic.slug)}#comments`;

  if (topic.closed) {
    return (
      <p className="text-muted-foreground flex min-h-10 flex-1 items-center gap-2 px-3 text-sm">
        <LockIcon
          aria-hidden="true"
          className="size-4 shrink-0"
          weight="duotone"
        />
        {t("closed")}
      </p>
    );
  }

  return (
    <HrefLink
      className="bg-card dark:bg-input/30 border-input text-muted-foreground hover:text-foreground hover:border-ring ease-fluid flex min-h-9 flex-1 basis-40 items-center gap-2 rounded-md border px-3 text-sm transition-colors duration-150 motion-reduce:transition-none pointer-coarse:min-h-11"
      href={user ? comments : loginHref(comments)}
    >
      {user ? (
        <Avatar alt="" className="size-6 rounded-full" size={24} user={user} />
      ) : null}
      {!user
        ? t("log_in")
        : topic.commentCount === 0
          ? t("be_first")
          : t("write")}
    </HrefLink>
  );
};

const MoreLink = ({
  children,
  href,
}: {
  children: React.ReactNode;
  href: string;
}) => (
  <HrefLink
    className="text-muted-foreground hover:text-foreground flex min-h-9 items-center gap-1 text-sm font-medium underline-offset-4 hover:underline pointer-coarse:min-h-11"
    href={href}
  >
    {children}
    <CaretRightIcon aria-hidden="true" className="size-4 rtl:rotate-180" />
  </HrefLink>
);

/**
 * Under the card: its first reply and a reply box; for a topic with new
 * replies since the member read it, the newest of them instead.
 */
const CardReplies = ({
  state,
  topic,
}: {
  state: TopicReadState;
  topic: FeedTopic;
}) => {
  const t = useTranslations("@vitnode/forum.forums.replies");
  const comments = `${topicHref(topic.slug)}#comments`;

  if (state.kind === "updated") {
    const newest = topic.replies.latest.slice(-state.newReplies);

    return (
      <div className="flex flex-col gap-2.5 px-3 py-2.5">
        <p className="text-primary flex items-center gap-2 text-sm font-semibold">
          <ChatIcon aria-hidden="true" className="size-4" weight="duotone" />
          {t("new_since", { count: state.newReplies })}
        </p>
        {newest.map(reply => (
          <ReplyBubble key={reply.id} reply={reply} />
        ))}
        <div className="flex flex-wrap items-center gap-3">
          <MoreLink href={comments}>{t("jump")}</MoreLink>
          <ReplyPrompt topic={topic} />
        </div>
      </div>
    );
  }

  const first = topic.replies.first;
  const more = topic.commentCount - (first ? 1 : 0);

  return (
    <div className="flex flex-col gap-2.5 px-3 py-2.5">
      {first ? <ReplyBubble reply={first} /> : null}
      <div className="flex flex-wrap items-center gap-3">
        {more > 0 ? (
          <MoreLink href={comments}>{t("view_more", { count: more })}</MoreLink>
        ) : null}
        <ReplyPrompt topic={topic} />
      </div>
    </div>
  );
};

const CardBadge = ({
  children,
  icon: Icon,
  variant,
}: Pick<React.ComponentProps<typeof Badge>, "children" | "variant"> & {
  icon: typeof PushPinIcon;
}) => (
  <Badge variant={variant}>
    <Icon aria-hidden="true" data-icon="inline-start" weight="duotone" />
    {children}
  </Badge>
);

const FeedCard = ({
  forum,
  loadedAt,
  onMarkRead,
  prefixHref,
  selectTopic,
  state,
  topic,
  ...props
}: Omit<React.ComponentProps<"li">, "children"> & {
  /** The topic's forum; omit on the forum's own page. */
  forum?: Forum;
  /** When the feed loaded the card, for the live updates. */
  loadedAt: number;
  onMarkRead: () => void;
  /** The topic's forum with only the topics that share its prefix. */
  prefixHref?: string;
  selectTopic?: (topic: FeedTopic) => React.ReactNode;
  state: TopicReadState;
  topic: FeedTopic;
}) => {
  const t = useTranslations("@vitnode/forum.forums.feed");
  const href = topicHref(topic.slug);
  const titleId = `feed-topic-${topic.id}`;
  const target = contentTarget(manifest.id, topicRef, topic.id);
  const handlers = useCardOpen(href);
  const ref = React.useRef<HTMLElement>(null);
  useTopicLive(topic.id, ref, loadedAt);
  const { elementRef, ...translation } = useAutoTranslation({
    contentTypeId: topicRef.id,
    excerpts: TOPIC_EXCERPTS,
    fields: feedTopicFields(topic),
    id: topic.id,
  });
  const { body: excerpt, title } = translation.values;
  const isRead = state.kind === "read";
  const isUpdated = state.kind === "updated";
  const isUnread = state.kind === "unread" || isUpdated;

  return (
    <li {...props}>
      <Card
        className="group hover:ring-foreground/20 has-[[data-topic-select][aria-checked=true]]:ring-primary has-[[data-card-link]:focus-visible]:ring-ring has-[[data-card-link]:focus-visible]:ring-offset-background cursor-pointer has-[[data-card-link]:focus-visible]:ring-2 has-[[data-card-link]:focus-visible]:ring-offset-2 has-[[data-topic-select][aria-checked=true]]:ring-2"
        render={<article aria-labelledby={titleId} ref={ref} {...handlers} />}
      >
        <FeedHeader
          forum={forum}
          mark={<AutoTranslateMark translation={translation} />}
          selectTopic={selectTopic}
          topic={topic}
        />

        <CardContent className="p-0">
          <div
            className="flex min-w-0 flex-col gap-2 px-4 py-3"
            ref={elementRef}
          >
            {topic.pinned || topic.solved || topic.poll ? (
              <div className="flex flex-wrap items-center gap-1.5">
                {topic.pinned ? (
                  <CardBadge icon={PushPinIcon} variant="secondary">
                    {t("pinned")}
                  </CardBadge>
                ) : null}
                {topic.solved ? (
                  <CardBadge icon={CheckCircleIcon} variant="success">
                    {t("solved")}
                  </CardBadge>
                ) : null}
                {topic.poll ? (
                  <CardBadge icon={ChartBarHorizontalIcon} variant="outline">
                    {t("poll")}
                  </CardBadge>
                ) : null}
              </div>
            ) : null}
            <div className="flex items-start">
              {topic.closed ? <ClosedMark /> : null}
              <h3
                className={cn(
                  "min-w-0 flex-1 text-lg leading-snug font-semibold tracking-tight text-pretty wrap-anywhere",
                  isRead ? "text-foreground/85" : "text-foreground",
                )}
                id={titleId}
              >
                {/* Part of the title's first line, so a long title wraps under it. */}
                {isUnread ? <UnreadDot onPress={onMarkRead} /> : null}
                <TopicPrefix href={prefixHref} prefix={topic.prefix} />
                <HrefLink
                  className="underline-offset-4 group-hover:underline focus-visible:outline-none"
                  data-card-link=""
                  href={href}
                  {...sharedItemPart(href, "title")}
                >
                  {title}
                </HrefLink>
              </h3>
            </div>

            {excerpt ? (
              <p className="text-muted-foreground line-clamp-2 text-base leading-relaxed text-pretty break-words sm:line-clamp-3">
                {excerpt}
              </p>
            ) : null}

            {topic.media.length > 0 ? (
              <FeedMedia media={topic.media} title={title} />
            ) : null}

            {/* Links: a click opens the tag's search, not the card. */}
            <ContentTagLinks tags={topic.tags} />
          </div>

          <footer className="flex flex-wrap items-center justify-between gap-2 border-t px-4 py-1.5">
            <ReactionBar target={target} />
            <div className="flex items-center gap-2">
              <ContentViewCount
                className="text-muted-foreground text-sm"
                value={topic.viewCount}
              />
              <CommentCount topic={topic} />
            </div>
          </footer>
        </CardContent>
        <CardReplies state={state} topic={topic} />
      </Card>
    </li>
  );
};

/** A lock before a closed topic's title, named for screen readers. */
const ClosedMark = () => {
  const t = useTranslations("@vitnode/forum.forums");

  return (
    <span className="text-muted-foreground me-2 flex shrink-0 pt-1.5">
      <LockIcon aria-hidden="true" className="size-4" weight="duotone" />
      <span className="sr-only">{t("closed")}</span>
    </span>
  );
};

const CommentCount = ({ topic }: { topic: FeedTopic }) => {
  const t = useTranslations("@vitnode/forum.forums");

  return (
    <HrefLink
      className={buttonVariants({ size: "sm", variant: "ghost" })}
      href={`${topicHref(topic.slug)}#comments`}
    >
      <ChatIcon aria-hidden="true" weight="duotone" />
      {t("comment_count", { count: topic.commentCount })}
    </HrefLink>
  );
};

/** A card with a reply preview and no pictures, before it is measured. */
const CARD_ESTIMATE_PX = 360;
const SEPARATOR_ESTIMATE_PX = 28;
/** Matches the feed's `gap-3`. */
const ROW_GAP_PX = 12;

/**
 * The bottom of the feed: loads the next page well before the reader gets
 * there (with a button as the keyboard fallback), skeletons while it does,
 * and a short note when the feed ends.
 */
export const FeedEnd = ({
  feed,
  loaded,
  withForum,
}: {
  feed: Pick<
    TopicFeedState["feed"],
    | "data"
    | "fetchNextPage"
    | "hasNextPage"
    | "isFetchingNextPage"
    | "isFetchNextPageError"
  >;
  loaded: number;
  /** Whether the cards carry their forum, to draw the skeletons alike. */
  withForum: boolean;
}) => {
  const t = useTranslations("@vitnode/forum.forums.feed");
  const ref = React.useRef<HTMLDivElement>(null);
  const {
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    isFetchNextPageError,
  } = feed;
  // After a failure only the reader asks again: the end is still in view, so
  // the observer would repeat the request forever.
  const loadsOnScroll =
    hasNextPage && !isFetchingNextPage && !isFetchNextPageError;

  React.useEffect(() => {
    const element = ref.current;
    if (!element || !loadsOnScroll) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) void fetchNextPage();
      },
      { rootMargin: "800px 0px" },
    );
    observer.observe(element);

    return () => {
      observer.disconnect();
    };
  }, [fetchNextPage, loadsOnScroll]);

  return (
    <div className="flex flex-col gap-3" ref={ref}>
      <p aria-live="polite" className="sr-only">
        {t("loaded", { count: loaded })}
      </p>
      {isFetchNextPageError ? (
        <div
          className="flex flex-col items-center gap-3 py-6 text-center"
          role="alert"
        >
          <p className="text-muted-foreground text-sm leading-relaxed">
            {t("load_more_error")}
          </p>
          <Button
            isLoading={isFetchingNextPage}
            onClick={() => void fetchNextPage()}
            size="sm"
            variant="outline"
          >
            <ArrowClockwiseIcon aria-hidden="true" />
            {t("retry")}
          </Button>
        </div>
      ) : isFetchingNextPage ? (
        <>
          <FeedCardSkeleton withForum={withForum} />
          <FeedCardSkeleton withForum={withForum} />
        </>
      ) : hasNextPage ? (
        <Button
          className="self-center"
          onClick={() => void fetchNextPage()}
          variant="ghost"
        >
          <CaretDownIcon aria-hidden="true" />
          {t("load_more")}
        </Button>
      ) : feed.data.pages.length > 1 ? (
        <div className="text-muted-foreground flex flex-col items-center gap-3 py-6 text-center text-sm leading-relaxed">
          <p>{t("end")}</p>
          <Button
            onClick={() => {
              window.scrollTo({
                behavior: prefersReducedMotion() ? "auto" : "smooth",
                top: 0,
              });
            }}
            size="sm"
            variant="outline"
          >
            <ArrowUpIcon aria-hidden="true" />
            {t("back_to_top")}
          </Button>
        </div>
      ) : null}
    </div>
  );
};

/**
 * An empty feed: no topics yet, none in a Top window, or none solved or
 * unsolved - with a way out of a filter, or to post the first topic.
 */
const FeedEmpty = ({
  canCreate,
  forumId,
  hrefFor,
  request,
}: {
  canCreate: boolean;
  forumId?: number;
  hrefFor: FeedHref;
  request: FeedRequest;
}) => {
  const t = useTranslations("@vitnode/forum.forums");
  const isTopWindow =
    isWindowedForumFeedSort(request.sort) &&
    (request.t ?? FORUM_FEED_DEFAULT_TOP_WINDOW) !== "all";
  const { solution } = request;
  const empty = solution
    ? (`feed.empty_${solution}` as const)
    : isTopWindow
      ? ("feed.empty_top" as const)
      : ("empty_forum" as const);
  const EmptyIcon = solution ? SOLUTION_ICONS[solution] : ChatsIcon;

  return (
    <Empty className="border">
      <EmptyHeader>
        <EmptyMedia
          variant="icon"
          illustration={isTopWindow && !solution ? "chart" : "post"}
        >
          <EmptyIcon aria-hidden="true" weight="duotone" />
        </EmptyMedia>
        <EmptyTitle render={<h3 />}>{t(`${empty}.title`)}</EmptyTitle>
        <EmptyDescription>
          {empty === "empty_forum" && !canCreate
            ? t("empty_forum.desc_no_create")
            : t(`${empty}.desc`)}
        </EmptyDescription>
      </EmptyHeader>
      {solution ? (
        <EmptyContent>
          <HrefLink
            className={buttonVariants({ variant: "outline" })}
            href={hrefFor({ sort: request.sort, t: request.t })}
          >
            <RowsIcon aria-hidden="true" weight="duotone" />
            {t("feed.show_all")}
          </HrefLink>
        </EmptyContent>
      ) : canCreate ? (
        <EmptyContent>
          <HrefLink
            className={buttonVariants({ variant: "outline" })}
            href={topicNewHref(forumId)}
          >
            <NotePencilIcon aria-hidden="true" weight="duotone" />
            {t("new_topic")}
          </HrefLink>
        </EmptyContent>
      ) : null}
    </Empty>
  );
};

/**
 * A ranked feed of topics that grows as the reader scrolls, one card each:
 * the forum (with the author's avatar), title, excerpt and pictures, points
 * and reactions, and a preview of the replies. The whole card opens the topic.
 * For a signed-in member a dot marks what they have not read - press it to
 * mark the topic read - and a topic with new replies since they read it shows
 * the newest ones under the card. A read topic keeps everything; only its
 * title quiets.
 */
export const TopicFeed = ({
  canCreate,
  forumId,
  forums,
  hrefFor,
  selectTopic,
  request,
  state,
}: {
  /** Whether the viewer may start a topic in the forum, or in any of them. */
  canCreate: boolean;
  /** The forum the feed belongs to; its "new topic" link starts there. */
  forumId?: number;
  /** Forums by id, to label each topic. Omit when the feed is one forum's. */
  forums?: ReadonlyMap<number, Forum>;
  /** The same feed with another sort or filter, for the filtered empty state. */
  hrefFor: FeedHref;
  request: FeedRequest;
  /** Keep the mobile byline stacked even while permissions are loading. */
  selectTopic?: (topic: FeedTopic) => React.ReactNode;
  state: TopicFeedState;
}) => {
  const t = useTranslations("@vitnode/forum.forums");
  const { feed, fresh, pending, reads, reveal, topics } = state;
  const listRef = React.useRef<HTMLDivElement>(null);
  const prefixHrefOf = (topic: FeedTopic) => {
    if (!topic.prefix) return undefined;
    const search = { prefix: topic.prefix.slug };
    const forum = forums?.get(topic.forum);

    return forum ? forumHref(forum.slug, search) : hrefFor(search);
  };
  useFeedEntrance(listRef, JSON.stringify(request));
  const loadedAt = feed.dataUpdatedAt;
  // Cards the loader did not cover - later pages, new topics - ask for their
  // translations as they load, before the reader scrolls to them.
  const translate = useAutoTranslateContext();
  const prime = translate?.auto ? translate.prime : undefined;
  React.useEffect(() => {
    void prime?.(feedTranslateItems([...fresh, ...topics]));
  }, [fresh, prime, topics]);
  // Until a reader reveals new topics the feed itself is the virtual list.
  // A null row separates the revealed cards from the earlier ones.
  const rows = !fresh.length
    ? topics
    : topics.length
      ? [...fresh, null, ...topics]
      : fresh;
  const list = useWindowVirtualList<HTMLUListElement>({
    count: rows.length,
    estimateSize: index =>
      rows[index] === null ? SEPARATOR_ESTIMATE_PX : CARD_ESTIMATE_PX,
    gap: ROW_GAP_PX,
    getItemKey: index => rows[index]?.id ?? "earlier",
  });
  const newTopicsButton =
    pending.length > 0 ? (
      <div className="pointer-events-none sticky top-30 z-10 flex justify-center sm:top-32">
        <Button
          className="pointer-events-auto rounded-full shadow-lg"
          onClick={() => {
            reveal();
            listRef.current?.scrollIntoView({
              behavior: prefersReducedMotion() ? "auto" : "smooth",
              block: "start",
            });
          }}
        >
          <ArrowUpIcon aria-hidden="true" />
          {t("feed.show_new", { count: pending.length })}
        </Button>
      </div>
    ) : null;

  if (topics.length === 0 && fresh.length === 0) {
    return (
      <div className="flex flex-col gap-3" ref={listRef}>
        {newTopicsButton}
        <FeedEmpty
          canCreate={canCreate}
          forumId={forumId}
          hrefFor={hrefFor}
          request={request}
        />
      </div>
    );
  }

  return (
    <div
      aria-busy={feed.isFetching}
      className="flex scroll-mt-24 flex-col gap-3"
      ref={listRef}
    >
      {newTopicsButton}
      <ul className="flex flex-col gap-3" {...list.listProps}>
        {list.items.map(item => {
          const topic = rows.at(item.index);
          if (topic === undefined) return null;

          return topic === null ? (
            <li
              aria-label={t("feed.earlier")}
              className="text-muted-foreground before:bg-border after:bg-border flex items-center gap-3 py-1 text-sm font-medium before:h-px before:flex-1 after:h-px after:flex-1"
              key={item.key}
              role="separator"
              {...list.rowProps(item)}
            >
              {t("feed.earlier")}
            </li>
          ) : (
            <FeedCard
              forum={forums?.get(topic.forum)}
              key={item.key}
              loadedAt={loadedAt}
              onMarkRead={() => {
                void reads.markRead([topic]);
              }}
              prefixHref={prefixHrefOf(topic)}
              selectTopic={selectTopic}
              state={reads.stateOf(topic)}
              topic={topic}
              {...list.rowProps(item)}
            />
          );
        })}
      </ul>
      <FeedEnd
        feed={feed}
        loaded={topics.length}
        withForum={forumId === undefined}
      />
    </div>
  );
};
