import type { QueryClient } from "@tanstack/react-query";

import { asSearchValue } from "@/lib/table-params";
import {
  membershipsQueryOptions,
  roleStoreQueryOptions,
} from "@/views/auth/settings/memberships/memberships-api";

import { SETTINGS_NAMESPACES } from "../settings/route";

export const MEMBERSHIPS_NAMESPACES = [
  ...SETTINGS_NAMESPACES,
  "core.memberships",
] as const;

export interface MembershipsRouteSearch {
  /** The purchase the payment provider sent the member back from. */
  purchase?: string;
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The route's `validateSearch`: keeps a well-formed `purchase` id, drops the rest. */
export const normalizeMembershipsSearch = (
  input: Record<string, unknown>,
): MembershipsRouteSearch => {
  const purchase = asSearchValue(input.purchase);

  return purchase && UUID_PATTERN.test(purchase) ? { purchase } : {};
};

/**
 * Warms the member's memberships and the store. A failed read is left to the
 * page, which shows it in place with a retry instead of failing the route.
 */
export const loadMembershipsRoute = async ({
  queryClient,
  userId,
}: {
  queryClient: QueryClient;
  userId: number;
}): Promise<void> => {
  await Promise.all([
    queryClient
      .query({ ...membershipsQueryOptions({ userId }), staleTime: "static" })
      .catch(() => undefined),
    queryClient
      .query({ ...roleStoreQueryOptions({ userId }), staleTime: "static" })
      .catch(() => undefined),
  ]);
};
