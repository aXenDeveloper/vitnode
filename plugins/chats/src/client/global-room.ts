import React from "react";

import { sendLive, useLiveConnection } from "./live-store";

const newTabId = (): string =>
  "randomUUID" in crypto
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2);

let tab: null | string = null;
let members = 0;

/**
 * Follows the global chat's events while the component is mounted. The panel
 * and a widget on the same page share one subscription, and every new
 * connection joins again: the server remembers nothing of a closed one.
 */
export const useGlobalRoom = (isEnabled = true): void => {
  const connectionId = useLiveConnection();

  React.useEffect(() => {
    if (!isEnabled) return;
    members += 1;

    return () => {
      members -= 1;
      if (members === 0 && tab) sendLive({ tab, type: "global.leave" });
    };
  }, [isEnabled]);

  React.useEffect(() => {
    if (!isEnabled || connectionId === null) return;
    tab ??= newTabId();
    sendLive({ tab, type: "global.join" });
  }, [connectionId, isEnabled]);
};
