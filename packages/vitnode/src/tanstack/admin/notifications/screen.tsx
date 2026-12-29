import { useSuspenseQuery } from "@tanstack/react-query";
import { manifest } from "@vitnode/api/manifest";

import { PageTitle } from "@/components/ui/page-title";
import { NotificationsContent } from "@/views/admin/views/core/system/notifications/notifications-content";
import { notificationsOverviewQueryOptions } from "@/views/admin/views/core/system/notifications/notifications-query";
import { ResetMembersButton } from "@/views/admin/views/core/system/notifications/reset-members";
import { NotificationsSettingsSheet } from "@/views/admin/views/core/system/notifications/settings-sheet";

import type { AdminNotificationsRouteData } from "./route";

import { RouteMessages } from "../../i18n/route-messages";
import { useAdminPermission } from "../permissions";
import { useNotificationsAdminActions } from "./query";
import { ADMIN_NOTIFICATIONS_NAMESPACES, NOTIFICATIONS_MODULE } from "./route";

export const AdminNotificationsRouteContent = ({
  description,
  title,
}: AdminNotificationsRouteData) => {
  const { data } = useSuspenseQuery(notificationsOverviewQueryOptions());
  const actions = useNotificationsAdminActions();
  const canEdit = useAdminPermission({
    module: NOTIFICATIONS_MODULE,
    permission: "can_edit",
    plugin: manifest.id,
  });
  const canManage = useAdminPermission({
    module: NOTIFICATIONS_MODULE,
    permission: "can_manage",
    plugin: manifest.id,
  });

  return (
    <RouteMessages namespaces={ADMIN_NOTIFICATIONS_NAMESPACES}>
      <div className="flex flex-col gap-4 p-4 sm:p-6">
        <PageTitle className="mb-0" desc={description} h1={title}>
          {canManage ? (
            <>
              <ResetMembersButton
                count={data.counts.customizedMembers}
                onReset={actions.resetMemberPreferences}
              />
              <NotificationsSettingsSheet
                actions={actions}
                counts={data.counts}
                settings={data.settings}
                workers={data.workers}
              />
            </>
          ) : null}
        </PageTitle>

        <NotificationsContent
          actions={actions}
          data={data}
          permissions={{ canEdit }}
        />
      </div>
    </RouteMessages>
  );
};
