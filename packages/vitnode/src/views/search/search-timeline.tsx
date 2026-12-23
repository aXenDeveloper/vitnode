import { cn } from "cn";
import React from "react";
import {
  useFormatter,
  useLocale,
  useNow,
  useTimeZone,
  useTranslations,
} from "use-intl";

import { DateFormat } from "@/components/date-format";
import { TooltipGroup, TooltipWithContent } from "@/components/ui/tooltip";
import { UserFormat } from "@/components/user-format";
import { useWindowVirtualList } from "@/hooks/use-window-virtual-list";
import { reactionTitle } from "@/tanstack/reactions/query";
import { ReactionIcon } from "@/tanstack/reactions/reaction-icon";

import type {
  SearchResultItem,
  SearchTimelineEntry,
  SearchTimelineOwner,
  SearchTimelineReactionEntry,
} from "./types";

import { getSearchTypeRenderer } from "./registry";
import {
  ActivityLink,
  ResultLink,
  resultTitlePart,
} from "./search-feed-primitives";
import { TimelineCard } from "./timeline-card";
import { TimelineHeading, useTimelineNavigation } from "./timeline-dates";
import {
  groupTimelineReactions,
  isTimelineReactionGroup,
  TIMELINE_GROUP_VISIBLE_ITEMS,
  type TimelineReactionGroup,
  type TimelineRow,
} from "./timeline-reaction-groups";
import { isSearchTimelineReaction } from "./types";

const dateOf = (item: SearchTimelineEntry): Date =>
  typeof item.createdAt === "string"
    ? new Date(item.createdAt)
    : item.createdAt;

/** Stable local calendar day key shared by both activity timelines. */
const useDayKey = () => {
  const timeZone = useTimeZone();
  const formatter = React.useMemo(
    () =>
      new Intl.DateTimeFormat("en-CA", {
        day: "2-digit",
        month: "2-digit",
        timeZone,
        year: "numeric",
      }),
    [timeZone],
  );

  return formatter.format;
};

const groupConsecutive = <T,>(
  items: readonly T[],
  keyOf: (item: T) => string,
) => {
  const groups: { items: T[]; key: string }[] = [];

  for (const item of items) {
    const key = keyOf(item);
    const last = groups.at(-1);
    if (last?.key === key) last.items.push(item);
    else groups.push({ items: [item], key });
  }

  return groups;
};

type TimelineReaction = SearchTimelineReactionEntry["reaction"];

const ReactionRailNode = ({ reaction }: { reaction: TimelineReaction }) => {
  const locale = useLocale();

  return (
    <TooltipWithContent text={reactionTitle(reaction, locale)}>
      <span className="bg-card text-card-foreground ring-foreground/8 flex size-8 shrink-0 items-center justify-center rounded-full shadow-xs ring-1 @2xl:size-9">
        <ReactionIcon className="size-4" reaction={reaction} />
      </span>
    </TooltipWithContent>
  );
};

const ReactionTitle = ({ reaction }: { reaction: TimelineReaction }) => {
  const locale = useLocale();

  return <span className="sr-only">{reactionTitle(reaction, locale)}: </span>;
};

const ReactionOwner = ({ owner }: { owner?: SearchTimelineOwner }) =>
  owner ? (
    <UserFormat className="relative z-10" format link user={owner} />
  ) : null;

/** A comment's link has a hash: its title isn't the heading of that page. */
const reactionTitlePart = (url: null | string) =>
  url && !url.includes("#") ? resultTitlePart(url) : undefined;

const REACTION_TARGET_LINK =
  "text-foreground font-medium underline-offset-4 hover:underline";

// A 24px line with 12px above it puts the text and rail icon on the same center.
// Keep the time beside the title on wide rows, and let long titles wrap on phones.
const ReactionLine = ({
  children,
  date,
  title,
}: {
  children: React.ReactNode;
  date: Date | string;
  title: string;
}) => (
  <p className="text-muted-foreground min-w-0 text-sm leading-6 wrap-anywhere @xl:flex @xl:items-center @xl:gap-3">
    <span className="min-w-0 @xl:truncate" title={title}>
      {children}
    </span>{" "}
    <span className="whitespace-nowrap @xl:ms-auto @xl:shrink-0">
      <span aria-hidden className="@xl:hidden">
        ·{" "}
      </span>
      <DateFormat date={date} timeOnly />
    </span>
  </p>
);

const ReactionRow = ({
  entry,
  owner,
}: {
  entry: SearchTimelineReactionEntry;
  owner?: SearchTimelineOwner;
}) => {
  const t = useTranslations("core.reactions.timeline");

  return (
    <ReactionLine date={entry.createdAt} title={entry.target.title}>
      <ReactionTitle reaction={entry.reaction} />
      {t.rich("reacted", {
        target: chunks => (
          <ResultLink className={REACTION_TARGET_LINK} href={entry.target.url}>
            <span {...reactionTitlePart(entry.target.url)}>{chunks}</span>
          </ResultLink>
        ),
        title: entry.target.title,
        user: () => <ReactionOwner owner={owner} />,
      })}
    </ReactionLine>
  );
};

const ReactionGroup = ({
  group,
  owner,
}: {
  group: TimelineReactionGroup;
  owner?: SearchTimelineOwner;
}) => {
  const t = useTranslations("core.reactions.timeline");
  const visible = group.entries.slice(0, TIMELINE_GROUP_VISIBLE_ITEMS);
  const hidden = group.entries.length - visible.length;

  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <ReactionLine date={group.createdAt} title={group.context.title}>
        <ReactionTitle reaction={group.reaction} />
        {t.rich("reacted_in", {
          count: group.entries.length,
          kind: group.targetKind,
          target: chunks => (
            <ActivityLink href={group.context.url}>
              <span {...reactionTitlePart(group.context.url)}>{chunks}</span>
            </ActivityLink>
          ),
          title: group.context.title,
          user: () => <ReactionOwner owner={owner} />,
        })}
      </ReactionLine>
      <ol className="flex flex-col gap-1">
        {visible.map(entry => (
          <li
            className="text-muted-foreground flex min-w-0 items-center gap-2 text-sm leading-relaxed"
            key={entryKey(entry)}
          >
            <ResultLink
              className={cn(REACTION_TARGET_LINK, "min-w-0 truncate")}
              href={entry.target.url}
            >
              <span
                className="block truncate"
                {...reactionTitlePart(entry.target.url)}
              >
                {entry.target.title}
              </span>
            </ResultLink>
            <span aria-hidden="true">·</span>
            <span className="shrink-0">
              <DateFormat date={entry.createdAt} timeOnly />
            </span>
          </li>
        ))}
      </ol>
      {hidden > 0 && (
        <p className="text-muted-foreground text-sm leading-relaxed">
          {t("more", { count: hidden })}
        </p>
      )}
    </div>
  );
};

const RailNode = ({ item }: { item: SearchResultItem }) => {
  const t = useTranslations("core.search");
  const renderer = getSearchTypeRenderer(item.itemType, item.metadata);
  const Icon = renderer.icon;

  return (
    <TooltipWithContent text={t(renderer.labelKey)}>
      <span className="bg-card text-muted-foreground ring-foreground/8 flex size-8 shrink-0 items-center justify-center rounded-full shadow-xs ring-1 @2xl:size-9">
        <Icon aria-hidden className="size-4" weight="duotone" />
      </span>
    </TooltipWithContent>
  );
};

const entryKey = (entry: SearchTimelineEntry): string =>
  isSearchTimelineReaction(entry)
    ? `reaction-${entry.target.pluginId}-${entry.target.type}-${entry.target.id}-${entry.reaction.code}`
    : `${entry.itemType}-${entry.itemId}`;

const rowKey = (row: TimelineRow): string =>
  isTimelineReactionGroup(row)
    ? `group-${row.entries.map(entryKey).join("|")}`
    : entryKey(row);

export interface TimelineDay {
  key: string;
  label: string;
  rows: TimelineRow[];
  size: number;
  weekday: string;
}

// Scrolling changes the active heading and row offsets, not their contents.
const DayRows = React.memo(
  ({
    day,
    owner,
    last,
  }: {
    day: TimelineDay;
    last: boolean;
    owner?: SearchTimelineOwner;
  }) => (
    <>
      <ol className="flex flex-col">
        {day.rows.map((row, index) => {
          const reaction = "reaction" in row;
          const lastRow = index === day.rows.length - 1;
          // A reaction breaks the card between adjacent runs of posts and comments.
          const first = index === 0 || "reaction" in day.rows[index - 1];
          const end = lastRow || "reaction" in day.rows[index + 1];
          return (
            <li className="flex gap-2.5 @2xl:gap-4" key={rowKey(row)}>
              <div className="flex w-10 shrink-0 flex-col items-center @2xl:w-12">
                <span
                  aria-hidden
                  className={cn(
                    "bg-border w-px",
                    reaction
                      ? "h-2 @2xl:h-1.5"
                      : first
                        ? "h-4 @2xl:h-3.5"
                        : "h-3 @2xl:h-2.5",
                  )}
                />
                {reaction ? (
                  <ReactionRailNode reaction={row.reaction} />
                ) : (
                  <RailNode item={row} />
                )}
                {!(lastRow && last) && (
                  <span aria-hidden className="bg-border w-px grow" />
                )}
              </div>
              {reaction ? (
                <div className="min-w-0 flex-1 py-3">
                  {isTimelineReactionGroup(row) ? (
                    <ReactionGroup group={row} owner={owner} />
                  ) : (
                    <ReactionRow entry={row} owner={owner} />
                  )}
                </div>
              ) : (
                <div
                  className={cn(
                    "bg-card text-card-foreground border-foreground/10 relative min-w-0 flex-1 border-x border-t px-1 @2xl:px-1.5",
                    first ? "rounded-t-3xl pt-1" : "border-t-border/60",
                    end && "rounded-b-3xl border-b pb-1",
                    "has-[a.timeline-link:focus-visible]:ring-ring hover:has-[a.timeline-link:hover]:bg-muted/65 hover:has-[a.timeline-link:hover]:text-foreground has-[a.timeline-link:focus-visible]:ring-2 has-[a.timeline-link:focus-visible]:ring-inset motion-safe:transition-colors motion-safe:duration-150",
                  )}
                >
                  <TimelineCard item={row} ownerId={owner?.id} />
                </div>
              )}
            </li>
          );
        })}
      </ol>
      {!last && (
        <div aria-hidden className="flex h-4 w-10 justify-center @2xl:w-12">
          <span className="bg-border w-px" />
        </div>
      )}
    </>
  ),
);

/** Shared activity timeline. Keep consecutive runs in source order, including relevance-ranked hits. */
export const SearchTimeline = ({
  items,
  owner,
  chronological,
}: {
  chronological: boolean;
  items: SearchTimelineEntry[];
  owner?: SearchTimelineOwner;
}) => {
  const format = useFormatter();
  const t = useTranslations("core.search");
  const dayKey = useDayKey();
  const todayKey = dayKey(useNow({ updateInterval: 60_000 }));
  const days = React.useMemo(
    () =>
      groupConsecutive(items, item => dayKey(dateOf(item))).map(
        ({ items: group, key }): TimelineDay => {
          const date = dateOf(group[0]);
          const today = key === todayKey;
          const year =
            key.slice(0, 4) !== todayKey.slice(0, 4) ? "numeric" : undefined;
          return {
            key,
            size: group.length,
            weekday: today
              ? t("discover.today")
              : format.dateTime(date, { weekday: "long" }),
            label: format.dateTime(date, {
              month: "long",
              day: "numeric",
              year,
            }),
            rows: group.some(isSearchTimelineReaction)
              ? groupTimelineReactions(group)
              : group,
          };
        },
      ),
    [items, format, t, dayKey, todayKey],
  );
  const picker = React.useMemo(
    () =>
      chronological &&
      days.length > 1 &&
      new Set(days.map(day => day.key)).size === days.length,
    [chronological, days],
  );
  const list = useWindowVirtualList<HTMLOListElement>({
    count: days.length,
    getItemKey: React.useCallback(
      (index: number) => days[index].key + ":" + rowKey(days[index].rows[0]),
      [days],
    ),
    estimateSize: index =>
      80 +
      days[index].rows.reduce((height, row) => {
        if (isTimelineReactionGroup(row)) {
          const visible = Math.min(
            row.entries.length,
            TIMELINE_GROUP_VISIBLE_ITEMS,
          );
          return (
            height + 48 + visible * 28 + (row.entries.length > visible ? 28 : 0)
          );
        }
        if (isSearchTimelineReaction(row)) return height + 48;
        return height + (row.image ? 400 : 155);
      }, 0),
  });
  const { active, jump } = useTimelineNavigation({
    list: list.listProps.ref,
    offset: index =>
      list.virtualizer.getVirtualItems().find(item => item.index === index)
        ?.start ?? list.virtualizer.getOffsetForIndex(index, "start")?.[0],
    visible: top =>
      list.virtualizer
        .getVirtualItems()
        .reduce(
          (previous, item) => (item.start <= top ? item.index : previous),
          0,
        ),
  });
  return (
    <TooltipGroup>
      <ol
        className="@container flex min-w-0 flex-col wrap-anywhere"
        {...list.listProps}
      >
        {list.items.map(row => {
          const last = row.index === days.length - 1;
          return (
            <li
              key={row.key}
              {...list.rowProps(row)}
              className={
                picker && last
                  ? "min-h-[calc(100dvh-var(--timeline-top,3.5rem))] sm:min-h-[calc(100dvh-var(--timeline-top,4rem))]"
                  : undefined
              }
            >
              <section className="relative isolate flex flex-col">
                <TimelineHeading
                  active={active === row.index}
                  days={days}
                  index={row.index}
                  jump={picker ? jump : undefined}
                />
                <DayRows day={days[row.index]} last={last} owner={owner} />
              </section>
            </li>
          );
        })}
      </ol>
    </TooltipGroup>
  );
};
