import { useQueryClient } from "@tanstack/react-query";
import { useRouterState } from "@tanstack/react-router";
import React from "react";

import { useUserPresenceHeartbeat } from "@/hooks/use-user-presence-heartbeat";
import { NotificationListener } from "@/views/layouts/theme/notification-listener";
import { WebSocketAuthSync } from "@/views/layouts/theme/web-socket-auth-sync";

import { isAdminPathname } from "../admin/state";
import { refreshIdentity } from "../auth/queries";
import { useSessionQuery } from "../auth/session-query";
import { NewNotificationToasts } from "../notifications/new-notification-toasts";
import { PushNotificationOpen } from "../notifications/push-notification-open";
import { NotificationStateSync } from "../notifications/state-sync";
import { socketUserIdFromSession } from "./session";

/**
 * Keeps the WebSocket connection's identity in step with the session and
 * listens for notification events. Rendered by `VitNodeRootProviders`; mount
 * it yourself only when not using those providers.
 */
export const RealtimeListeners = () => {
  const { data: session } = useSessionQuery();
  const queryClient = useQueryClient();
  const onSignedOut = React.useCallback(() => {
    void refreshIdentity(queryClient);
  }, [queryClient]);

  const isAdmin = useRouterState({
    select: ({ location }) => isAdminPathname(location.pathname),
  });

  useUserPresenceHeartbeat({
    area: isAdmin ? "admin" : "site",
    onSignedOut,
    userId: session?.user?.id ?? null,
  });

  return (
    <>
      <NotificationListener />
      <NotificationStateSync />
      <NewNotificationToasts />
      <PushNotificationOpen />
      <WebSocketAuthSync userId={socketUserIdFromSession(session)} />
    </>
  );
};
