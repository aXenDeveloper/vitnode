import type { ContentDatabase } from "@vitnode/api/content/server";

import { eq, inArray, or } from "drizzle-orm";

import type { PrefixLabel } from "@/content/prefix";

import { forum_prefix_aliases, forum_prefixes } from "@/database/prefixes";

/** Expires every cached page that shows a prefix. */
export const PREFIXES_CACHE_TAG = "forum-prefixes";

const labelColumns = {
  color: forum_prefixes.color,
  icon: forum_prefixes.icon,
  id: forum_prefixes.id,
  name: forum_prefixes.name,
  slug: forum_prefixes.slug,
};

/** The badges of these prefixes by the id asked for, a merged one as its target. */
export const loadPrefixLabels = async (
  db: ContentDatabase,
  ids: readonly (null | number | undefined)[],
): Promise<Map<number, PrefixLabel>> => {
  const wanted = [...new Set(ids.filter(id => typeof id === "number"))];
  if (wanted.length === 0) return new Map();
  const rows = await db
    .select({ ...labelColumns, mergedIntoId: forum_prefixes.mergedIntoId })
    .from(forum_prefixes)
    .where(inArray(forum_prefixes.id, wanted));
  const targets = rows.flatMap(row => row.mergedIntoId ?? []);
  const merged =
    targets.length === 0
      ? []
      : await db
          .select(labelColumns)
          .from(forum_prefixes)
          .where(inArray(forum_prefixes.id, targets));
  const byId = new Map(merged.map(row => [row.id, row]));

  return new Map(
    rows.flatMap(({ mergedIntoId, ...row }) => {
      const label = mergedIntoId === null ? row : byId.get(mergedIntoId);

      return label ? [[row.id, label] as const] : [];
    }),
  );
};

/** The prefix a feed link names, by its slug now or an earlier one. */
export const findPrefixIdBySlug = async (
  db: ContentDatabase,
  slug: string,
): Promise<null | number> => {
  const [row] = await db
    .select({ id: forum_prefixes.id })
    .from(forum_prefixes)
    .leftJoin(
      forum_prefix_aliases,
      eq(forum_prefix_aliases.prefixId, forum_prefixes.id),
    )
    .where(
      or(eq(forum_prefixes.slug, slug), eq(forum_prefix_aliases.slug, slug)),
    )
    .limit(1);

  return row?.id ?? null;
};
