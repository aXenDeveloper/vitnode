import type { ContentTarget } from "@vitnode/api/content/target";

import {
  ArrowClockwiseIcon,
  CaretDownIcon,
  SmileyIcon,
} from "@phosphor-icons/react/ssr";
import { keepPreviousData, useInfiniteQuery } from "@tanstack/react-query";
import { cn } from "cn";
import React from "react";
import { useLocale, useTranslations } from "use-intl";

import { Avatar } from "@/components/avatar";
import { DateFormat } from "@/components/date-format";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { UserFormat } from "@/components/user-format";
import { UserPreview, UserPreviewProvider } from "@/components/user-preview";

import type { ReactionCatalogItem } from "./query";

import { reactionTitle, whoReactedQueryOptions } from "./query";
import { ReactionIcon } from "./reaction-icon";

const ALL = "__all";

const useWhoReacted = (target: ContentTarget, reaction: null | string) =>
  useInfiniteQuery({
    ...whoReactedQueryOptions(target, reaction),
    placeholderData: keepPreviousData,
    refetchOnMount: true,
  });

type WhoReactedQuery = ReturnType<typeof useWhoReacted>;
type WhoReactedEdge = NonNullable<
  WhoReactedQuery["data"]
>["pages"][number]["edges"][number];
type ReactionsByCode = ReadonlyMap<string, ReactionCatalogItem>;

const WhoReactedFilter = ({
  byCode,
  counts,
  filter,
  onFilterChange,
  total,
}: {
  byCode: ReactionsByCode;
  counts: { code: string; count: number }[];
  filter: string;
  onFilterChange: (filter: string) => void;
  total: number;
}) => {
  const t = useTranslations("core.reactions");
  const locale = useLocale();

  return (
    <ToggleGroup
      aria-label={t("who.filter")}
      className="flex-wrap"
      onValueChange={value => {
        const [next] = value;
        if (next) onFilterChange(next);
      }}
      size="sm"
      spacing={1}
      value={[filter]}
      variant="outline"
    >
      <ToggleGroupItem value={ALL}>
        {t("who.all")} <span className="tabular-nums">{total}</span>
      </ToggleGroupItem>
      {counts.flatMap(({ code, count }) => {
        const item = byCode.get(code);
        if (!item) return [];

        return [
          <ToggleGroupItem
            aria-label={t("pill", {
              count,
              reaction: reactionTitle(item, locale),
            })}
            key={code}
            value={code}
          >
            <ReactionIcon reaction={item} />
            <span className="tabular-nums">{count}</span>
          </ToggleGroupItem>,
        ];
      })}
    </ToggleGroup>
  );
};

const WhoReactedSkeleton = () => (
  <ul aria-hidden="true" className="flex flex-col gap-1 px-2">
    {Array.from({ length: 5 }, (_, index) => (
      <li className="flex items-center gap-3 py-1.5" key={index}>
        <Skeleton className="size-8 rounded-full" />
        <Skeleton className="h-4 w-32" />
      </li>
    ))}
  </ul>
);

const WhoReactedLoadError = ({ query }: { query: WhoReactedQuery }) => {
  const t = useTranslations("core.reactions");

  return (
    <Empty role="alert">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <SmileyIcon aria-hidden="true" weight="duotone" />
        </EmptyMedia>
        <EmptyTitle>{t("who.load_error.title")}</EmptyTitle>
        <EmptyDescription>{t("who.load_error.desc")}</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button
          isLoading={query.isFetching}
          onClick={() => void query.refetch()}
          variant="outline"
        >
          <ArrowClockwiseIcon aria-hidden="true" />
          {t("retry")}
        </Button>
      </EmptyContent>
    </Empty>
  );
};

const WhoReactedEmpty = () => {
  const t = useTranslations("core.reactions");

  return (
    <Empty size="sm">
      <EmptyHeader>
        <EmptyMedia variant="icon" illustration="reactions">
          <SmileyIcon aria-hidden="true" weight="duotone" />
        </EmptyMedia>
        <EmptyTitle>{t("who.empty_title")}</EmptyTitle>
        <EmptyDescription>{t("who.empty_desc")}</EmptyDescription>
      </EmptyHeader>
    </Empty>
  );
};

const WhoReactedRow = ({
  edge,
  item,
}: {
  edge: WhoReactedEdge;
  /** The reaction used, unless it left the catalog. */
  item: ReactionCatalogItem | undefined;
}) => {
  const locale = useLocale();

  return (
    <li className="flex items-center gap-3 rounded-lg px-2 py-1.5">
      <span className="relative shrink-0">
        <UserPreview
          className="flex rounded-full"
          decorative
          nameCode={edge.user.nameCode}
        >
          <Avatar alt="" className="size-8" size={32} user={edge.user} />
        </UserPreview>
        {item ? (
          <span className="bg-background absolute -end-1 -bottom-1 flex size-5 items-center justify-center rounded-full border">
            <ReactionIcon className="size-3.5 text-xs" reaction={item} />
          </span>
        ) : null}
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <UserFormat
          className="min-w-0 truncate text-sm"
          format
          link
          user={edge.user}
        />
        <span className="text-muted-foreground text-xs">
          {item ? reactionTitle(item, locale) : edge.reaction}
          {" · "}
          <DateFormat date={edge.createdAt} />
        </span>
      </span>
    </li>
  );
};

const WhoReactedList = ({
  byCode,
  edges,
  query,
}: {
  byCode: ReactionsByCode;
  edges: WhoReactedEdge[];
  query: WhoReactedQuery;
}) => {
  const t = useTranslations("core.reactions");

  return (
    <>
      <UserPreviewProvider>
        <ul
          className={cn(
            "flex flex-col",
            query.isPlaceholderData && "opacity-60",
          )}
        >
          {edges.map(edge => (
            <WhoReactedRow
              edge={edge}
              item={byCode.get(edge.reaction)}
              key={`${edge.user.id}-${edge.reaction}`}
            />
          ))}
        </ul>
      </UserPreviewProvider>
      {query.isFetchNextPageError ? (
        <p className="text-muted-foreground px-2 pt-2 text-sm" role="alert">
          {t("who.load_error.title")}
        </p>
      ) : null}
      {query.hasNextPage ? (
        <Button
          className="m-2"
          isLoading={query.isFetchingNextPage}
          onClick={() => void query.fetchNextPage()}
          variant="outline"
        >
          <CaretDownIcon aria-hidden="true" />
          {t("who.load_more")}
        </Button>
      ) : null}
    </>
  );
};

/** The members, or the skeleton, error or empty state in their place. */
const WhoReactedBody = ({
  byCode,
  query,
}: {
  byCode: ReactionsByCode;
  query: WhoReactedQuery;
}) => {
  if (query.isPending) return <WhoReactedSkeleton />;
  if (query.isError && !query.data)
    return <WhoReactedLoadError query={query} />;
  const edges = query.data?.pages.flatMap(page => page.edges) ?? [];
  if (edges.length === 0) return <WhoReactedEmpty />;

  return <WhoReactedList byCode={byCode} edges={edges} query={query} />;
};

/** Who reacted to one item, filterable by reaction. Lazy-loaded by `ReactionBar`. */
const WhoReactedSheet = ({
  catalog,
  counts,
  initialFilter,
  onOpenChange,
  onOpenChangeComplete,
  open,
  target,
  total,
}: {
  catalog: ReactionCatalogItem[];
  counts: { code: string; count: number }[];
  initialFilter?: null | string;
  onOpenChange: (open: boolean) => void;
  /** Runs once the open or close animation ends; unmount the sheet here. */
  onOpenChangeComplete: (open: boolean) => void;
  open: boolean;
  target: ContentTarget;
  total: number;
}) => {
  const t = useTranslations("core.reactions");
  const [filter, setFilter] = React.useState<string>(initialFilter ?? ALL);
  const query = useWhoReacted(target, filter === ALL ? null : filter);
  const byCode = new Map(catalog.map(item => [item.code, item]));

  return (
    <Sheet
      onOpenChange={onOpenChange}
      onOpenChangeComplete={onOpenChangeComplete}
      open={open}
    >
      <SheetContent className="flex flex-col gap-0 p-0 data-[side=right]:w-full">
        <SheetHeader className="border-b p-4">
          <SheetTitle>{t("who.title")}</SheetTitle>
          <SheetDescription>{t("who.desc", { count: total })}</SheetDescription>
        </SheetHeader>

        <div className="border-b px-4 py-2">
          <WhoReactedFilter
            byCode={byCode}
            counts={counts}
            filter={filter}
            onFilterChange={setFilter}
            total={total}
          />
        </div>

        <div
          aria-busy={query.isFetching}
          className="flex min-h-0 flex-1 flex-col overflow-y-auto p-2"
        >
          <WhoReactedBody byCode={byCode} query={query} />
        </div>
      </SheetContent>
    </Sheet>
  );
};

export default WhoReactedSheet;
