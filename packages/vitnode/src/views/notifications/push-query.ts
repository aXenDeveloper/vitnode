import { queryOptions } from "@tanstack/react-query";
import { manifest } from "@vitnode/api/manifest";

import { fetcherClient } from "@/lib/fetcher-client";
import { RECORD_STALE_TIME } from "@/lib/query-freshness";
import {
  subscribeBrowserToPush,
  unsubscribeBrowserFromPush,
} from "@/push/subscribe";
import { fetcher } from "@/tanstack/fetcher";

import {
  NOTIFICATIONS_IDENTITY_ROOT,
  NotificationsRequestError,
} from "./notifications-query";

export const pushQueryRoot = (userId: number) =>
  [...NOTIFICATIONS_IDENTITY_ROOT, userId, "push"] as const;

/** Whether the site sends push, and the key browsers subscribe with. */
export const pushConfigQueryOptions = ({ userId }: { userId: number }) =>
  queryOptions({
    queryFn: async () => {
      const response = await fetcher({
        plugin: manifest.id,
        method: "get",
        module: "notifications",
        path: "/push/config",
      });
      if (!response.ok) throw new NotificationsRequestError(response.status);

      return await response.json();
    },
    queryKey: [...pushQueryRoot(userId), "config"] as const,
    retry: false,
    staleTime: RECORD_STALE_TIME,
  });

/** The member's browsers with push, newest first. */
export const pushSubscriptionsQueryOptions = ({ userId }: { userId: number }) =>
  queryOptions({
    queryFn: async () => {
      const response = await fetcher({
        plugin: manifest.id,
        method: "get",
        module: "notifications",
        path: "/push/subscriptions",
      });
      if (!response.ok) throw new NotificationsRequestError(response.status);

      return (await response.json()).items;
    },
    queryKey: [...pushQueryRoot(userId), "subscriptions"] as const,
    retry: false,
    staleTime: RECORD_STALE_TIME,
  });

/**
 * Turns push on in this browser: permission prompt, service worker,
 * subscription, then the API stores it for this device. Call from a click, see
 * {@link subscribeBrowserToPush}.
 */
export const enablePushInBrowser = async (
  loadPublicKey: () => Promise<null | string>,
): Promise<"denied" | "granted" | "unsupported"> => {
  const result = await subscribeBrowserToPush(loadPublicKey);
  if (result.status !== "granted") return result.status;

  const { endpoint, keys } = result.subscription.toJSON();
  if (!endpoint || !keys?.auth || !keys.p256dh) {
    throw new Error("The browser returned an incomplete push subscription.");
  }
  const response = await fetcherClient({
    plugin: manifest.id,
    args: {
      body: { endpoint, keys: { auth: keys.auth, p256dh: keys.p256dh } },
    },
    method: "post",
    module: "notifications",
    path: "/push/subscriptions",
  });
  if (!response.ok) {
    await unsubscribeBrowserFromPush();
    throw new NotificationsRequestError(response.status);
  }

  return "granted";
};

/** Removes one browser's push subscription from the member's account. */
export const removePushSubscriptionInBrowser = async (
  id: number,
): Promise<void> => {
  const response = await fetcherClient({
    plugin: manifest.id,
    args: { params: { id } },
    method: "delete",
    module: "notifications",
    path: "/push/subscriptions/{id}",
  });
  if (!response.ok && response.status !== 404) {
    throw new NotificationsRequestError(response.status);
  }
};

/** Sends a test push to this browser. */
export const sendTestPushInBrowser = async (): Promise<{
  removed: number;
  sent: number;
}> => {
  const response = await fetcherClient({
    plugin: manifest.id,
    method: "post",
    module: "notifications",
    path: "/push/test",
  });
  if (!response.ok) throw new NotificationsRequestError(response.status);

  return await response.json();
};
