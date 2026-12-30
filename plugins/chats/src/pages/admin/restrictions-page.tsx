import type { PluginRoutePageProps } from "@vitnode/core/routing";

import {
  adminBreadcrumb,
  requireAdminPermission,
} from "@vitnode/core/tanstack/admin";
import { defineAdminRoute } from "@vitnode/core/tanstack/plugin-routes";

import type { RestrictionsSearch } from "@/admin/restrictions-search";

import { restrictionsQueryOptions } from "@/admin/admin-api";
import { RestrictionsScreen } from "@/admin/restrictions-screen";
import { restrictionsParams } from "@/admin/restrictions-search";
import { staffPermissions } from "@/staff-permissions";

export const route = defineAdminRoute<undefined, RestrictionsSearch>({
  load: async ({ context, search }) => {
    requireAdminPermission(
      context.adminAccess,
      staffPermissions.admin.restrictions.canView,
    );
    await context.queryClient.query({
      ...restrictionsQueryOptions(restrictionsParams(search)),
      staleTime: "static",
    });

    return undefined;
  },
  head: ({ t }) => ({
    robots: "noindex, nofollow",
    title: t("@vitnode/chats.admin.restrictions.title"),
  }),
  breadcrumb: adminBreadcrumb({ segments: ["chats", "restrictions"] }),
});

const RestrictionsPage = ({
  navigate,
  search,
}: PluginRoutePageProps<undefined, RestrictionsSearch>) => (
  <RestrictionsScreen navigate={navigate} search={search} />
);

export default RestrictionsPage;
