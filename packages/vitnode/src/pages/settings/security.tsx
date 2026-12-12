import type { PluginRoutePageProps } from "@/routing";

import {
  loadMiddlewareConfig,
  MiddlewareConfigUnknownError,
} from "@/tanstack/auth/middleware-config";
import { PasskeysPanelContent } from "@/tanstack/passkeys/panel";
import { defineAuthenticatedRoute } from "@/tanstack/plugin-routes";
import { TwoFactorPanelContent } from "@/tanstack/settings/two-factor-panel";
import { passkeysQueryOptions } from "@/views/auth/settings/passkeys/passkeys-query";
import { SecuritySettings } from "@/views/auth/settings/security/security";
import { twoFactorQueryOptions } from "@/views/auth/settings/two-factor/two-factor-query";

interface SecurityData {
  passkeys: boolean;
  userId: number;
}

const SecurityPage = ({ loaderData }: PluginRoutePageProps<SecurityData>) => (
  <SecuritySettings>
    <TwoFactorPanelContent userId={loaderData.userId} />
    {loaderData.passkeys ? (
      <PasskeysPanelContent userId={loaderData.userId} />
    ) : null}
  </SecuritySettings>
);

export const route = defineAuthenticatedRoute<SecurityData>({
  load: async ({ context }) => {
    const config = await loadMiddlewareConfig(context.queryClient);

    if (!config.isKnown) throw new MiddlewareConfigUnknownError();

    const userId = context.auth.user.id;

    await Promise.all([
      context.queryClient.query({
        ...twoFactorQueryOptions({ userId }),
        staleTime: "static",
      }),
      config.passkeys
        ? context.queryClient.query({
            ...passkeysQueryOptions({ userId }),
            staleTime: "static",
          })
        : null,
    ]);

    return { passkeys: config.passkeys, userId };
  },
  head: ({ t }) => ({
    title: `${t("core.auth.settings.nav.security")} - ${t("core.auth.settings.title")}`,
  }),
});

export default SecurityPage;
