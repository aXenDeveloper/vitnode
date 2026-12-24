import { buildPlugin } from "@vitnode/core/lib/plugin";

import messages from "./locales";
import { manifest } from "./manifest.gen";

/** The frontend half of the chats plugin, for `buildConfig({ plugins })`. */
export const chatsPlugin = () =>
  buildPlugin({
    manifest,
    localeFiles: { en: "@vitnode/chats/locales/en.json" },
    messages,
  });
