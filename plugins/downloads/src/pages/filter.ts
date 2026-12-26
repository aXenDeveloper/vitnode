import type { Resource } from "../schemas";

/** Search across the resource and its edition names, preserving server order. */
export const filterResources = (items: Resource[], search: string) => {
  const terms = search.trim().toLowerCase().split(/\s+/);
  if (!terms[0]) return items;
  return items.filter(item => {
    const text = [
      item.name,
      item.description,
      ...item.editions.map(e => e.name),
    ]
      .join(" ")
      .toLowerCase();
    return terms.every(term => text.includes(term));
  });
};
