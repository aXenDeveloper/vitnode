import type { PluginRoutePageProps } from "@/routing";
import type { AdminContentTrashRouteData } from "@/tanstack/admin/content-trash/route";
import type { AdminContentTrashRouteSearch } from "@/tanstack/admin/content-trash/route-search";

import { adminBreadcrumb } from "@/tanstack/admin/breadcrumb";
import { loadAdminContentTrashRoute } from "@/tanstack/admin/content-trash/route";
import { adminContentTrashRouteParams } from "@/tanstack/admin/content-trash/route-search";
import { AdminContentTrashRouteContent } from "@/tanstack/admin/content-trash/screen";
import { defineAdminRoute } from "@/tanstack/plugin-routes";

const AdminContentTrashPage = ({
  loaderData,
  navigate,
  search,
}: PluginRoutePageProps<
  AdminContentTrashRouteData,
  AdminContentTrashRouteSearch
>) => (
  <AdminContentTrashRouteContent
    {...loaderData}
    navigate={navigate}
    search={search}
  />
);

export const route = defineAdminRoute<
  AdminContentTrashRouteData,
  AdminContentTrashRouteSearch
>({
  // `head` after `load`, always.
  load: async ({ context, search, t }) =>
    await loadAdminContentTrashRoute({
      ...context,
      params: adminContentTrashRouteParams(search),
      t,
    }),
  head: ({ loaderData }) => ({ ...loaderData }),

  breadcrumb: adminBreadcrumb({
    segments: ["core", "content", "recycle-bin"],
  }),
});

export default AdminContentTrashPage;
