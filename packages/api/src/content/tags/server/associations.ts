import { and, asc, eq, inArray } from "drizzle-orm";

import type { ContentDatabase } from "../../server/service";
import type { ContentTagChoice, ContentTagSummary } from "../../types";

import { core_content_tags, core_tags } from "../../../database/tags";
import { ContentInputError } from "../../errors";
import { contentTagsWithinLimit } from "../normalize";

/** `code` of a refused tag assignment. */
export const CONTENT_TAG_ASSIGNMENT_CODES = {
  /** More tags than the record may carry, one of them new. */
  limit: "CONTENT_TAG_LIMIT",
  /** Only some roles may add the tag, and the author is in none of them. */
  restricted: "CONTENT_TAG_RESTRICTED",
  /** A tag id that does not exist, or no longer names an active tag. */
  unavailable: "CONTENT_TAG_UNAVAILABLE",
} as const;

/** Statuses a record may be given: the vocabulary and suggestions waiting for staff. */
const ASSIGNABLE_STATUSES = ["active", "pending"] as const;

/**
 * A write named tags that cannot be assigned: unknown, archived or merged
 * ids, tags the author may not add, or more tags than the limit. A 400 that
 * names the `tags` field, so a form can show it beside the picker.
 */
export class ContentTagAssignmentError extends ContentInputError {
  constructor({
    contentTypeId,
    ids,
    max = null,
    reason = "unavailable",
  }: {
    contentTypeId: string;
    ids: number[];
    /** The limit, for `reason: "limit"`. */
    max?: null | number;
    reason?: keyof typeof CONTENT_TAG_ASSIGNMENT_CODES;
  }) {
    const detail =
      reason === "limit"
        ? `Add at most ${max} tags.`
        : reason === "restricted"
          ? "You cannot add some of the selected tags."
          : ids.length === 1
            ? "The selected tag is no longer available."
            : "Some of the selected tags are no longer available.";
    super(detail, { contentTypeId });

    this.name = "ContentTagAssignmentError";
    this.code = CONTENT_TAG_ASSIGNMENT_CODES[reason];
    this.detail = detail;
    this.ids = ids;
    this.max = max;
  }

  readonly code: (typeof CONTENT_TAG_ASSIGNMENT_CODES)[keyof typeof CONTENT_TAG_ASSIGNMENT_CODES];
  /** The sentence without the engine's log prefix, for a response body. */
  readonly detail: string;
  readonly field = "tags";
  readonly ids: number[];
  /** The limit a `CONTENT_TAG_LIMIT` is about, else `null`. */
  readonly max: null | number;
}

/**
 * Throws {@link ContentTagAssignmentError} when `ids` are more than `max` and
 * one of them is new to a record that carries `current`; see
 * {@link contentTagsWithinLimit}.
 */
export const assertContentTagLimit = ({
  contentTypeId,
  current,
  ids,
  max,
}: {
  contentTypeId: string;
  current: readonly number[];
  ids: readonly number[];
  max: number;
}): void => {
  if (contentTagsWithinLimit({ current, ids, max })) return;
  const kept = new Set(current);

  throw new ContentTagAssignmentError({
    contentTypeId,
    ids: ids.filter(id => !kept.has(id)),
    max,
    reason: "limit",
  });
};

/** The active tags among `ids`, by id. */
export const loadActiveContentTags = async (
  db: ContentDatabase,
  ids: readonly number[],
): Promise<Map<number, ContentTagSummary>> => {
  if (ids.length === 0) return new Map();

  const rows = await db
    .select({ id: core_tags.id, label: core_tags.label, slug: core_tags.slug })
    .from(core_tags)
    .where(
      and(
        inArray(core_tags.id, [...new Set(ids)]),
        eq(core_tags.status, "active"),
      ),
    );

  return new Map(rows.map(row => [row.id, row]));
};

/**
 * The tags among `ids` an author's form shows: active ones, and suggestions
 * still waiting for staff marked `pending`. By id.
 */
export const loadAuthorContentTags = async (
  db: ContentDatabase,
  ids: readonly number[],
): Promise<Map<number, ContentTagChoice>> => {
  if (ids.length === 0) return new Map();

  const rows = await db
    .select({
      id: core_tags.id,
      label: core_tags.label,
      slug: core_tags.slug,
      status: core_tags.status,
    })
    .from(core_tags)
    .where(
      and(
        inArray(core_tags.id, [...new Set(ids)]),
        inArray(core_tags.status, [...ASSIGNABLE_STATUSES]),
      ),
    );

  return new Map(
    rows.map(({ status, ...tag }) => [
      tag.id,
      status === "pending" ? { ...tag, pending: true } : tag,
    ]),
  );
};

/**
 * Throws {@link ContentTagAssignmentError} unless every id names an active tag
 * or a suggestion waiting for staff.
 * Locks the rows `FOR SHARE`, so a merge or archive that starts after this
 * check waits for the write to commit rather than racing it.
 */
export const assertAssignableContentTags = async (
  db: ContentDatabase,
  contentTypeId: string,
  ids: readonly number[],
): Promise<void> => {
  if (ids.length === 0) return;

  const rows = await db
    .select({ id: core_tags.id })
    .from(core_tags)
    .where(
      and(
        inArray(core_tags.id, [...ids]),
        inArray(core_tags.status, [...ASSIGNABLE_STATUSES]),
      ),
    )
    // In id order like the vocabulary's own locks, so a merge cannot deadlock
    // with this.
    .orderBy(asc(core_tags.id))
    .for("share");
  const found = new Set(rows.map(row => row.id));
  const missing = ids.filter(id => !found.has(id));
  if (missing.length > 0) {
    throw new ContentTagAssignmentError({ contentTypeId, ids: missing });
  }
};

/**
 * The active tags of many records of one content type, in each record's
 * order, keyed by the record's canonical id key. One query, whatever the
 * number of records. `includePending` adds suggestions waiting for staff -
 * what the author edits, never what readers see.
 */
export const readContentTags = async (
  db: ContentDatabase,
  contentTypeId: string,
  itemKeys: readonly string[],
  { includePending = false }: { includePending?: boolean } = {},
): Promise<Map<string, ContentTagSummary[]>> => {
  const byItem = new Map<string, ContentTagSummary[]>();
  if (itemKeys.length === 0) return byItem;

  const rows = await db
    .select({
      id: core_tags.id,
      itemId: core_content_tags.itemId,
      label: core_tags.label,
      slug: core_tags.slug,
    })
    .from(core_content_tags)
    .innerJoin(core_tags, eq(core_tags.id, core_content_tags.tagId))
    .where(
      and(
        eq(core_content_tags.contentTypeId, contentTypeId),
        inArray(core_content_tags.itemId, [...new Set(itemKeys)]),
        includePending
          ? inArray(core_tags.status, [...ASSIGNABLE_STATUSES])
          : eq(core_tags.status, "active"),
      ),
    )
    .orderBy(
      asc(core_content_tags.itemId),
      asc(core_content_tags.position),
      asc(core_tags.id),
    );

  for (const { itemId, ...tag } of rows) {
    const list = byItem.get(itemId);
    if (list) list.push(tag);
    else byItem.set(itemId, [tag]);
  }

  return byItem;
};

/**
 * Replaces a record's active and pending tags with `ids`, in that order,
 * inside the caller's transaction. Associations with archived tags are kept,
 * so restoring a tag brings it back where it was.
 *
 * The low-level write of a script that keeps its own rules: it checks neither
 * the ids nor the limit. Check the limit with `contentTagLimitOf` first.
 */
export const writeContentTags = async (
  tx: ContentDatabase,
  {
    contentTypeId,
    ids,
    itemKey,
  }: { contentTypeId: string; ids: readonly number[]; itemKey: string },
): Promise<void> => {
  const current = await tx
    .select({ tagId: core_content_tags.tagId })
    .from(core_content_tags)
    .innerJoin(core_tags, eq(core_tags.id, core_content_tags.tagId))
    .where(
      and(
        eq(core_content_tags.contentTypeId, contentTypeId),
        eq(core_content_tags.itemId, itemKey),
        inArray(core_tags.status, [...ASSIGNABLE_STATUSES]),
      ),
    );

  const before = current.map(row => row.tagId);
  // Replace the editable set in one go: drop it, then write the new order.
  // Archived associations are not in `before`, so they stay.
  if (before.length > 0) {
    await tx
      .delete(core_content_tags)
      .where(
        and(
          eq(core_content_tags.contentTypeId, contentTypeId),
          eq(core_content_tags.itemId, itemKey),
          inArray(core_content_tags.tagId, before),
        ),
      );
  }
  if (ids.length > 0) {
    await tx.insert(core_content_tags).values(
      ids.map((tagId, position) => ({
        contentTypeId,
        itemId: itemKey,
        position,
        tagId,
      })),
    );
  }
};

/** Removes every tag association of the given records - what purging them means. */
export const deleteContentTags = async (
  tx: ContentDatabase,
  contentTypeId: string,
  itemKeys: readonly string[],
): Promise<void> => {
  if (itemKeys.length === 0) return;

  await tx
    .delete(core_content_tags)
    .where(
      and(
        eq(core_content_tags.contentTypeId, contentTypeId),
        inArray(core_content_tags.itemId, [...itemKeys]),
      ),
    );
};

/**
 * Where each id stands now, for restoring an old revision: an active tag (or
 * a suggestion still waiting for staff) maps to itself, a merged one to the
 * active tag it was merged into (following the chain), anything else to
 * `null`. `includeArchived` lets the chain end at an archived tag too.
 */
export const canonicalContentTagIds = async (
  db: ContentDatabase,
  ids: readonly number[],
  { includeArchived = false }: { includeArchived?: boolean } = {},
): Promise<Map<number, null | number>> => {
  const result = new Map<number, null | number>();
  if (ids.length === 0) return result;

  const byId = new Map<
    number,
    { mergedIntoId: null | number; status: string }
  >();
  let wanted = [...new Set(ids)];
  // One query per merge hop. Merges never form a cycle (the service refuses
  // them), and the bound keeps a corrupted chain from looping.
  for (let depth = 0; wanted.length > 0 && depth < 16; depth++) {
    const rows = await db
      .select({
        id: core_tags.id,
        mergedIntoId: core_tags.mergedIntoId,
        status: core_tags.status,
      })
      .from(core_tags)
      .where(inArray(core_tags.id, wanted));
    for (const row of rows) byId.set(row.id, row);
    wanted = rows.flatMap(row =>
      row.status === "merged" &&
      row.mergedIntoId !== null &&
      !byId.has(row.mergedIntoId)
        ? [row.mergedIntoId]
        : [],
    );
  }

  for (const id of ids) {
    let currentId: null | number = id;
    for (let depth = 0; depth < 16; depth++) {
      const row = currentId === null ? undefined : byId.get(currentId);
      if (row?.status !== "merged") break;
      currentId = row.mergedIntoId;
    }
    const row = currentId === null ? undefined : byId.get(currentId);
    result.set(
      id,
      row?.status === "active" ||
        row?.status === "pending" ||
        (includeArchived && row?.status === "archived")
        ? currentId
        : null,
    );
  }

  return result;
};
