import type { PluginRoutePageProps } from "@/routing";

import { autoTranslateSettingsQueryOptions } from "@/tanstack/auto-translate/query";
import { defineAuthenticatedRoute } from "@/tanstack/plugin-routes";
import { userProfileQuery } from "@/tanstack/profile/query";
import { OverviewSettings } from "@/tanstack/settings/overview";
import { personalInfoPolicyQuery } from "@/tanstack/settings/personal-policy";
import { myProfileFieldsQueryOptions } from "@/views/profile-fields/profile-fields-query";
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
      context.queryClient.query(
        myProfileFieldsQueryOptions(context.auth.user.id),
      ),
      // The avatar action is optional, but reserve its place at first paint.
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
