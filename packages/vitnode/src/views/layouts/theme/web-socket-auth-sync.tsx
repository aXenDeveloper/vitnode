import type { VitNodeSocketUserId } from "@vitnode/api/ws/auth-sync";

import { shouldReconnectForUser } from "@vitnode/api/ws/auth-sync";
import React from "react";

import { useVitNodeWebSocketContext } from "@/ws/provider";

/**
 * Reconnects the socket when `userId` changes. Driven by the prop rather than a
 * sign-in or sign-out handler, because the id follows the session query.
 */
export const WebSocketAuthSync = ({
  userId,
}: {
  userId: undefined | VitNodeSocketUserId;
}) => {
  const { reconnect } = useVitNodeWebSocketContext();
  const previousUserIdRef = React.useRef(userId);

  React.useEffect(() => {
    const shouldReconnect = shouldReconnectForUser(
      previousUserIdRef.current,
      userId,
    );

    // Only a *known* identity advances the ref, so a session that becomes
    // unknown again does not erase the one the socket is carrying.
    if (userId !== undefined) previousUserIdRef.current = userId;
    if (shouldReconnect) reconnect();
  }, [userId, reconnect]);

  return null;
};
