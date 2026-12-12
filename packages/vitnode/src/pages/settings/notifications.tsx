import type { PluginRoutePageProps } from "@/routing";

import { NotificationSettingsPanel } from "@/tanstack/notifications/settings-screen";
import { defineAuthenticatedRoute } from "@/tanstack/plugin-routes";
import { notificationPreferencesQueryOptions } from "@/views/notifications/notifications-query";
import { pushSubscriptionsQueryOptions } from "@/views/notifications/push-query";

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

    const preferences = await context.queryClient.query({
      ...notificationPreferencesQueryOptions({ userId }),
      staleTime: "static",
    });
    // The push card lists the member's browsers; a failed read shows its own error.
    if (preferences.push.enabled) {
      await context.queryClient
        .query({
          ...pushSubscriptionsQueryOptions({ userId }),
          staleTime: "static",
        })
        .catch(() => undefined);
    }

    return { userId };
  },
  head: ({ t }) => ({
    title: `${t("core.auth.settings.nav.notifications")} - ${t("core.auth.settings.title")}`,
  }),
});

export default NotificationSettingsPage;
