import { buildPlugin } from "@vitnode/core/lib/plugin";

import messages from "./locales";
import { manifest } from "./manifest.gen";
import { routes } from "./routes";
/** Install employee, supervisor and AdminCP screens alongside hrApiPlugin(). */
export const hrPlugin = () =>
  buildPlugin({
    manifest,
    messages,
    localeFiles: {
      en: "@vitnode/hr/locales/en.json",
      pl: "@vitnode/hr/locales/pl.json",
    },
    routes,
  });
