import type { SQL } from "drizzle-orm";

import {
  and,
  asc,
  count,
  desc,
  eq,
  ilike,
  inArray,
  isNull,
  ne,
  or,
  sql,
} from "drizzle-orm";

import type { ContentDatabase } from "../../server/service";
import type { ContentTagChoice, ContentTagSummary } from "../../types";
import type { ContentTagStatus } from "../normalize";

import {
  core_content_tags,
  core_tag_aliases,
  core_tags,
} from "../../../database/tags";
import { containsLikePattern } from "../../../lib/api/like-pattern";
import { isUniqueViolation } from "../../../lib/db-errors";
import {
  CONTENT_TAG_LIMITS,
  contentTagKey,
  contentTagLabelIssue,
  contentTagSlug,
  contentTagSlugCandidate,
  normalizeContentTagLabel,
} from "../normalize";
import { canonicalContentTagIds } from "./associations";

/** Why a vocabulary change was refused, as a stable `code`. */
export const CONTENT_TAG_ERROR_CODES = {
  /** Another tag already has this label (after normalization). */
  duplicate: "TAG_DUPLICATE",
  /** The label is empty or longer than the limit. */
  invalidLabel: "TAG_INVALID_LABEL",
  /** A merge names the same tag twice, a merged tag, or a target that is not active. */
  invalidMerge: "TAG_INVALID_MERGE",
  /** The tag does not exist. */
  notFound: "TAG_NOT_FOUND",
  /** The member already has as many suggestions waiting as they may. */
  suggestionLimit: "TAG_SUGGESTION_LIMIT",
  /** The change does not apply to the tag's current status. */
  wrongStatus: "TAG_WRONG_STATUS",
} as const;

export type ContentTagErrorCode =
  (typeof CONTENT_TAG_ERROR_CODES)[keyof typeof CONTENT_TAG_ERROR_CODES];

const STATUS_OF: Record<ContentTagErrorCode, 400 | 404 | 409 | 429> = {
  TAG_DUPLICATE: 409,
  TAG_INVALID_LABEL: 400,
  TAG_INVALID_MERGE: 409,
  TAG_NOT_FOUND: 404,
  TAG_SUGGESTION_LIMIT: 429,
  TAG_WRONG_STATUS: 409,
};

/** A refused vocabulary change. `status` is the HTTP status to answer with. */
export class ContentTagError extends Error {
  constructor(code: ContentTagErrorCode, message: string) {
    super(message);
    this.name = "ContentTagError";
    this.code = code;
    this.status = STATUS_OF[code];
  }

  readonly code: ContentTagErrorCode;
  readonly status: 400 | 404 | 409 | 429;
}

const MAX_SLUG_ATTEMPTS = 50;

const tagSummaryColumns = {
  id: core_tags.id,
  label: core_tags.label,
  slug: core_tags.slug,
};

const cleanLabel = (label: string): string => {
  const issue = contentTagLabelIssue(label);
  if (issue) {
    throw new ContentTagError(
      CONTENT_TAG_ERROR_CODES.invalidLabel,
      issue === "too_long" ? "The label is too long." : "The label is empty.",
    );
  }

  return normalizeContentTagLabel(label);
};

/** Whether `slug` is free for `tagId` (or for a new tag). */
const isSlugFree = async (
  tx: ContentDatabase,
  slug: string,
  tagId: null | number,
): Promise<boolean> => {
  const [owner] = await tx
    .select({ id: core_tags.id })
    .from(core_tags)
    .where(
      and(
        eq(core_tags.slug, slug),
        tagId === null ? undefined : ne(core_tags.id, tagId),
      ),
    )
    .limit(1);
  if (owner) return false;

  const [alias] = await tx
    .select({ tagId: core_tag_aliases.tagId })
    .from(core_tag_aliases)
    .where(eq(core_tag_aliases.slug, slug))
    .limit(1);

  return !alias || alias.tagId === tagId;
};

/**
 * The first free slug for a label: the base, then `base-2`, `base-3`, ... -
 * deterministic for the same vocabulary, whatever order the requests race in.
 */
const freeSlug = async (
  tx: ContentDatabase,
  label: string,
  tagId: null | number,
  from = 1,
): Promise<{ attempt: number; slug: string }> => {
  const base = contentTagSlug(label);
  for (let attempt = from; attempt <= MAX_SLUG_ATTEMPTS; attempt++) {
    const slug = contentTagSlugCandidate(base, attempt);
    if (await isSlugFree(tx, slug, tagId)) return { attempt, slug };
  }

  throw new ContentTagError(
    CONTENT_TAG_ERROR_CODES.duplicate,
    "Too many tags share this label's address.",
  );
};

export interface ContentTagWriteResult {
  /** `false` when an existing tag with the same normalized label was returned. */
  created: boolean;
  tag: ContentTagSummary & { status: ContentTagStatus };
}

const tagByKey = async (tx: ContentDatabase, key: string) => {
  const [row] = await tx
    .select({
      ...tagSummaryColumns,
      mergedIntoId: core_tags.mergedIntoId,
      status: core_tags.status,
    })
    .from(core_tags)
    .where(eq(core_tags.key, key))
    .limit(1);

  return row;
};

/**
 * Inserts a tag with `status`, or returns the row that already has its key -
 * the unique key decides, not a read before the insert, so two people adding
 * the same label at the same moment get one tag.
 */
const insertContentTag = async (
  tx: ContentDatabase,
  {
    clean,
    key,
    options,
    status,
    userId,
  }: {
    clean: string;
    key: string;
    options?: ContentTagOptions;
    status: "active" | "pending";
    userId: null | number;
  },
): Promise<
  | { created: false; row: NonNullable<Awaited<ReturnType<typeof tagByKey>>> }
  | { created: true; row: ContentTagWriteResult["tag"] }
> => {
  let from = 1;
  for (let round = 0; round < MAX_SLUG_ATTEMPTS; round++) {
    const { attempt, slug } = await freeSlug(tx, clean, null, from);
    // `DO NOTHING` without a target covers both unique indexes: a concurrent
    // create of the same key, or of another label that took this slug.
    const [row] = await tx
      .insert(core_tags)
      .values({
        createdBy: userId,
        key,
        label: clean,
        recommended: options?.recommended ?? false,
        roleIds: options?.roleIds ?? null,
        slug,
        status,
      })
      .onConflictDoNothing()
      .returning({ ...tagSummaryColumns, status: core_tags.status });
    if (row) return { created: true, row };

    const raced = await tagByKey(tx, key);
    if (raced) return { created: false, row: raced };
    from = attempt + 1;
  }

  throw new ContentTagError(
    CONTENT_TAG_ERROR_CODES.duplicate,
    "Too many tags share this label's address.",
  );
};

/** What staff set on a tag beside its label. */
export interface ContentTagOptions {
  /** List it first in the author's picker. */
  recommended?: boolean;
  /** Roles whose members may add it; `null` lets everyone. */
  roleIds?: null | number[];
}

const cleanRoleIds = (roleIds: null | readonly number[] | undefined) =>
  roleIds ? [...new Set(roleIds)].sort((a, b) => a - b) : null;

/**
 * Adds a tag to the vocabulary, or returns the one that already has the
 * same normalized label (`created: false`) - so `PostgreSQL`, `postgresql`
 * and a full-width variant are one tag, even when two staff create them at
 * the same moment. A member's suggestion waiting under that label is returned
 * as it is (`status: "pending"`): approve it instead.
 *
 * @throws {ContentTagError} `TAG_INVALID_LABEL` for an empty or too long label.
 */
export const createContentTag = async (
  tx: ContentDatabase,
  {
    label,
    options,
    userId,
  }: { label: string; options?: ContentTagOptions; userId: null | number },
): Promise<ContentTagWriteResult> => {
  const clean = cleanLabel(label);
  const key = contentTagKey(clean);
  const normalized = options && {
    ...options,
    roleIds: cleanRoleIds(options.roleIds),
  };

  const found = await tagByKey(tx, key);
  const { created, row } = found
    ? { created: false, row: found }
    : await insertContentTag(tx, {
        clean,
        key,
        options: normalized,
        status: "active",
        userId,
      });

  return {
    created,
    tag: { id: row.id, label: row.label, slug: row.slug, status: row.status },
  };
};

/** The result of a member's suggestion. */
export interface ContentTagSuggestionResult {
  /** `true` when this call added a new suggestion. */
  created: boolean;
  tag: ContentTagSummary & {
    /** `pending` until staff approve it; `active` when the label already was a tag. */
    status: "active" | "pending";
  };
}

/**
 * A member's suggestion for a label the vocabulary lacks: a `pending` tag that
 * the member's records carry, hidden from readers until staff approve it.
 * A label that is already a tag returns that tag instead - active as it is,
 * a merged one as the tag it was merged into, a waiting suggestion as itself,
 * so two members suggesting the same label share one suggestion.
 *
 * @throws {ContentTagError} `TAG_INVALID_LABEL`; `TAG_WRONG_STATUS` when staff
 * archived the label; `TAG_SUGGESTION_LIMIT` when the member already has
 * {@link CONTENT_TAG_LIMITS.maxPendingSuggestionsPerMember} suggestions waiting.
 */
export const suggestContentTag = async (
  tx: ContentDatabase,
  { label, userId }: { label: string; userId: number },
): Promise<ContentTagSuggestionResult> => {
  const clean = cleanLabel(label);
  const key = contentTagKey(clean);

  const settle = async (
    found: NonNullable<Awaited<ReturnType<typeof tagByKey>>>,
  ): Promise<ContentTagSuggestionResult> => {
    const summary = { id: found.id, label: found.label, slug: found.slug };
    if (found.status === "active" || found.status === "pending") {
      return { created: false, tag: { ...summary, status: found.status } };
    }
    if (found.status === "merged") {
      const target = (await canonicalContentTagIds(tx, [found.id])).get(
        found.id,
      );
      const [row] =
        target === null || target === undefined
          ? []
          : await tx
              .select(tagSummaryColumns)
              .from(core_tags)
              .where(
                and(eq(core_tags.id, target), eq(core_tags.status, "active")),
              )
              .limit(1);
      if (row) return { created: false, tag: { ...row, status: "active" } };
    }

    throw new ContentTagError(
      CONTENT_TAG_ERROR_CODES.wrongStatus,
      "Staff retired this tag.",
    );
  };

  // One suggestion per member at a time, so parallel requests cannot pass the
  // limit together.
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtext(${`tag-suggestions:${userId}`}))`,
  );

  const found = await tagByKey(tx, key);
  if (found) return await settle(found);

  const [{ waiting }] = await tx
    .select({ waiting: count() })
    .from(core_tags)
    .where(
      and(eq(core_tags.createdBy, userId), eq(core_tags.status, "pending")),
    );
  if (waiting >= CONTENT_TAG_LIMITS.maxPendingSuggestionsPerMember) {
    throw new ContentTagError(
      CONTENT_TAG_ERROR_CODES.suggestionLimit,
      "You already have as many tag suggestions waiting as you can.",
    );
  }

  const { created, row } = await insertContentTag(tx, {
    clean,
    key,
    status: "pending",
    userId,
  });
  if (!created) return await settle(row);

  return {
    created: true,
    tag: { id: row.id, label: row.label, slug: row.slug, status: "pending" },
  };
};

const lockTags = async (tx: ContentDatabase, ids: readonly number[]) =>
  await tx
    .select({
      ...tagSummaryColumns,
      createdBy: core_tags.createdBy,
      key: core_tags.key,
      mergedIntoId: core_tags.mergedIntoId,
      recommended: core_tags.recommended,
      roleIds: core_tags.roleIds,
      status: core_tags.status,
    })
    .from(core_tags)
    .where(inArray(core_tags.id, [...ids]))
    // Always in id order, so two merges over the same pair cannot deadlock.
    .orderBy(asc(core_tags.id))
    .for("update");

const requireTag = async (tx: ContentDatabase, id: number) => {
  const [row] = await lockTags(tx, [id]);
  if (!row) {
    throw new ContentTagError(
      CONTENT_TAG_ERROR_CODES.notFound,
      "The tag does not exist.",
    );
  }

  return row;
};

/**
 * Renames a tag - a suggestion too, to fix it before approving. A new slug
 * keeps the old one as an alias, so shared links still resolve; a label that
 * only changes case keeps its slug.
 *
 * @throws {ContentTagError} `TAG_DUPLICATE` when another tag has the label,
 * `TAG_WRONG_STATUS` for a merged tag, `TAG_NOT_FOUND`.
 */
export const renameContentTag = async (
  tx: ContentDatabase,
  { id, label }: { id: number; label: string },
): Promise<{
  before: ContentTagSummary;
  changed: boolean;
  tag: ContentTagSummary;
}> => {
  const current = await requireTag(tx, id);
  if (current.status === "merged") {
    throw new ContentTagError(
      CONTENT_TAG_ERROR_CODES.wrongStatus,
      "A merged tag cannot be renamed.",
    );
  }
  const clean = cleanLabel(label);
  const key = contentTagKey(clean);
  const before = { id, label: current.label, slug: current.slug };
  if (clean === current.label) return { before, changed: false, tag: before };

  if (key !== current.key) {
    const [other] = await tx
      .select({ id: core_tags.id })
      .from(core_tags)
      .where(and(eq(core_tags.key, key), ne(core_tags.id, id)))
      .limit(1);
    if (other) {
      throw new ContentTagError(
        CONTENT_TAG_ERROR_CODES.duplicate,
        "Another tag already has this label.",
      );
    }
  }

  let slug = current.slug;
  if (contentTagSlug(clean) !== contentTagSlug(current.label)) {
    ({ slug } = await freeSlug(tx, clean, id));
    // The new slug may be one of this tag's own old aliases: it becomes
    // canonical again, and the slug it replaces becomes the alias.
    await tx
      .delete(core_tag_aliases)
      .where(
        and(eq(core_tag_aliases.slug, slug), eq(core_tag_aliases.tagId, id)),
      );
    // A suggestion's slug was never public: nothing links to it.
    if (current.status !== "pending" && slug !== current.slug) {
      await tx
        .insert(core_tag_aliases)
        .values({ slug: current.slug, tagId: id })
        .onConflictDoNothing();
    }
  }

  try {
    const [row] = await tx
      .update(core_tags)
      .set({ key, label: clean, slug })
      .where(eq(core_tags.id, id))
      .returning(tagSummaryColumns);

    return { before, changed: true, tag: row };
  } catch (error) {
    // Another request took the label or its slug after the checks above.
    if (!isUniqueViolation(error)) throw error;

    throw new ContentTagError(
      CONTENT_TAG_ERROR_CODES.duplicate,
      "Another tag already has this label.",
    );
  }
};

/**
 * Archives (`archived: true`) or restores a tag. Archived tags disappear from
 * the picker, record chips and suggestions; their associations stay, so
 * restoring brings them back exactly where they were.
 */
export const setContentTagArchived = async (
  tx: ContentDatabase,
  { archived, id }: { archived: boolean; id: number },
): Promise<{ changed: boolean; tag: ContentTagSummary }> => {
  const current = await requireTag(tx, id);
  const tag = { id, label: current.label, slug: current.slug };
  if (current.status === "merged" || current.status === "pending") {
    throw new ContentTagError(
      CONTENT_TAG_ERROR_CODES.wrongStatus,
      current.status === "merged"
        ? "A merged tag cannot be archived or restored."
        : "Approve or reject a suggested tag instead.",
    );
  }
  const next: ContentTagStatus = archived ? "archived" : "active";
  if (current.status === next) return { changed: false, tag };

  await tx.update(core_tags).set({ status: next }).where(eq(core_tags.id, id));

  return { changed: true, tag };
};

const requirePending = async (tx: ContentDatabase, id: number) => {
  const current = await requireTag(tx, id);
  if (current.status !== "pending") {
    throw new ContentTagError(
      CONTENT_TAG_ERROR_CODES.wrongStatus,
      "Only a suggested tag waits for approval.",
    );
  }

  return {
    suggestedBy: current.createdBy,
    tag: { id, label: current.label, slug: current.slug },
  };
};

/**
 * Approves a member's suggestion: the tag joins the vocabulary, and the
 * records that suggested it show it from now on - their search documents
 * still need re-stamping, which the caller queues.
 *
 * @throws {ContentTagError} `TAG_WRONG_STATUS` unless the tag is `pending`,
 * `TAG_NOT_FOUND`.
 */
export const approveContentTag = async (
  tx: ContentDatabase,
  { id }: { id: number },
): Promise<{ suggestedBy: null | number; tag: ContentTagSummary }> => {
  const pending = await requirePending(tx, id);
  await tx
    .update(core_tags)
    .set({ status: "active" })
    .where(eq(core_tags.id, id));

  return pending;
};

/**
 * Rejects a member's suggestion: the tag is deleted, and so is every record's
 * association with it. Readers never saw it, so nothing they read changes.
 *
 * @throws {ContentTagError} `TAG_WRONG_STATUS` unless the tag is `pending`,
 * `TAG_NOT_FOUND`.
 */
export const rejectContentTag = async (
  tx: ContentDatabase,
  { id }: { id: number },
): Promise<{
  records: number;
  suggestedBy: null | number;
  tag: ContentTagSummary;
}> => {
  const pending = await requirePending(tx, id);
  const [{ records }] = await tx
    .select({ records: count() })
    .from(core_content_tags)
    .where(eq(core_content_tags.tagId, id));
  await tx.delete(core_tags).where(eq(core_tags.id, id));

  return { ...pending, records };
};

/**
 * Sets whether a tag is recommended and which roles may add it. Neither
 * changes what readers see, so nothing is re-indexed.
 *
 * @throws {ContentTagError} `TAG_WRONG_STATUS` for a merged tag, `TAG_NOT_FOUND`.
 */
export const setContentTagOptions = async (
  tx: ContentDatabase,
  { id, options }: { id: number; options: ContentTagOptions },
): Promise<{
  after: { recommended: boolean; roleIds: null | number[] };
  before: { recommended: boolean; roleIds: null | number[] };
  changed: boolean;
}> => {
  const current = await requireTag(tx, id);
  if (current.status === "merged") {
    throw new ContentTagError(
      CONTENT_TAG_ERROR_CODES.wrongStatus,
      "A merged tag cannot change.",
    );
  }
  const before = {
    recommended: current.recommended,
    roleIds: cleanRoleIds(current.roleIds),
  };
  const after = {
    recommended: options.recommended ?? before.recommended,
    roleIds:
      options.roleIds === undefined
        ? before.roleIds
        : cleanRoleIds(options.roleIds),
  };
  const changed =
    after.recommended !== before.recommended ||
    JSON.stringify(after.roleIds) !== JSON.stringify(before.roleIds);
  if (changed) {
    await tx.update(core_tags).set(after).where(eq(core_tags.id, id));
  }

  return { after, before, changed };
};

/**
 * Starts merging `sourceId` into `targetId`: the source becomes `merged` and
 * points at the target, so its links and search filters resolve to the target
 * at once. Moving its associations is a separate, bounded job
 * ({@link moveMergedContentTags}); until it finishes the source reports them as
 * `pendingMerge`.
 *
 * Both rows are locked in id order, so two merges over the same pair - or a
 * merge into a tag that is itself being merged - serialize, and the second one
 * sees the first's result and is refused. A merge can therefore never form a
 * cycle.
 *
 * @throws {ContentTagError} `TAG_INVALID_MERGE`, `TAG_NOT_FOUND`.
 */
export const startContentTagMerge = async (
  tx: ContentDatabase,
  { sourceId, targetId }: { sourceId: number; targetId: number },
): Promise<{
  source: ContentTagSummary & { status: ContentTagStatus };
  target: ContentTagSummary;
}> => {
  if (sourceId === targetId) {
    throw new ContentTagError(
      CONTENT_TAG_ERROR_CODES.invalidMerge,
      "A tag cannot be merged into itself.",
    );
  }
  const rows = await lockTags(tx, [sourceId, targetId]);
  const source = rows.find(row => row.id === sourceId);
  const target = rows.find(row => row.id === targetId);
  if (!source || !target) {
    throw new ContentTagError(
      CONTENT_TAG_ERROR_CODES.notFound,
      "The tag does not exist.",
    );
  }
  if (source.status === "merged" || target.status !== "active") {
    throw new ContentTagError(
      CONTENT_TAG_ERROR_CODES.invalidMerge,
      "Merge an active or archived tag into an active one.",
    );
  }

  await tx
    .update(core_tags)
    .set({ mergedIntoId: targetId, status: "merged" })
    .where(eq(core_tags.id, sourceId));

  return {
    source: {
      id: source.id,
      label: source.label,
      slug: source.slug,
      // What it was before the merge: a suggestion stops waiting for staff.
      status: source.status,
    },
    target: { id: target.id, label: target.label, slug: target.slug },
  };
};

/** One record a tag change touched. */
export interface ContentTaggedItem {
  contentTypeId: string;
  itemId: string;
}

/**
 * Moves up to `limit` of a merged tag's associations to the tag it now
 * resolves to, in one transaction: an item that already has the target keeps
 * one association, at its own position. Idempotent - a retry after a
 * failure moves what is left. Returns the items it moved and whether more wait.
 */
export const moveMergedContentTags = async (
  tx: ContentDatabase,
  { limit, sourceId }: { limit: number; sourceId: number },
): Promise<{ hasMore: boolean; items: ContentTaggedItem[] }> => {
  // An archived target keeps its associations, so it still takes these: nothing
  // queues the move again when staff restore it.
  const targetId = (
    await canonicalContentTagIds(tx, [sourceId], { includeArchived: true })
  ).get(sourceId);
  const [source] = await tx
    .select({ status: core_tags.status })
    .from(core_tags)
    .where(eq(core_tags.id, sourceId))
    .limit(1);
  if (
    source?.status !== "merged" ||
    targetId === null ||
    targetId === undefined
  ) {
    return { hasMore: false, items: [] };
  }

  const rows = await tx
    .select({
      contentTypeId: core_content_tags.contentTypeId,
      itemId: core_content_tags.itemId,
      position: core_content_tags.position,
    })
    .from(core_content_tags)
    .where(eq(core_content_tags.tagId, sourceId))
    .orderBy(
      asc(core_content_tags.contentTypeId),
      asc(core_content_tags.itemId),
    )
    .limit(limit + 1)
    .for("update");
  const batch = rows.slice(0, limit);
  if (batch.length === 0) return { hasMore: false, items: [] };

  // An item that already carries the target keeps that association and its
  // position; the source's is simply dropped below.
  await tx
    .insert(core_content_tags)
    .values(batch.map(row => ({ ...row, tagId: targetId })))
    .onConflictDoNothing({
      target: [
        core_content_tags.contentTypeId,
        core_content_tags.itemId,
        core_content_tags.tagId,
      ],
    });
  for (const [contentTypeId, keys] of groupByType(batch)) {
    // One connection: a transaction runs its queries in order anyway.
    // react-doctor-disable-next-line react-doctor/async-await-in-loop
    await tx
      .delete(core_content_tags)
      .where(
        and(
          eq(core_content_tags.tagId, sourceId),
          eq(core_content_tags.contentTypeId, contentTypeId),
          inArray(core_content_tags.itemId, keys),
        ),
      );
  }

  return {
    hasMore: rows.length > limit,
    items: batch.map(({ contentTypeId, itemId }) => ({
      contentTypeId,
      itemId,
    })),
  };
};

const groupByType = (
  rows: readonly ContentTaggedItem[],
): Map<string, string[]> => {
  const byType = new Map<string, string[]>();
  for (const row of rows) {
    const keys = byType.get(row.contentTypeId);
    if (keys) keys.push(row.itemId);
    else byType.set(row.contentTypeId, [row.itemId]);
  }

  return byType;
};

/**
 * The records carrying a tag, `limit` at a time after `after`, in a stable
 * order - for reindexing them after a rename, archive or restore.
 */
export const contentTaggedItems = async (
  db: ContentDatabase,
  {
    after,
    limit,
    tagId,
  }: { after?: ContentTaggedItem; limit: number; tagId: number },
): Promise<ContentTaggedItem[]> =>
  await db
    .select({
      contentTypeId: core_content_tags.contentTypeId,
      itemId: core_content_tags.itemId,
    })
    .from(core_content_tags)
    .where(
      and(
        eq(core_content_tags.tagId, tagId),
        after
          ? sql`(${core_content_tags.contentTypeId}, ${core_content_tags.itemId}) > (${after.contentTypeId}, ${after.itemId})`
          : undefined,
      ),
    )
    .orderBy(
      asc(core_content_tags.contentTypeId),
      asc(core_content_tags.itemId),
    )
    .limit(limit);

export interface ContentTagSlugResolution {
  /** Requested slugs that name no usable tag (unknown, archived or merged into one). */
  missing: string[];
  /** The tags the slugs resolved to, deduplicated, in request order. */
  tags: ContentTagSummary[];
}

/**
 * Resolves the slugs of a shared `?tags=` link to active tags: a current slug,
 * an old slug kept as an alias, or a merged tag's slug (followed to the tag it
 * was merged into). Two slugs of one tag resolve once.
 */
export const resolveContentTagSlugs = async (
  db: ContentDatabase,
  slugs: readonly string[],
): Promise<ContentTagSlugResolution> => {
  if (slugs.length === 0) return { missing: [], tags: [] };

  const [own, aliases] = await Promise.all([
    db
      .select({ id: core_tags.id, slug: core_tags.slug })
      .from(core_tags)
      .where(inArray(core_tags.slug, [...slugs])),
    db
      .select({ id: core_tag_aliases.tagId, slug: core_tag_aliases.slug })
      .from(core_tag_aliases)
      .where(inArray(core_tag_aliases.slug, [...slugs])),
  ]);
  const idOf = new Map<string, number>();
  for (const row of aliases) idOf.set(row.slug, row.id);
  // A current slug wins over an alias that names the same text.
  for (const row of own) idOf.set(row.slug, row.id);

  const canonical = await canonicalContentTagIds(db, [...idOf.values()]);
  const activeIds = [
    ...new Set(
      [...canonical.values()].filter((id): id is number => id !== null),
    ),
  ];
  const active =
    activeIds.length === 0
      ? []
      : await db
          .select(tagSummaryColumns)
          .from(core_tags)
          // A suggestion waiting for staff is nobody's filter yet.
          .where(
            and(
              inArray(core_tags.id, activeIds),
              eq(core_tags.status, "active"),
            ),
          );
  const byId = new Map(active.map(row => [row.id, row]));

  const tags: ContentTagSummary[] = [];
  const missing: string[] = [];
  for (const slug of slugs) {
    const id = idOf.get(slug);
    const resolved = id === undefined ? null : (canonical.get(id) ?? null);
    const tag = resolved === null ? undefined : byId.get(resolved);
    if (!tag) {
      missing.push(slug);
      continue;
    }
    if (!tags.some(entry => entry.id === tag.id)) tags.push(tag);
  }

  return { missing, tags };
};

/**
 * Active tags whose label contains `term` (all of them without one) - what an
 * author picks from: the closest first, then the ones staff recommend, then
 * by label. `roleIds` are the author's roles: a tag only some roles may add
 * is left out unless one of them is the author's; `null` skips that check
 * (a root admin). Pass `exclude` to leave out the tags already chosen.
 */
export const searchContentTagVocabulary = async (
  db: ContentDatabase,
  {
    exclude = [],
    limit,
    roleIds,
    term,
  }: {
    exclude?: readonly number[];
    limit: number;
    roleIds: null | readonly number[];
    term?: string;
  },
): Promise<ContentTagChoice[]> => {
  const key = term ? contentTagKey(term) : "";
  const matches: SQL | undefined =
    key === "" ? undefined : ilike(core_tags.key, containsLikePattern(key));
  const allowed: SQL | undefined =
    roleIds === null
      ? undefined
      : or(
          isNull(core_tags.roleIds),
          sql`${core_tags.roleIds} && ${sql.param([...roleIds])}::integer[]`,
        );

  const rows = await db
    .select({
      ...tagSummaryColumns,
      recommended: core_tags.recommended,
      roleIds: core_tags.roleIds,
    })
    .from(core_tags)
    .where(
      and(
        eq(core_tags.status, "active"),
        matches,
        allowed,
        exclude.length > 0
          ? sql`${core_tags.id} <> ALL(${sql.param([...exclude])}::integer[])`
          : undefined,
      ),
    )
    .orderBy(
      ...(key === ""
        ? []
        : [
            desc(sql`${core_tags.key} = ${key}`),
            desc(sql`starts_with(${core_tags.key}, ${key})`),
          ]),
      desc(core_tags.recommended),
      asc(core_tags.label),
      asc(core_tags.id),
    )
    .limit(limit);

  return rows.map(({ recommended, roleIds: restrictedTo, ...tag }) => ({
    ...tag,
    ...(recommended ? { recommended } : {}),
    ...(restrictedTo === null ? {} : { restricted: true }),
  }));
};

/** Whether the vocabulary holds any active tag. */
export const hasActiveContentTags = async (
  db: ContentDatabase,
): Promise<boolean> => {
  const [row] = await db
    .select({ id: core_tags.id })
    .from(core_tags)
    .where(eq(core_tags.status, "active"))
    .limit(1);

  return row !== undefined;
};

export type ContentTagAdminStatusFilter =
  | "active"
  | "all"
  | "archived"
  | "merged"
  | "pending";

/**
 * One page of the vocabulary for AdminCP: label search, status filter, usage
 * and pending merge counts, aliases and the merge target, and how many
 * suggestions wait over the whole vocabulary. Counts come from the tag index,
 * one grouped query for the page. Suggestions list the newest first.
 */
export const listContentTagsAdmin = async (
  db: ContentDatabase,
  {
    page,
    pageSize,
    search,
    status,
  }: {
    page: number;
    pageSize: number;
    search?: string;
    status: ContentTagAdminStatusFilter;
  },
) => {
  const key = search ? contentTagKey(search) : "";
  const where = and(
    status === "all" ? undefined : eq(core_tags.status, status),
    key === ""
      ? undefined
      : or(
          ilike(core_tags.key, containsLikePattern(key)),
          ilike(core_tags.slug, containsLikePattern(key)),
        ),
  );

  const [[{ total }], [{ pending }], rows] = await Promise.all([
    db.select({ total: count() }).from(core_tags).where(where),
    db
      .select({ pending: count() })
      .from(core_tags)
      .where(eq(core_tags.status, "pending")),
    db
      .select({
        ...tagSummaryColumns,
        createdAt: core_tags.createdAt,
        createdBy: core_tags.createdBy,
        mergedIntoId: core_tags.mergedIntoId,
        recommended: core_tags.recommended,
        roleIds: core_tags.roleIds,
        status: core_tags.status,
        updatedAt: core_tags.updatedAt,
      })
      .from(core_tags)
      .where(where)
      .orderBy(
        ...(status === "pending"
          ? [desc(core_tags.createdAt)]
          : [asc(core_tags.label)]),
        asc(core_tags.id),
      )
      .limit(pageSize)
      .offset((page - 1) * pageSize),
  ]);

  if (rows.length === 0) return { pending, tags: [], total };

  const ids = rows.map(row => row.id);
  const mergedIds = rows.flatMap(row =>
    row.mergedIntoId === null ? [] : [row.mergedIntoId],
  );
  const [usage, aliases, targets] = await Promise.all([
    db
      .select({ tagId: core_content_tags.tagId, total: count() })
      .from(core_content_tags)
      .where(inArray(core_content_tags.tagId, ids))
      .groupBy(core_content_tags.tagId),
    db
      .select({ slug: core_tag_aliases.slug, tagId: core_tag_aliases.tagId })
      .from(core_tag_aliases)
      .where(inArray(core_tag_aliases.tagId, ids))
      .orderBy(asc(core_tag_aliases.createdAt)),
    mergedIds.length === 0
      ? Promise.resolve<ContentTagSummary[]>([])
      : db
          .select(tagSummaryColumns)
          .from(core_tags)
          .where(inArray(core_tags.id, mergedIds)),
  ]);
  const usageOf = new Map(usage.map(row => [row.tagId, row.total]));
  const targetOf = new Map(targets.map(row => [row.id, row]));

  return {
    tags: rows.map(({ mergedIntoId, ...row }) => {
      const used = usageOf.get(row.id) ?? 0;

      return {
        ...row,
        aliases: aliases
          .filter(alias => alias.tagId === row.id)
          .map(alias => alias.slug),
        mergedInto:
          mergedIntoId === null ? null : (targetOf.get(mergedIntoId) ?? null),
        pendingMerge: row.status === "merged" ? used : 0,
        usage: row.status === "merged" ? 0 : used,
      };
    }),
    pending,
    total,
  };
};

/** How many records carry each tag, for a merge preview. */
export const contentTagUsage = async (
  db: ContentDatabase,
  ids: readonly number[],
): Promise<Map<number, number>> => {
  const rows = await db
    .select({ tagId: core_content_tags.tagId, total: count() })
    .from(core_content_tags)
    .where(inArray(core_content_tags.tagId, [...ids]))
    .groupBy(core_content_tags.tagId);

  return new Map(rows.map(row => [row.tagId, row.total]));
};
