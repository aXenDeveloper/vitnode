import { z } from "zod";

import type { Card } from "./contracts";

const key = z.number().int().positive().max(2147483647);
const text = z
  .string()
  .trim()
  .refine(value => !value.includes("\0"));
export const categorySchema = z.object({
  name: text.min(1).max(100),
  description: text.max(500),
  roleIds: z.array(key).max(100),
  parentId: key.nullable(),
});
export const ratingSchema = z.object({
  rating: key.max(5),
  body: text.max(2000),
});
export const discoveryAction = z.discriminatedUnion("type", [
  z.object({ type: z.literal("categories") }),
  z.object({
    type: z.literal("category"),
    id: key.optional(),
    category: categorySchema,
  }),
  z.object({ type: z.literal("remove"), id: key }),
  z.object({ type: z.literal("queue"), courseId: key, page: key.max(100000) }),
  z.object({
    type: z.literal("moderate"),
    courseId: key,
    userId: key,
    updatedAt: z.iso.datetime(),
    decision: z.enum(["approve", "remove"]),
  }),
]);
export type DiscoveryAction = z.infer<typeof discoveryAction>;
export type Category = z.infer<typeof categorySchema> & { id: number };
export type NavigationCategory = Omit<Category, "roleIds">;
export interface Opinion {
  name: string;
  rating: number;
  body: string;
  updatedAt: string;
  published: boolean;
}
export interface Moderation {
  categories?: Category[];
  queue?: (Opinion & { userId: number })[];
  more?: boolean;
}
export interface Opinions {
  entries: Opinion[];
  mine?: Opinion;
  total: number;
  average: number;
  distribution: number[];
  more: boolean;
  canRate: boolean;
  page: number;
}
export const coverSchema = z
  .string()
  .max(65000)
  .refine(
    value =>
      /^(algebra|geometry|words|orbit|waves|none)$/.test(value) ||
      /^data:image\/webp;base64,UklGR[A-Za-z0-9+/]+=*$/.test(value),
  );
export const filtersSchema = z.object({
  q: text.max(160).optional(),
  category: key.optional(),
  level: text.max(200).optional(),
  language: text.max(20).optional(),
  sort: z.enum(["recent", "rated", "popular", "short"]).optional(),
  mine: z.boolean().optional(),
  page: key.max(100000).optional(),
});
export type Filters = z.infer<typeof filtersSchema>;
export interface Discovery {
  categories: NavigationCategory[];
  levels: string[];
  languages: string[];
  total: number;
  page: number;
  teaching: boolean;
}
export const pathFor = (
  c: NavigationCategory,
  categories: NavigationCategory[],
) => {
  const parent = categories.find(p => p.id === c.parentId);
  return parent ? parent.name + " / " + c.name : c.name;
};
const fold = (v: string) =>
  v.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replaceAll("ł", "l");
export const pageSize = 12;
export function filterCatalog(
  cards: Card[],
  categories: NavigationCategory[],
  filters: Filters,
) {
  const { q = "", category, level, language, sort, mine } = filters;
  const words = fold(q).split(/\s+/).filter(Boolean);
  const paths = new Map(categories.map(c => [c.id, pathFor(c, categories)]));
  const ids = new Set(
    categories
      .filter(c => c.id === category || c.parentId === category)
      .map(c => c.id),
  );
  const matches = cards.filter(row => {
    if (mine && !row.enrolled) return false;
    if (category && (!row.categoryId || !ids.has(row.categoryId))) return false;
    if ((level && row.level !== level) || (language && row.locale !== language))
      return false;
    if (!words.length) return true;
    const haystack = fold(
      [
        row.title,
        row.description,
        row.author,
        row.level,
        row.categoryId && paths.get(row.categoryId),
      ].join(" "),
    );
    return words.every(w => haystack.includes(w));
  });
  if (sort === "rated")
    matches.sort(
      (a, b) =>
        (b.average ?? 0) - (a.average ?? 0) ||
        (b.ratings ?? 0) - (a.ratings ?? 0),
    );
  if (sort === "popular")
    matches.sort((a, b) => (b.students ?? 0) - (a.students ?? 0));
  if (sort === "short") matches.sort((a, b) => a.minutes - b.minutes);
  const page = Math.min(
    filters.page ?? 1,
    Math.max(1, Math.ceil(matches.length / pageSize)),
  );
  return {
    courses: matches.slice((page - 1) * pageSize, page * pageSize),
    page,
    total: matches.length,
  };
}
