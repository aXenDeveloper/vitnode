import { LifebuoyIcon } from "@phosphor-icons/react/ssr";
import { buildPlugin, defineNavItem } from "@vitnode/core/lib/plugin";

import messages from "./locales";
import { manifest } from "./manifest.gen";
import { routes } from "./routes";

/** Register the Support pages and an optional navigation item. */
export const supportPlugin = () =>
  buildPlugin({
    manifest,
    localeFiles: { en: "@vitnode/support/locales/en.json" },
    messages,
    routes,
    navigation: {
      items: [
        defineNavItem({
          id: "support",
          href: "/support",
          icon: LifebuoyIcon,
          title: "@vitnode/support.inbox.title",
          description: "@vitnode/support.inbox.desc",
        }),
      ],
    },
  });
