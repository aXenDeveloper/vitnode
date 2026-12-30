import { manifest } from "@/manifest.gen";

import { globalChatSchema } from "./widgets/global-chat.schema";

/** The widgets' schemas for `buildApiPlugin({ blocks })`, without their components. */
export const chatsWidgetSchemas = {
  blocks: [globalChatSchema],
  pluginId: manifest.id,
};
