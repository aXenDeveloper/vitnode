import type { NotificationState } from "@vitnode/api/lib/notifications/types";

import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import React from "react";
import { useTranslations } from "use-intl";

import type { NavItemActionStatus, NavItemPanelProps } from "@/lib/nav-items";
import type { NotificationItemProps } from "@/views/notifications/notification-item";
import type { NotificationsFeedFilter } from "@/views/notifications/notifications-query";

import { useNotificationState } from "@/views/notifications/notification-state-store";
import { NotificationsPanelContent } from "@/views/notifications/notifications-bell-content";
import { NotificationsFeed } from "@/views/notifications/notifications-feed";
import { notificationsFeedQueryOptions } from "@/views/notifications/notifications-query";

import { useSessionQuery } from "../auth/session-query";
import { useNotificationActions } from "./actions";

const BellFeed = ({
  filter,
  userId,
  ...itemActions
}: Omit<NotificationItemProps, "item"> & {
  filter: NotificationsFeedFilter;
  userId: number;
}) => {
  const t = useTranslations("core.global.notifications");
  const feed = useInfiniteQuery(
    notificationsFeedQueryOptions({ filter, userId }),
  );
  const items = React.useMemo(
    () => feed.data?.pages.flatMap(page => page.items) ?? [],
    [feed.data],
  );
  const { fetchNextPage, refetch } = feed;

  return (
    <NotificationsFeed
      className="h-full"
      feed={{
        fetchNextPage: () => void fetchNextPage(),
        hasNextPage: feed.hasNextPage,
        isError: feed.isError,
        isFetching: feed.isFetching,
        isFetchingNextPage: feed.isFetchingNextPage,
        isFetchNextPageError: feed.isFetchNextPageError,
        isPending: feed.isPending,
        items,
        refetch: () => void refetch(),
      }}
      filter={filter}
      label={t(`filter.${filter}`)}
      {...itemActions}
    />
  );
};

const SignedInPanel = ({
  close,
  sessionState,
  surface,
  Title,
  userId,
}: NavItemPanelProps & {
  sessionState: NotificationState;
  userId: number;
}) => {
  const queryClient = useQueryClient();
  const [filter, setFilter] = React.useState<NotificationsFeedFilter>("unread");
  const state = useNotificationState(userId);
  const actions = useNotificationActions(userId);

  return (
    <NotificationsPanelContent
      filter={filter}
      onClose={close}
      onFilterChange={setFilter}
      onMarkAllRead={async () => {
        await actions.markAllRead();
        await queryClient.refetchQueries({
          queryKey: notificationsFeedQueryOptions({ filter: "unread", userId })
            .queryKey,
        });
      }}
      renderFeed={feedFilter => (
        <BellFeed
          filter={feedFilter}
          onArchive={item => void actions.archive(item)}
          onOpen={(item, options) => {
            actions.open(item, options);
            if (!options.newTab) close();
          }}
          onToggleRead={item => void actions.toggleRead(item)}
          userId={userId}
        />
      )}
      surface={surface}
      Title={Title}
      unread={(state ?? sessionState).unread}
    />
  );
};

/**
 * The notifications item's panel: the signed-in user's inbox, in the header's
 * popover or the bottom bar's drawer.
 */
export const NotificationsNavPanel = (props: NavItemPanelProps) => {
  const { data: session } = useSessionQuery();
  const user = session?.user;
  if (!user) return null;

  return (
    <SignedInPanel
      key={user.id}
      sessionState={user.notifications}
      userId={user.id}
      {...props}
    />
  );
};

/**
 * The notifications item's status: hidden for guests, otherwise the unread
 * count, live as notifications arrive and are read.
 */
export const useNotificationsNavStatus = (): NavItemActionStatus | null => {
  const t = useTranslations("core.global.notifications");
  const { data: session } = useSessionQuery();
  const user = session?.user;
  const state = useNotificationState(user?.id ?? 0);
  if (!user) return null;
  const unread = (state ?? user.notifications).unread;

  return {
    count: unread,
    label:
      unread > 0 ? t("bell_label_unread", { count: unread }) : t("bell_label"),
  };
};
