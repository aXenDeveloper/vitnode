import type { Context } from "hono";

import { and, arrayOverlaps, eq, gt, isNull, lt, or, sql } from "drizzle-orm";
import * as Y from "yjs";

import type { ContentLiveDocRef } from "@/content/live/protocol";

import { contentIdKey } from "@/content/ids";
import {
  CONTENT_LIVE_SHARED_LOCALE,
  CONTENT_LIVE_STALE_DAYS,
} from "@/content/live/protocol";
import { core_content_documents } from "@/database/content-documents";

import type { ContentDocumentStore } from "./documents";

import { liveDocumentFiles } from "./file-references";

const decode = (state: Uint8Array) => {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, state);
  return doc;
};

const CONTENT_DOCUMENT_SEED_CLAIM_MS = 30_000;

const table = core_content_documents;

const languageOf = (doc: ContentLiveDocRef): string =>
  doc.locale ?? CONTENT_LIVE_SHARED_LOCALE;

const whereDoc = (doc: ContentLiveDocRef) =>
  and(
    eq(table.contentTypeId, doc.contentTypeId),
    eq(table.itemId, contentIdKey(doc.itemId)),
    eq(table.field, doc.field),
    eq(table.language, languageOf(doc)),
  );

const isUnseeded = sql`octet_length(${table.state}) = 0`;

const keyOf = (doc: ContentLiveDocRef) => ({
  contentTypeId: doc.contentTypeId,
  field: doc.field,
  itemId: contentIdKey(doc.itemId),
  language: languageOf(doc),
});

const conflictTarget = [
  table.contentTypeId,
  table.itemId,
  table.field,
  table.language,
];

export const createContentDocumentStore = (
  c: Context,
): ContentDocumentStore => ({
  claimSeed: async doc => {
    const seed = { fileIds: [], updatedAt: new Date() };
    const claimed = await c
      .get("db")
      .insert(table)
      .values({ ...keyOf(doc), ...seed, state: new Uint8Array() })
      .onConflictDoUpdate({
        set: seed,
        setWhere: and(
          isUnseeded,
          lt(
            table.updatedAt,
            new Date(seed.updatedAt.getTime() - CONTENT_DOCUMENT_SEED_CLAIM_MS),
          ),
        ),
        target: conflictTarget,
      })
      .returning({ id: table.id });

    return claimed.length > 0;
  },
  deleteRecord: async room => {
    await c
      .get("db")
      .delete(table)
      .where(
        and(
          eq(table.contentTypeId, room.contentTypeId),
          eq(table.itemId, contentIdKey(room.itemId)),
        ),
      );
  },
  load: async doc => {
    const [row] = await c
      .get("db")
      .select({ state: table.state })
      .from(table)
      .where(whereDoc(doc))
      .limit(1);

    return row && row.state.byteLength > 0 ? row.state : null;
  },
  releaseSeed: async doc => {
    await c
      .get("db")
      .delete(table)
      .where(and(whereDoc(doc), isUnseeded));
  },
  save: async (doc, state, { baseVersion, userId }, live) => {
    const values = {
      baseVersion,
      fileIds: liveDocumentFiles(live ?? decode(state)).fileIds,
      state,
      updatedAt: new Date(),
      updatedBy: userId,
    };

    await c
      .get("db")
      .insert(table)
      .values({ ...keyOf(doc), ...values })
      .onConflictDoUpdate({ set: values, target: conflictTarget });
  },
});

export const cleanupStaleContentDocuments = async (
  c: Context,
): Promise<number> => {
  const before = new Date(
    Date.now() - CONTENT_LIVE_STALE_DAYS * 24 * 60 * 60 * 1000,
  );
  const removed = await c
    .get("db")
    .delete(table)
    .where(lt(table.updatedAt, before))
    .returning({ id: table.id });

  return removed.length;
};

export async function* patchStoredContentDocuments(
  c: Context,
  {
    fileIds,
    skip,
  }: {
    fileIds: number[];
    skip: (ref: ContentLiveDocRef) => boolean;
  },
): AsyncGenerator<{ ref: ContentLiveDocRef; update: Uint8Array }> {
  const db = c.get("db");
  if (!fileIds.length) return;
  const deleted = new Set(fileIds);
  const pageSize = 32;
  const version = sql<string>`xmin::text`;
  const patch = (state: Uint8Array) => {
    const doc = decode(state);
    const before = Y.encodeStateVector(doc);
    const { changed, fileIds: remaining } = doc.transact(() =>
      liveDocumentFiles(doc, deleted),
    );
    // Backfilling the index alone must not extend stale document retention.
    if (!changed) return { values: { fileIds: remaining }, update: null };
    return {
      values: {
        fileIds: remaining,
        state: Y.encodeStateAsUpdate(doc),
        updatedAt: new Date(),
      },
      update: Y.encodeStateAsUpdate(doc, before),
    };
  };
  let after: number | undefined;
  for (;;) {
    // A single Yjs document can be 16 MiB. Keep each page of inline
    // states under 4 MiB and read larger documents individually.
    const rows = await db
      .select({
        contentTypeId: table.contentTypeId,
        field: table.field,
        id: table.id,
        itemId: table.itemId,
        language: table.language,
        state:
          sql`case when octet_length(${table.state}) <= 131072 then ${table.state} end`.mapWith(
            table.state,
          ),
        version,
      })
      .from(table)
      .where(
        and(
          or(isNull(table.fileIds), arrayOverlaps(table.fileIds, fileIds)),
          sql`octet_length(${table.state}) > 0`,
          after === undefined ? undefined : gt(table.id, after),
        ),
      )
      .orderBy(table.id)
      .limit(pageSize);

    for (const row of rows) {
      after = row.id;
      const ref: ContentLiveDocRef = {
        contentTypeId: row.contentTypeId,
        field: row.field,
        itemId: row.itemId,
        locale:
          row.language === CONTENT_LIVE_SHARED_LOCALE ? null : row.language,
      };
      if (skip(ref)) continue;

      const match = eq(table.id, row.id);
      if (row.state) {
        const change = patch(row.state);
        const [saved] = await db
          .update(table)
          .set(change.values)
          .where(and(match, eq(version, row.version)))
          .returning({ id: table.id });
        if (saved) {
          if (change.update) yield { ref, update: change.update };
          continue;
        }
      }

      // On a racing edit or a large document, patch the latest state under
      // its row lock. Relay only the delta that actually committed.
      const update = await db.transaction(async tx => {
        const [latest] = await tx
          .select({ state: table.state })
          .from(table)
          .where(match)
          .for("update");
        if (!latest?.state.byteLength) return null;
        const change = patch(latest.state);
        await tx.update(table).set(change.values).where(match);
        return change.update;
      });
      if (update) yield { ref, update };
    }
    if (rows.length < pageSize) break;
  }
}
