import { queryOptions } from "@tanstack/react-query";
import { manifest } from "@vitnode/api/manifest";

import type { AdminIdentity } from "@/views/admin/views/core/shared/admin-scope";

import { OPERATIONAL_STALE_TIME } from "@/lib/query-freshness";
import { fetcher } from "@/tanstack/fetcher";
import { AdminRequestError } from "@/views/admin/admin-request";

import { adminUserQueryKey } from "./user-query";

/** A member's Terms of Service standing and each version's state for them. */
export const adminUserTermsQueryOptions = ({
  adminUserId,
  locale,
  userId,
}: {
  adminUserId: AdminIdentity;
  locale: string;
  userId: number;
}) =>
  queryOptions({
    queryFn: async () => {
      const response = await fetcher({
        plugin: manifest.id,
        args: { params: { id: userId }, query: { locale } },
        method: "get",
        module: "admin/legal",
        path: "/members/{id}",
      });
      if (!response.ok) {
        throw new AdminRequestError(
          response.status,
          "a user's Terms of Service",
          `id=${userId}`,
        );
      }

      return await response.json();
    },
    queryKey: [
      ...adminUserQueryKey({ adminUserId, id: String(userId) }),
      "terms",
      locale,
    ],
    retry: false,
    staleTime: OPERATIONAL_STALE_TIME,
  });
