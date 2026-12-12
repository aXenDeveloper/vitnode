import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";

import { useAdminStaffPermission } from "@/components/staff-permission/provider";
import { PageTitle } from "@/components/ui/page-title";
import {
  adminSpamQueryOptions,
  adminSpamQueryRoot,
  saveAdminSpamSettings,
} from "@/views/admin/views/core/moderation/spam/spam-api";
import { SpamContent } from "@/views/admin/views/core/moderation/spam/spam-content";
import { isAdminMutationError } from "@/views/admin/views/core/shared/admin-mutation";
import { ADMIN_SPAM_PERMISSIONS } from "@/views/admin/views/core/shared/admin-permissions";

import type { AdminSpamRouteData } from "./route";

import { RouteMessages } from "../../i18n/route-messages";
import { useAdminIdentity } from "../identity";
import { ADMIN_SPAM_NAMESPACES } from "./route";

const SpamScreen = ({ description, title }: AdminSpamRouteData) => {
  const adminUserId = useAdminIdentity();
  const queryClient = useQueryClient();
  const { data } = useSuspenseQuery(adminSpamQueryOptions(adminUserId));
  const canManage = useAdminStaffPermission(ADMIN_SPAM_PERMISSIONS.manage);

  return (
    <div className="flex flex-col gap-6 p-6">
      <PageTitle desc={description} h1={title} />
      <SpamContent
        canManage={canManage}
        onSave={async values => {
          const result = await saveAdminSpamSettings(values);
          if (!isAdminMutationError(result)) {
            await queryClient.invalidateQueries({
              queryKey: adminSpamQueryRoot(adminUserId),
            });
          }

          return result;
        }}
        status={data}
      />
    </div>
  );
};

export const AdminSpamRouteContent = (props: AdminSpamRouteData) => (
  <RouteMessages namespaces={ADMIN_SPAM_NAMESPACES}>
    <SpamScreen {...props} />
  </RouteMessages>
);
