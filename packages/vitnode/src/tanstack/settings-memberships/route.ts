import type { QueryClient } from "@tanstack/react-query";

import { membershipsQueryOptions } from "@/views/auth/settings/memberships/memberships-api";

import { SETTINGS_NAMESPACES } from "../settings/route";

export const MEMBERSHIPS_NAMESPACES = [
  ...SETTINGS_NAMESPACES,
  "core.memberships",
] as const;

/**
 * Warms the member's memberships. A failed read is left to the page, which
 * shows it in place with a retry instead of failing the route.
 */
export const loadMembershipsRoute = async ({
  queryClient,
  userId,
}: {
  queryClient: QueryClient;
  userId: number;
}): Promise<void> => {
  await queryClient
    .query({ ...membershipsQueryOptions({ userId }), staleTime: "static" })
    .catch(() => undefined);
};
