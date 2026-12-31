import type { Context } from "hono";

import { and, eq, inArray, or, sql } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import type { StorageApiPlugin, StorageModel } from "@/models/storage";
import type { StorageWork } from "@/modules/queue/tasks/storage-recovery.task";

import { core_files } from "@/database/files";
import { storedContentType } from "@/lib/api/upload";
import { releaseEditorFileReferences } from "@/lib/editor-file-references";
import { describeError } from "@/lib/error-details";
import { storedImageVariantsOf } from "@/models/storage-image-variants";
import { finishStorageWork } from "@/modules/queue/tasks/storage-recovery.task";

export const variantKeys = (metadata: unknown) =>
  storedImageVariantsOf(metadata).map(variant => variant.key);

export const removeObjects = async (
  provider: StorageApiPlugin | undefined,
  work: StorageWork,
) => {
  const store = work.action === "delete-private" ? provider?.private : provider;
  if (!provider || !store) throw new Error("Missing file storage for cleanup");
  const results = await Promise.allSettled(
    [work.key, ...work.variants].map(async (key, i) =>
      (i === 0 ? store : provider).delete(key),
    ),
  );
  // A retry can meet objects already deleted by an earlier attempt.
  for (const result of results) {
    if (result.status === "fulfilled") continue;
    const error: unknown = result.reason;
    if (error instanceof HTTPException && error.status === 404) continue;
    if (
      error instanceof Error &&
      (error.name === "NoSuchKey" ||
        ("code" in error && error.code === "ENOENT"))
    )
      continue;
    throw error;
  }
};

export const copyToPrivate = async (
  c: Context,
  storage: StorageModel,
  work: StorageWork,
  row: { mimeType: null | string; size: number },
) => {
  const provider = c.get("core").storage?.adapter;
  if (!provider?.private)
    throw new HTTPException(409, {
      message: "The storage adapter has no private store.",
    });
  const bytes = await storage.readBytes(
    work.key,
    Math.max(row.size, 1) * 2 + 1024,
  );
  if (!bytes)
    throw new HTTPException(404, { message: "The stored object is missing." });
  await provider.private.upload({
    body: bytes,
    contentType: storedContentType(row.mimeType),
    key: work.key,
  });
  // Never remove the public copy unless this exact record became private.
  const [moved] = await c
    .get("db")
    .update(core_files)
    .set({
      metadata: sql`${core_files.metadata} - 'variants'`,
      visibility: "private",
    })
    .where(
      and(
        eq(core_files.id, work.id),
        eq(core_files.key, work.key),
        eq(core_files.visibility, "public"),
      ),
    )
    .returning({ id: core_files.id });
  if (!moved) throw new Error("File changed during private transfer");
  await removeObjects(provider, work);
};

export const retryStorageWork = async (c: Context, work: StorageWork) => {
  const provider = c.get("core").storage?.adapter;
  const rows = await c
    .get("db")
    .select({
      id: core_files.id,
      key: core_files.key,
      mimeType: core_files.mimeType,
      size: core_files.size,
      visibility: core_files.visibility,
    })
    .from(core_files)
    .where(
      or(
        eq(core_files.id, work.id),
        inArray(core_files.key, [work.key, ...work.variants]),
      ),
    );
  // Never delete a replacement upload, even if an adapter reused a key.
  if (rows.some(row => row.id !== work.id || row.key !== work.key))
    throw new Error("File key or ID was reused");
  const [row] = rows;
  if (work.action !== "move") {
    if (row) throw new Error("The deleted file still exists");
    await Promise.all([
      removeObjects(provider, work),
      releaseEditorFileReferences(c, work.id),
    ]);
    return;
  }
  if (!row) {
    // A concurrent deletion can race an upload to the private store.
    await removeObjects(provider, {
      ...work,
      action: "delete-private",
      variants: [],
    });
    await removeObjects(provider, work);
    return;
  }
  const transfer = async () => {
    if (row.visibility === "public")
      await copyToPrivate(c, c.get("storage"), work, row);
    else await removeObjects(provider, work);
  };
  if (!work.familyId) return await transfer();
  const { resumeFileProtection } =
    await import("../../content/access/server/file-protection");
  await resumeFileProtection(
    c,
    work.familyId,
    work.id,
    row.visibility === "public",
    transfer,
  );
};

export interface CommittedDeletion {
  cleaned: boolean;
  id: number;
  taskId: number;
}
export const finishDeletions = async (
  c: Context,
  removed: CommittedDeletion[],
) => {
  if (!removed.length) return;
  try {
    await releaseEditorFileReferences(
      c,
      removed.map(file => file.id),
    );
    await finishStorageWork(
      c,
      removed.filter(file => file.cleaned).map(file => file.taskId),
    );
  } catch (error) {
    // Each committed file has its own recovery task, isolating future retries.
    await c
      .get("log")
      .error(
        `Editor file cleanup deferred to the storage queue: ${describeError(error)}`,
      );
  }
};
