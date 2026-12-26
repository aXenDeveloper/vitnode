import { StorefrontIcon } from "@phosphor-icons/react/ssr";
import { buildPlugin, defineNavItem } from "@vitnode/core/lib/plugin";

import messages from "./locales";
import { manifest } from "./manifest.gen";
import { routes } from "./routes";

/**
 * Add the directory, seller dashboard, buyer disputes and staff tools.
 * Register alongside marketplaceApiPlugin() in the API host.
 */
export const marketplacePlugin = () =>
  buildPlugin({
    manifest,
    localeFiles: {
      en: "@vitnode/marketplace/locales/en.json",
      pl: "@vitnode/marketplace/locales/pl.json",
    },
    messages,
    routes,
    navigation: {
      items: [
        defineNavItem({
          description: "@vitnode/marketplace.nav.desc",
          href: "/marketplace",
          icon: StorefrontIcon,
          id: "marketplace",
          title: "@vitnode/marketplace.nav.title",
        }),
      ],
    },
  });
