import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";

import { useAdminStaffPermission } from "@/components/staff-permission/provider";
import { PageTitle } from "@/components/ui/page-title";
import { isAdminMutationError } from "@/views/admin/views/core/shared/admin-mutation";
import { ADMIN_WEBHOOK_PERMISSIONS } from "@/views/admin/views/core/shared/admin-permissions";
import { WebhookDetailContent } from "@/views/admin/views/core/webhooks/webhook-detail-content";
import {
  webhookHost,
  webhookPluginNamespaces,
} from "@/views/admin/views/core/webhooks/webhook-labels";
import { deleteAdminWebhook } from "@/views/admin/views/core/webhooks/webhooks-mutations";
import {
  adminWebhookEventsQueryOptions,
  adminWebhookQueryOptions,
  adminWebhooksQueryOptions,
} from "@/views/admin/views/core/webhooks/webhooks-query";

import type { AdminWebhookRouteData } from "./detail-route";

import { RouteMessages } from "../../i18n/route-messages";
import { useAdminIdentity } from "../identity";
import { useAdminWebhookMutations } from "./query";
import { ADMIN_WEBHOOKS_NAMESPACES } from "./route";

const WebhookScreen = ({ id }: AdminWebhookRouteData) => {
  const adminUserId = useAdminIdentity();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { data: webhook } = useSuspenseQuery(
    adminWebhookQueryOptions(adminUserId, id),
  );
  const { data: groups } = useSuspenseQuery(
    adminWebhookEventsQueryOptions(adminUserId),
  );
  const { onSave, refresh } = useAdminWebhookMutations();
  const canManage = useAdminStaffPermission(ADMIN_WEBHOOK_PERMISSIONS.manage);

  return (
    <div className="flex flex-col gap-6 p-6">
      <PageTitle desc={webhookHost(webhook.url)} h1={webhook.name} />
      <WebhookDetailContent
        canManage={canManage}
        groups={groups}
        onChanged={refresh}
        onDelete={async webhookId => {
          const result = await deleteAdminWebhook(webhookId);
          if (isAdminMutationError(result)) return result;
          // Leave first: refetching this page's webhook now would answer 404.
          await navigate({ to: "/admin/core/system/webhooks" });
          await queryClient.invalidateQueries({
            queryKey: adminWebhooksQueryOptions(adminUserId).queryKey,
          });

          return result;
        }}
        onSave={onSave}
        webhook={webhook}
      />
    </div>
  );
};

/** AdminCP -> System -> Webhooks -> one endpoint. */
export const AdminWebhookRouteContent = (props: AdminWebhookRouteData) => {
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
      <WebhookScreen {...props} />
    </RouteMessages>
  );
};
