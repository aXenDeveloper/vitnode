import type { ModcpWarningsFilter } from "@/views/moderation/warnings/warnings-api";

import {
  asSearchValue,
  offsetPagination,
  readPositiveInt,
} from "@/lib/table-params";

export const MODCP_WARNINGS_PAGE_SIZE = 25;
const MAX_ID = 2_147_483_647;
const STATUSES = ["active", "expired", "revoked"] as const;

export interface ModcpWarningsRouteSearch {
  first?: number;
  page?: number;
  reason?: number;
  status?: (typeof STATUSES)[number];
  user?: number;
}

export const normalizeModcpWarningsSearch = (
  input: Record<string, unknown>,
): ModcpWarningsRouteSearch => {
  const rawStatus = asSearchValue(input.status);
  const status = STATUSES.find(value => value === rawStatus);
  const reason = readPositiveInt(input.reason, MAX_ID);
  const user = readPositiveInt(input.user, MAX_ID);

  return {
    ...(status ? { status } : {}),
    ...(reason === undefined ? {} : { reason }),
    ...(user === undefined ? {} : { user }),
    ...offsetPagination(input, MODCP_WARNINGS_PAGE_SIZE),
  };
};

export const modcpWarningsFilter = (
  search: ModcpWarningsRouteSearch,
): ModcpWarningsFilter => ({
  page: search.page ?? 1,
  pageSize: search.first ?? MODCP_WARNINGS_PAGE_SIZE,
  status: search.status ?? "all",
  ...(search.reason === undefined ? {} : { reasonId: search.reason }),
  ...(search.user === undefined ? {} : { userId: search.user }),
});

export const modcpWarningsSearchParams = (
  search: ModcpWarningsRouteSearch,
): URLSearchParams =>
  new URLSearchParams(
    Object.entries(search)
      .filter(([, value]) => value !== undefined)
      .map(([key, value]) => [key, String(value)]),
  );

export const modcpWarningsSearchFrom = (
  query: string,
): ModcpWarningsRouteSearch =>
  normalizeModcpWarningsSearch(Object.fromEntries(new URLSearchParams(query)));
