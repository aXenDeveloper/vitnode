import { CSPProvider } from "@base-ui/react/csp-provider";
import { useRouter } from "@tanstack/react-router";

import type { VitNodeProvidersConfig } from "@/views/layouts/providers";

import { PhosphorIconCollectorContext } from "@/components/ui/icon-registry";
import { UserPreviewProvider } from "@/components/user-preview-provider";
import { VitNodeProviders } from "@/views/layouts/providers";
import { VitNodeWebSocketProvider } from "@/ws/provider";

import { IdentityConfirmationHost } from "../auth/identity-confirmation-host";
import { RememberUrlLocale } from "../i18n/remember-url-locale";
import { RouteMessages } from "../i18n/route-messages";
import { phosphorIconCollectorOf } from "../icons/ssr";
import { NavigationProgress } from "../pending/navigation-progress";
import { RealtimeListeners } from "../realtime/realtime-listeners";
import { useSiteLogoComponent, useSiteSettings } from "../site-settings/hooks";
import { PageTransitions } from "../view-transitions/page-transitions";
import { EditorProfileHost } from "./editor-profile-host";

/**
 * Everything VitNode's UI needs above the app: `core.global` messages, theme,
 * toaster, tooltips, languages, editor config and logo from `config`, the
 * WebSocket connection with its realtime listeners, the top navigation
 * progress bar, page transitions, the "Confirm it's you" dialog for sensitive
 * requests, the shared user preview card, and SSR icon collection. Render it
 * once in the root route's component, around the `<Outlet />`. A header logo
 * published in AdminCP → System → General replaces `config.logo` once the root
 * loader has read the settings (`loadSiteSettings`).
 */
export const VitNodeRootProviders = ({
  children,
  config,
  toaster,
}: {
  children: React.ReactNode;
  config: VitNodeProvidersConfig;
  toaster?: React.ComponentProps<typeof VitNodeProviders>["toaster"];
}) => {
  const router = useRouter();
  const logo = useSiteLogoComponent(config.logo);
  const packs = useSiteSettings()?.emojiPacks;
  const editor = packs ? { ...config.editor, emojis: packs } : config.editor;

  return (
    <PhosphorIconCollectorContext.Provider
      value={phosphorIconCollectorOf(router)}
    >
      <CSPProvider nonce={router.options.ssr?.nonce}>
        <RouteMessages>
          <VitNodeProviders
            config={{ ...config, editor, logo }}
            toaster={toaster}
          >
            <VitNodeWebSocketProvider>
              <RealtimeListeners />
              <RememberUrlLocale />
              <NavigationProgress />
              <PageTransitions />
              <IdentityConfirmationHost />
              <EditorProfileHost>
                <UserPreviewProvider>{children}</UserPreviewProvider>
              </EditorProfileHost>
            </VitNodeWebSocketProvider>
          </VitNodeProviders>
        </RouteMessages>
      </CSPProvider>
    </PhosphorIconCollectorContext.Provider>
  );
};
