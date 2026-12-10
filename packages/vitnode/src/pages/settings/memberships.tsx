import type { PluginRoutePageProps } from "@/routing";

import type { MembershipsRouteSearch } from "../../tanstack/settings-memberships/route";

import { defineAuthenticatedRoute } from "../../tanstack/plugin-routes";
import { MembershipsPanelContent } from "../../tanstack/settings-memberships/panel";
import { loadMembershipsRoute } from "../../tanstack/settings-memberships/route";

interface MembershipsData {
  userId: number;
}

const MembershipsPage = ({
  loaderData,
  search,
}: PluginRoutePageProps<MembershipsData, MembershipsRouteSearch>) => (
  <MembershipsPanelContent search={search} userId={loaderData.userId} />
);

export const route = defineAuthenticatedRoute<
  MembershipsData,
  MembershipsRouteSearch
>({
  load: async ({ context }) => {
    const userId = context.auth.user.id;
    await loadMembershipsRoute({ queryClient: context.queryClient, userId });

    return { userId };
  },
  head: ({ t }) => ({
    robots: "noindex, nofollow",
    title: `${t("core.auth.settings.nav.memberships")} - ${t("core.auth.settings.title")}`,
  }),
});

export default MembershipsPage;
