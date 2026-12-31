import { defineWidgetSchema } from "@vitnode/api/blocks";
import { field } from "@vitnode/api/content";

import { FORUM_FEED_TOP_WINDOWS } from "./feed-sorts";
import { manifest } from "./manifest.gen";

const fields = {
  period: field.enum({
    defaultValue: "week",
    values: [...FORUM_FEED_TOP_WINDOWS],
  }),
  limit: field.enum({ defaultValue: "5", values: ["3", "5", "10"] }),
};

export const solvers = defineWidgetSchema({
  id: "top-solvers",
  name: "Top solvers",
  description: "Members with the most accepted forum answers.",
  fields,
});
export const authors = defineWidgetSchema({
  id: "top-authors",
  name: "Top authors",
  description: "Members with the most reaction points on forum topics.",
  fields,
});
export const leaderboardWidgets = {
  pluginId: manifest.id,
  blocks: [solvers, authors],
};
