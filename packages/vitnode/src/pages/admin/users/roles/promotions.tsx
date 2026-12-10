import type { PluginRoutePageProps } from "@/routing";
import type { AdminRolePromotionsRouteData } from "@/tanstack/admin/roles/promotions-route";

import { loadAdminRolePromotionsRoute } from "@/tanstack/admin/roles/promotions-route";
import { AdminRolePromotionsRouteContent } from "@/tanstack/admin/roles/promotions-screen";
import { defineAdminRoute } from "@/tanstack/plugin-routes";

const AdminRolePromotionsPage = ({
  loaderData,
}: PluginRoutePageProps<AdminRolePromotionsRouteData>) => (
  <AdminRolePromotionsRouteContent {...loaderData} />
);

export const route = defineAdminRoute<AdminRolePromotionsRouteData>({
  load: async ({ context }) => await loadAdminRolePromotionsRoute(context),
});

export default AdminRolePromotionsPage;
