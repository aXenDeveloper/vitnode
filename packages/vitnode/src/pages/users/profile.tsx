import type { PluginRoutePageProps } from "@/routing";
import type {
  ProfileRouteData,
  ProfileRouteSearch,
} from "@/tanstack/profile/route";

import { ErrorActions } from "@/tanstack/layout/error-actions";
import { defineRoute } from "@/tanstack/plugin-routes";
import { ProfileNotFound } from "@/tanstack/profile/not-found";
import { loadProfileRoute } from "@/tanstack/profile/route";
import { ProfileRouteContent } from "@/tanstack/profile/screen";

const ProfilePage = ({
  loaderData,
  navigate,
  search,
}: PluginRoutePageProps<ProfileRouteData, ProfileRouteSearch>) => (
  <ProfileRouteContent
    nameCode={loaderData.nameCode}
    onTabChange={tab => {
      void navigate({
        resetScroll: false,
        search: tab === "timeline" ? {} : { tab },
      });
    }}
    onViewChange={view => {
      void navigate({
        resetScroll: false,
        search:
          view === "all" ? { view } : search.tab ? { tab: search.tab } : {},
      });
    }}
    tab={search.tab}
    view={search.view}
  />
);

export const route = defineRoute<ProfileRouteData, ProfileRouteSearch>({
  // `head` after `load`, always.
  load: async ({ context, params, t }) =>
    await loadProfileRoute({ ...context, nameCode: params.nameCode, t }),
  head: ({ loaderData }) => ({ robots: "index, follow", ...loaderData }),

  notFound: function ProfileRouteNotFound() {
    return <ProfileNotFound actions={<ErrorActions />} />;
  },
});

export default ProfilePage;
