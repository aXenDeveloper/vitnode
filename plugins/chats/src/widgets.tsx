import type { WidgetPluginSource } from "@vitnode/core/widgets";

import { manifest } from "@/manifest.gen";

import { globalChatWidget } from "./widgets/global-chat";

export const widgets = {
  blocks: [globalChatWidget],
  pluginId: manifest.id,
} satisfies WidgetPluginSource;

/** The name VitNode's Vite plugin imports. */
export const blocks = widgets;
