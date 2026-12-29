import { buildPlugin } from "@vitnode/core/lib/plugin";

import messages from "./locales";
import { manifest } from "./manifest.gen";
import { routes } from "./routes";

/** Register in the web config alongside invitationsApiPlugin in the API config. */
export const invitationsPlugin = () =>
  buildPlugin({
    manifest,
    localeFiles: {
      en: "@vitnode/invitations/locales/en.json",
      pl: "@vitnode/invitations/locales/pl.json",
    },
    messages,
    routes,
  });
