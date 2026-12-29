import type { PermissionStaffType } from "@vitnode/api/lib/permission-staff";

import type { PluginRoutePageProps } from "@/routing";
import type { AdminStaffLogsRouteData } from "@/tanstack/admin/staff/logs-route";
import type { ActivityRouteSearch } from "@/views/activity-logs/activity-search";

import { AdminStaffLogsBreadcrumbContent } from "@/tanstack/admin/staff/breadcrumbs";
import { loadAdminStaffLogsRoute } from "@/tanstack/admin/staff/logs-route";
import { AdminStaffLogsRouteContent } from "@/tanstack/admin/staff/logs-screen";
import {
  defineAdminRoute,
  routeBreadcrumbGroup,
} from "@/tanstack/plugin-routes";

export const StaffLogsPage = ({
  loaderData,
  navigate,
  search,
}: PluginRoutePageProps<AdminStaffLogsRouteData, ActivityRouteSearch>) => (
  <AdminStaffLogsRouteContent
    {...loaderData}
    navigate={navigate}
    search={search}
  />
);

export const staffLogsRoute = (type: PermissionStaffType) =>
  defineAdminRoute<AdminStaffLogsRouteData, ActivityRouteSearch>({
    load: async ({ context, search, t }) =>
      await loadAdminStaffLogsRoute({ ...context, search, t, type }),
    head: ({ loaderData }) => ({ ...loaderData }),

    breadcrumb: routeBreadcrumbGroup(function StaffLogsBreadcrumb() {
      return <AdminStaffLogsBreadcrumbContent type={type} />;
    }),
  });
