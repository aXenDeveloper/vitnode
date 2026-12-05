import type { EditorUploadKind } from "@vitnode/api/lib/shared/editor-uploads";

import { QueryClientContext } from "@tanstack/react-query";
import React from "react";

import type { SessionApi } from "@/tanstack/auth/session-api";

import { SESSION_QUERY_KEY } from "@/tanstack/auth/state";

const subscribeToNothing = () => () => undefined;

/**
 * What the signed-in member's roles let them upload into editors, read from
 * the session already in the query cache - never fetched here - and joined
 * with `,` so it compares by value. Empty without a session or outside a
 * `QueryClientProvider`.
 */
export const useSessionUploadKinds = (): string => {
  const queryClient = React.useContext(QueryClientContext);
  const subscribe = React.useCallback(
    (onChange: () => void) =>
      queryClient
        ? queryClient.getQueryCache().subscribe(onChange)
        : subscribeToNothing(),
    [queryClient],
  );

  return React.useSyncExternalStore(
    subscribe,
    () =>
      (
        queryClient?.getQueryData<SessionApi>(SESSION_QUERY_KEY)?.user
          ?.editorUploadKinds ?? ([] as EditorUploadKind[])
      ).join(","),
    () => "",
  );
};
