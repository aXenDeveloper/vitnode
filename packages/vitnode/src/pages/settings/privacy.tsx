import type { PluginRoutePageProps } from "@/routing";

import { pluginSlots, warmPluginSlots } from "@/components/plugin-slot";
import { defineAuthenticatedRoute } from "@/tanstack/plugin-routes";
import { personalInfoPolicyQuery } from "@/tanstack/settings/personal-policy";
import { PrivacyPanelContent } from "@/tanstack/settings/privacy-panel";
import { memberFollowSettingsQueryOptions } from "@/views/auth/settings/privacy/follow-privacy-settings";
import { accountDeletionQueryOptions } from "@/views/auth/settings/privacy/privacy-query";
import { userBlocksListQueryOptions } from "@/views/blocks/blocks-query";

interface PrivacyData {
  userId: number;
  userName: string;
}

const PrivacyPage = ({ loaderData }: PluginRoutePageProps<PrivacyData>) => (
  <PrivacyPanelContent
    userId={loaderData.userId}
    userName={loaderData.userName}
  />
);

export const route = defineAuthenticatedRoute<PrivacyData>({
  load: async ({ context }) => {
    const { id: userId, name: userName } = context.auth.user;

    await Promise.all([
      context.queryClient.query({
        ...accountDeletionQueryOptions({ userId }),
        staleTime: "static",
      }),
      context.queryClient.query(personalInfoPolicyQuery()),
      // Loaded here, these sections don't resize above the ones under them.
      // Optional: each section shows its own error and a retry.
      context.queryClient
        .query({
          ...memberFollowSettingsQueryOptions(userId),
          staleTime: "static",
        })
        .catch(() => undefined),
      context.queryClient
        .infiniteQuery({
          ...userBlocksListQueryOptions({ viewerId: userId }),
          staleTime: "static",
        })
        .catch(() => undefined),
      warmPluginSlots({
        definitions: pluginSlots(plugin => plugin.settings?.privacy).map(
          ({ definition }) => definition,
        ),
        locale: context.locale,
        queryClient: context.queryClient,
      }),
    ]);

    return { userId, userName };
  },
  head: ({ t }) => ({
    title: `${t("core.auth.settings.nav.privacy")} - ${t("core.auth.settings.title")}`,
  }),
});

export default PrivacyPage;
