import type { QueryClient } from "@tanstack/react-query";
import type { AnyRouter } from "@tanstack/react-router";
import type { PermissionsStaffArgs } from "@vitnode/api/lib/permission-staff";
import type { SiteStatusUpdate } from "@vitnode/api/lib/site-status";
import type { QueueCleanScope } from "@vitnode/api/modules/queue/lib/process-queue-tasks";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { hasStaffPermission } from "@vitnode/api/lib/staff-permission";
import React from "react";

import type { DebugLogsParams } from "@/views/admin/views/core/debug/debug-query";
import type { DebugSources } from "@/views/admin/views/core/debug/health/health";

import { cronHealthQueryOptions } from "@/views/admin/views/core/advanced/cron/cron-query";
import {
  cleanQueueTasks,
  queueQueryRoot,
} from "@/views/admin/views/core/advanced/queue/queue-query";
import {
  debugLogsQueryOptions,
  debugQueueQueryKey,
  debugQueueQueryOptions,
  fetchDebugLogsPage,
  fetchDebugQueue,
} from "@/views/admin/views/core/debug/debug-query";
import { isAdminMutationError } from "@/views/admin/views/core/shared/admin-mutation";
import {
  ADMIN_DEBUG_PERMISSIONS,
  ADMIN_USER_PERMISSIONS,
} from "@/views/admin/views/core/shared/admin-permissions";
import { integrationsQueryOptions } from "@/views/admin/views/core/system/integrations/integrations-query";
import { pluginUpdatesQueryOptions } from "@/views/admin/views/core/system/plugins/plugin-updates-query";
import { installedPluginsQueryOptions } from "@/views/admin/views/core/system/plugins/plugins-query";
import {
  adminSiteStatusQueryOptions,
  updateAdminSiteStatus,
} from "@/views/admin/views/core/system/site-status/site-status-query";
import { accountDeletionsSummaryQueryOptions } from "@/views/admin/views/core/users/deletions/deletions-query";

import { siteStatusQueryKey } from "../../site-status/query";
import { useAdminPermission, useAdminPermissions } from "../permissions";
import { searchIndexQuery } from "../search-index/query";

export const debugLogsQuery = ({ params }: { params: DebugLogsParams }) =>
  debugLogsQueryOptions({ fetchPage: fetchDebugLogsPage, params });

export const debugQueueQuery = () =>
  debugQueueQueryOptions({ fetchSnapshot: fetchDebugQueue });

const STATIC = { staleTime: "static" } as const;

export const debugSourceQueries = () =>
  ({
    cronHealth: {
      options: cronHealthQueryOptions(),
      permission: ADMIN_DEBUG_PERMISSIONS.cron,
    },
    deletions: {
      options: accountDeletionsSummaryQueryOptions(),
      permission: ADMIN_USER_PERMISSIONS.view,
    },
    installed: {
      options: installedPluginsQueryOptions(),
      permission: ADMIN_DEBUG_PERMISSIONS.plugins,
    },
    integrations: {
      options: integrationsQueryOptions(),
      permission: ADMIN_DEBUG_PERMISSIONS.system,
    },
    queue: {
      options: debugQueueQuery(),
      permission: ADMIN_DEBUG_PERMISSIONS.queue,
    },
    search: {
      options: searchIndexQuery(),
      permission: ADMIN_DEBUG_PERMISSIONS.system,
    },
    siteStatus: {
      options: adminSiteStatusQueryOptions(),
      permission: ADMIN_DEBUG_PERMISSIONS.siteStatus,
    },
    updates: {
      options: pluginUpdatesQueryOptions(),
      permission: ADMIN_DEBUG_PERMISSIONS.plugins,
    },
  }) as const;

export const warmDebugSources = async (
  queryClient: QueryClient,
  can: (args: PermissionsStaffArgs) => boolean,
): Promise<void> => {
  const sources = debugSourceQueries();
  const warm = async (
    permission: PermissionsStaffArgs,
    read: () => Promise<unknown>,
  ): Promise<void> => {
    if (!can(permission)) return;
    await read().catch(() => undefined);
  };

  await Promise.all([
    warm(sources.cronHealth.permission, async () =>
      queryClient.query({ ...sources.cronHealth.options, ...STATIC }),
    ),
    warm(sources.deletions.permission, async () =>
      queryClient.query({ ...sources.deletions.options, ...STATIC }),
    ),
    warm(sources.installed.permission, async () =>
      queryClient.query({ ...sources.installed.options, ...STATIC }),
    ),
    warm(sources.integrations.permission, async () =>
      queryClient.query({ ...sources.integrations.options, ...STATIC }),
    ),
    warm(sources.queue.permission, async () =>
      queryClient.query({ ...sources.queue.options, ...STATIC }),
    ),
    warm(sources.search.permission, async () =>
      queryClient.query({ ...sources.search.options, ...STATIC }),
    ),
    warm(sources.siteStatus.permission, async () =>
      queryClient.query({ ...sources.siteStatus.options, ...STATIC }),
    ),
    warm(sources.updates.permission, async () =>
      queryClient.query({ ...sources.updates.options, ...STATIC }),
    ),
  ]);
};

export const useDebugSources = (): DebugSources => {
  const permissions = useAdminPermissions();
  const sources = debugSourceQueries();
  const can = (args: PermissionsStaffArgs) =>
    hasStaffPermission(permissions, args);

  const cronHealth = useQuery({
    ...sources.cronHealth.options,
    enabled: can(sources.cronHealth.permission),
  });
  const deletions = useQuery({
    ...sources.deletions.options,
    enabled: can(sources.deletions.permission),
  });
  const installed = useQuery({
    ...sources.installed.options,
    enabled: can(sources.installed.permission),
  });
  const integrations = useQuery({
    ...sources.integrations.options,
    enabled: can(sources.integrations.permission),
  });
  const queue = useQuery({
    ...sources.queue.options,
    enabled: can(sources.queue.permission),
  });
  const search = useQuery({
    ...sources.search.options,
    enabled: can(sources.search.permission),
  });
  const siteStatus = useQuery({
    ...sources.siteStatus.options,
    enabled: can(sources.siteStatus.permission),
  });
  const updates = useQuery({
    ...sources.updates.options,
    enabled: can(sources.updates.permission),
  });

  // A disabled query can still return a cached result from a previous grant.
  return {
    cronHealth: can(sources.cronHealth.permission)
      ? cronHealth.data
      : undefined,
    deletions: can(sources.deletions.permission) ? deletions.data : undefined,
    installed: can(sources.installed.permission) ? installed.data : undefined,
    integrations: can(sources.integrations.permission)
      ? integrations.data
      : undefined,
    queue: can(sources.queue.permission) ? queue.data : undefined,
    search: can(sources.search.permission) ? search.data : undefined,
    siteStatus: can(sources.siteStatus.permission)
      ? siteStatus.data
      : undefined,
    updates: can(sources.updates.permission) ? updates.data : undefined,
  };
};

export const useRecheckDebugSources = (): {
  isPending: boolean;
  recheck: () => void;
} => {
  const queryClient = useQueryClient();
  const [isPending, startTransition] = React.useTransition();

  const recheck = () => {
    startTransition(async () => {
      await Promise.all(
        Object.values(debugSourceQueries()).map(
          async source =>
            await queryClient.refetchQueries({
              queryKey: source.options.queryKey,
            }),
        ),
      );
    });
  };

  return { isPending, recheck };
};

export const clearAdminCache = async (
  queryClient: QueryClient,
  router: AnyRouter,
): Promise<void> => {
  await queryClient.invalidateQueries();
  await router.invalidate();
};

export const useClearAdminCache = (): (() => Promise<void>) => {
  const queryClient = useQueryClient();
  const router = useRouter();

  return React.useMemo(
    () => async () => {
      await clearAdminCache(queryClient, router);
    },
    [queryClient, router],
  );
};

export const useCleanQueue = () => {
  const queryClient = useQueryClient();

  return React.useCallback(
    async (scope: QueueCleanScope) => {
      const result = await cleanQueueTasks(scope);
      if (!isAdminMutationError(result)) {
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: queueQueryRoot }),
          queryClient.invalidateQueries({ queryKey: debugQueueQueryKey }),
        ]);
      }

      return result;
    },
    [queryClient],
  );
};

export const useDebugSiteStatus = () => {
  const queryClient = useQueryClient();
  const canView = useAdminPermission(ADMIN_DEBUG_PERMISSIONS.siteStatus);
  const canManage = useAdminPermission(
    ADMIN_DEBUG_PERMISSIONS.manageSiteStatus,
  );
  const query = useQuery({
    ...adminSiteStatusQueryOptions(),
    enabled: canView,
  });

  const onSave = React.useCallback(
    async (values: SiteStatusUpdate) => {
      const result = await updateAdminSiteStatus(values);
      if ("data" in result) {
        await Promise.all([
          queryClient.invalidateQueries({
            queryKey: adminSiteStatusQueryOptions().queryKey,
          }),
          queryClient.invalidateQueries({ queryKey: siteStatusQueryKey }),
        ]);
      }

      return result;
    },
    [queryClient],
  );

  return { canManage, canView, onSave, query };
};
