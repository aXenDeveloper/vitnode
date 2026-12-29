import { PauseIcon } from "@phosphor-icons/react/ssr";
import { useTranslations } from "use-intl";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

import type { NotificationsAdminActions } from "./notifications-mutations";
import type { AdminNotificationsOverview } from "./notifications-query";

import { NotificationsTypesSection } from "./types-content";

export interface NotificationsAdminPermissions {
  canEdit: boolean;
}

export const NotificationsContent = ({
  actions,
  data,
  permissions: { canEdit },
}: {
  actions: NotificationsAdminActions;
  data: AdminNotificationsOverview;
  permissions: NotificationsAdminPermissions;
}) => {
  const t = useTranslations("admin.system.notifications.paused");

  return (
    <div className="flex flex-col gap-4">
      {data.settings.paused ? (
        <Alert variant="warning">
          <PauseIcon aria-hidden weight="duotone" />
          <AlertTitle>{t("title")}</AlertTitle>
          <AlertDescription>{t("desc")}</AlertDescription>
        </Alert>
      ) : null}

      <NotificationsTypesSection
        actions={actions}
        canEdit={canEdit}
        types={data.types}
      />
    </div>
  );
};
