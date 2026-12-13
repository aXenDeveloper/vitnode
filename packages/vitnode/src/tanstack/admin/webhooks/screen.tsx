import { useSuspenseQuery } from "@tanstack/react-query";
import React from "react";

import {
  AdminStaffPermissionGate,
  useAdminStaffPermission,
} from "@/components/staff-permission/provider";
import { PageTitle } from "@/components/ui/page-title";
import { ADMIN_WEBHOOK_PERMISSIONS } from "@/views/admin/views/core/shared/admin-permissions";
import { webhookPluginNamespaces } from "@/views/admin/views/core/webhooks/webhook-labels";
import {
  CreateWebhookButton,
  WebhooksContent,
} from "@/views/admin/views/core/webhooks/webhooks-content";
import {
  adminWebhookEventsQueryOptions,
  adminWebhooksQueryOptions,
} from "@/views/admin/views/core/webhooks/webhooks-query";

import type { AdminWebhooksRouteData } from "./route";

import { RouteMessages } from "../../i18n/route-messages";
import { useAdminIdentity } from "../identity";
import { useAdminWebhookMutations } from "./query";
import { ADMIN_WEBHOOKS_NAMESPACES } from "./route";

const WebhooksScreen = ({ description, title }: AdminWebhooksRouteData) => {
  const adminUserId = useAdminIdentity();
  const { data } = useSuspenseQuery(adminWebhooksQueryOptions(adminUserId));
  const { onDelete, onSave } = useAdminWebhookMutations();
  const canManage = useAdminStaffPermission(ADMIN_WEBHOOK_PERMISSIONS.manage);
  const [createOpen, setCreateOpen] = React.useState(false);

  return (
    <div className="flex flex-col gap-4 p-6">
      <PageTitle desc={description} h1={title}>
        <AdminStaffPermissionGate {...ADMIN_WEBHOOK_PERMISSIONS.manage}>
          <CreateWebhookButton
            count={data.length}
            onCreate={() => {
              setCreateOpen(true);
            }}
          />
        </AdminStaffPermissionGate>
      </PageTitle>

      <WebhooksContent
        canManage={canManage}
        createOpen={createOpen}
        onCreateOpenChange={setCreateOpen}
        onDelete={onDelete}
        onSave={onSave}
        webhooks={data}
      />
    </div>
  );
};

/** AdminCP -> System -> Webhooks. */
export const AdminWebhooksRouteContent = (props: AdminWebhooksRouteData) => {
  const { data: groups } = useSuspenseQuery(
    adminWebhookEventsQueryOptions(useAdminIdentity()),
  );

  return (
    <RouteMessages
      namespaces={[
        ...ADMIN_WEBHOOKS_NAMESPACES,
        ...webhookPluginNamespaces(groups),
      ]}
    >
      <WebhooksScreen {...props} />
    </RouteMessages>
  );
};
