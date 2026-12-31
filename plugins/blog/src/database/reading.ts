import { createContentReading } from "@vitnode/api/content/server/reading";

import { blog_posts } from "./posts";

export const articleReading = createContentReading(
  "blog_posts",
  () => blog_posts.id,
);
export const blog_posts_reading = articleReading.members;
export const blog_posts_placements = articleReading.placements;
