import type { ModcpAnnouncementsFilter } from "@/views/moderation/announcements/announcements-api";

import {
  asSearchValue,
  offsetPagination,
  readPositiveInt,
} from "@/lib/table-params";

export const MODCP_ANNOUNCEMENTS_PAGE_SIZE = 25;
const STATUSES = [
  "draft",
  "scheduled",
  "live",
  "paused",
  "expired",
  "archived",
] as const;

export interface ModcpAnnouncementsRouteSearch {
  author?: number;
  first?: number;
  page?: number;
  search?: string;
  scope?: string;
  status?: (typeof STATUSES)[number];
}

export const normalizeModcpAnnouncementsSearch = (
  input: Record<string, unknown>,
): ModcpAnnouncementsRouteSearch => {
  const rawStatus = asSearchValue(input.status);
  const status = STATUSES.find(value => value === rawStatus);
  const scope = asSearchValue(input.scope);
  const query = asSearchValue(input.search)?.trim().slice(0, 100);
  const author = readPositiveInt(input.author, 2_147_483_647);

  return {
    ...(status ? { status } : {}),
    ...(scope && /^[a-z0-9._-]{1,64}$/.test(scope) ? { scope } : {}),
    ...(query ? { search: query } : {}),
    ...(author === undefined ? {} : { author }),
    ...offsetPagination(input, MODCP_ANNOUNCEMENTS_PAGE_SIZE),
  };
};

export const modcpAnnouncementsFilter = (
  search: ModcpAnnouncementsRouteSearch,
): ModcpAnnouncementsFilter => ({
  page: search.page ?? 1,
  pageSize: search.first ?? MODCP_ANNOUNCEMENTS_PAGE_SIZE,
  status: search.status ?? "all",
  ...(search.scope ? { scope: search.scope } : {}),
  ...(search.search ? { search: search.search } : {}),
  ...(search.author === undefined ? {} : { authorId: search.author }),
});

export const modcpAnnouncementsSearchParams = (
  search: ModcpAnnouncementsRouteSearch,
): URLSearchParams =>
  new URLSearchParams(
    Object.entries(search)
      .filter(([, value]) => value !== undefined)
      .map(([key, value]) => [key, String(value)]),
  );

export const modcpAnnouncementsSearchFrom = (
  query: string,
): ModcpAnnouncementsRouteSearch =>
  normalizeModcpAnnouncementsSearch(
    Object.fromEntries(new URLSearchParams(query)),
  );
