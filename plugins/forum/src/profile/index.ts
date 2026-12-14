import { defineProfileSlot } from "@vitnode/core/lib/plugin";

import { ForumSectionPending } from "./forum-section-pending";

/** A "Forum" section in the profile card: how many topics and posts. */
export const forumSection = defineProfileSlot({
  id: "forum-activity",
  load: async () => await import("./forum-section"),
  messages: ["@vitnode/forum.profile"],
  pending: ForumSectionPending,
});
