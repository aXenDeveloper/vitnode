import { buildPlugin } from "@vitnode/core/lib/plugin";

import messages from "./locales";
import { manifest } from "./manifest.gen";
import { messagesNavItem } from "./navigation";
import { messageProfileSlot } from "./profile/title-slot";
import { routes } from "./routes";

/** The frontend half of the chats plugin, for `buildConfig({ plugins })`. */
export const chatsPlugin = () =>
  buildPlugin({
    manifest,
    layout: {
      overlays: [
        {
          id: "chats",
          load: async () => await import("./ui/dock/overlay"),
          messages: [
            "@vitnode/chats.toast",
            "@vitnode/chats.global",
            "@vitnode/chats.share",
          ],
          visible: ({ pathname, viewerId }) =>
            viewerId !== null &&
            !/^\/(?:login|register)(?:\/|$)/.test(pathname),
        },
      ],
    },
    localeFiles: { en: "@vitnode/chats/locales/en.json" },
    messages,
    navigation: {
      headerActions: [messagesNavItem],
      items: [messagesNavItem],
    },
    profile: { title: [messageProfileSlot] },
    routes,
    settings: {
      privacy: [
        {
          id: "chats",
          load: async () => await import("./ui/settings/privacy-section"),
          messages: ["@vitnode/chats.settings", "@vitnode/chats.errors"],
        },
      ],
    },
    share: {
      targets: [
        {
          id: "chats",
          load: async () => await import("./share/share-target"),
          messages: ["@vitnode/chats.share"],
          visible: ({ viewerId }) => viewerId !== null,
        },
      ],
    },
  });
