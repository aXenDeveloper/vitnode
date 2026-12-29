import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";

import { refreshIdentity } from "./queries";
import { anonymousSession } from "./screens";
import { sessionQueryOptions, setSessionData } from "./session-query";
import { sessionTransport } from "./session-transport";

/** Sign out of the requested session and refresh the router after clearing private data. */
export const useSignOutAction = () => {
  const queryClient = useQueryClient();
  const router = useRouter();

  return async ({ isAdmin = false }: { isAdmin?: boolean } = {}) => {
    const result = await sessionTransport().signOut({ isAdmin });

    if (!result.ok) return result;

    const current = queryClient.getQueryData(sessionQueryOptions().queryKey);
    if (current) setSessionData(queryClient, anonymousSession(current));

    await refreshIdentity(queryClient);
    await router.invalidate();

    return result;
  };
};
