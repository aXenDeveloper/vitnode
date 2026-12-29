import type { AccountStatusHistoryParams } from "@/views/moderation/warnings/warnings-api";

import { asSearchValue, offsetPagination } from "@/lib/table-params";

import { SETTINGS_NAMESPACES } from "../settings/route";

export const STANDING_NAMESPACES = [
  ...SETTINGS_NAMESPACES,
  "core.moderation",
] as const;

export const STANDING_PAGE_SIZE = 10;
const KINDS = new Set(["suspension", "warning"]);
const STATUSES = new Set(["active", "ended", "expired", "lifted", "revoked"]);

export interface StandingRouteSearch {
  first?: number;
  order?: "asc";
  orderBy?: "points";
  page?: number;
  search?: string;
  status?: string;
  type?: string;
}

const listOf = (raw: string | undefined, allowed: ReadonlySet<string>) => {
  if (!raw) return undefined;
  const values = new Set<string>();
  for (const part of raw.split(",")) {
    const value = part.trim();
    if (allowed.has(value)) values.add(value);
  }
  return values.size ? [...values].join(",") : undefined;
};

export const normalizeStandingSearch = (
  input: Record<string, unknown>,
): StandingRouteSearch => {
  const search = asSearchValue(input.search)?.trim().slice(0, 100);
  const type = listOf(asSearchValue(input.type), KINDS);
  const status = listOf(asSearchValue(input.status), STATUSES);
  const orderBy = asSearchValue(input.orderBy);
  const order = asSearchValue(input.order);

  return {
    ...offsetPagination(input, STANDING_PAGE_SIZE),
    ...(search ? { search } : {}),
    ...(type ? { type } : {}),
    ...(status ? { status } : {}),
    ...(orderBy === "points" ? { orderBy: "points" as const } : {}),
    ...(order === "asc" ? { order: "asc" as const } : {}),
  };
};

export const standingHistoryParams = (
  search: StandingRouteSearch,
): AccountStatusHistoryParams => ({
  order: search.order ?? "desc",
  orderBy: search.orderBy === "points" ? "points" : "issuedAt",
  page: search.page ?? 1,
  pageSize: search.first ?? STANDING_PAGE_SIZE,
  ...(search.search ? { search: search.search } : {}),
  ...(search.type ? { kind: search.type } : {}),
  ...(search.status ? { status: search.status } : {}),
});

export const standingSearchParams = (
  search: StandingRouteSearch,
): URLSearchParams =>
  new URLSearchParams(
    Object.entries({
      ...search,
      ...(search.orderBy || search.order
        ? {
            order: search.order ?? "desc",
            orderBy: search.orderBy === "points" ? "points" : "at",
          }
        : {}),
    })
      .filter(([, value]) => value !== undefined)
      .map(([key, value]) => [key, String(value)]),
  );

export const standingSearchFrom = (query: string): StandingRouteSearch =>
  normalizeStandingSearch(Object.fromEntries(new URLSearchParams(query)));
