import type { BlogCategory } from "./blog-queries";

export type PostCategory = Pick<BlogCategory, "color" | "id" | "name" | "slug">;

/** Keep the article's order and require permission in every referenced category. */
export const postCategories = (
  ids: readonly number[],
  items: readonly BlogCategory[],
) => {
  // A single lookup needs no index. findLast preserves the map's precedence.
  const byId = ids.length > 1 ? new Map<number, BlogCategory>() : null;
  if (byId) {
    for (const item of items) byId.set(item.id, item);
  }

  const categories: PostCategory[] = [];
  let canComment = true;
  for (const id of ids) {
    const category = byId
      ? byId.get(id)
      : items.findLast(item => item.id === id);
    if (category?.access.canComment !== true) canComment = false;
    if (category) {
      const { color, name, slug } = category;
      categories.push({ color, id, name, slug });
    }
  }

  return { canComment, categories };
};
