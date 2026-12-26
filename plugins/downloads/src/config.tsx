import { DownloadSimpleIcon } from "@phosphor-icons/react/ssr";
import { buildPlugin, defineNavItem } from "@vitnode/core/lib/plugin";

import messages from "./locales";
import { manifest } from "./manifest.gen";
import { routes } from "./routes";

/**
 * Add the catalog, member library and AdminCP resource manager.
 * Register alongside downloadsApiPlugin() in the API host.
 */
export const downloadsPlugin = () =>
  buildPlugin({
    manifest,
    localeFiles: {
      en: "@vitnode/downloads/locales/en.json",
      pl: "@vitnode/downloads/locales/pl.json",
    },
    messages,
    routes,
    navigation: {
      items: [
        defineNavItem({
          description: "@vitnode/downloads.nav.desc",
          href: "/downloads",
          icon: DownloadSimpleIcon,
          id: "downloads",
          title: "@vitnode/downloads.nav.title",
        }),
      ],
    },
  });
