import type { NotificationState } from "@vitnode/api/lib/notifications/types";

import { ArrowClockwiseIcon } from "@phosphor-icons/react/ssr";
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import React from "react";
import { useTranslations } from "use-intl";

import type { NavItemPanelProps } from "@/lib/nav-items";
import type { NotificationItemProps } from "@/views/notifications/notification-item";
import type { NotificationsFeedFilter } from "@/views/notifications/notifications-query";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useNotificationState } from "@/views/notifications/notification-state-store";
import { NotificationsPanelContent } from "@/views/notifications/notifications-bell-content";
import { NotificationsFeed } from "@/views/notifications/notifications-feed";
import {
  notificationsFeedQueryOptions,
  NotificationsRequestError,
} from "@/views/notifications/notifications-query";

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

  const forbidden =
    feed.error instanceof NotificationsRequestError &&
    feed.error.status === 403;

  const panel = (
    <NotificationsFeed
      className="min-h-0 flex-1"
      feed={{
        fetchNextPage: () => void fetchNextPage(),
        forbidden,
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

  return (
    <div className="flex h-full min-h-0 flex-col">
      {feed.isRefetchError && !forbidden && items.length > 0 ? (
        <Alert className="shrink-0" variant="warning">
          <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
            {t("load_error.title")}
            <Button
              isLoading={feed.isFetching}
              onClick={() => void refetch()}
              size="sm"
              variant="outline"
            >
              <ArrowClockwiseIcon aria-hidden="true" />
              {t("retry")}
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}
      {panel}
    </div>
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
const NotificationsNavPanel = (props: NavItemPanelProps) => {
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

export default NotificationsNavPanel;
