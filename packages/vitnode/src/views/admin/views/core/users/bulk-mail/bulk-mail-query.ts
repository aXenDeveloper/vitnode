import { keepPreviousData, queryOptions } from "@tanstack/react-query";
import { manifest } from "@vitnode/api/manifest";

import type { AdminIdentity } from "@/views/admin/views/core/shared/admin-scope";

import {
  OPERATIONAL_STALE_TIME,
  RECORD_STALE_TIME,
} from "@/lib/query-freshness";
import { fetcher } from "@/tanstack/fetcher";
import { AdminRequestError } from "@/views/admin/admin-request";
import {
  ADMIN_BULK_MAIL_SCREEN,
  adminScopedQueryKey,
  adminScopedQueryRoot,
} from "@/views/admin/views/core/shared/admin-scope";

/** How often a mail that is sending refreshes its progress. */
export const BULK_MAIL_PROGRESS_REFETCH_MS = 5000;

const fetchBulkMails = async (page: number) => {
  const response = await fetcher({
    plugin: manifest.id,
    method: "get",
    module: "admin/bulk-mail",
    path: "/",
    args: { query: { page } },
  });
  if (!response.ok) {
    throw new AdminRequestError(response.status, "the bulk mail list");
  }

  return await response.json();
};

const fetchBulkMail = async (id: number) => {
  const response = await fetcher({
    plugin: manifest.id,
    method: "get",
    module: "admin/bulk-mail",
    path: "/{id}",
    args: { params: { id } },
  });
  if (!response.ok) {
    throw new AdminRequestError(response.status, "a bulk mail", `id=${id}`);
  }

  return await response.json();
};

const fetchBulkMailFailures = async (id: number, page: number) => {
  const response = await fetcher({
    plugin: manifest.id,
    method: "get",
    module: "admin/bulk-mail",
    path: "/{id}/failures",
    args: { params: { id }, query: { page } },
  });
  if (!response.ok) {
    throw new AdminRequestError(
      response.status,
      "the bulk mail failures",
      `id=${id}`,
    );
  }

  return await response.json();
};

export type AdminBulkMailPage = Awaited<ReturnType<typeof fetchBulkMails>>;
export type AdminBulkMailSummary = AdminBulkMailPage["items"][number];
export type AdminBulkMail = Awaited<ReturnType<typeof fetchBulkMail>>;
export type AdminBulkMailFailurePage = Awaited<
  ReturnType<typeof fetchBulkMailFailures>
>;

/** Whether the batches of a mail are still going, so its progress moves. */
export const isBulkMailInFlight = (status: AdminBulkMailSummary["status"]) =>
  status === "sending";

export const adminBulkMailQueryRoot = (adminUserId: AdminIdentity) =>
  adminScopedQueryRoot(ADMIN_BULK_MAIL_SCREEN, adminUserId);

export const adminBulkMailListQueryOptions = ({
  adminUserId,
  page,
}: {
  adminUserId: AdminIdentity;
  page: number;
}) =>
  queryOptions({
    placeholderData: keepPreviousData,
    queryFn: async () => await fetchBulkMails(page),
    queryKey: adminScopedQueryKey(
      ADMIN_BULK_MAIL_SCREEN,
      adminUserId,
      "list",
      page,
    ),
    refetchInterval: query =>
      query.state.data?.items.some(item => isBulkMailInFlight(item.status))
        ? BULK_MAIL_PROGRESS_REFETCH_MS
        : false,
    staleTime: OPERATIONAL_STALE_TIME,
  });

export const adminBulkMailQueryOptions = ({
  adminUserId,
  id,
}: {
  adminUserId: AdminIdentity;
  id: number;
}) =>
  queryOptions({
    queryFn: async () => await fetchBulkMail(id),
    queryKey: adminScopedQueryKey(
      ADMIN_BULK_MAIL_SCREEN,
      adminUserId,
      "detail",
      id,
    ),
    refetchInterval: query =>
      query.state.data && isBulkMailInFlight(query.state.data.status)
        ? BULK_MAIL_PROGRESS_REFETCH_MS
        : false,
    retry: false,
    staleTime: RECORD_STALE_TIME,
  });

export const adminBulkMailFailuresQueryOptions = ({
  adminUserId,
  id,
  page,
}: {
  adminUserId: AdminIdentity;
  id: number;
  page: number;
}) =>
  queryOptions({
    placeholderData: keepPreviousData,
    queryFn: async () => await fetchBulkMailFailures(id, page),
    queryKey: adminScopedQueryKey(
      ADMIN_BULK_MAIL_SCREEN,
      adminUserId,
      "failures",
      id,
      page,
    ),
    staleTime: OPERATIONAL_STALE_TIME,
  });
