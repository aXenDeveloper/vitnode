import type { PluginInfo } from "@vitnode/api/lib/plugin-manifest";

/**
 * The forum's AdminCP title, Phosphor icon and update source, merged into the
 * generated `src/manifest.gen.ts`.
 */
export const pluginInfo: PluginInfo = {
  title: "Forum",
  icon: "chats",
  updates: {
    url: "https://raw.githubusercontent.com/aXenDeveloper/vitnode/update-manifest/updates.json",
  },
};
