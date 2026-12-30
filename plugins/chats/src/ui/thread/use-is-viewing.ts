import React from "react";

import type { ConversationKind } from "@/contract/values";

import { isViewing, useIsSurfaceFocused } from "@/client/focus";

const onWindowChange = (notify: () => void) => {
  window.addEventListener("focus", notify);
  window.addEventListener("blur", notify);
  document.addEventListener("visibilitychange", notify);

  return () => {
    window.removeEventListener("focus", notify);
    window.removeEventListener("blur", notify);
    document.removeEventListener("visibilitychange", notify);
  };
};

/** Re-renders with whether the member is looking at this conversation right now. */
export const useIsViewing = (
  conversationId: number,
  kind: ConversationKind,
): boolean => {
  // The value itself is read below; this only re-renders when the focus moves.
  useIsSurfaceFocused(conversationId);

  return React.useSyncExternalStore(
    onWindowChange,
    () => isViewing(conversationId, kind),
    () => false,
  );
};
