import { buildPlugin } from "@vitnode/core/lib/plugin";

import messages from "./locales";
import { manifest } from "./manifest.gen";
import { forumsNavItem } from "./navigation";
import { forumSection } from "./profile";
import { routes } from "./routes";

export const forumPlugin = () =>
  buildPlugin({
    manifest,
    localeFiles: {
      en: "@vitnode/forum/locales/en.json",
      pl: "@vitnode/forum/locales/pl.json",
    },
    messages,
    navigation: { items: [forumsNavItem] },
    profile: { sidebar: [forumSection] },
    routes,
  });
