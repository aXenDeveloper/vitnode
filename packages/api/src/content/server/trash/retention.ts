import type { Context } from "hono";

import {
  and,
  asc,
  count,
  eq,
  inArray,
  isNull,
  lt,
  lte,
  ne,
  notInArray,
  or,
  sql,
} from "drizzle-orm";

import type { AnyContentModel } from "../model";

import { core_content_trash } from "../../../database/content-trash";
import { CONTENT_TRASH_CODES } from "../../trash-codes";
import {
  ContentTrashRefusal,
  purgeTrashedContentRecord,
  trashEntryContentId,
} from "./service";

/** Entries one retention run looks at, at most. The next run carries on. */
export const CONTENT_TRASH_PURGE_BATCH = 100;

/** Failed purges are retried this many times by the worker, then left to staff. */
export const CONTENT_TRASH_PURGE_MAX_ATTEMPTS = 5;

/** How long the worker waits after a failed purge before trying that entry again. */
export const CONTENT_TRASH_PURGE_RETRY_MS = 60 * 60 * 1000;

/** What one retention run did, for its log line and for tests. */
export interface ContentTrashRetentionResult {
  failed: number;
  purged: number;
  /** Not due yet after all, restored meanwhile, or waiting for a dependent. */
  skipped: number;
  /** Entries of content types no installed plugin registers. Never touched. */
  uninstalled: number;
}

/**
 * Purges the Recycle Bin entries whose retention ran out, oldest expiry
 * first, at most {@link CONTENT_TRASH_PURGE_BATCH} per run. Each purge
 * rechecks the expiry and the trash operation inside its own transaction,
 * so an entry restored (or restored and trashed again) since this run read
 * it is skipped, never deleted. A failure is recorded on the entry - the bin
 * shows it - and retried an hour later, up to
 * {@link CONTENT_TRASH_PURGE_MAX_ATTEMPTS} times. A missed run loses
 * nothing: the next one finds every entry still due. Server-only.
 */
export const purgeExpiredContentTrash = async (
  c: Context,
  { now = new Date() }: { now?: Date } = {},
): Promise<ContentTrashRetentionResult> => {
  const result: ContentTrashRetentionResult = {
    failed: 0,
    purged: 0,
    skipped: 0,
    uninstalled: 0,
  };
  const registered = new Map(
    (
      (c.get("core")?.contentModels ?? []) as {
        model: AnyContentModel;
        pluginId: string;
      }[]
    )
      .filter(entry => entry.model.definition.trash.enabled)
      .map(entry => [entry.model.definition.id, entry]),
  );
  const installed = [...registered.keys()];
  const isDue = and(
    lte(core_content_trash.expiresAt, now),
    lt(core_content_trash.purgeAttempts, CONTENT_TRASH_PURGE_MAX_ATTEMPTS),
    or(
      isNull(core_content_trash.purgeFailedAt),
      lte(
        core_content_trash.purgeFailedAt,
        new Date(now.getTime() - CONTENT_TRASH_PURGE_RETRY_MS),
      ),
    ),
  );

  // Entries of a type no installed plugin registers are never purged - their
  // tables may be gone - and stay out of the batch, so however many there are
  // they never hold back the entries that can be. They are marked for the bin.
  const isUninstalled =
    installed.length > 0
      ? notInArray(core_content_trash.contentTypeId, installed)
      : undefined;
  await c
    .get("db")
    .update(core_content_trash)
    .set({ purgeError: CONTENT_TRASH_CODES.typeNotInstalled })
    .where(
      and(
        isDue,
        isUninstalled,
        or(
          isNull(core_content_trash.purgeError),
          ne(
            core_content_trash.purgeError,
            CONTENT_TRASH_CODES.typeNotInstalled,
          ),
        ),
      ),
    );
  const [uninstalled] = await c
    .get("db")
    .select({ count: count() })
    .from(core_content_trash)
    .where(and(isDue, isUninstalled));
  result.uninstalled = uninstalled?.count ?? 0;
  if (installed.length === 0) return result;

  const due = await c
    .get("db")
    .select()
    .from(core_content_trash)
    .where(and(isDue, inArray(core_content_trash.contentTypeId, installed)))
    .orderBy(asc(core_content_trash.expiresAt), asc(core_content_trash.id))
    .limit(CONTENT_TRASH_PURGE_BATCH);

  for (const entry of due) {
    const target = registered.get(entry.contentTypeId);
    if (!target) continue;
    const itemId = trashEntryContentId(target.model, entry.itemId);
    if (itemId === null) {
      result.skipped++;
      continue;
    }

    try {
      await purgeTrashedContentRecord(
        c,
        { model: target.model, pluginId: target.pluginId },
        itemId,
        { operationId: entry.operationId, requireExpired: true },
      );
      result.purged++;
    } catch (error) {
      if (
        error instanceof ContentTrashRefusal &&
        error.code !== CONTENT_TRASH_CODES.referenced
      ) {
        result.skipped++;
        continue;
      }
      result.failed++;
      // `purgeTrashedContentRecord` recorded its own failure; an error before
      // the claim (a lost connection, say) is recorded here.
      await c
        .get("db")
        .update(core_content_trash)
        .set({
          purgeAttempts: sql`${core_content_trash.purgeAttempts} + 1`,
          purgeError: sql`coalesce(${core_content_trash.purgeError}, 'CONTENT_TRASH_PURGE_FAILED')`,
          purgeFailedAt: now,
        })
        .where(
          and(
            eq(core_content_trash.id, entry.id),
            isNull(core_content_trash.purgeFailedAt),
          ),
        )
        .catch(() => undefined);
      await c
        .get("log")
        ?.error(
          `[content-trash] ${entry.contentTypeId} ${entry.itemId}: purge failed (${error instanceof Error ? error.message : String(error)}). It is retried in an hour and shown in the Recycle Bin.`,
        );
    }
  }

  return result;
};
