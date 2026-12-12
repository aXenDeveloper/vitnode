import type { WebhookDeliveryStatus } from "@vitnode/api/lib/webhooks/const";

import {
  infiniteQueryOptions,
  keepPreviousData,
  queryOptions,
} from "@tanstack/react-query";
import { manifest } from "@vitnode/api/manifest";

import type { AdminIdentity } from "@/views/admin/views/core/shared/admin-scope";

import {
  OPERATIONAL_STALE_TIME,
  RECORD_STALE_TIME,
} from "@/lib/query-freshness";
import { fetcher } from "@/tanstack/fetcher";
import { AdminRequestError } from "@/views/admin/admin-request";
import {
  ADMIN_WEBHOOKS_SCREEN,
  adminScopedQueryKey,
  adminScopedQueryRoot,
} from "@/views/admin/views/core/shared/admin-scope";

const fetchAdminWebhooks = async () => {
  const response = await fetcher({
    plugin: manifest.id,
    method: "get",
    module: "admin/webhooks",
    path: "/",
  });
  if (!response.ok) throw new AdminRequestError(response.status, "webhooks");

  return (await response.json()).webhooks;
};

export type AdminWebhook = Awaited<
  ReturnType<typeof fetchAdminWebhooks>
>[number];

const fetchAdminWebhook = async (id: number) => {
  const response = await fetcher({
    plugin: manifest.id,
    args: { params: { id } },
    method: "get",
    module: "admin/webhooks",
    path: "/{id}",
  });
  if (!response.ok) throw new AdminRequestError(response.status, "a webhook");

  return await response.json();
};

const fetchAdminWebhookEvents = async () => {
  const response = await fetcher({
    plugin: manifest.id,
    method: "get",
    module: "admin/webhooks",
    path: "/events",
  });
  if (!response.ok) {
    throw new AdminRequestError(response.status, "webhook events");
  }

  return (await response.json()).groups;
};

export type AdminWebhookEventGroup = Awaited<
  ReturnType<typeof fetchAdminWebhookEvents>
>[number];

export type AdminWebhookEvent = AdminWebhookEventGroup["events"][number];

const fetchAdminWebhookDeliveries = async ({
  cursor,
  id,
  status,
}: {
  cursor: string | undefined;
  id: number;
  status: undefined | WebhookDeliveryStatus;
}) => {
  const response = await fetcher({
    plugin: manifest.id,
    args: {
      params: { id },
      query: {
        ...(cursor ? { cursor } : {}),
        ...(status ? { status } : {}),
      },
    },
    method: "get",
    module: "admin/webhooks",
    path: "/{id}/deliveries",
  });
  if (!response.ok) {
    throw new AdminRequestError(response.status, "webhook deliveries");
  }

  return await response.json();
};

type AdminWebhookDeliveriesPage = Awaited<
  ReturnType<typeof fetchAdminWebhookDeliveries>
>;

export type AdminWebhookDelivery =
  AdminWebhookDeliveriesPage["deliveries"][number];

/** Every cached webhook query of this admin: list, details, events and deliveries. */
export const adminWebhooksQueryRoot = (adminUserId: AdminIdentity) =>
  adminScopedQueryRoot(ADMIN_WEBHOOKS_SCREEN, adminUserId);

export const adminWebhooksQueryOptions = (adminUserId: AdminIdentity) =>
  queryOptions({
    queryFn: fetchAdminWebhooks,
    queryKey: adminScopedQueryKey(ADMIN_WEBHOOKS_SCREEN, adminUserId, "list"),
    staleTime: RECORD_STALE_TIME,
  });

export const adminWebhookQueryOptions = (
  adminUserId: AdminIdentity,
  id: number,
) =>
  queryOptions({
    queryFn: async () => await fetchAdminWebhook(id),
    queryKey: adminScopedQueryKey(
      ADMIN_WEBHOOKS_SCREEN,
      adminUserId,
      "one",
      id,
    ),
    staleTime: RECORD_STALE_TIME,
  });

/** The events plugins offer to webhooks; they only change with a deploy. */
export const adminWebhookEventsQueryOptions = (adminUserId: AdminIdentity) =>
  queryOptions({
    queryFn: fetchAdminWebhookEvents,
    queryKey: adminScopedQueryKey(ADMIN_WEBHOOKS_SCREEN, adminUserId, "events"),
    staleTime: RECORD_STALE_TIME,
  });

export const adminWebhookDeliveriesQueryOptions = ({
  adminUserId,
  id,
  status,
}: {
  adminUserId: AdminIdentity;
  id: number;
  status: undefined | WebhookDeliveryStatus;
}) =>
  infiniteQueryOptions({
    getNextPageParam: (page: AdminWebhookDeliveriesPage) =>
      page.nextCursor ?? undefined,
    initialPageParam: undefined as string | undefined,
    placeholderData: keepPreviousData,
    queryFn: async ({ pageParam }) =>
      await fetchAdminWebhookDeliveries({ cursor: pageParam, id, status }),
    queryKey: adminScopedQueryKey(
      ADMIN_WEBHOOKS_SCREEN,
      adminUserId,
      "deliveries",
      id,
      status ?? "all",
    ),
    staleTime: OPERATIONAL_STALE_TIME,
  });
