import type { NotificationStateMessage } from "@vitnode/api/lib/notifications/types";

import { useQueryClient } from "@tanstack/react-query";
import { notificationsStateChannel } from "@vitnode/api/ws/notifications";
import { toast } from "sonner";

import {
  playNotificationSound,
  useUnlockNotificationSound,
} from "@/views/notifications/notification-sound";
import { recentNotificationsQueryOptions } from "@/views/notifications/notifications-query";
import { takeOwnNotification } from "@/views/notifications/own-action-notifications";
import { useVitNodeWebSocket } from "@/ws/use-websocket";

import { useSessionQuery } from "../auth/session-query";
import { useNotificationActions } from "./actions";

const TYPES_WITH_OWN_LIVE_TOAST = new Set(["core.admin_message"]);
const NOTIFICATION_TOAST_DURATION_MS = 8000;

const NewNotificationToastsForUser = ({ userId }: { userId: number }) => {
  const queryClient = useQueryClient();
  const actions = useNotificationActions(userId);
  useUnlockNotificationSound();

  const showToast = async (notificationId: number) => {
    // Load the notification artwork only when a live toast can use it.
    const [page, banner] = await Promise.all([
      queryClient
        .query({ ...recentNotificationsQueryOptions({ userId }), staleTime: 0 })
        .catch(() => null),
      import("@/views/notifications/notification-toast-banner").catch(
        () => null,
      ),
    ]);
    const item = page?.items.find(entry => entry.id === notificationId);
    if (!item?.unread || TYPES_WITH_OWN_LIVE_TOAST.has(item.type)) return;
    if (takeOwnNotification(item.type)) return;

    playNotificationSound();
    toast.custom(
      id => {
        const onDismiss = () => toast.dismiss(id);
        const onOpen = () => {
          onDismiss();
          actions.open(item, { newTab: false });
        };
        return banner ? (
          <banner.NotificationToastBanner
            item={item}
            onDismiss={onDismiss}
            onOpen={onOpen}
          />
        ) : (
          <button onClick={onOpen} type="button">
            {item.title}
          </button>
        );
      },
      {
        classNames: { toast: banner?.NOTIFICATION_TOAST_CLASS_NAME },
        duration: NOTIFICATION_TOAST_DURATION_MS,
        id: `notification-${item.id}-${item.activitySeq}`,
      },
    );
  };

  useVitNodeWebSocket(notificationsStateChannel, {
    onMessage: (message: NotificationStateMessage) => {
      if (message.reason !== "created" || message.notificationId === undefined)
        return;

      void showToast(message.notificationId);
    },
  });

  return null;
};

export const NewNotificationToasts = () => {
  const { data: session } = useSessionQuery();
  const userId = session?.user?.id ?? null;

  return userId === null ? null : (
    <NewNotificationToastsForUser key={userId} userId={userId} />
  );
};
