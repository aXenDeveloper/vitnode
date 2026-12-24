import type { PermissionStaffType } from "@vitnode/api/lib/permission-staff";

import type { PluginRoutePageProps } from "@/routing";
import type { AdminStaffRouteData } from "@/tanstack/admin/staff/route";
import type { StaffRouteSearch } from "@/tanstack/admin/staff/route-search";

import { AdminStaffBreadcrumbContent } from "@/tanstack/admin/staff/breadcrumbs";
import { loadAdminStaffRoute } from "@/tanstack/admin/staff/route";
import { staffRouteParams } from "@/tanstack/admin/staff/route-search";
import { AdminStaffRouteContent } from "@/tanstack/admin/staff/screen";
import {
  defineAdminRoute,
  routeBreadcrumbGroup,
} from "@/tanstack/plugin-routes";

export const StaffListPage = ({
  loaderData,
  navigate,
  search,
}: PluginRoutePageProps<AdminStaffRouteData, StaffRouteSearch>) => (
  <AdminStaffRouteContent {...loaderData} navigate={navigate} search={search} />
);

export const staffListRoute = (type: PermissionStaffType) =>
  defineAdminRoute<AdminStaffRouteData, StaffRouteSearch>({
    load: async ({ context, search, t }) =>
      await loadAdminStaffRoute({
        ...context,
        params: staffRouteParams(search),
        t,
        type,
      }),
    head: ({ loaderData }) => ({ ...loaderData }),

    breadcrumb: routeBreadcrumbGroup(function StaffListBreadcrumb() {
      return <AdminStaffBreadcrumbContent type={type} />;
    }),
  });
