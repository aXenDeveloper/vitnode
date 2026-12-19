import type { PluginRoutePageProps } from "@/routing";

import type { ModcpAnnouncementsRouteSearch } from "../../tanstack/moderation/announcements-route";
import type { ModcpRouteData } from "../../tanstack/moderation/route";

import { loadModcpAnnouncementsRoute } from "../../tanstack/moderation/announcements-route";
import { ModcpAnnouncementsRouteContent } from "../../tanstack/moderation/announcements-screen";
import { ModcpAnnouncementsBreadcrumb } from "../../tanstack/moderation/breadcrumb";
import { defineAuthenticatedRoute } from "../../tanstack/plugin-routes";

const ModcpAnnouncementsPage = ({
  loaderData,
  navigate,
  search,
}: PluginRoutePageProps<ModcpRouteData, ModcpAnnouncementsRouteSearch>) => (
  <ModcpAnnouncementsRouteContent
    {...loaderData}
    navigate={navigate}
    search={search}
  />
);

export const route = defineAuthenticatedRoute<
  ModcpRouteData,
  ModcpAnnouncementsRouteSearch
>({
  load: async ({ context, search, t }) =>
    await loadModcpAnnouncementsRoute({ ...context, search, t }),
  head: ({ loaderData }) => ({ robots: "noindex, nofollow", ...loaderData }),

  breadcrumb: ModcpAnnouncementsBreadcrumb,
});

export default ModcpAnnouncementsPage;
