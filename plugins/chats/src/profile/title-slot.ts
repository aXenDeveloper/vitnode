import { defineProfileSlot } from "@vitnode/core/lib/plugin";

/** "Send message" beside a member's name. */
export const messageProfileSlot = defineProfileSlot({
  id: "message",
  load: async () => await import("./message-button"),
  messages: ["@vitnode/chats.start"],
  visible: ({ isOwner, viewerId }) => viewerId !== null && !isOwner,
});
