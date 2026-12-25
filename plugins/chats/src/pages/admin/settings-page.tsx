import {
  adminBreadcrumb,
  requireAdminPermission,
} from "@vitnode/core/tanstack/admin";
import { defineAdminRoute } from "@vitnode/core/tanstack/plugin-routes";

import { adminSettingsQueryOptions } from "@/admin/admin-api";
import { ChatsSettingsScreen } from "@/admin/settings-screen";
import { staffPermissions } from "@/staff-permissions";

export const route = defineAdminRoute({
  load: async ({ context }) => {
    requireAdminPermission(
      context.adminAccess,
      staffPermissions.admin.settings.canView,
    );
    await context.queryClient.query({
      ...adminSettingsQueryOptions(),
      staleTime: "static",
    });
  },
  head: ({ t }) => ({
    robots: "noindex, nofollow",
    title: t("@vitnode/chats.admin.settings.title"),
  }),
  breadcrumb: adminBreadcrumb({ pageCrumb: true, segments: ["chats"] }),
});

export default ChatsSettingsScreen;
