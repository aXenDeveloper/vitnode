import { buildPlugin } from "@vitnode/core/lib/plugin";

import messages from "./locales";
import { manifest } from "./manifest.gen";
import { homeNavItem, newsNavItem } from "./navigation";
import { routes } from "./routes";

export const newsroomPlugin = () =>
  buildPlugin({
    manifest,
    localeFiles: {
      en: "newsroom/locales/en.json",
    },
    messages,
    navigation: { items: [homeNavItem, newsNavItem] },
    routes,
  });
