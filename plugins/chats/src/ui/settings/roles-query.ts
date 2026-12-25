import { queryOptions } from "@tanstack/react-query";
import { RECORD_STALE_TIME } from "@vitnode/core/lib/query-freshness";

import { chatsKeys } from "@/client/queries";
import { send } from "@/client/transport";

export interface AudienceRole {
  color: null | string;
  id: number;
  name: { languageCode: string; name: string }[];
}

/** The site's roles a member can pick as who may message them. */
export const audienceRolesQueryOptions = (viewerId: number) =>
  queryOptions({
    queryFn: async ({ signal }) =>
      (
        await send<{ roles: AudienceRole[] }>({
          method: "get",
          module: "account",
          path: "/roles",
          signal,
        })
      ).roles,
    queryKey: [...chatsKeys.viewer(viewerId), "roles"] as const,
    staleTime: RECORD_STALE_TIME,
  });
