import { useQuery } from "@tanstack/react-query";

import { adminWebhookQueryOptions } from "@/views/admin/views/core/webhooks/webhooks-query";

import type { RouteBreadcrumbProps } from "../../breadcrumb/model";

import { RouteMessages } from "../../i18n/route-messages";
import { AdminBreadcrumb } from "../breadcrumb";
import { useAdminIdentity } from "../identity";
import { normalizeAdminWebhookId } from "./detail-route";
import { ADMIN_WEBHOOKS_NAMESPACES } from "./route";

export const AdminWebhookBreadcrumbContent = ({
  params,
}: Partial<Pick<RouteBreadcrumbProps, "params">>) => {
  const adminUserId = useAdminIdentity();
  const raw: unknown = params?.id;
  const id = normalizeAdminWebhookId(raw);
  const { data } = useQuery({
    ...adminWebhookQueryOptions(adminUserId, id ?? 0),
    enabled: id !== null,
  });

  return (
    <RouteMessages namespaces={ADMIN_WEBHOOKS_NAMESPACES}>
      <AdminBreadcrumb
        overrideLastLabel={data?.name}
        segments={[
          "core",
          "system",
          "webhooks",
          typeof raw === "string" ? raw : "",
        ]}
      />
    </RouteMessages>
  );
};
