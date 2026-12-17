import { adminBreadcrumb } from "@/tanstack/admin/breadcrumb";
import { AdminRolesLayoutContent } from "@/tanstack/admin/roles/layout";
import { loadAdminRolesLayout } from "@/tanstack/admin/roles/route";
import { defineAdminRoute } from "@/tanstack/plugin-routes";

export const route = defineAdminRoute({
  load: ({ context }) => {
    loadAdminRolesLayout(context);
  },

  breadcrumb: adminBreadcrumb({ segments: ["core", "users", "roles"] }),
});

export default AdminRolesLayoutContent;
