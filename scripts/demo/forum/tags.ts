/**
 * The forum's topic tags: the vocabulary staff curate in AdminCP → Content →
 * Tags (recommended tags, one kept for the team, one archived), and the tags
 * members suggest while writing. Staff approve one suggestion, merge another
 * into the tag it duplicates, and leave the rest waiting, so the AdminCP shows
 * its review banner. Everything goes through the same APIs as the site.
 */
import type { Client } from "../lib/client";
import type { DemoContext, DemoMember, DemoSql } from "../types";

import { api, CORE_PLUGIN } from "../lib/client";

const TAGS_ADMIN = api(CORE_PLUGIN, "/admin/tags");
const ROLES_ADMIN = api(CORE_PLUGIN, "/admin/roles");
const SUGGEST = api(CORE_PLUGIN, "/tags/suggest");

/** The demo role whose members may suggest tags (a key of `DEMO_ROLES`). */
const SUGGESTING_ROLE = "founding";

interface DemoTag {
  /** Staff retired it: it stays in the AdminCP under Archived. */
  archived?: boolean;
  key: string;
  label: string;
  /** Listed first in the authors' picker. */
  recommended?: boolean;
  /** Only these demo roles (keys of `DEMO_ROLES`) may add it. */
  roles?: string[];
}

export const DEMO_TAGS: DemoTag[] = [
  { key: "announcement", label: "Announcement", roles: ["team"] },
  { key: "beginner", label: "Beginner", recommended: true },
  { key: "espresso", label: "Espresso", recommended: true },
  { key: "pour-over", label: "Pour-over", recommended: true },
  { key: "cold-brew", label: "Cold brew" },
  { key: "latte-art", label: "Latte art" },
  { key: "milk", label: "Milk" },
  { key: "recipes", label: "Recipes" },
  { key: "grinders", label: "Grinders" },
  { key: "home-setup", label: "Home setup" },
  { key: "buying-advice", label: "Buying advice" },
  { key: "maintenance", label: "Maintenance" },
  { key: "beans", label: "Beans & roasting" },
  { key: "roast-logs", label: "Roast logs" },
  { key: "light-roast", label: "Light roast" },
  { key: "dark-roast", label: "Dark roast" },
  { key: "meetups", label: "Meetups" },
  { archived: true, key: "decaf", label: "Decaf" },
];

/** What staff do with a suggestion, by its label; unlisted ones keep waiting. */
const REVIEWS: Record<string, { mergeInto: string } | "approve"> = {
  AeroPress: "approve",
  Pourover: { mergeInto: "pour-over" },
};

export interface DemoTagsState {
  /** Tags this run added, vocabulary and suggestions; deleted on cleanup. */
  created: number[];
  /** The suggesting role's "Suggest new tags" before the run, for cleanup. */
  suggestRole: null | { allowed: boolean; roleId: number };
  /** When each tag was added or suggested, and reviewed; see `backdateDemoTags`. */
  timeline: { at: string; id: number; reviewedAt?: string }[];
}

export const initialDemoTagsState = (): DemoTagsState => ({
  created: [],
  suggestRole: null,
  timeline: [],
});

interface TagWrite {
  created: boolean;
  tag: { id: number; label: string; pending?: boolean; slug: string };
}

/**
 * Adds the vocabulary (reusing tags that already exist under the same label)
 * and lets the suggesting role suggest tags. Returns each tag's id by key.
 */
export const seedDemoVocabulary = async (
  context: DemoContext,
  state: DemoTagsState,
  at: Date,
): Promise<Map<string, number>> => {
  const { admin, log } = context;
  const ids = new Map<string, number>();
  let added = 0;
  for (const tag of DEMO_TAGS) {
    const { created, tag: written } = await admin.send<TagWrite>(
      `${TAGS_ADMIN}/create`,
      {
        body: {
          label: tag.label,
          recommended: tag.recommended ?? false,
          roleIds: tag.roles ? tag.roles.map(key => context.role(key)) : null,
        },
        method: "POST",
      },
    );
    ids.set(tag.key, written.id);
    if (!created) continue;
    added++;
    state.created.push(written.id);
    state.timeline.push({ at: at.toISOString(), id: written.id });
    await context.save();
    if (tag.archived) {
      await admin.send(`${TAGS_ADMIN}/${String(written.id)}/archive`, {
        body: { archived: true },
        method: "POST",
      });
    }
  }
  log(
    `tags: ${String(DEMO_TAGS.length)} in the vocabulary (${String(DEMO_TAGS.length - added)} already existed)`,
  );

  state.suggestRole = await allowSuggestions(
    admin,
    context.role(SUGGESTING_ROLE),
  );
  await context.save();

  return ids;
};

/** Turns on "Suggest new tags" for a role and returns what it was. */
const allowSuggestions = async (
  admin: Client,
  roleId: number,
): Promise<DemoTagsState["suggestRole"]> => {
  const { edges } = await admin.send<{
    edges: { allowSuggestTags?: boolean; id: number }[];
  }>(`${ROLES_ADMIN}/list?first=100&orderBy=id&order=asc`);
  const allowed = edges.find(edge => edge.id === roleId)?.allowSuggestTags;
  if (allowed) return null;
  await admin.send(`${ROLES_ADMIN}/${String(roleId)}`, {
    body: { allowSuggestTags: true },
    method: "PATCH",
  });

  return { allowed: allowed ?? false, roleId };
};

/** The vocabulary's ids for `keys` of `DEMO_TAGS`, in order. */
export const demoTagIds = (
  vocabulary: Map<string, number>,
  keys: readonly string[],
): number[] =>
  keys.map(key => {
    const id = vocabulary.get(key);
    if (id === undefined) throw new Error(`No demo tag "${key}".`);

    return id;
  });

/**
 * The topic's tags: the vocabulary's ids for `keys`, then a suggestion for
 * each label in `suggest`, made by `author` as they write. A label the
 * member may not suggest is left out, with a line in the log.
 */
export const demoTopicTags = async ({
  at,
  author,
  context,
  keys = [],
  state,
  suggest = [],
  vocabulary,
}: {
  at: Date;
  author: DemoMember;
  context: DemoContext;
  keys?: string[];
  state: DemoTagsState;
  suggest?: string[];
  vocabulary: Map<string, number>;
}): Promise<number[]> => {
  const ids = demoTagIds(vocabulary, keys);
  for (const label of suggest) {
    const result = await author.client.request<TagWrite>(SUGGEST, {
      body: { label },
      method: "POST",
    });
    if (!result.ok) {
      context.log(
        `tag suggestion "${label}" by ${author.handle}: ${String(result.status)} ${JSON.stringify(result.data).slice(0, 200)}`,
      );
      continue;
    }
    const { created, tag } = result.data;
    ids.push(tag.id);
    if (!created) continue;
    state.created.push(tag.id);
    state.timeline.push({ at: at.toISOString(), id: tag.id });
    await context.save();
  }

  return ids;
};

/**
 * Staff go through the suggestions, `at` each: approve one, merge one into the
 * tag it duplicates, leave the rest waiting.
 */
export const reviewDemoSuggestions = async (
  context: DemoContext,
  state: DemoTagsState,
  vocabulary: Map<string, number>,
  at: (index: number) => Date,
): Promise<void> => {
  const { admin, log } = context;
  const { tags } = await admin.send<{
    tags: { id: number; label: string }[];
  }>(`${TAGS_ADMIN}?status=pending`);
  const ours = tags.filter(tag => state.created.includes(tag.id));
  let reviewed = 0;
  for (const tag of ours) {
    const review = REVIEWS[tag.label];
    if (!review) continue;
    if (review === "approve") {
      await admin.send(`${TAGS_ADMIN}/${String(tag.id)}/approve`, {
        method: "POST",
      });
    } else {
      const targetId = vocabulary.get(review.mergeInto);
      if (targetId === undefined) {
        throw new Error(`No demo tag "${review.mergeInto}" to merge into.`);
      }
      await admin.send(`${TAGS_ADMIN}/${String(tag.id)}/merge`, {
        body: { targetId },
        method: "POST",
      });
    }
    const entry = state.timeline.find(item => item.id === tag.id);
    if (entry) entry.reviewedAt = at(reviewed).toISOString();
    reviewed++;
  }
  await context.save();
  log(
    `tag suggestions: ${String(ours.length)}, ${String(reviewed)} reviewed, ${String(ours.length - reviewed)} left waiting`,
  );
};

/** Dates the tags, their topics' associations, and what staff did with them. */
export const backdateDemoTags = async (
  sql: DemoSql,
  state: DemoTagsState,
  topics: readonly { at: string; id: number }[],
): Promise<void> => {
  for (const { at, id, reviewedAt } of state.timeline) {
    await sql(
      `update core_tags set "createdAt" = $1::timestamp, "updatedAt" = $2::timestamp where id = $3`,
      [at, reviewedAt ?? at, id],
    );
    await sql(
      `update core_audit_logs set "createdAt" = $1::timestamp where "targetType" = 'tag' and "targetId" = $2 and action = 'tag.created'`,
      [at, String(id)],
    );
    if (reviewedAt) {
      await sql(
        `update core_audit_logs set "createdAt" = $1::timestamp where "targetType" = 'tag' and "targetId" = $2 and action <> 'tag.created'`,
        [reviewedAt, String(id)],
      );
    }
    await sql(
      `update core_notifications set "createdAt" = $1::timestamp, "lastActivityAt" = $1::timestamp where "subjectType" = 'core.tag' and "subjectId" = $2`,
      [at, String(id)],
    );
  }
  for (const topic of topics) {
    await sql(
      `update core_content_tags set "createdAt" = $1::timestamp where "contentTypeId" = 'forum.topic' and "itemId" = $2`,
      [topic.at, String(topic.id)],
    );
  }
};

/** Puts the suggesting role back as it was. Before the roles are deleted. */
export const cleanupDemoTagRole = async (
  admin: Client,
  state: DemoTagsState,
  log: (line: string) => void,
): Promise<void> => {
  if (!state.suggestRole) return;
  const { allowed, roleId } = state.suggestRole;
  const result = await admin.request(`${ROLES_ADMIN}/${String(roleId)}`, {
    body: { allowSuggestTags: allowed },
    method: "PATCH",
  });
  if (!result.ok && result.status !== 404) {
    log(
      `role ${String(roleId)}: ${String(result.status)} ${JSON.stringify(result.data).slice(0, 300)}`,
    );
  }
};

/**
 * Deletes the tags the run added, with their associations and aliases. Straight
 * in Postgres: the AdminCP archives tags but never deletes them.
 */
export const cleanupDemoTags = async (
  sql: DemoSql,
  state: DemoTagsState,
): Promise<void> => {
  if (state.created.length === 0) return;
  await sql(`delete from core_tags where id = any($1::int[])`, [
    `{${state.created.join(",")}}`,
  ]);
};
