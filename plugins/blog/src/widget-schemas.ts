import { defineWidgetSchema } from "@vitnode/api/blocks";
import { field } from "@vitnode/api/content";

import { manifest } from "./manifest.gen";

const category = { integer: true, min: 1, max: 2147483647 } as const;

const fields = {
  title: field.text({ maxLength: 80 }),
  categoryId: field.number(category),
  limit: field.number({ integer: true, min: 1, max: 12, defaultValue: 5 }),
};

export const latestArticles = defineWidgetSchema({
  id: "latest-articles",
  name: "Latest articles",
  description: "New articles from all categories or one category.",
  fields,
});

export const featuredArticles = defineWidgetSchema({
  id: "featured-articles",
  name: "Featured articles",
  description: "Choose a category ID for your editorial picks.",
  fields: {
    ...fields,
    categoryId: field.number({ ...category, required: true }),
  },
});

export const articleCarousel = defineWidgetSchema({
  id: "article-carousel",
  name: "Article carousel",
  description: "Browse article covers one at a time.",
  fields,
});

export const blogWidgetSchemas = {
  pluginId: manifest.id,
  blocks: [latestArticles, featuredArticles, articleCarousel],
};
