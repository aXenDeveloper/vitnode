import type { PluginRoutePageProps } from "@/routing";

import type { ModcpRouteData } from "../../tanstack/moderation/route";
import type { ContentTrashRouteSearch } from "../../tanstack/moderation/trash-route-search";

import { ModcpTrashBreadcrumb } from "../../tanstack/moderation/breadcrumb";
import { loadModcpTrashRoute } from "../../tanstack/moderation/trash-route";
import { ModcpTrashRouteContent } from "../../tanstack/moderation/trash-screen";
import { defineAuthenticatedRoute } from "../../tanstack/plugin-routes";

const ModcpTrashPage = ({
  loaderData,
  navigate,
  search,
}: PluginRoutePageProps<ModcpRouteData, ContentTrashRouteSearch>) => (
  <ModcpTrashRouteContent {...loaderData} navigate={navigate} search={search} />
);

export const route = defineAuthenticatedRoute<
  ModcpRouteData,
  ContentTrashRouteSearch
>({
  load: async ({ context, search, t }) =>
    await loadModcpTrashRoute({ ...context, search, t }),
  head: ({ loaderData }) => ({ robots: "noindex, nofollow", ...loaderData }),

  breadcrumb: ModcpTrashBreadcrumb,
});

export default ModcpTrashPage;
