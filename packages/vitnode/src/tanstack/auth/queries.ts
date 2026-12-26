import type { QueryClient } from "@tanstack/react-query";

import { INTL_QUERY_SCOPE } from "../i18n/query";
import { MIDDLEWARE_QUERY_KEY } from "./middleware-config";
import { invalidateSession } from "./session-query";
import { SESSION_QUERY_KEY } from "./state";

// The session is refreshed after the switch. Translations and deployment
// configuration are shared. Everything else can depend on the viewer's roles.
const kept = [SESSION_QUERY_KEY, INTL_QUERY_SCOPE, MIDDLEWARE_QUERY_KEY];

/** Clear all viewer-specific data in one pass, including the AdminCP session. */
export const removeUserIdentityQueries = (queryClient: QueryClient): void => {
  // Never send a queued file with a different member’s session.
  if (typeof window !== "undefined")
    window.dispatchEvent(new Event("vitnode:identity-reset"));
  queryClient.removeQueries({
    predicate: ({ queryKey }) =>
      !kept.some(prefix =>
        prefix.every((part, index) => queryKey[index] === part),
      ),
  });
};

/** Remove private data, including the AdminCP session, before refreshing the visitor. */
export const refreshIdentity = async (
  queryClient: QueryClient,
): Promise<void> => {
  removeUserIdentityQueries(queryClient);
  await invalidateSession(queryClient);
};
