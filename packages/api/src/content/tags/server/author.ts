import type { Context } from "hono";

import { inArray } from "drizzle-orm";

import type { ContentDatabase } from "../../server/service";

import { core_tags } from "../../../database/tags";
import { loadUserRoles } from "../../../lib/user-roles";
import {
  assertContentTagLimit,
  ContentTagAssignmentError,
} from "./associations";
import { contentTagLimitOf } from "./limit";

/** What one member may do with tags, from all of their roles. */
export interface ContentTagAuthor {
  /** A role of theirs has "Suggest new tags". */
  canSuggest: boolean;
  /**
   * Their role ids, which a restricted tag must name one of; `null` for a
   * root admin, who may add any tag.
   */
  roleIds: null | number[];
  userId: number;
}

/**
 * What `user` may do with tags: suggest new ones, and which restricted tags
 * they may add. Reads their roles once per request. Server-only.
 */
export const contentTagAuthorOf = async (
  c: Context,
  user: { id: number; roleId: number },
): Promise<ContentTagAuthor> => {
  const roles = await loadUserRoles(c, user);

  return {
    canSuggest: roles.some(role => role.allowSuggestTags),
    roleIds: roles.some(role => role.root) ? null : roles.map(role => role.id),
    userId: user.id,
  };
};

/** Whether `author` may add a tag that only `roleIds` may add (`null`: everyone). */
export const mayAddContentTag = (
  author: Pick<ContentTagAuthor, "roleIds">,
  roleIds: null | readonly number[],
): boolean =>
  roleIds === null ||
  author.roleIds === null ||
  // A member and a restricted tag have a few roles each.
  // react-doctor-disable-next-line react-doctor/js-set-map-lookups
  roleIds.some(id => author.roleIds?.includes(id));

/**
 * Checks the tags a member's write adds - the ids in `ids` the record does
 * not carry yet, so keeping a tag a moderator added is never refused:
 *
 * - the record takes no new tag beyond the limit in force;
 * - a tag only some roles may add needs one of those roles;
 * - a suggestion still waiting for staff needs "Suggest new tags", unless the
 *   author suggested it themselves.
 *
 * Unknown, archived and merged ids are left to the store, which refuses them
 * in the same transaction.
 *
 * @throws {ContentTagAssignmentError} `CONTENT_TAG_LIMIT` or
 * `CONTENT_TAG_RESTRICTED`.
 */
export const assertContentTagChoices = async (
  c: Context,
  tx: ContentDatabase,
  {
    contentTypeId,
    current,
    ids,
  }: {
    contentTypeId: string;
    current: readonly number[];
    ids: readonly number[];
  },
): Promise<void> => {
  const max = contentTagLimitOf(c, contentTypeId);
  if (max !== null) assertContentTagLimit({ contentTypeId, current, ids, max });

  const carried = new Set(current);
  const added = ids.filter(id => !carried.has(id));
  const user = c.get("user");
  if (added.length === 0 || !user) return;

  const rows = await tx
    .select({
      createdBy: core_tags.createdBy,
      id: core_tags.id,
      roleIds: core_tags.roleIds,
      status: core_tags.status,
    })
    .from(core_tags)
    .where(inArray(core_tags.id, [...new Set(added)]));
  if (rows.length === 0) return;

  const author = await contentTagAuthorOf(c, user);
  const refused = rows
    .filter(
      row =>
        !mayAddContentTag(author, row.roleIds) ||
        (row.status === "pending" &&
          row.createdBy !== author.userId &&
          !author.canSuggest),
    )
    .map(row => row.id);
  if (refused.length > 0) {
    throw new ContentTagAssignmentError({
      contentTypeId,
      ids: refused,
      reason: "restricted",
    });
  }
};
