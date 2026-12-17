import type { PluginRoutePageProps } from "@/routing";

import { NotificationSettingsPanel } from "@/tanstack/notifications/settings-screen";
import { defineAuthenticatedRoute } from "@/tanstack/plugin-routes";
import {
  followPreferencesQueryOptions,
  notificationPreferencesQueryOptions,
} from "@/views/notifications/notifications-query";
import { pushSubscriptionsQueryOptions } from "@/views/notifications/push-query";
import { ownMemberFollowsQueryOptions } from "@/views/notifications/settings/member-follows-query";

interface NotificationSettingsData {
  userId: number;
}

const NotificationSettingsPage = ({
  loaderData,
}: PluginRoutePageProps<NotificationSettingsData>) => (
  <NotificationSettingsPanel userId={loaderData.userId} />
);

export const route = defineAuthenticatedRoute<NotificationSettingsData>({
  load: async ({ context }) => {
    const userId = context.auth.user.id;

    await Promise.all([
      context.queryClient
        .query({
          ...notificationPreferencesQueryOptions({ userId }),
          staleTime: "static",
        })
        .then(async ({ push }) => {
          if (!push.enabled) return;
          // The push rows list the member's browsers; a failed read shows
          // its own error.
          await context.queryClient
            .query({
              ...pushSubscriptionsQueryOptions({ userId }),
              staleTime: "static",
            })
            .catch(() => undefined);
        }),
      // Loaded here, the follow sections don't resize above the list under
      // them. Optional: each section shows its own error and a retry.
      context.queryClient
        .query({
          ...followPreferencesQueryOptions({ userId }),
          staleTime: "static",
        })
        .catch(() => undefined),
      context.queryClient
        .query({
          ...ownMemberFollowsQueryOptions({ userId }),
          staleTime: "static",
        })
        .catch(() => undefined),
    ]);

    return { userId };
  },
  head: ({ t }) => ({
    title: `${t("core.auth.settings.nav.notifications")} - ${t("core.auth.settings.title")}`,
  }),
});

export default NotificationSettingsPage;
