import { buildPlugin } from "@vitnode/core/lib/plugin";

import messages from "./locales";
import { manifest } from "./manifest.gen";
import { coursesNavItem, teachingNavItem } from "./navigation";
import { routes } from "./routes";

/** Adds the course catalog, lesson player and AdminCP workspace. Pair with courseApiPlugin(). */
export const coursePlugin = () =>
  buildPlugin({
    manifest,
    localeFiles: {
      en: "@vitnode/course/locales/en.json",
      pl: "@vitnode/course/locales/pl.json",
    },
    messages,
    navigation: { items: [coursesNavItem, teachingNavItem] },
    routes,
  });
