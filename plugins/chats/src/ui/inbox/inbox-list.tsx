import type { UserPresence } from "@vitnode/api/lib/user-presence";

import {
  ArchiveIcon,
  ArrowClockwiseIcon,
  ChatCircleSlashIcon,
  ChatCircleTextIcon,
  ChecksIcon,
  HandWavingIcon,
  MagnifyingGlassIcon,
  UsersThreeIcon,
  WarningIcon,
} from "@phosphor-icons/react/ssr";
import {
  keepPreviousData,
  useInfiniteQuery,
  useQuery,
} from "@tanstack/react-query";
import { Alert, AlertTitle } from "@vitnode/core/components/ui/alert";
import { Button } from "@vitnode/core/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@vitnode/core/components/ui/empty";
import { Skeleton } from "@vitnode/core/components/ui/skeleton";
import { LoadErrorEmpty } from "@vitnode/core/views/error/load-error";
import { userPresencesQueryOptions } from "@vitnode/core/views/presence/presence-query";
import { cn } from "cn";
import React from "react";
import { useTranslations } from "use-intl";

import type {
  ConversationSummary,
  InboxFilter,
} from "@/contract/conversations";

import { inboxQueryOptions, peopleOf } from "@/client/queries";

import { useReorderMotion } from "../use-reorder-motion";
import { InboxRow } from "./inbox-row";
import { InviteRow, RequestRow } from "./request-rows";
import { isUnread } from "./use-conversation-actions";

const SECTION_ORDER = ["pinned", "unread", "earlier"] as const;
type SectionKey = (typeof SECTION_ORDER)[number];

const EMPTY_ICONS: Record<InboxFilter, React.ReactNode> = {
  all: <ChatCircleTextIcon aria-hidden="true" weight="duotone" />,
  archived: <ArchiveIcon aria-hidden="true" weight="duotone" />,
  groups: <UsersThreeIcon aria-hidden="true" weight="duotone" />,
  requests: <HandWavingIcon aria-hidden="true" weight="duotone" />,
  unread: <ChecksIcon aria-hidden="true" />,
};

/** The list's shape while it loads. */
export const InboxListSkeleton = ({ rows = 6 }: { rows?: number }) => (
  <div aria-hidden="true" className="flex flex-col p-1.5">
    {Array.from({ length: rows }, (_, index) => (
      <div
        className="flex items-center gap-3 px-2 py-2 pointer-coarse:min-h-14"
        key={index}
      >
        <Skeleton className="size-10 rounded-full" />
        <div className="flex flex-1 flex-col gap-2">
          <Skeleton className="h-3.5 w-2/5" />
          <Skeleton className="h-3 w-4/5" />
        </div>
      </div>
    ))}
  </div>
);

const sectionOf = (conversation: ConversationSummary): SectionKey => {
  if (conversation.viewer.isPinned) return "pinned";

  return isUnread(conversation) ? "unread" : "earlier";
};

const SectionLabel = ({ children }: { children: React.ReactNode }) => (
  <h3 className="text-muted-foreground px-2 pt-2 pb-1 text-xs font-medium">
    {children}
  </h3>
);

/** Calls `onReach` a little before it scrolls into view. */
const EndMarker = ({ onReach }: { onReach: () => void }) => {
  const latest = React.useRef(onReach);
  React.useEffect(() => {
    latest.current = onReach;
  });
  const attach = React.useCallback((node: HTMLDivElement | null) => {
    if (!node) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) latest.current();
      },
      { rootMargin: "200px" },
    );
    observer.observe(node);

    return () => observer.disconnect();
  }, []);

  return <div aria-hidden="true" className="h-px" ref={attach} />;
};

const NOBODY: Record<number, UserPresence> = {};

export interface InboxListProps {
  /** The conversation open beside the list. */
  activeId?: null | number;
  className?: string;
  /** Shown under the text of an empty list, such as a "New message" button. */
  emptyAction?: React.ReactNode;
  filter: InboxFilter;
  /** Private messages are off, so an empty list only asks for groups. */
  isGroupsOnly?: boolean;
  /** Splits the list into pinned, unread and earlier. */
  isGrouped?: boolean;
  /**
   * Answers a plain click on a row. Without it the row is a link to
   * `/chats/{id}`; a click that asks for a new tab is always a link.
   */
  onOpen?: (conversationId: number) => void;
  /** Trimmed text to match names against. */
  search?: string;
  viewerId: number;
}

/**
 * The viewer's conversations for one filter: pinned first, loading more towards
 * the end, with its own loading, empty and error states. The parent scrolls it.
 * Needs the `@vitnode/chats.inbox` and `@vitnode/chats.errors` messages.
 */
export const InboxList = ({
  activeId = null,
  className,
  emptyAction,
  filter,
  isGrouped = false,
  isGroupsOnly = false,
  onOpen,
  search = "",
  viewerId,
}: InboxListProps) => {
  const t = useTranslations("@vitnode/chats.inbox");
  const query = useInfiniteQuery({
    ...inboxQueryOptions({ filter, search, viewerId }),
    // More letters keep the old matches in place until the new ones arrive.
    placeholderData: search ? keepPreviousData : undefined,
  });
  const pages = query.data?.pages;
  const people = React.useMemo(() => peopleOf(pages), [pages]);
  const conversations = React.useMemo(() => {
    const seen = new Set<number>();

    // One that moved up between two page reads would show twice.
    return (pages ?? [])
      .flatMap(page => page.conversations)
      .filter(({ id }) => {
        if (seen.has(id)) return false;
        seen.add(id);

        return true;
      });
  }, [pages]);
  const presences =
    useQuery(
      userPresencesQueryOptions({
        userIds: conversations.flatMap(item => item.peerId ?? []),
        viewerId,
      }),
    ).data ?? NOBODY;
  const listRef = useReorderMotion<HTMLDivElement>(
    conversations.map(item => item.id).join(","),
  );

  if (query.isPending) {
    return (
      <div aria-busy="true" className={className} role="status">
        <span className="sr-only">{t("loading")}</span>
        <InboxListSkeleton />
      </div>
    );
  }

  if (!query.data) {
    return (
      <LoadErrorEmpty
        className={cn("p-6", className)}
        description={t("load_error.desc")}
        icon={<ChatCircleSlashIcon aria-hidden="true" weight="duotone" />}
        retry={{
          isLoading: query.isFetching,
          label: t("retry"),
          onClick: () => void query.refetch(),
          size: "sm",
        }}
        title={t("load_error.title")}
      />
    );
  }

  const invites = query.data.pages[0]?.invites ?? [];
  const emptyKind = isGroupsOnly && filter === "all" ? "groups" : filter;
  const isEmpty = conversations.length === 0 && invites.length === 0;

  if (isEmpty) {
    return (
      <Empty aria-busy={query.isFetching} className={cn("p-6", className)}>
        <EmptyHeader>
          <EmptyMedia variant="icon">
            {search ? (
              <MagnifyingGlassIcon aria-hidden="true" weight="duotone" />
            ) : (
              EMPTY_ICONS[emptyKind]
            )}
          </EmptyMedia>
          <EmptyTitle className="wrap-anywhere">
            {search
              ? t("empty.search.title", { search })
              : t(`empty.${emptyKind}.title`)}
          </EmptyTitle>
          <EmptyDescription>
            {t(`empty.${search ? "search" : emptyKind}.desc`)}
          </EmptyDescription>
        </EmptyHeader>
        {!search && emptyAction ? (
          <EmptyContent>{emptyAction}</EmptyContent>
        ) : null}
      </Empty>
    );
  }

  const row = (conversation: ConversationSummary) => (
    <li data-reorder={conversation.id} key={conversation.id}>
      {filter === "requests" ? (
        <RequestRow
          conversation={conversation}
          onOpen={onOpen}
          people={people}
          viewerId={viewerId}
        />
      ) : (
        <InboxRow
          conversation={conversation}
          isActive={conversation.id === activeId}
          onOpen={onOpen}
          people={people}
          presence={
            conversation.peerId === null
              ? undefined
              : presences[conversation.peerId]
          }
          viewerId={viewerId}
        />
      )}
    </li>
  );
  const hasSections = isGrouped && filter !== "requests" && !search;
  const sections = SECTION_ORDER.flatMap(section => {
    const items = conversations.filter(item => sectionOf(item) === section);

    return items.length > 0 ? [{ items, section }] : [];
  });

  return (
    <div
      aria-busy={query.isFetching}
      className={cn("relative flex flex-col p-1.5", className)}
      ref={listRef}
    >
      {query.isRefetchError ? (
        <Alert className="mb-1.5" variant="warning">
          <WarningIcon aria-hidden="true" weight="duotone" />
          <AlertTitle>{t("stale.title")}</AlertTitle>
        </Alert>
      ) : null}

      {invites.length > 0 ? (
        <section>
          <SectionLabel>{t("sections.invites")}</SectionLabel>
          <ul className="flex flex-col">
            {invites.map(invite => (
              <li key={invite.id}>
                <InviteRow
                  invite={invite}
                  inviter={people[invite.inviterId]}
                  onOpen={onOpen}
                  viewerId={viewerId}
                />
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {hasSections ? (
        sections.map(({ items, section }) => (
          <section key={section}>
            <SectionLabel>{t(`sections.${section}`)}</SectionLabel>
            <ul className="flex flex-col gap-0.5">{items.map(row)}</ul>
          </section>
        ))
      ) : (
        <>
          {invites.length > 0 && conversations.length > 0 ? (
            <SectionLabel>{t("sections.requests")}</SectionLabel>
          ) : null}
          <ul className="flex flex-col gap-0.5">{conversations.map(row)}</ul>
        </>
      )}

      {query.isFetchNextPageError ? (
        <div
          className="flex items-center justify-between gap-2 p-2"
          role="alert"
        >
          <span className="text-muted-foreground text-sm">
            {t("load_more_error")}
          </span>
          <Button
            isLoading={query.isFetchingNextPage}
            onClick={() => void query.fetchNextPage()}
            size="sm"
            variant="outline"
          >
            <ArrowClockwiseIcon aria-hidden="true" />
            {t("retry")}
          </Button>
        </div>
      ) : query.hasNextPage ? (
        <>
          <EndMarker
            key={pages?.length}
            onReach={() => {
              if (!query.isFetchingNextPage) void query.fetchNextPage();
            }}
          />
          <InboxListSkeleton rows={2} />
        </>
      ) : null}
    </div>
  );
};
