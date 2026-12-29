import type React from "react";

import { useQuery } from "@tanstack/react-query";

import { useSessionQuery } from "../auth/session-query";
import { RouteMessages } from "../i18n/route-messages";
import { providerNameOf } from "./contract";
import { UpdatePermissionsButton } from "./permissions-button";
import { integrationQueryOptions } from "./query";

/**
 * Optional feature gate. Until the member grants access, it shows one button that
 * updates all their permissions at the provider. Verify permission again on the server
 * when using the integration.
 */
export const IntegrationPermission = ({
  children,
  fallback = null,
  pending = null,
  permission,
  plugin,
  provider,
}: {
  children: React.ReactNode;
  fallback?: React.ReactNode;
  pending?: React.ReactNode;
  permission: string;
  plugin: string;
  provider: string;
}) => {
  const session = useSessionQuery();
  const userId = session.data?.user?.id;
  const query = useQuery({
    ...integrationQueryOptions(userId ?? 0),
    enabled: userId !== undefined,
  });
  if (session.isPending || (userId !== undefined && query.isPending))
    return <>{pending}</>;
  if (userId === undefined || query.isError) return <>{fallback}</>;
  const item = query.data?.items.find(
    entry =>
      entry.plugin === plugin &&
      entry.provider === provider &&
      entry.permission === permission,
  );
  if (!item?.configured) return <>{fallback}</>;
  if (item.active) return <>{children}</>;

  return (
    <RouteMessages
      namespaces={["core.auth.settings.integrations", "core.global"]}
    >
      <UpdatePermissionsButton
        providerId={provider}
        providerName={providerNameOf(provider)}
      />
    </RouteMessages>
  );
};
