import type { PluginRoutePageProps } from "@/routing";
import type { AdminTagsRouteData } from "@/tanstack/admin/tags/route";
import type { TagsRouteSearch } from "@/tanstack/admin/tags/route-search";

import { adminBreadcrumb } from "@/tanstack/admin/breadcrumb";
import { loadAdminTagsRoute } from "@/tanstack/admin/tags/route";
import { AdminTagsRouteContent } from "@/tanstack/admin/tags/screen";
import { defineAdminRoute } from "@/tanstack/plugin-routes";

const AdminTagsPage = ({
  loaderData,
  navigate,
  search,
}: PluginRoutePageProps<AdminTagsRouteData, TagsRouteSearch>) => (
  <AdminTagsRouteContent {...loaderData} navigate={navigate} search={search} />
);

export const route = defineAdminRoute<AdminTagsRouteData, TagsRouteSearch>({
  load: async ({ context, search, t }) =>
    await loadAdminTagsRoute({ ...context, search, t }),
  head: ({ loaderData }) => ({ ...loaderData }),

  breadcrumb: adminBreadcrumb({ segments: ["core", "content", "tags"] }),
});

export default AdminTagsPage;
