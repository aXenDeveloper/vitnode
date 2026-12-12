import { useQueryClient } from "@tanstack/react-query";
import React from "react";

import { markNotificationReadInBrowser } from "@/views/notifications/notifications-actions";

import { useSessionQuery } from "../auth/session-query";
import { invalidateNotificationLists } from "./cache";

/** The query parameter the API adds to a push message's link. */
const PUSH_NOTIFICATION_PARAM = "notification";

/**
 * Marks a notification read when its push was clicked: the push link carries
 * `?notification=<id>`, and this drops the parameter from the address bar and
 * calls the mark-read route with the member's session.
 */
export const PushNotificationOpen = () => {
  const queryClient = useQueryClient();
  const { data: session } = useSessionQuery();
  const userId = session?.user?.id ?? null;

  React.useEffect(() => {
    if (userId === null) return;
    const url = new URL(window.location.href);
    const raw = url.searchParams.get(PUSH_NOTIFICATION_PARAM);
    if (raw === null) return;

    url.searchParams.delete(PUSH_NOTIFICATION_PARAM);
    window.history.replaceState(window.history.state, "", url.href);
    const id = Number(raw);
    if (!Number.isSafeInteger(id) || id <= 0) return;

    void markNotificationReadInBrowser({ id })
      .then(async () => {
        await invalidateNotificationLists(queryClient, userId);
      })
      .catch(() => undefined);
  }, [queryClient, userId]);

  return null;
};
