import { queryOptions } from "@tanstack/react-query";
import { RECORD_STALE_TIME } from "@vitnode/core/lib/query-freshness";
import { fetcher } from "@vitnode/core/tanstack/fetcher";

import { chatsKeys } from "@/client/queries";
import { answerOf, chatsCall } from "@/client/transport";
import { manifest } from "@/manifest.gen";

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
        await answerOf(
          fetcher({
            ...chatsCall(signal),
            method: "get",
            module: "account",
            path: "/roles",
            plugin: manifest.id,
          }),
        )
      ).roles,
    queryKey: [...chatsKeys.viewer(viewerId), "roles"] as const,
    staleTime: RECORD_STALE_TIME,
  });
