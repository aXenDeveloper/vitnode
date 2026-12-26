import { notFound } from "@tanstack/react-router";

import type { PluginRoutePageProps } from "@/routing";
import type { SsoSettingsSearch } from "@/tanstack/sso-connections/route-search";

import {
  loadMiddlewareConfig,
  MiddlewareConfigUnknownError,
} from "@/tanstack/auth/middleware-config";
import { integrationQueryOptions } from "@/tanstack/integrations/query";
import { defineAuthenticatedRoute } from "@/tanstack/plugin-routes";
import { SsoConnectionsPanelContent } from "@/tanstack/sso-connections/panel";
import { ssoConnectionsQueryOptions } from "@/views/auth/settings/sso/sso-connections-query";

interface SsoData {
  integrations: boolean;
  nameCode: string;
  sso: boolean;
  userId: number;
}

const SsoPage = ({
  loaderData,
  navigate,
  search,
}: PluginRoutePageProps<SsoData, SsoSettingsSearch>) => (
  <SsoConnectionsPanelContent
    integrations={loaderData.integrations}
    sso={loaderData.sso}
    nameCode={loaderData.nameCode}
    navigate={navigate}
    search={search}
    userId={loaderData.userId}
  />
);

export const route = defineAuthenticatedRoute<SsoData, SsoSettingsSearch>({
  load: async ({ context }) => {
    const config = await loadMiddlewareConfig(context.queryClient);

    if (!config.isKnown) throw new MiddlewareConfigUnknownError();

    const integrations = config.integrations ?? false;
    const sso = config.sso.length > 0;

    // oxlint-disable-next-line typescript/only-throw-error
    if (!sso && !integrations) throw notFound();

    const { id: userId, nameCode } = context.auth.user;

    await Promise.all([
      sso &&
        context.queryClient.query({
          ...ssoConnectionsQueryOptions({ userId }),
          staleTime: "static",
        }),
      // Warmed so the buttons don't move the rows. The page works without it.
      integrations &&
        context.queryClient
          .query({ ...integrationQueryOptions(userId), staleTime: "static" })
          .catch(() => undefined),
    ]);

    return { integrations, nameCode, sso, userId };
  },
  head: ({ t }) => ({
    title: `${t("core.auth.settings.nav.sso")} - ${t("core.auth.settings.title")}`,
  }),
});

export default SsoPage;
