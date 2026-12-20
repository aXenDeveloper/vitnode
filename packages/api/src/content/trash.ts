import { z } from "zod";

import { CONTENT_TRASH_BATCH_LIMIT } from "./const";
import { CONTENT_TRASH_CODES } from "./trash-codes";

/** Why a Recycle Bin operation on one record was refused. Browser-safe. */
export type ContentTrashCode =
  (typeof CONTENT_TRASH_CODES)[keyof typeof CONTENT_TRASH_CODES];

const zodTrashCode = z.enum(
  Object.values(CONTENT_TRASH_CODES) as [
    ContentTrashCode,
    ...ContentTrashCode[],
  ],
);

/** The state a record had on the site when it was trashed, and gets back on restore. */
export const zodContentTrashPriorState = z.object({
  closed: z.boolean(),
  hidden: z.boolean(),
  status: z.string().nullable(),
});

/** One row of the ModCP Recycle Bin. */
export const zodContentTrashEntry = z.object({
  /** Bin entry id: what restore and purge address. */
  id: z.number().int(),
  contentTypeId: z.string(),
  pluginId: z.string(),
  /** The record's own id, as its canonical key. */
  itemId: z.string(),
  title: z.string(),
  container: z
    .object({
      definitionId: z.string(),
      id: z.number().int(),
      name: z.string().nullable(),
    })
    .nullable(),
  parent: z
    .object({
      contentTypeId: z.string(),
      itemId: z.string(),
      /** Whether the parent is in the bin too: restore it first. */
      trashed: z.boolean(),
    })
    .nullable(),
  priorState: zodContentTrashPriorState,
  reason: z.string().nullable(),
  trashedAt: z.iso.datetime(),
  expiresAt: z.iso.datetime(),
  trashedBy: z.object({ id: z.number().int(), name: z.string() }).nullable(),
  /** Whether a purge holds it right now. */
  purging: z.boolean(),
  /** The last purge attempt's error code, until a purge or restore succeeds. */
  purgeError: z.string().nullable(),
  purgeAttempts: z.number().int(),
  /** `false` when the plugin that registered the type is not installed. */
  installed: z.boolean(),
  /** Whether the viewer's `can_restore_trashed` covers this entry. */
  canRestore: z.boolean(),
  /** Whether the viewer's `can_purge_trashed` covers this entry. */
  canPurge: z.boolean(),
});

/** A Recycle Bin row as the AdminCP receives it. */
export type ContentTrashEntry = z.infer<typeof zodContentTrashEntry>;

/** What a permanent purge of one entry would take with it. */
export const zodContentTrashImpact = z.object({
  dependents: z.array(
    z.object({
      contentTypeId: z.string(),
      count: z.number().int(),
      latestExpiry: z.iso.datetime().nullable(),
      trashed: z.number().int(),
    }),
  ),
  /** Echo it back as `expectedDescendants` when purging. */
  descendantCount: z.number().int(),
  orphanedReplies: z.number().int(),
  retainedFiles: z.number().int(),
});

export type ContentTrashImpactResponse = z.infer<typeof zodContentTrashImpact>;

/** The body of `POST /moderation/trash/restore`. */
export const zodContentTrashRestoreBody = z.object({
  ids: z
    .array(z.number().int().positive())
    .min(1)
    .max(CONTENT_TRASH_BATCH_LIMIT),
});

/** The body of `POST /moderation/trash/purge`. */
export const zodContentTrashPurgeBody = z.object({
  items: z
    .array(
      z.object({
        /** The descendant count from the impact the person confirmed. */
        expectedDescendants: z.number().int().nonnegative(),
        id: z.number().int().positive(),
      }),
    )
    .min(1)
    .max(CONTENT_TRASH_BATCH_LIMIT),
});

/**
 * One row's outcome of a bulk restore or purge. An id the admin may not act
 * on, or that does not exist, is the same `CONTENT_TRASH_NOT_FOUND`: the
 * response never confirms an entry they cannot see.
 */
export const zodContentTrashResult = z.object({
  code: zodTrashCode.nullable(),
  details: z.record(z.string(), z.unknown()).optional(),
  id: z.number().int(),
  ok: z.boolean(),
});

export const zodContentTrashResults = z.object({
  results: z.array(zodContentTrashResult),
});

export type ContentTrashResult = z.infer<typeof zodContentTrashResult>;

/** The bin's sort orders. */
export const CONTENT_TRASH_ORDER_BY = ["trashedAt", "expiresAt"] as const;
