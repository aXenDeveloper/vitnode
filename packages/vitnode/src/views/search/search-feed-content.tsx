import {
  ArrowClockwiseIcon,
  ArrowDownIcon,
  MagnifyingGlassMinusIcon,
  ClockCounterClockwiseIcon,
} from "@phosphor-icons/react/ssr";
import { useInfiniteQuery } from "@tanstack/react-query";
import { cn } from "cn";
import React from "react";
import { useFormatter, useTranslations } from "use-intl";

import { Avatar } from "@/components/avatar";
import { DateFormat } from "@/components/date-format";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyMessage } from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { userProfileHref } from "@/components/user-format";
import { useWindowVirtualList } from "@/hooks/use-window-virtual-list";
import { LoadErrorEmpty } from "@/views/error/load-error";

import type { SearchFeedQueryOptions } from "./search-feed-query";
import type {
  SearchFeedPage,
  SearchResultAuthor,
  SearchResultItem,
  SearchTimelineEntry,
  SearchTimelineOwner,
} from "./types";

import { getSearchTypeRenderer, useSearchTypeLabel } from "./registry";
import {
  ActivityLink,
  activityOf,
  authorsOf,
  Highlight,
  ItemHiddenIcon,
  ResultLink,
  resultTitlePart,
  type SearchActivity,
} from "./search-feed-primitives";
import {
  SearchHighlightContext,
  searchHighlightPattern,
  searchHighlightWords,
  searchSnippetAround,
  useSearchHighlight,
} from "./search-highlight";
import { SearchTimeline } from "./search-timeline";
import { SearchTimelineSkeleton } from "./search-timeline-skeleton";
import { isSearchTimelineReaction } from "./types";
export {
  classifySearchFeedHref,
  type SearchFeedHrefKind,
  type SearchFeedLinkProps,
} from "./search-feed-primitives";

const SNIPPET_LENGTH = 240;

export type SearchFeedVariant = "list" | "timeline";

export type {
  SearchFeedParams,
  SearchFeedQueryOptions,
} from "./search-feed-query";
export { searchFeedQueryKey } from "./search-feed-query";

const useSnippet = (content: string): string =>
  searchSnippetAround(content, useSearchHighlight(), SNIPPET_LENGTH);

const ItemTitle = ({ item }: { item: SearchResultItem }) =>
  item.url ? (
    <ResultLink className="hover:underline" href={item.url}>
      <span className="block truncate" {...resultTitlePart(item.url)}>
        <Highlight text={item.title} />
      </span>
    </ResultLink>
  ) : (
    <Highlight text={item.title} />
  );

const MAX_SHOWN_AUTHORS = 3;

const AuthorNames = ({ authors }: { authors: SearchResultAuthor[] }) => {
  const t = useTranslations("core.search");
  const format = useFormatter();
  const shown =
    authors.length > MAX_SHOWN_AUTHORS
      ? authors.slice(0, MAX_SHOWN_AUTHORS - 1)
      : authors;
  const rest = authors.length - shown.length;

  return (
    <span className="text-foreground font-medium">
      {format.list([
        ...shown.map(author => author.name),
        ...(rest > 0 ? [t("more_authors", { count: rest })] : []),
      ])}
    </span>
  );
};

const ResultImage = ({ image }: { image: SearchResultItem["image"] }) =>
  image ? (
    <img
      alt=""
      className="bg-muted aspect-video w-full shrink-0 rounded-md object-cover sm:w-40"
      decoding="async"
      height={image.height}
      loading="lazy"
      src={image.url}
      width={image.width}
    />
  ) : null;

const CARD_OVERLAY_LINK =
  "after:absolute after:inset-0 after:rounded-lg focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring";

const ActivitySentence = ({
  activity,
  authors,
  item,
}: {
  activity: SearchActivity;
  authors: SearchResultAuthor[];
  item: SearchResultItem;
}) => {
  const t = useTranslations("core.search");
  const format = useFormatter();
  const [onlyAuthor] = authors.length === 1 ? authors : [];

  return (
    <span className="min-w-0 text-pretty">
      {t.rich(activity.key, {
        author: format.list(authors.map(author => author.name)),
        context: activity.context.title,
        item: item.title,
        link: chunks => <ActivityLink href={item.url}>{chunks}</ActivityLink>,
        profile: chunks => (
          <ActivityLink
            href={onlyAuthor ? userProfileHref(onlyAuthor.nameCode) : null}
          >
            {chunks}
          </ActivityLink>
        ),
        target: () => (
          <ActivityLink href={activity.context.url}>
            <Highlight text={activity.context.title} />
          </ActivityLink>
        ),
      })}
    </span>
  );
};

const ActivityBody = ({
  className,
  item,
  overlayClassName = CARD_OVERLAY_LINK,
  snippet,
}: {
  className?: string;
  item: SearchResultItem;
  overlayClassName?: string;
  snippet: string;
}) => {
  if (item.url && !snippet) {
    return (
      <ResultLink className={overlayClassName} href={item.url}>
        <span className="sr-only">{item.title}</span>
      </ResultLink>
    );
  }
  if (!snippet) return null;

  return item.url ? (
    <ResultLink
      className={cn(
        "text-foreground leading-relaxed",
        overlayClassName,
        className,
      )}
      href={item.url}
    >
      <Highlight text={snippet} />
    </ResultLink>
  ) : (
    <p className={cn("text-foreground leading-relaxed", className)}>
      <Highlight text={snippet} />
    </p>
  );
};

const DraftBadge = () => {
  const t = useTranslations("core.search");

  return <Badge variant="warning">{t("draft")}</Badge>;
};

const SearchResultCard = ({ item }: { item: SearchResultItem }) => {
  const typeLabel = useSearchTypeLabel();
  const renderer = getSearchTypeRenderer(item.itemType, item.metadata);
  const Icon = renderer.icon;
  const snippet = useSnippet(item.content);
  const authors = authorsOf(item);
  const activity = activityOf(item);

  return (
    <Card
      className={cn(
        activity && item.url && "hover:bg-muted/50 relative transition-colors",
      )}
    >
      <CardContent className="flex flex-col-reverse gap-3 sm:flex-row sm:items-start">
        <div className="flex min-w-0 flex-1 gap-3">
          {item.author ? (
            <Avatar size={40} user={item.author} />
          ) : (
            <span className="bg-muted text-muted-foreground flex size-10 items-center justify-center rounded-full">
              <Icon aria-hidden className="size-5" weight="duotone" />
            </span>
          )}

          <div className="flex min-w-0 flex-col gap-1">
            <div className="text-muted-foreground flex flex-wrap items-center gap-x-2 text-sm">
              <span className="bg-muted inline-flex items-center gap-1 rounded px-1.5 py-0.5">
                <Icon aria-hidden className="size-3.5" weight="duotone" />
                {typeLabel(renderer)}
              </span>
              {activity ? (
                <ActivitySentence
                  activity={activity}
                  authors={authors}
                  item={item}
                />
              ) : (
                authors.length > 0 && <AuthorNames authors={authors} />
              )}
              <DateFormat date={item.createdAt} />
              {!item.isPublic && !item.isHidden && <DraftBadge />}
            </div>

            {activity ? (
              <ActivityBody
                className="line-clamp-3 text-sm"
                item={item}
                snippet={snippet}
              />
            ) : (
              <>
                <h3 className="text-foreground flex min-w-0 items-center gap-2 text-lg font-semibold">
                  <ItemHiddenIcon className="size-4" item={item} />
                  <span className="truncate">
                    <ItemTitle item={item} />
                  </span>
                </h3>

                {snippet && (
                  <p className="text-muted-foreground line-clamp-2 text-sm">
                    <Highlight text={snippet} />
                  </p>
                )}
              </>
            )}
          </div>
        </div>
        <ResultImage image={item.image} />
      </CardContent>
    </Card>
  );
};

/** A result card before it is measured: a title, two lines and a picture. */
const RESULT_CARD_ESTIMATE_PX = 160;
/** Matches the list's `gap-3`. */
const RESULT_GAP_PX = 12;

/**
 * The result cards, mounted only near the screen so a long session of
 * "load more" keeps a short DOM.
 */
const SearchResultList = ({ items }: { items: SearchResultItem[] }) => {
  const list = useWindowVirtualList<HTMLUListElement>({
    count: items.length,
    estimateSize: () => RESULT_CARD_ESTIMATE_PX,
    gap: RESULT_GAP_PX,
    getItemKey: index => {
      const item = items.at(index);

      return item ? `${item.itemType}-${item.itemId}` : index;
    },
  });

  return (
    <ul className="flex flex-col gap-3" {...list.listProps}>
      {list.items.map(row => {
        const item = items.at(row.index);
        if (!item) return null;

        return (
          <li key={row.key} {...list.rowProps(row)}>
            <SearchResultCard item={item} />
          </li>
        );
      })}
    </ul>
  );
};

export interface SearchFeedListQuery {
  data?: {
    pages: readonly (
      | SearchFeedPage
      | { edges: readonly SearchTimelineEntry[] }
    )[];
  };
  fetchNextPage: () => Promise<unknown>;
  hasNextPage: boolean;
  isError?: boolean;
  isFetching?: boolean;
  isFetchingNextPage: boolean;
  isFetchNextPageError?: boolean;
  isLoading: boolean;
  refetch?: () => Promise<unknown>;
}

/** Loads the next page as the returned sentinel nears the screen. */
const useLoadMoreOnScroll = ({
  fetchNextPage,
  hasNextPage,
  isError,
  isFetching,
  isFetchingNextPage,
}: SearchFeedListQuery) => {
  const sentinelRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    const el = sentinelRef.current;
    if (!el || !hasNextPage || isError || isFetching || isFetchingNextPage)
      return;

    const observer = new IntersectionObserver(
      entries => {
        if (entries[0]?.isIntersecting) {
          void fetchNextPage();
        }
      },
      { rootMargin: "400px 0px" },
    );
    observer.observe(el);

    return () => observer.disconnect();
  }, [hasNextPage, isFetching, isError, isFetchingNextPage, fetchNextPage]);

  return sentinelRef;
};

const SearchFeedPending = ({ variant }: { variant: SearchFeedVariant }) =>
  variant === "timeline" ? (
    <SearchTimelineSkeleton />
  ) : (
    <div className="flex flex-col gap-3">
      {["a", "b", "c"].map(id => (
        <Skeleton className="h-24 w-full rounded-xl" key={id} />
      ))}
    </div>
  );

const SearchFeedLoadError = ({
  query: { isFetching, refetch },
}: {
  query: SearchFeedListQuery;
}) => {
  const t = useTranslations("core.search");
  const tErrors = useTranslations("core.global.errors");

  return (
    <LoadErrorEmpty
      className="border"
      description={t("load_error.desc")}
      icon={<MagnifyingGlassMinusIcon aria-hidden="true" weight="duotone" />}
      retry={
        refetch && {
          isLoading: isFetching,
          label: tErrors("try_again"),
          onClick: () => void refetch(),
        }
      }
      title={t("load_error.title")}
    />
  );
};

const SearchFeedEmpty = ({
  highlight,
  variant,
}: {
  highlight?: string;
  variant: SearchFeedVariant;
}) => {
  const t = useTranslations("core.search");
  const isTimeline = variant === "timeline" && !highlight;

  return (
    <EmptyMessage
      illustration={isTimeline ? "timeline" : "search"}
      icon={
        isTimeline ? (
          <ClockCounterClockwiseIcon aria-hidden />
        ) : (
          <MagnifyingGlassMinusIcon aria-hidden weight="duotone" />
        )
      }
      description={highlight ? t("empty_search_hint") : t("empty_hint")}
      size="default"
      className="border"
      role="status"
    >
      {highlight ? t("empty_search", { term: highlight }) : t("empty")}
    </EmptyMessage>
  );
};

/** A failed refetch or next page, over or under the results already shown. */
const SearchFeedErrorAlert = ({
  query: { fetchNextPage, isFetching, isFetchNextPageError, refetch },
}: {
  query: SearchFeedListQuery;
}) => {
  const t = useTranslations("core.search");
  const tErrors = useTranslations("core.global.errors");

  return (
    <Alert variant="warning">
      <AlertDescription>{t("load_error.desc")}</AlertDescription>
      {refetch && (
        <Button
          isLoading={isFetching}
          onClick={() =>
            void (isFetchNextPageError ? fetchNextPage() : refetch())
          }
          variant="outline"
        >
          <ArrowClockwiseIcon aria-hidden />
          {tErrors("try_again")}
        </Button>
      )}
    </Alert>
  );
};

export const SearchFeedList = ({
  chronological = true,
  highlight,
  owner,
  query,
  variant = "list",
}: {
  /** Relevance ranking may revisit a date, so skip the day picker in that order. */
  chronological?: boolean;
  highlight?: string;
  owner?: SearchTimelineOwner;
  query: SearchFeedListQuery;
  variant?: SearchFeedVariant;
}) => {
  const t = useTranslations("core.search");
  const { data, isError, isFetchNextPageError } = query;
  const pattern = React.useMemo(
    () => searchHighlightPattern(searchHighlightWords(highlight)),
    [highlight],
  );
  const sentinelRef = useLoadMoreOnScroll(query);
  const entries = React.useMemo<SearchTimelineEntry[]>(
    () => data?.pages.flatMap(page => page.edges) ?? [],
    [data],
  );
  const items =
    variant === "timeline"
      ? undefined
      : entries.filter(
          (entry): entry is SearchResultItem =>
            !isSearchTimelineReaction(entry),
        );

  if (query.isLoading) return <SearchFeedPending variant={variant} />;

  // A failed first page must never read as "nothing found".
  if (isError === true && !data) return <SearchFeedLoadError query={query} />;

  if (!(items ?? entries).length) {
    return <SearchFeedEmpty highlight={highlight} variant={variant} />;
  }

  const errorAlert = isError && <SearchFeedErrorAlert query={query} />;

  return (
    <SearchHighlightContext value={pattern}>
      <div className={cn("flex flex-col", items ? "gap-3" : "gap-6")}>
        {!isFetchNextPageError && errorAlert}
        {items ? (
          <SearchResultList items={items} />
        ) : (
          <SearchTimeline
            chronological={chronological}
            items={entries}
            owner={owner}
          />
        )}
        <div ref={sentinelRef} />
        {isFetchNextPageError && errorAlert}
        {query.hasNextPage && (
          <Button
            className="mx-auto"
            isLoading={query.isFetchingNextPage}
            onClick={() => void query.fetchNextPage()}
            variant="outline"
          >
            <ArrowDownIcon aria-hidden />
            {t("loadMore")}
          </Button>
        )}
      </div>
    </SearchHighlightContext>
  );
};

export const SearchFeedContent = ({
  queryOptions,
  variant = "list",
}: {
  queryOptions: SearchFeedQueryOptions;
  variant?: SearchFeedVariant;
}) => {
  const query = useInfiniteQuery(queryOptions);

  return <SearchFeedList query={query} variant={variant} />;
};
