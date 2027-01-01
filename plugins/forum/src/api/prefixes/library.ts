import type { ContentDatabase } from "@vitnode/api/content/server";
import type { MultiLangValue } from "@vitnode/api/lib/helpers/lang-value";
import type { Context } from "hono";

import { contentPublicListTag } from "@vitnode/api/content";
import { createContentContainerService } from "@vitnode/api/content/server";
import { slugify } from "@vitnode/api/content/slug";
import { core_content_containers } from "@vitnode/api/database/content-containers";
import { invalidatePageCacheTags } from "@vitnode/api/lib/page-cache";
import { and, asc, eq, ne, sql } from "drizzle-orm";

import { invalidateForumStats } from "@/api/lib/stats-cache";
import { forumContainers } from "@/content/forums";
import {
  FORUM_PREFIXES_MAX,
  formatForumPrefixIds,
  forumPrefixIds,
  PREFIX_SLUG_MAX,
} from "@/content/prefix";
import { topicRef } from "@/content/refs";
import { forum_prefix_aliases, forum_prefixes } from "@/database/prefixes";
import { forum_topics } from "@/database/topics";
import { manifest } from "@/manifest.gen";

import { PREFIXES_CACHE_TAG } from "./labels";

export type PrefixErrorCode = "duplicate" | "forum_full" | "not_found";

/** A change to the library that cannot be made, with the reason as its code. */
export class PrefixError extends Error {
  constructor(code: PrefixErrorCode) {
    super(`The prefix was not changed: ${code}.`);
    this.name = "PrefixError";
    this.code = code;
  }

  readonly code: PrefixErrorCode;
}

export interface PrefixInput {
  color: null | string;
  icon: null | string;
  name: MultiLangValue;
  roleIds: null | number[];
}

type PrefixRow = typeof forum_prefixes.$inferSelect;

/** The prefix, locked until the transaction ends; a merged one is gone. */
export const lockPrefix = async (
  tx: ContentDatabase,
  id: number,
): Promise<PrefixRow> => {
  const [row] = await tx
    .select()
    .from(forum_prefixes)
    .where(and(eq(forum_prefixes.id, id), ne(forum_prefixes.status, "merged")))
    .limit(1)
    .for("update");
  if (!row) throw new PrefixError("not_found");

  return row;
};

/**
 * The slug for a name, free to use: two prefixes may not share one, while an
 * old slug nobody uses anymore is taken over.
 */
const claimSlug = async (
  tx: ContentDatabase,
  [name]: MultiLangValue,
  ownId?: number,
): Promise<string> => {
  // A name of symbols alone leaves nothing to put in a link.
  const slug = slugify(name?.value ?? "", PREFIX_SLUG_MAX) || "prefix";
  const [taken] = await tx
    .select({ id: forum_prefixes.id })
    .from(forum_prefixes)
    .where(eq(forum_prefixes.slug, slug))
    .limit(1);
  if (taken && taken.id !== ownId) throw new PrefixError("duplicate");
  await tx
    .delete(forum_prefix_aliases)
    .where(eq(forum_prefix_aliases.slug, slug));

  return slug;
};

export const createPrefix = async (
  tx: ContentDatabase,
  input: PrefixInput,
): Promise<PrefixRow> => {
  const [created] = await tx
    .insert(forum_prefixes)
    .values({ ...input, slug: await claimSlug(tx, input.name) })
    .returning();
  if (!created) throw new Error("The prefix was not inserted.");

  return created;
};

/** Saves the prefix; after a rename its old slug keeps leading to it. */
export const updatePrefix = async (
  tx: ContentDatabase,
  before: PrefixRow,
  input: PrefixInput,
): Promise<PrefixRow> => {
  const slug = await claimSlug(tx, input.name, before.id);
  if (slug !== before.slug) {
    await tx
      .insert(forum_prefix_aliases)
      .values({ prefixId: before.id, slug: before.slug })
      .onConflictDoNothing();
  }
  const [updated] = await tx
    .update(forum_prefixes)
    .set({ ...input, slug })
    .where(eq(forum_prefixes.id, before.id))
    .returning();
  if (!updated) throw new PrefixError("not_found");

  return updated;
};

/** Keeps a topic's own date: a change to the library is no edit of it. */
const UNEDITED = { updatedAt: sql`${forum_topics.updatedAt}` };

/** Deletes the prefix; the topics that had it stay, without one. */
export const deletePrefix = async (
  tx: ContentDatabase,
  { id }: PrefixRow,
): Promise<number> => {
  const cleared = await tx
    .update(forum_topics)
    .set({ ...UNEDITED, prefix: null })
    .where(eq(forum_topics.prefix, id))
    .returning({ id: forum_topics.id });
  await tx.delete(forum_prefixes).where(eq(forum_prefixes.id, id));

  return cleared.length;
};

/** Gives the topics of `source` to `target`; links with its slug follow. */
export const mergePrefix = async (
  tx: ContentDatabase,
  source: PrefixRow,
  target: PrefixRow,
): Promise<number> => {
  const moved = await tx
    .update(forum_topics)
    .set({ ...UNEDITED, prefix: target.id })
    .where(eq(forum_topics.prefix, source.id))
    .returning({ id: forum_topics.id });
  // Earlier merges into the source point straight at the target from now on.
  await tx
    .update(forum_prefixes)
    .set({ mergedIntoId: target.id })
    .where(eq(forum_prefixes.mergedIntoId, source.id));
  await tx
    .update(forum_prefix_aliases)
    .set({ prefixId: target.id })
    .where(eq(forum_prefix_aliases.prefixId, source.id));
  await tx
    .update(forum_prefixes)
    .set({
      mergedIntoId: target.id,
      // No name makes this slug, so the old one is free for the alias.
      slug: `~${source.id}`,
      status: "merged",
    })
    .where(eq(forum_prefixes.id, source.id));
  await tx
    .insert(forum_prefix_aliases)
    .values({ prefixId: target.id, slug: source.slug });

  return moved.length;
};

const textOf = (value: unknown): null | string =>
  typeof value === "string" && value !== "" ? value : null;

/** Every forum with its look and the prefixes it offers, for the AdminCP. */
export const loadForumsWithPrefixes = async (db: ContentDatabase) =>
  (
    await db
      .select({
        id: core_content_containers.id,
        metadata: core_content_containers.metadata,
        name: core_content_containers.name,
        parentId: core_content_containers.parentId,
        position: core_content_containers.position,
        slug: core_content_containers.slug,
      })
      .from(core_content_containers)
      .where(eq(core_content_containers.definitionId, forumContainers.id))
      .orderBy(
        asc(core_content_containers.position),
        asc(core_content_containers.id),
      )
  ).map(({ metadata, ...forum }) => ({
    ...forum,
    color: textOf(metadata.color),
    icon: textOf(metadata.icon),
    isLink: Boolean(metadata.redirectUrl),
    prefixIds: forumPrefixIds(metadata.prefixes),
  }));

/** Checked before the prefix is saved, so a full forum changes nothing. */
export const assertForumsHaveRoom = (
  forums: Awaited<ReturnType<typeof loadForumsWithPrefixes>>,
  forumIds: readonly number[],
  prefixId: null | number,
): void => {
  const chosen = new Set(forumIds);
  const full = forums.some(
    ({ id, prefixIds }) =>
      chosen.has(id) &&
      prefixIds.length >= FORUM_PREFIXES_MAX &&
      (prefixId === null || !prefixIds.includes(prefixId)),
  );
  if (full) throw new PrefixError("forum_full");
};

/**
 * Rewrites the prefix list of the forums `change` alters, through the forum's
 * own save, so its caches, events and audit entry are the usual ones. A
 * prefix added to a forum goes last there.
 */
export const changeForumPrefixes = async (
  c: Context,
  change: (forum: { id: number; prefixIds: number[] }) => number[],
): Promise<void> => {
  const service = createContentContainerService(c, {
    definition: forumContainers,
    pluginId: manifest.id,
  });
  for (const forum of await loadForumsWithPrefixes(c.get("db"))) {
    const next = formatForumPrefixIds(change(forum));
    if (next === formatForumPrefixIds(forum.prefixIds)) continue;
    // Each save locks the whole forum tree, so they go one by one.
    // react-doctor-disable-next-line react-doctor/async-await-in-loop
    await service.update(forum.id, { metadata: { prefixes: next } });
  }
};

/** After a change committed: pages with a badge, a filter or a picker reload. */
export const expirePrefixes = async (c: Context): Promise<void> => {
  await Promise.all([
    invalidateForumStats(c),
    invalidatePageCacheTags(
      [PREFIXES_CACHE_TAG, contentPublicListTag(topicRef.id)],
      { mode: "soft" },
    ),
  ]);
};
