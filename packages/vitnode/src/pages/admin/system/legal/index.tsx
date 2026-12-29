import type { PluginRoutePageProps } from "@/routing";
import type { AdminLegalVersionsSearch } from "@/tanstack/admin/legal/route-search";

import { loadAdminLegalTab } from "@/tanstack/admin/legal/route";
import { AdminLegalDocumentRouteContent } from "@/tanstack/admin/legal/screen";
import { defineAdminRoute } from "@/tanstack/plugin-routes";

const AdminLegalTermsPage = ({
  navigate,
  search,
}: PluginRoutePageProps<undefined, AdminLegalVersionsSearch>) => (
  <AdminLegalDocumentRouteContent
    kind="terms"
    navigate={navigate}
    search={search}
  />
);

export const route = defineAdminRoute({
  load: async ({ context }) => await loadAdminLegalTab(context),
});

export default AdminLegalTermsPage;
