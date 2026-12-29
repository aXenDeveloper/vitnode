import type { PluginRoutePageProps } from "@/routing";

import type { ModcpAnnouncementEditorRouteData } from "../../tanstack/moderation/announcements-route";

import { loadModcpAnnouncementEditorRoute } from "../../tanstack/moderation/announcements-route";
import { ModcpAnnouncementEditorRouteContent } from "../../tanstack/moderation/announcements-screen";
import { ModcpAnnouncementEditorBreadcrumb } from "../../tanstack/moderation/breadcrumb";
import { defineAuthenticatedRoute } from "../../tanstack/plugin-routes";

const ModcpAnnouncementNewPage = ({
  loaderData,
}: PluginRoutePageProps<ModcpAnnouncementEditorRouteData>) => (
  <ModcpAnnouncementEditorRouteContent {...loaderData} />
);

export const route = defineAuthenticatedRoute<ModcpAnnouncementEditorRouteData>(
  {
    load: async ({ context, t }) =>
      await loadModcpAnnouncementEditorRoute({ ...context, id: null, t }),
    head: ({ loaderData }) => ({ robots: "noindex, nofollow", ...loaderData }),

    breadcrumb: ModcpAnnouncementEditorBreadcrumb,
  },
);

export default ModcpAnnouncementNewPage;
