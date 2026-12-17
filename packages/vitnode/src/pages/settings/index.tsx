import type { PluginRoutePageProps } from "@/routing";

import { autoTranslateSettingsQueryOptions } from "@/tanstack/auto-translate/query";
import { defineAuthenticatedRoute } from "@/tanstack/plugin-routes";
import { userProfileQuery } from "@/tanstack/profile/query";
import { OverviewSettings } from "@/tanstack/settings/overview";
import { personalInfoPolicyQuery } from "@/tanstack/settings/personal-policy";
import { userImagePolicyQueryOptions } from "@/views/profile/images/self-images-query";

interface OverviewData {
  nameCode: string;
}

const OverviewPage = ({ loaderData }: PluginRoutePageProps<OverviewData>) => (
  <OverviewSettings nameCode={loaderData.nameCode} />
);

export const route = defineAuthenticatedRoute<OverviewData>({
  load: async ({ context }) => {
    const { nameCode } = context.auth.user;

    await Promise.all([
      context.queryClient.query({
        ...userProfileQuery(nameCode),
        staleTime: "static",
      }),
      context.queryClient.query(personalInfoPolicyQuery()),
      // The "Edit avatar" button depends on it: loaded here, it is in the
      // first paint instead of pushing "Edit profile" aside. Optional: the
      // page still renders without it.
      context.queryClient
        .query(userImagePolicyQueryOptions())
        .catch(() => undefined),
      // Optional too: the Translation section would push AI points down.
      context.queryClient
        .query({
          ...autoTranslateSettingsQueryOptions(context.auth.user.id),
          staleTime: "static",
        })
        .catch(() => undefined),
    ]);

    return { nameCode };
  },
  head: ({ t }) => ({
    title: `${t("core.auth.settings.nav.overview")} - ${t("core.auth.settings.title")}`,
  }),
});

export default OverviewPage;
