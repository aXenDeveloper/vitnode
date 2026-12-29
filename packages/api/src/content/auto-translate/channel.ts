import { createWebSocketChannel } from "../../ws/types";

/** A private hint to the requester. The browser rechecks access through lookup. */
export const translationReadyChannel = createWebSocketChannel<
  never,
  { locale: string }
>({
  pluginId: "@vitnode/core",
  module: "content",
  id: "translation-ready",
});
