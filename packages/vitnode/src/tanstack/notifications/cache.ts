import type {
  InfiniteData,
  QueryClient,
  QueryKey,
} from "@tanstack/react-query";

import type {
  NotificationItemView,
  NotificationsPage,
} from "@/views/notifications/notifications-query";

import { notificationsListRoot } from "@/views/notifications/notifications-query";

type ListData = InfiniteData<NotificationsPage> | NotificationsPage;

const mapPages = (
  data: ListData | undefined,
  map: (items: NotificationItemView[]) => NotificationItemView[],
): ListData | undefined => {
  if (!data) return data;
  if ("pages" in data) {
    return {
      ...data,
      pages: data.pages.map(page => ({ ...page, items: map(page.items) })),
    };
  }

  return { ...data, items: map(data.items) };
};

const findItem = (data: ListData | undefined, id: number) => {
  if (!data) return;
  for (const page of "pages" in data ? data.pages : [data]) {
    const found = page.items.find(item => item.id === id);
    if (found) return found;
  }
};

const activityTime = (item: NotificationItemView) =>
  new Date(item.lastActivityAt).getTime();

const insertByActivity = (
  data: ListData | undefined,
  item: NotificationItemView,
): ListData | undefined => {
  if (!data || !("pages" in data)) return data;
  if (findItem(data, item.id)) return data;

  const time = activityTime(item);
  const pages = data.pages;
  for (const [position, page] of pages.entries()) {
    const index = page.items.findIndex(entry => activityTime(entry) < time);
    if (index < 0 && (position < pages.length - 1 || page.nextCursor !== null))
      continue;
    const items = page.items.toSpliced(
      index < 0 ? page.items.length : index,
      0,
      item,
    );
    return { ...data, pages: pages.with(position, { ...page, items }) };
  }

  return data;
};

const isUnreadFeed = (queryKey: QueryKey) =>
  queryKey.at(-2) === "feed" && queryKey.at(-1) === "unread";

const lists = (queryClient: QueryClient, userId: number) =>
  queryClient.getQueriesData<ListData>({
    queryKey: notificationsListRoot(userId),
  });

export const patchCachedNotification = (
  queryClient: QueryClient,
  userId: number,
  id: number,
  patch: null | Partial<NotificationItemView>,
): void => {
  const cached = lists(queryClient, userId);
  let source: NotificationItemView | undefined;
  if (patch?.unread) {
    for (const [, data] of cached) {
      source = findItem(data, id);
      if (source) break;
    }
  }

  for (const [queryKey] of cached) {
    const unreadFeed = isUnreadFeed(queryKey);
    const drop = patch === null || (unreadFeed && patch.unread === false);

    queryClient.setQueryData<ListData>(queryKey, data =>
      mapPages(data, items =>
        drop
          ? items.filter(item => item.id !== id)
          : items.map(item => (item.id === id ? { ...item, ...patch } : item)),
      ),
    );

    if (unreadFeed && patch?.unread === true) {
      if (source) {
        queryClient.setQueryData<ListData>(queryKey, data =>
          insertByActivity(data, { ...source, ...patch }),
        );
      }
      void queryClient.invalidateQueries({
        exact: true,
        queryKey,
        refetchType: "none",
      });
    }
  }
};

export const markAllCachedRead = (
  queryClient: QueryClient,
  userId: number,
): void => {
  for (const [queryKey] of lists(queryClient, userId)) {
    queryClient.setQueryData<ListData>(queryKey, data =>
      mapPages(data, items =>
        isUnreadFeed(queryKey)
          ? []
          : items.map(item =>
              item.unread ? { ...item, unread: false } : item,
            ),
      ),
    );
  }
};

export const invalidateNotificationLists = async (
  queryClient: QueryClient,
  userId: number,
): Promise<void> => {
  await queryClient.invalidateQueries({
    queryKey: notificationsListRoot(userId),
  });
};
