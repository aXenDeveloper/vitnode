import { QueryClientContext } from "@tanstack/react-query";
import React from "react";

import type { SessionApi } from "@/tanstack/auth/session-api";

import { SESSION_QUERY_KEY } from "@/tanstack/auth/state";

const subscribeToNothing = () => () => undefined;

/**
 * What `select` reads from the signed-in member of the session already in the
 * query cache - never fetched here. `select` gets nothing without a session,
 * outside a `QueryClientProvider` and on the server, and must return a
 * primitive, so the value compares by itself.
 */
export const useCachedSessionUser = <TValue extends boolean | string>(
  select: (user: SessionApi["user"] | undefined) => TValue,
): TValue => {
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
      select(queryClient?.getQueryData<SessionApi>(SESSION_QUERY_KEY)?.user),
    () => select(undefined),
  );
};
