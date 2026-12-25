import {
  ArrowClockwiseIcon,
  GifIcon,
  HourglassMediumIcon,
  KeyIcon,
  MagnifyingGlassIcon,
  WifiSlashIcon,
} from "@phosphor-icons/react/ssr";
import { keepPreviousData, useInfiniteQuery } from "@tanstack/react-query";
import { cn } from "cn";
import React from "react";
import { useDebounce } from "use-debounce";
import { useLocale, useTranslations } from "use-intl";

import type { EditorGiphyConfig } from "@/components/editor-provider";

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
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group";
import { useIntersectionObserver } from "@/hooks/use-intersection-observer";
import { isCoarsePointer } from "@/lib/coarse-pointer";

import {
  GIPHY_MARK_FOR_DARK,
  GIPHY_MARK_FOR_LIGHT,
} from "../../../giphy/attribution-marks";
import {
  GIPHY_QUERY_MAX_LENGTH,
  GiphyError,
  type GiphyErrorReason,
  insertGiphy,
  searchGiphy,
} from "../../../giphy/giphy-api";
import { useToolbarEditor } from "../../use-toolbar-editor";
import { GiphyGrid } from "./giphy-grid";
import {
  GiphyGridSkeleton,
  giphyResultsClassName,
} from "./giphy-picker-skeleton";

const SEARCH_DELAY_MS = 300;

const GiphyMark = () => (
  <>
    {[
      { className: "dark:hidden", src: GIPHY_MARK_FOR_LIGHT },
      { className: "hidden dark:block", src: GIPHY_MARK_FOR_DARK },
    ].map(({ className, src }) => (
      <img
        alt="Powered By GIPHY"
        className={cn("h-4 w-auto", className)}
        height={35}
        key={src}
        src={src}
        width={316}
      />
    ))}
  </>
);

// At the top on phones, where the keyboard covers the lower half.
const noticeClassName = "border-0 max-md:justify-start md:h-full";

const ERROR_ICONS = {
  key: KeyIcon,
  limit: HourglassMediumIcon,
  network: WifiSlashIcon,
};

const GiphyLoadError = ({
  isRetrying,
  onRetry,
  reason,
}: {
  isRetrying: boolean;
  onRetry: () => void;
  reason: GiphyErrorReason;
}) => {
  const t = useTranslations("core.global.editor.giphy.load_error");
  const ErrorIcon = ERROR_ICONS[reason];

  return (
    <Empty className={noticeClassName} role="alert">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <ErrorIcon aria-hidden weight="duotone" />
        </EmptyMedia>
        <EmptyTitle>{t("title")}</EmptyTitle>
        <EmptyDescription>{t(`desc.${reason}`)}</EmptyDescription>
      </EmptyHeader>
      {reason !== "key" && (
        <EmptyContent>
          <Button
            isLoading={isRetrying}
            onClick={onRetry}
            size="sm"
            variant="outline"
          >
            <ArrowClockwiseIcon aria-hidden />
            {t("retry")}
          </Button>
        </EmptyContent>
      )}
    </Empty>
  );
};

export const GiphyPicker = ({
  apiKey,
  onSelect,
  rating,
}: EditorGiphyConfig & { apiKey: string; onSelect: () => void }) => {
  const t = useTranslations("core.global.editor.giphy");
  const locale = useLocale();
  const { editor } = useToolbarEditor();
  const [term, setTerm] = React.useState("");
  const [query] = useDebounce(term.trim(), SEARCH_DELAY_MS);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const gridRef = React.useRef<HTMLDivElement>(null);
  const [scroller, setScroller] = React.useState<HTMLDivElement | null>(null);
  const [sentinel, setSentinel] = React.useState<HTMLDivElement | null>(null);

  const search = useInfiniteQuery({
    // GIPHY's terms forbid keeping its responses.
    gcTime: 0,
    queryFn: async ({ pageParam, signal }) =>
      await searchGiphy({
        apiKey,
        locale,
        offset: pageParam,
        query,
        rating,
        signal,
      }),
    getNextPageParam: page => page.nextOffset,
    initialPageParam: 0,
    placeholderData: keepPreviousData,
    queryKey: ["giphy", { locale, query, rating }],
    refetchOnWindowFocus: false,
    retry: false,
  });
  const gifs = React.useMemo(
    () => search.data?.pages.flatMap(page => page.gifs) ?? [],
    [search.data],
  );

  React.useEffect(() => {
    scroller?.scrollTo({ top: 0 });
  }, [query, scroller]);

  const isAtEnd = useIntersectionObserver(sentinel, {
    root: scroller,
    rootMargin: "50%",
  })?.isIntersecting;
  const { fetchNextPage, hasNextPage, isFetching, isFetchNextPageError } =
    search;
  const canLoadMore = hasNextPage && !isFetching && !isFetchNextPageError;
  React.useEffect(() => {
    if (isAtEnd && canLoadMore) void fetchNextPage();
  }, [canLoadMore, fetchNextPage, isAtEnd]);

  // A retry clears the query's error, so keep the message up until it ends.
  const [retried, setRetried] = React.useState<Error | null>(null);
  const error = isFetchNextPageError ? null : (search.error ?? retried);
  const retry = async () => {
    setRetried(search.error);
    const { isSuccess } = await search.refetch();
    setRetried(null);
    // The button that had focus is gone.
    if (isSuccess && !isCoarsePointer()) inputRef.current?.focus();
  };

  return (
    <div className="flex min-h-0 flex-col">
      <div className="p-2 pb-1">
        <InputGroup className="pointer-coarse:h-11">
          <InputGroupAddon>
            <MagnifyingGlassIcon aria-hidden weight="duotone" />
          </InputGroupAddon>
          <InputGroupInput
            aria-label={t("search")}
            autoComplete="off"
            // oxlint-disable-next-line jsx-a11y/no-autofocus -- the picker opens on request, to search
            autoFocus={!isCoarsePointer()}
            enterKeyHint="search"
            maxLength={GIPHY_QUERY_MAX_LENGTH}
            onChange={event => setTerm(event.target.value)}
            onKeyDown={event => {
              if (event.key === "Enter" && isCoarsePointer()) {
                // Puts the keyboard away, off the results.
                event.currentTarget.blur();
              }
              if (event.key === "ArrowDown") {
                event.preventDefault();
                gridRef.current
                  ?.querySelector<HTMLElement>("button[tabindex='0']")
                  ?.focus();
              }
            }}
            placeholder={t("search")}
            ref={inputRef}
            type="search"
            value={term}
          />
        </InputGroup>
      </div>

      <div
        aria-busy={isFetching}
        className={giphyResultsClassName}
        ref={setScroller}
      >
        {error ? (
          <GiphyLoadError
            isRetrying={retried !== null}
            onRetry={() => void retry()}
            reason={error instanceof GiphyError ? error.reason : "network"}
          />
        ) : search.isPending ||
          (search.isPlaceholderData && gifs.length === 0) ? (
          <GiphyGridSkeleton />
        ) : gifs.length === 0 ? (
          <Empty className={noticeClassName} role="status">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <GifIcon aria-hidden weight="duotone" />
              </EmptyMedia>
              <EmptyTitle>{t("empty.title", { query })}</EmptyTitle>
              <EmptyDescription>{t("empty.desc")}</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <div
            className={cn(
              "flex flex-col gap-2 transition-opacity duration-150 motion-reduce:transition-none",
              search.isPlaceholderData && "opacity-50",
            )}
          >
            <GiphyGrid
              gifs={gifs}
              key={gifs[0].id}
              onSelect={gif => {
                onSelect();
                insertGiphy(editor, gif);
              }}
              ref={gridRef}
            />
            {isFetchNextPageError ? (
              <Button
                className="self-center"
                onClick={() => void fetchNextPage()}
                size="sm"
                variant="ghost"
              >
                <ArrowClockwiseIcon aria-hidden />
                {t("load_error.more")}
              </Button>
            ) : (
              hasNextPage && (
                <div aria-hidden="true" className="h-px" ref={setSentinel} />
              )
            )}
          </div>
        )}
      </div>

      <div className="shrink-0 border-t pb-[env(safe-area-inset-bottom)]">
        <div className="flex h-10 items-center justify-end px-3">
          <GiphyMark />
        </div>
      </div>
    </div>
  );
};
