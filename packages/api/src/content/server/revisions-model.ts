import type { Context } from "hono";

import { and, desc, eq, isNull, lt, lte, notInArray, sql } from "drizzle-orm";

import type { ContentId } from "../ids";
import type {
  ContentActor,
  ContentAnyRevisionSnapshot,
  ContentRevisionDetail,
  ContentRevisionMeta,
  ContentRevisionOperation,
  ContentRevisionSnapshot,
} from "../revisions";
import type { AnyContentTypeDefinition } from "../types";
import type { ContentDatabase } from "./service";

import {
  core_content_file_refs,
  core_content_revisions,
} from "../../database/content";
import { core_roles } from "../../database/roles";
import { core_users } from "../../database/users";
import { contentIdKey } from "../ids";

export interface ContentRevisionCaptureInput<
  TSnapshot = ContentRevisionSnapshot,
> {
  actor: ContentActor;
  changedFields: readonly string[];

  fileIds?: readonly number[];
  itemId: ContentId;
  operation: ContentRevisionOperation;
  restoredFromRevisionId?: number;
  snapshot: TSnapshot;
  /** The version the record holds after the mutation. */
  version: number;
}

export interface ContentRevisionsModel<TSnapshot = ContentRevisionSnapshot> {
  capture: (
    tx: ContentDatabase,
    input: ContentRevisionCaptureInput<TSnapshot>,
  ) => Promise<number>;
  findById: (
    itemId: ContentId,
    revisionId: number,
    tx?: ContentDatabase,
  ) => Promise<ContentRevisionDetail<TSnapshot> | null>;

  latest: (
    itemId: ContentId,
    tx?: ContentDatabase,
  ) => Promise<ContentRevisionMeta | null>;
  /** Newest first. Metadata only - a snapshot is loaded on demand. */
  list: (
    itemId: ContentId,
    args?: { cursor?: number; limit?: number },
  ) => Promise<ContentRevisionPage>;
}

export interface ContentRevisionPage {
  edges: ContentRevisionMeta[];
  pageInfo: {
    endCursor: null | number;
    hasNextPage: boolean;
  };
}

export const CONTENT_REVISIONS_DEFAULT_PAGE_SIZE = 25;
export const CONTENT_REVISIONS_MAX_PAGE_SIZE = 100;

const revisionValues = <TSnapshot>(
  input: ContentRevisionCaptureInput<TSnapshot>,
  contentTypeId: string,
  pluginId: string,
  languageId: null | number,
) => ({
  actorType: input.actor.type,
  actorUserId: input.actor.userId,
  changedFields: [...input.changedFields],
  contentTypeId,
  itemId: contentIdKey(input.itemId),
  languageId,
  operation: input.operation,
  pluginId,
  restoredFromRevisionId: input.restoredFromRevisionId ?? null,
  snapshot: input.snapshot as ContentAnyRevisionSnapshot,
  version: input.version,
});

/**
 * Initial revisions of distinct, newly inserted records. There is no older
 * version to prune. Match by record id even if RETURNING reorders rows.
 */
export const captureInitialRevisions = async (
  tx: ContentDatabase,
  contentTypeId: string,
  pluginId: string,
  inputs: ContentRevisionCaptureInput[],
): Promise<number[]> => {
  if (!inputs.length) return [];
  const t = core_content_revisions;
  const rows = await tx
    .insert(t)
    .values(
      inputs.map(input => revisionValues(input, contentTypeId, pluginId, null)),
    )
    .returning({ id: t.id, itemId: t.itemId });

  const ids = new Map(rows.map(row => [row.itemId, row.id]));
  const revisionIds = inputs.map(input => {
    const id = ids.get(contentIdKey(input.itemId));
    if (id === undefined) throw new Error("Missing initial revision.");

    return id;
  });
  const pins = inputs.flatMap((input, index) =>
    [...new Set(input.fileIds ?? [])].map(fileId => ({
      fileId,
      revisionId: revisionIds[index],
    })),
  );
  for (let start = 0; start < pins.length; start += 5000) {
    await tx
      .insert(core_content_file_refs)
      .values(pins.slice(start, start + 5000));
  }

  return revisionIds;
};

export const createContentRevisionsModel = <
  TSnapshot = ContentRevisionSnapshot,
>({
  c,
  definition,
  languageId = null,
  pluginId,
}: {
  c: Context;
  definition: AnyContentTypeDefinition;
  /** `null` for the shared history, a `core_languages.id` for one locale's. */
  languageId?: null | number;
  pluginId: string;
}): ContentRevisionsModel<TSnapshot> => {
  const contentTypeId = definition.id;
  const retention = definition.editorial.revisions.retention;

  /** The scope predicate. Not optional anywhere, which is the point. */
  const scope = (itemId: ContentId) =>
    and(
      eq(core_content_revisions.pluginId, pluginId),
      eq(core_content_revisions.contentTypeId, contentTypeId),
      eq(core_content_revisions.itemId, contentIdKey(itemId)),
      // `IS NULL`: an equality against `null` matches nothing in SQL.
      languageId === null
        ? isNull(core_content_revisions.languageId)
        : eq(core_content_revisions.languageId, languageId),
    );

  const metaSelection = {
    actorName: core_users.name,
    actorRoleColor: core_roles.color,
    actorRolePrefix: core_roles.prefix,
    actorType: core_content_revisions.actorType,
    actorUserId: core_content_revisions.actorUserId,
    changedFields: core_content_revisions.changedFields,
    createdAt: core_content_revisions.createdAt,
    id: core_content_revisions.id,
    operation: core_content_revisions.operation,
    restoredFromRevisionId: core_content_revisions.restoredFromRevisionId,
    version: core_content_revisions.version,
  };

  return {
    capture: async (tx, input) => {
      const [row] = await tx
        .insert(core_content_revisions)
        .values(revisionValues(input, contentTypeId, pluginId, languageId))
        .returning({ id: core_content_revisions.id });

      // Before the prune, and in the same transaction: the pins are what stop a
      // file this snapshot names from being deleted, and a window in which the
      // revision exists unpinned is a window in which it can be broken.
      const fileIds = [...new Set(input.fileIds ?? [])];
      if (fileIds.length > 0) {
        await tx
          .insert(core_content_file_refs)
          .values(fileIds.map(fileId => ({ fileId, revisionId: row.id })));
      }

      // Versions are strictly increasing and unique per record, so "at or below
      // `newVersion - retention`" is exactly the set outside the window: one
      // indexed range delete, in the same transaction. The pruned revisions'
      // file pins go with them by `ON DELETE CASCADE`.
      const keepFrom = input.version - retention;
      if (keepFrom > 0) {
        await tx
          .delete(core_content_revisions)
          .where(
            and(
              scope(input.itemId),
              lte(core_content_revisions.version, keepFrom),
            ),
          );
      }

      return row.id;
    },

    findById: async (itemId, revisionId, tx) => {
      const [row] = await (tx ?? c.get("db"))
        .select({ ...metaSelection, snapshot: core_content_revisions.snapshot })
        .from(core_content_revisions)
        .leftJoin(
          core_users,
          eq(core_content_revisions.actorUserId, core_users.id),
        )
        // LEFT joins: a system revision has no actor and a deleted account no
        // name.
        .leftJoin(core_roles, eq(core_users.roleId, core_roles.id))
        // The revision id is the *last* predicate, not the only one.
        .where(and(scope(itemId), eq(core_content_revisions.id, revisionId)))
        .limit(1);

      // The `languageId` this model was built with settles the snapshot shape,
      // and the scope predicate proved the row matches it.
      return row ? (row as ContentRevisionDetail<TSnapshot>) : null;
    },

    latest: async (itemId, tx) => {
      const [row] = await (tx ?? c.get("db"))
        .select(metaSelection)
        .from(core_content_revisions)
        .leftJoin(
          core_users,
          eq(core_content_revisions.actorUserId, core_users.id),
        )
        // LEFT joins: a system revision has no actor and a deleted account no
        // name.
        .leftJoin(core_roles, eq(core_users.roleId, core_roles.id))
        .where(scope(itemId))
        .orderBy(desc(core_content_revisions.version))
        .limit(1);

      return row ?? null;
    },

    list: async (itemId, { cursor, limit } = {}) => {
      const size = Math.min(
        Math.max(limit ?? CONTENT_REVISIONS_DEFAULT_PAGE_SIZE, 1),
        CONTENT_REVISIONS_MAX_PAGE_SIZE,
      );

      // One LEFT JOIN resolves every author, never one query per row.
      const rows = await c
        .get("db")
        .select(metaSelection)
        .from(core_content_revisions)
        .leftJoin(
          core_users,
          eq(core_content_revisions.actorUserId, core_users.id),
        )
        // LEFT joins: a system revision has no actor and a deleted account no
        // name.
        .leftJoin(core_roles, eq(core_users.roleId, core_roles.id))
        .where(
          cursor === undefined
            ? scope(itemId)
            : // Strictly less than, not `<=`. The cursor is the last version
              // the caller already has, so including it again would repeat one
              // row on every page boundary - and the AdminCP, which appends,
              // would show it twice.
              and(scope(itemId), lt(core_content_revisions.version, cursor)),
        )
        .orderBy(desc(core_content_revisions.version))
        // One extra row tells whether another page exists: cheaper than a
        // COUNT, and it cannot disagree with the rows returned.
        .limit(size + 1);

      const edges = rows.slice(0, size);

      return {
        edges,
        pageInfo: {
          endCursor: edges.at(-1)?.version ?? null,
          hasNextPage: rows.length > size,
        },
      };
    },
  };
};

export const pruneContentRevisions = async ({
  db,
  knownContentTypeIds,
}: {
  db: ContentDatabase;
  knownContentTypeIds: string[];
}): Promise<{ orphaned: number }> => {
  const rows = await db
    .delete(core_content_revisions)
    .where(
      // An empty list genuinely means "no content type keeps history any more".
      // `notInArray` with an empty array is not valid SQL, hence the branch.
      knownContentTypeIds.length === 0
        ? sql`true`
        : notInArray(core_content_revisions.contentTypeId, knownContentTypeIds),
    )
    .returning({ id: core_content_revisions.id });

  return { orphaned: rows.length };
};
