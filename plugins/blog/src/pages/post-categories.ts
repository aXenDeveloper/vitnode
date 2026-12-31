import type { BlogCategory } from "./blog-queries";

export type PostCategory = Pick<BlogCategory, "color" | "id" | "name" | "slug">;

/** Keep the article's order and require permission in every referenced category. */
export const postCategories = (
  ids: readonly number[],
  items: readonly BlogCategory[],
) => {
  const byId = new Map(items.map(item => [item.id, item]));
  const categories: PostCategory[] = [];
  let canComment = true;
  for (const id of ids) {
    const category = byId.get(id);
    if (category?.access.canComment !== true) canComment = false;
    if (category) {
      const { color, name, slug } = category;
      categories.push({ color, id, name, slug });
    }
  }

  return { canComment, categories };
};
