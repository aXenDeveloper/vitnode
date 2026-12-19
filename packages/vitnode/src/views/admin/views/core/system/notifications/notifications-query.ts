import type { NotificationEmailMode } from "@vitnode/api/lib/notifications/types";

import { queryOptions } from "@tanstack/react-query";
import { manifest } from "@vitnode/api/manifest";

import { OPERATIONAL_STALE_TIME } from "@/lib/query-freshness";
import { fetcher } from "@/tanstack/fetcher";
import { AdminRequestError } from "@/views/admin/admin-request";
import { adminQueryRoot } from "@/views/admin/table/query";

export interface AdminNotificationSettings {
  paused: boolean;
}

export interface AdminNotificationWorkers {
  emailBatchSize: number;
  emailConcurrency: number;
  fanoutBatchSize: number;
  retentionDays: number;
}

export interface AdminNotificationTypePolicy {
  allowEmail: boolean;
  allowInApp: boolean;
  allowPush: boolean;
  email: NotificationEmailMode | null;
  enabled: boolean;
  inApp: boolean | null;
  memberCanEdit: boolean;
}

export interface AdminNotificationType {
  category: string;
  defaults: { email: NotificationEmailMode; inApp: boolean };
  emailAvailable: boolean;
  emailSupported: boolean;
  grouped: boolean;
  /** Phosphor icon name in kebab case, or `null` when the type sets none. */
  icon: null | string;
  id: string;
  label: string;
  mandatory: boolean;
  pluginId: string;
  policy: AdminNotificationTypePolicy;
  version: number;
}

export interface AdminNotificationsOverview {
  counts: {
    customizedMembers: number;
    inboxItems: number;
    queuedEmails: number;
    unreadItems: number;
  };
  health: {
    cronActive: boolean;
    cronStale: boolean;
    deliveries: Record<string, number>;
    events: Record<string, number>;
    oldestPendingEventAt: Date | null | string;
    queue: Record<string, number>;
  };
  settings: AdminNotificationSettings;
  types: AdminNotificationType[];
  workers: AdminNotificationWorkers;
}

export const fetchNotificationsOverview =
  async (): Promise<AdminNotificationsOverview> => {
    const response = await fetcher({
      plugin: manifest.id,
      method: "get",
      module: "admin/notifications",
      path: "/overview",
    });

    if (!response.ok) {
      throw new AdminRequestError(
        response.status,
        "the notifications overview",
      );
    }

    return await response.json();
  };

export const notificationsAdminQueryRoot = adminQueryRoot("notifications");

export const notificationsOverviewQueryKey = [
  ...notificationsAdminQueryRoot,
  "overview",
] as const;

export const notificationsOverviewQueryOptions = () =>
  queryOptions({
    queryFn: async () => await fetchNotificationsOverview(),
    queryKey: notificationsOverviewQueryKey,
    retry: false,
    staleTime: OPERATIONAL_STALE_TIME,
  });
