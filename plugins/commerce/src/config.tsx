import { buildPlugin } from "@vitnode/core/lib/plugin";

import messages from "./locales";
import { manifest } from "./manifest.gen";
import { routes } from "./routes";
/** Register storefront and staff routes in the web host. */
export const commercePlugin = () =>
  buildPlugin({
    manifest,
    messages,
    routes,
    localeFiles: {
      en: "@vitnode/commerce/locales/en.json",
      pl: "@vitnode/commerce/locales/pl.json",
    },
  });
