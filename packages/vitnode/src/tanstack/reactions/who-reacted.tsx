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

import {
  ReactionsRequestError,
  reactionTitle,
  whoReactedQueryOptions,
} from "./query";
import { ReactionIcon } from "./reaction-icon";

const ALL = "__all";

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
  const locale = useLocale();
  const [filter, setFilter] = React.useState<string>(initialFilter ?? ALL);
  const byCode = new Map(catalog.map(item => [item.code, item]));
  // The last reaction of a kind can disappear while the live sheet is open.
  const active =
    byCode.has(filter) && counts.some(({ code }) => code === filter)
      ? filter
      : ALL;
  const query = useInfiniteQuery({
    ...whoReactedQueryOptions(target, active === ALL ? null : active),
    placeholderData: keepPreviousData,
  });
  const unavailable =
    query.error instanceof ReactionsRequestError &&
    [401, 403, 404].includes(query.error.status);
  const edges = query.data?.pages.flatMap(page => page.edges) ?? [];

  return (
    <Sheet
      onOpenChange={onOpenChange}
      onOpenChangeComplete={onOpenChangeComplete}
      open={open}
    >
      <SheetContent className="flex flex-col gap-0 p-0 data-[side=right]:w-full">
        <SheetHeader className="shrink-0">
          <SheetTitle>{t("who.title")}</SheetTitle>
          <SheetDescription>{t("who.desc", { count: total })}</SheetDescription>
        </SheetHeader>

        <div className="max-h-[35dvh] shrink-0 overflow-y-auto overscroll-contain border-b px-4 py-2">
          <ToggleGroup
            aria-label={t("who.filter")}
            className="max-w-full flex-wrap"
            onValueChange={value => {
              const [next] = value;
              if (next) setFilter(next);
            }}
            size="sm"
            spacing={1}
            value={[active]}
            variant="outline"
          >
            <ToggleGroupItem
              className="max-w-full whitespace-normal pointer-coarse:h-11 pointer-coarse:after:hidden"
              value={ALL}
            >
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
                  className="pointer-coarse:h-11 pointer-coarse:min-w-11 pointer-coarse:after:hidden"
                  key={code}
                  value={code}
                >
                  <ReactionIcon reaction={item} />
                  <span className="tabular-nums">{count}</span>
                </ToggleGroupItem>,
              ];
            })}
          </ToggleGroup>
        </div>

        <div
          aria-busy={query.isFetching}
          className="flex min-h-24 flex-1 flex-col overflow-y-auto overscroll-contain p-2"
          key={active}
        >
          {query.isPending ? (
            <ul aria-hidden="true" className="flex flex-col gap-1 px-2">
              {Array.from({ length: 5 }, (_, index) => (
                <li className="flex items-center gap-3 py-1.5" key={index}>
                  <Skeleton className="size-8 rounded-full" />
                  <Skeleton className="h-4 w-32" />
                </li>
              ))}
            </ul>
          ) : query.isError &&
            (!query.data || unavailable || edges.length === 0) ? (
            <Empty role="alert">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <SmileyIcon aria-hidden="true" weight="duotone" />
                </EmptyMedia>
                <EmptyTitle>{t("who.load_error.title")}</EmptyTitle>
                <EmptyDescription>{t("who.load_error.desc")}</EmptyDescription>
              </EmptyHeader>
              {unavailable ? null : (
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
              )}
            </Empty>
          ) : edges.length === 0 ? (
            <Empty>
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <SmileyIcon aria-hidden="true" weight="duotone" />
                </EmptyMedia>
                <EmptyTitle>{t("who.empty_title")}</EmptyTitle>
                <EmptyDescription>{t("who.empty_desc")}</EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <>
              <UserPreviewProvider>
                <ul
                  className={cn(
                    "flex flex-col",
                    query.isPlaceholderData && "opacity-60",
                  )}
                >
                  {edges.map(edge => {
                    const item = byCode.get(edge.reaction);

                    return (
                      <li
                        className="flex items-center gap-3 rounded-lg px-2 py-1.5"
                        key={`${edge.user.id}-${edge.reaction}`}
                      >
                        <span className="relative shrink-0">
                          <UserPreview
                            className="flex rounded-full"
                            decorative
                            nameCode={edge.user.nameCode}
                          >
                            <Avatar
                              alt=""
                              className="size-8"
                              size={32}
                              user={edge.user}
                            />
                          </UserPreview>
                          {item ? (
                            <span className="bg-background absolute -end-1 -bottom-1 flex size-5 items-center justify-center rounded-full border">
                              <ReactionIcon
                                className="size-3.5 text-xs"
                                reaction={item}
                              />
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
                          <span className="text-muted-foreground text-xs wrap-anywhere">
                            {item ? reactionTitle(item, locale) : edge.reaction}
                            {" · "}
                            <DateFormat date={edge.createdAt} />
                          </span>
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </UserPreviewProvider>
              {query.isError ? (
                <p
                  className="text-muted-foreground px-2 pt-2 text-sm"
                  role="alert"
                >
                  {t("who.load_error.title")}
                </p>
              ) : null}
              {query.isRefetchError ? (
                <Button
                  className="m-2"
                  isLoading={query.isFetching}
                  onClick={() => void query.refetch()}
                  variant="outline"
                >
                  <ArrowClockwiseIcon aria-hidden="true" />
                  {t("retry")}
                </Button>
              ) : query.hasNextPage ? (
                <Button
                  className="m-2"
                  disabled={
                    query.isPlaceholderData ||
                    (query.isFetching && !query.isFetchingNextPage)
                  }
                  isLoading={query.isFetchingNextPage}
                  onClick={() => void query.fetchNextPage()}
                  variant="outline"
                >
                  {query.isFetchNextPageError ? (
                    <ArrowClockwiseIcon aria-hidden="true" />
                  ) : (
                    <CaretDownIcon aria-hidden="true" />
                  )}
                  {query.isFetchNextPageError ? t("retry") : t("who.load_more")}
                </Button>
              ) : null}
            </>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
};

export default WhoReactedSheet;
