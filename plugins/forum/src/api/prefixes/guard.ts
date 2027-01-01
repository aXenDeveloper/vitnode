import type {
  ContentDatabase,
  ContentRefileHook,
  ContentWriteGuard,
} from "@vitnode/api/content/server";

import { ContentPublicWriteInputError } from "@vitnode/api/content";
import {
  isContentBaseRowPublic,
  recordContentActivity,
} from "@vitnode/api/content/server";
import { core_content_containers } from "@vitnode/api/database/content-containers";
import { and, eq, inArray, isNotNull, ne, notInArray, sql } from "drizzle-orm";

import { forumPrefixIds, PREFIX_REQUIRED } from "@/content/prefix";
import { topicRef } from "@/content/refs";
import { forum_prefixes } from "@/database/prefixes";
import { manifest } from "@/manifest.gen";

import { canEditTopicsIn, prefixesForRoles } from "./access";
import { loadPrefixLabels } from "./labels";

const refuse = (message: string) =>
  new ContentPublicWriteInputError({
    contentTypeId: topicRef.id,
    field: "prefix",
    message,
  });

/**
 * A forum's settings and the prefixes it offers, kept as they are until the
 * transaction ends: a merge or a delete of one waits.
 */
const lockOffer = async (tx: ContentDatabase, forumId: number | undefined) => {
  const [forum] =
    forumId === undefined
      ? []
      : await tx
          .select({ metadata: core_content_containers.metadata })
          .from(core_content_containers)
          .where(eq(core_content_containers.id, forumId))
          .limit(1)
          .for("share");
  const ids = forumPrefixIds(forum?.metadata.prefixes);
  const offered =
    ids.length === 0
      ? []
      : await tx
          .select({ id: forum_prefixes.id, roleIds: forum_prefixes.roleIds })
          .from(forum_prefixes)
          .where(
            and(
              inArray(forum_prefixes.id, ids),
              ne(forum_prefixes.status, "merged"),
            ),
          )
          .for("share");

  return { forum, offered };
};

/**
 * The rules of a topic's prefix, for every write from the site and for moves:
 *
 * - a new choice is a prefix the forum offers and the member's roles
 *   may use; one the topic already has may stay, also after the forum stopped offering it;
 * - a forum that requires one takes no new topic without it, nor an edit that
 *   clears it. Older topics without a prefix can still be edited;
 * - a move drops a prefix the new forum does not offer.
 */
export const guardTopicPrefix: ContentWriteGuard = async (
  c,
  tx,
  { container, current, operation, values },
) => {
  const isChosen = Object.hasOwn(values, "prefix");
  if (operation === "update" && !isChosen) return undefined;

  const was = typeof current?.prefix === "number" ? current.prefix : null;
  const asked = isChosen ? values.prefix : was;
  let next = typeof asked === "number" ? asked : null;
  if (operation === "update" && next === was) return undefined;

  const { forum, offered } = await lockOffer(tx, container?.container.id);
  const isOffered = offered.some(prefix => prefix.id === next);

  if (operation === "move" && !isOffered && !isChosen) next = null;
  const usable =
    next === null || next !== was
      ? (await canEditTopicsIn(c, container))
        ? offered
        : await prefixesForRoles(c, offered)
      : offered;
  if (next !== null && !usable.some(prefix => prefix.id === next)) {
    throw refuse("Choose a prefix this forum offers.");
  }
  // A forum whose prefixes are all kept for other roles cannot ask for one.
  if (
    next === null &&
    forum?.metadata.prefixRequired === true &&
    usable.length > 0
  ) {
    throw refuse(PREFIX_REQUIRED);
  }

  return {
    values: operation === "move" ? { prefix: next } : undefined,
    afterWrite: async () => {
      if (!current || next === was || !isContentBaseRowPublic(current)) return;
      const labels = await loadPrefixLabels(tx, [was, next]);
      await recordContentActivity(c, {
        action: "prefix_changed",
        actorId: c.get("user")?.id ?? null,
        contentTypeId: topicRef.id,
        data: {
          from: was === null ? null : (labels.get(was) ?? null),
          to: next === null ? null : (labels.get(next) ?? null),
        },
        itemId: current.id as number,
        pluginId: manifest.id,
        tx,
      });
    },
  };
};

/**
 * Topics whose forum is deleted lose a prefix the forum they move to does not
 * offer, like a topic moved on its own. They may go without one, also where new
 * topics need it.
 */
export const dropUnofferedPrefixes: ContentRefileHook = async (
  _c,
  tx,
  { columns, from, table, to },
) => {
  const { offered } = await lockOffer(tx, to);
  await tx
    .update(table)
    // No edit of the topic, so it keeps its own date.
    .set({ prefix: null, updatedAt: sql`${columns.updatedAt}` })
    .where(
      and(
        eq(columns.forum, from),
        isNotNull(columns.prefix),
        offered.length > 0
          ? notInArray(
              columns.prefix,
              offered.map(prefix => prefix.id),
            )
          : undefined,
      ),
    );
};
