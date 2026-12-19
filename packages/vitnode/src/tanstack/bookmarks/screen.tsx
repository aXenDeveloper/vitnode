import type { ContentLabelTranslator } from "@vitnode/api/content";
import type { ContentBookmarkCard } from "@vitnode/api/content/bookmarks";

import {
  ArrowClockwiseIcon,
  ArrowCounterClockwiseIcon,
  ArrowDownIcon,
  BookmarkSimpleIcon,
  FileTextIcon,
  TrashIcon,
  WarningCircleIcon,
} from "@phosphor-icons/react/ssr";
import {
  useInfiniteQuery,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import React from "react";
import { toast } from "sonner";
import { useFormatter, useLocale, useTranslations } from "use-intl";

import { IgnoredContent } from "@/components/ignored-content";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { ResultLink } from "@/views/search/search-feed-primitives";

import { RouteMessages } from "../i18n/route-messages";
import { contentBookmarksQueryOptions } from "./list-query";
import { BookmarkCardSkeleton } from "./pending";
import {
  contentBookmarkItemKey,
  ContentBookmarkRequestError,
  writeContentBookmark,
} from "./query";
import { BOOKMARKS_NAMESPACES } from "./route-search";

/** The namespace of a content type's noun key: `@vitnode/forum.content.topic`. */
const namespaceOf = (key: string) => key.slice(0, key.lastIndexOf("."));

/**
 * A content type's noun (`count` picks the form), translated from the plugin's
 * messages; the type id's own segment when the plugin has none.
 */
const useTypeLabel = () => {
  const t = useTranslations() as unknown as ContentLabelTranslator;

  return (key: string, count: number) =>
    t.has(key)
      ? t(key, { count })
      : (namespaceOf(key).split(".").at(-1) ?? key);
};

const cardKey = (card: Pick<ContentBookmarkCard, "contentTypeId" | "itemId">) =>
  `${card.contentTypeId}:${card.itemId}`;

const Thumbnail = ({ card }: { card: ContentBookmarkCard }) => (
  <div className="bg-muted text-muted-foreground relative flex aspect-video w-24 shrink-0 items-center justify-center overflow-hidden rounded-lg sm:w-36">
    {card.image ? (
      <img
        // Decorative: the title beside it names the card.
        alt=""
        className="absolute inset-0 size-full object-cover"
        decoding="async"
        height={card.image.height ?? undefined}
        loading="lazy"
        src={card.image.url}
        width={card.image.width ?? undefined}
      />
    ) : (
      <FileTextIcon aria-hidden="true" className="size-6" weight="duotone" />
    )}
  </div>
);

const RemovedRow = ({
  card,
  isRestoring,
  onUndo,
  undoRef,
}: {
  card: ContentBookmarkCard;
  isRestoring: boolean;
  onUndo: () => void;
  undoRef: React.Ref<HTMLButtonElement>;
}) => {
  const t = useTranslations("core.bookmarks.page");

  return (
    <div className="bg-muted/40 text-muted-foreground flex min-h-16 items-center justify-between gap-3 rounded-xl border border-dashed px-4 py-3 text-sm leading-relaxed">
      <p className="min-w-0 text-pretty">
        {t.rich("removed", {
          title: () => (
            <span className="text-foreground font-medium">{card.title}</span>
          ),
        })}
      </p>
      <Button
        isLoading={isRestoring}
        onClick={onUndo}
        ref={undoRef}
        size="sm"
        variant="outline"
      >
        <ArrowCounterClockwiseIcon aria-hidden="true" weight="duotone" />
        {t("undo")}
      </Button>
    </div>
  );
};

const BookmarkCardView = ({
  card,
  isRemoving,
  onRemove,
  removeRef,
}: {
  card: ContentBookmarkCard;
  isRemoving: boolean;
  onRemove: () => void;
  removeRef: React.Ref<HTMLButtonElement>;
}) => {
  const t = useTranslations("core.bookmarks.page");
  const typeLabel = useTypeLabel();
  const format = useFormatter();
  const locale = useLocale();
  const titleId = React.useId();

  return (
    <article
      aria-labelledby={titleId}
      className="group bg-card text-card-foreground has-[a:focus-visible]:ring-ring has-[a:focus-visible]:ring-offset-background relative flex gap-4 rounded-xl border p-3 transition-shadow duration-150 ease-out hover:shadow-sm has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-offset-2 sm:p-4"
    >
      <Thumbnail card={card} />
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <p className="text-muted-foreground flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs leading-relaxed">
          <span className="text-foreground bg-muted rounded-md px-1.5 py-0.5 font-medium">
            {typeLabel(card.label, 1)}
          </span>
          <span>
            {t.rich("saved_on", {
              date: () => (
                <time dateTime={card.savedAt.toISOString()}>
                  {format.dateTime(card.savedAt, {
                    dateStyle: "medium",
                  })}
                </time>
              ),
            })}
          </span>
        </p>
        <h2
          className="text-foreground text-base leading-snug font-semibold tracking-tight text-balance sm:text-lg"
          id={titleId}
          lang={card.locale && card.locale !== locale ? card.locale : undefined}
        >
          <ResultLink
            className="underline-offset-4 group-hover:underline after:absolute after:inset-0 after:content-[''] focus-visible:outline-none"
            href={card.url}
          >
            {card.title}
          </ResultLink>
        </h2>
        {card.excerpt ? (
          <p
            className="text-muted-foreground line-clamp-2 text-sm leading-relaxed text-pretty"
            lang={
              card.locale && card.locale !== locale ? card.locale : undefined
            }
          >
            {card.excerpt}
          </p>
        ) : null}
      </div>
      <div className="relative z-10 flex shrink-0 items-start">
        <Button
          aria-label={t("remove_label", { title: card.title })}
          isLoading={isRemoving}
          onClick={onRemove}
          ref={removeRef}
          size="sm"
          variant="ghost"
        >
          <TrashIcon aria-hidden="true" weight="duotone" />
          <span className="sr-only sm:not-sr-only">{t("remove")}</span>
        </Button>
      </div>
    </article>
  );
};

/**
 * One saved record: the card, or after Remove a row with Undo in its place.
 * Focus moves to Undo, and back to Remove when the save is restored, so a
 * keyboard user never loses their place.
 */
const BookmarkItem = ({
  card,
  userId,
}: {
  card: ContentBookmarkCard;
  userId: number;
}) => {
  const t = useTranslations("core.bookmarks");
  const queryClient = useQueryClient();
  const locale = useLocale();
  const [removed, setRemoved] = React.useState(false);
  const undoRef = React.useRef<HTMLButtonElement>(null);
  const removeRef = React.useRef<HTMLButtonElement>(null);
  const focusNext = React.useRef<"remove" | "undo" | null>(null);
  const key = contentBookmarkItemKey(userId, card.contentTypeId, card.itemId);

  React.useEffect(() => {
    const target = focusNext.current;
    focusNext.current = null;
    if (target === "undo") undoRef.current?.focus();
    if (target === "remove") removeRef.current?.focus();
  }, [removed]);

  const mutation = useMutation({
    mutationFn: async (saved: boolean) =>
      await writeContentBookmark({
        contentTypeId: card.contentTypeId,
        itemId: card.itemId,
        locale,
        saved,
      }),
    onError: (error, saved) => {
      const code =
        error instanceof ContentBookmarkRequestError ? error.code : undefined;
      toast.error(t("errors.title"), {
        description: t(
          code === "unavailable"
            ? "errors.restore_unavailable"
            : code === "limit_reached"
              ? "errors.limit_reached"
              : saved
                ? "errors.save"
                : "errors.remove",
        ),
      });
      // Nothing to restore any more: keep the removed row, without Undo's promise.
      if (code === "unavailable") return;
      focusNext.current = saved ? "undo" : "remove";
      setRemoved(saved);
    },
    onMutate: saved => {
      focusNext.current = saved ? "remove" : "undo";
      setRemoved(!saved);
    },
    onSuccess: state => {
      queryClient.setQueryData(key, state);
    },
    scope: { id: key.join("\u0000") },
  });

  return (
    <li>
      {removed ? (
        <RemovedRow
          card={card}
          isRestoring={mutation.isPending && mutation.variables}
          onUndo={() => {
            mutation.mutate(true);
          }}
          undoRef={undoRef}
        />
      ) : (
        <IgnoredContent authorId={card.authorId}>
          <BookmarkCardView
            card={card}
            isRemoving={mutation.isPending && !mutation.variables}
            onRemove={() => {
              mutation.mutate(false);
            }}
            removeRef={removeRef}
          />
        </IgnoredContent>
      )}
    </li>
  );
};

const Filters = ({
  current,
  types,
}: {
  current: string | undefined;
  types: { contentTypeId: string; label: string }[];
}) => {
  const t = useTranslations("core.bookmarks.page");
  const typeLabel = useTypeLabel();
  const options = [
    { label: t("all"), type: undefined },
    ...types.map(type => ({
      label: typeLabel(type.label, 2),
      type: type.contentTypeId,
    })),
  ];

  return (
    <nav aria-label={t("filters")}>
      <ul className="bg-muted text-muted-foreground inline-flex max-w-full flex-wrap gap-1 rounded-lg p-1">
        {options.map(option => {
          const active = option.type === current;

          return (
            <li key={option.type ?? "all"}>
              <Link
                aria-current={active ? "page" : undefined}
                className={cn(
                  "focus-visible:ring-ring/50 inline-flex h-8 items-center rounded-md px-3 text-sm font-medium transition-colors duration-150 ease-out outline-none focus-visible:ring-3",
                  active
                    ? "bg-background text-foreground shadow-xs"
                    : "hover:text-foreground",
                )}
                resetScroll={false}
                search={option.type ? { type: option.type } : {}}
                to="/bookmarks"
              >
                {option.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
};

/**
 * The signed-in member's Bookmarks: newest saves first, filtered by content
 * type, a page at a time. Only records they can read right now are shown, in
 * their language, with the current title and link. Remove works in place
 * with Undo. Universal; the first page is warmed by the route's loader.
 */
export const BookmarksScreen = ({
  type,
  userId,
}: {
  type?: string;
  userId: number;
}) => {
  const t = useTranslations("core.bookmarks.page");
  const locale = useLocale();
  const query = useInfiniteQuery(
    contentBookmarksQueryOptions({ locale, type, userId }),
  );
  const pages = query.data?.pages ?? [];
  const types = pages[0]?.types ?? [];
  const cards = [
    ...new Map(
      pages.flatMap(page => page.edges).map(card => [cardKey(card), card]),
    ).values(),
  ];
  // The page's own messages too: a nested provider replaces, never merges.
  const namespaces = [
    ...new Set([
      ...BOOKMARKS_NAMESPACES,
      ...types.map(item => namespaceOf(item.label)),
    ]),
  ];
  const filtered = type !== undefined;

  let body: React.ReactNode;
  if (query.isPending) {
    body = (
      <div className="flex flex-col gap-3">
        <BookmarkCardSkeleton />
        <BookmarkCardSkeleton />
        <BookmarkCardSkeleton />
      </div>
    );
  } else if (query.isError && !query.data) {
    body = (
      <Empty className="border" role="alert">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <WarningCircleIcon aria-hidden="true" weight="duotone" />
          </EmptyMedia>
          <EmptyTitle>{t("load_error.title")}</EmptyTitle>
          <EmptyDescription>{t("load_error.desc")}</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button
            isLoading={query.isFetching}
            onClick={() => void query.refetch()}
            variant="outline"
          >
            <ArrowClockwiseIcon aria-hidden="true" weight="duotone" />
            {t("retry")}
          </Button>
        </EmptyContent>
      </Empty>
    );
  } else if (cards.length === 0 && !query.hasNextPage) {
    body = (
      <Empty className="border">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <BookmarkSimpleIcon aria-hidden="true" weight="duotone" />
          </EmptyMedia>
          <EmptyTitle>
            {filtered ? t("empty_filtered_title") : t("empty_title")}
          </EmptyTitle>
          <EmptyDescription>{t("empty_desc")}</EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  } else {
    body = (
      <div className="flex flex-col gap-4">
        {query.isError ? (
          <Alert variant="warning">
            <AlertTitle>{t("refresh_error.title")}</AlertTitle>
            <AlertDescription>{t("refresh_error.desc")}</AlertDescription>
          </Alert>
        ) : null}
        {cards.length > 0 ? (
          <ul
            aria-busy={query.isFetching}
            aria-label={t("list")}
            className="flex flex-col gap-3"
          >
            {cards.map(card => (
              <BookmarkItem card={card} key={cardKey(card)} userId={userId} />
            ))}
          </ul>
        ) : (
          // A whole page of saves this member can no longer read.
          <p className="text-muted-foreground text-sm leading-relaxed">
            {t("skipped")}
          </p>
        )}
        {query.hasNextPage ? (
          <Button
            className="self-center"
            isLoading={query.isFetchingNextPage}
            onClick={() => void query.fetchNextPage()}
            variant="outline"
          >
            <ArrowDownIcon aria-hidden="true" weight="duotone" />
            {t("load_more")}
          </Button>
        ) : null}
      </div>
    );
  }

  return (
    <div className="container mx-auto flex max-w-4xl flex-col gap-6 px-4 py-8">
      <header className="flex flex-col gap-1">
        <h1 className="text-foreground text-2xl font-semibold tracking-tight text-balance sm:text-3xl">
          {t("title")}
        </h1>
        <p className="text-muted-foreground text-sm leading-relaxed text-pretty">
          {t("desc")}
        </p>
      </header>
      <React.Suspense fallback={<Skeleton className="h-10 w-64" />}>
        <RouteMessages namespaces={namespaces}>
          {query.isPending ? (
            <Skeleton className="h-10 w-64" />
          ) : types.length > 1 ? (
            <Filters current={type} types={types} />
          ) : null}
          {body}
        </RouteMessages>
      </React.Suspense>
    </div>
  );
};
