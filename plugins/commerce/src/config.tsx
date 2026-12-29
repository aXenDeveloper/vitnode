import { StorefrontIcon } from "@phosphor-icons/react/ssr";
import { buildPlugin, defineNavItem } from "@vitnode/core/lib/plugin";

import messages from "./locales";
import { manifest } from "./manifest.gen";
import { routes } from "./routes";
/** Register storefront and staff routes in the web host. */
export const commercePlugin = () =>
  buildPlugin({
    manifest,
    messages,
    routes,
    navigation: {
      items: [
        defineNavItem({
          description: "@vitnode/commerce.ui.shop_desc",
          href: "/commerce",
          icon: StorefrontIcon,
          id: "store",
          title: "@vitnode/commerce.ui.shop",
        }),
      ],
    },
    localeFiles: {
      en: "@vitnode/commerce/locales/en.json",
      pl: "@vitnode/commerce/locales/pl.json",
    },
  });
