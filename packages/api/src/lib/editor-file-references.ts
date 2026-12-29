import type { Context } from "hono";

import type { AnyContentTypeDefinition } from "@/content/types";

import { contentPublicItemTag, contentPublicListTag } from "@/content/cache";
import {
  DELETED_ATTRS,
  fileSources,
  rewriteFileDocuments,
  UPLOAD_NODE_TYPES,
} from "@/content/server/file-documents";
import { contentLiveFileDeleted } from "@/content/server/live/hooks";
import { contentDefinitionOf } from "@/content/server/model";
import { bumpContentPublicGeneration } from "@/content/server/public-cache";
import { core_content_revisions } from "@/database/content";
import { core_content_drafts } from "@/database/content-drafts";
import { runWithConcurrency } from "@/lib/run-with-concurrency";
import { invalidatePageCacheTags } from "@/page-cache/store.server";

const expireContentReads = async (
  c: Context,
  definition: AnyContentTypeDefinition,
  recordIds: Set<string>,
): Promise<void> => {
  await Promise.all([
    invalidatePageCacheTags(
      [
        contentPublicListTag(definition.id),
        ...[...recordIds].map(id => contentPublicItemTag(definition.id, id)),
      ],
      { mode: "hard" },
    ),
    bumpContentPublicGeneration(c, definition.id),
  ]);
};

/**
 * After a file is deleted, replaces every image, audio, video or attachment
 * that pointed at it in Content Engine rich text (records, translations,
 * repeatable rows, revision snapshots, live-editing drafts and live
 * documents) with a "deleted" placeholder, then expires the cached reads of
 * each content type it touched. A failure leaves the recovery task pending.
 */
export const releaseEditorFileReferences = async (
  c: Context,
  ids: number | readonly number[],
): Promise<void> => {
  const fileIds = new Set(typeof ids === "number" ? [ids] : ids);
  if (!fileIds.size) return;
  const keys = [...fileIds];
  const remove = (id: number, type: unknown) =>
    fileIds.has(id) && typeof type === "string" && UPLOAD_NODE_TYPES.has(type)
      ? DELETED_ATTRS
      : undefined;
  await runWithConcurrency(
    c.get("core")?.contentModels ?? [],
    2,
    async ({ model }) => {
      const recordIds = await rewriteFileDocuments(
        c,
        fileSources(model),
        keys,
        remove,
      );
      if (recordIds.size > 0) {
        await expireContentReads(c, contentDefinitionOf(model), recordIds);
      }
    },
    "stop-on-error",
  );

  await rewriteFileDocuments(
    c,
    [{ table: core_content_revisions }, { table: core_content_drafts }],
    keys,
    remove,
  );
  await contentLiveFileDeleted(c, fileIds);
};
