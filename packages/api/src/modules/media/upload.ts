import type { z } from "@hono/zod-openapi";

import { and, count, eq, isNull, sql } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import { createHash, randomUUID } from "node:crypto";

import type { ContentDatabase } from "@/content/server/service";

import { contentUploadVisibility } from "@/content/access/server/files";
import { findContentModel } from "@/content/server/model";
import {
  core_files as files,
  core_media_folders as folders,
  core_files_alt,
} from "@/database/files";
import { mediaChangedEvent } from "@/events/files";
import {
  hasAttachmentSignature,
  hasVideoSignature,
  kindOf,
} from "@/lib/editor-uploads";
import { validateFile } from "@/lib/file-constraints";
import { getFileExtension } from "@/lib/file-extension";
import { readImageSize } from "@/lib/image-size";
import { isEditorAttachment } from "@/lib/shared/editor-uploads";

import type { Actor, MediaContext } from "./list";

import { mediaName, requireMedia, type mediaUpload } from "./rules";
import { expireMediaReads } from "./usage";

type Row = typeof files.$inferSelect;
type Upload = z.infer<typeof mediaUpload>;

export const lockLibrary = async (db: ContentDatabase, userId: number) => {
  await db.execute(
    sql`select pg_advisory_xact_lock(hashtext(${"member-storage:" + String(userId)}))`,
  );
};

export const checkDestination = async (
  db: ContentDatabase,
  userId: number,
  id: number | null | undefined,
) => {
  if (!id) return;
  const [target] = await db
    .select({ id: folders.id })
    .from(folders)
    .where(
      and(
        eq(folders.id, id),
        eq(folders.userId, userId),
        isNull(folders.trashedAt),
      ),
    )
    .limit(1);
  requireMedia(!!target, 404);
};

/** A backup is another owned storage row. The live ID, permissions and folder never move. */
export const swapVersion = async (
  tx: ContentDatabase,
  current: Row,
  backup: Row,
) => {
  requireMedia(
    current.metadata.library === true &&
      backup.metadata.library === true &&
      current.userId === backup.userId &&
      current.visibility === backup.visibility &&
      current.metadata.contentTypeId === backup.metadata.contentTypeId &&
      current.mimeType === backup.mimeType &&
      !current.mediaTrashedAt &&
      !current.mediaVersionOf &&
      !backup.mediaTrashedAt,
    409,
  );
  const bytes = (row: Row) => ({
    key: row.key,
    size: row.size,
    fingerprint: row.fingerprint,
    metadata: row.metadata,
    mediaUpdatedAt: new Date(),
  });
  // The storage keys are unique. Park one inside this transaction only.
  await tx
    .update(files)
    .set({ key: "swap/" + randomUUID() })
    .where(eq(files.id, backup.id));
  await tx.update(files).set(bytes(backup)).where(eq(files.id, current.id));
  await tx
    .update(files)
    .set({
      ...bytes(current),
      mediaVersionOf: current.id,
      mediaFolderId: null,
      name: current.name,
    })
    .where(eq(files.id, backup.id));
  await tx
    .delete(core_files_alt)
    .where(
      and(
        eq(core_files_alt.fileId, current.id),
        eq(core_files_alt.origin, "ai"),
      ),
    );
};

const extraTypes = new Map([
  ["text/plain", ".txt"],
  ["text/csv", ".csv"],
  ["application/json", ".json"],
  ["audio/mpeg", ".mp3"],
  ["audio/wav", ".wav"],
  ["audio/ogg", ".ogg"],
]);
const validExtra = (file: File, bytes: Buffer) => {
  if (extraTypes.get(file.type) !== getFileExtension(file.name)) return false;
  switch (file.type) {
    case "audio/mpeg":
      return (
        bytes.subarray(0, 3).toString() === "ID3" ||
        (bytes[0] === 255 && (bytes[1] & 224) === 224)
      );
    case "audio/ogg":
      return bytes.subarray(0, 4).toString() === "OggS";
    case "audio/wav":
      return (
        bytes.subarray(0, 4).toString() === "RIFF" &&
        bytes.subarray(8, 12).toString() === "WAVE"
      );
    default:
      return !bytes.includes(0);
  }
};

const imageBounds = async (bytes: Buffer, type: string) => {
  if (type !== "image/avif") return readImageSize(bytes);
  try {
    const { default: sharp } = await import("sharp");
    const { width, height } = await sharp(bytes).metadata();
    return { width, height };
  } catch {
    return null;
  }
};

/** Check quotas against actual stored objects, including history and trash. */
const checkQuota = async (tx: ContentDatabase, { policy, id }: Actor) => {
  const [row] = await tx
    .select({
      total: sql<number>`coalesce(sum(${files.size}),0)`.mapWith(Number),
      daily:
        sql<number>`coalesce(sum(${files.size}) filter (where ${files.createdAt} >= now()-interval '24 hours'),0)`.mapWith(
          Number,
        ),
      n: count(),
    })
    .from(files)
    .where(eq(files.userId, id));
  requireMedia(
    !!row &&
      row.n <= policy.maxFiles &&
      row.daily <= policy.maxDailyBytes &&
      (policy.maxTotalBytes === null || row.total <= policy.maxTotalBytes),
  );
};

export const storeMedia = async (
  c: MediaContext,
  actor: Actor,
  input: Upload,
  duplicateCopy = false,
) => {
  const { file, folderId, replaceId } = input;
  const { policy, id } = actor;
  const maxBytes = Math.min(
    policy.maxBytes,
    policy.maxSubmissionBytes ?? policy.maxBytes,
  );
  requireMedia(policy.upload && (!replaceId || policy.replace));
  requireMedia(mediaName.safeParse(file.name).success && file.size > 0, 400);
  const kind =
    kindOf(file) ?? (extraTypes.has(file.type) ? "attachment" : null);
  requireMedia(
    !!kind &&
      policy.kinds.includes(kind) &&
      !validateFile(
        {
          maxBytes,
          allowedExtensions: policy.extensions.length
            ? policy.extensions
            : undefined,
          allowedMimeTypes: policy.mimeTypes.length
            ? policy.mimeTypes
            : undefined,
        },
        { name: file.name, mimeType: file.type, size: file.size },
      ),
  );
  const db = c.get("db");
  await checkDestination(db, id, folderId);
  const bytes = Buffer.from(await file.arrayBuffer());
  const dimensions =
    kind === "image" ? await imageBounds(bytes, file.type) : null;
  if (kind === "image")
    requireMedia(
      !!dimensions &&
        dimensions.width > 0 &&
        dimensions.height > 0 &&
        Math.max(dimensions.width, dimensions.height) <= policy.maxDimension,
      400,
    );
  if (kind === "video") requireMedia(await hasVideoSignature(file), 400);
  if (kind === "attachment")
    requireMedia(
      extraTypes.has(file.type)
        ? validExtra(file, bytes)
        : isEditorAttachment(file) && (await hasAttachmentSignature(file)),
      400,
    );
  const [target] = replaceId
    ? await db
        .select()
        .from(files)
        .where(
          and(
            eq(files.id, replaceId),
            eq(files.userId, id),
            isNull(files.mediaVersionOf),
            isNull(files.mediaTrashedAt),
          ),
        )
        .limit(1)
    : [];
  if (replaceId)
    requireMedia(
      !!target &&
        target.metadata.library === true &&
        target.mimeType === file.type,
      409,
    );
  const contentTypeId = target?.metadata.contentTypeId ?? input.contentTypeId;
  const model =
    typeof contentTypeId === "string"
      ? findContentModel(c.get("core").contentModels ?? [], contentTypeId)
          ?.model
      : undefined;
  if (contentTypeId) requireMedia(!!model, 400);
  const visibility =
    target?.visibility ??
    (model ? contentUploadVisibility(c, model) : "public");
  if (!replaceId && !input.duplicate && policy.reuse) {
    const hash = createHash("sha256").update(bytes).digest("hex");
    const [match] = await db
      .select({ id: files.id })
      .from(files)
      .where(
        and(
          eq(files.userId, id),
          eq(files.fingerprint, hash),
          eq(files.visibility, visibility),
          eq(files.mimeType, file.type),
          eq(files.folder, "editor"),
          isNull(files.mediaTrashedAt),
          isNull(files.mediaVersionOf),
          sql`${files.metadata}->>'contentTypeId' is not distinct from ${contentTypeId ?? null}::text`,
        ),
      )
      .limit(1);
    if (match) return { id: match.id, duplicate: true };
  }
  const stored = await c.get("storage").upload({
    file,
    folder: "editor",
    maxBytes,
    userId: id,
    visibility,
    keepFormat: true,
    metadata: {
      source: "editor",
      library: true,
      ...(dimensions ? { dimensions } : {}),
      ...(contentTypeId ? { contentTypeId } : {}),
    },
  });
  try {
    await db.transaction(async tx => {
      await lockLibrary(tx, id);
      await checkDestination(tx, id, folderId);
      await checkQuota(tx, actor);
      if (target) {
        const [current] = await tx
          .select()
          .from(files)
          .where(and(eq(files.id, target.id), eq(files.key, target.key)))
          .for("update");
        const [backup] = await tx
          .select()
          .from(files)
          .where(eq(files.id, stored.id))
          .for("update");
        if (!current || !backup) throw new HTTPException(409);
        await swapVersion(tx, current, backup);
      } else if (folderId)
        await tx
          .update(files)
          .set({ mediaFolderId: folderId })
          .where(eq(files.id, stored.id));
    });
  } catch (error) {
    await c.get("storage").deleteFile(stored.id, { ownerId: id });
    throw error;
  }
  if (target) await expireMediaReads(c, target.id);
  if (!duplicateCopy)
    await c.get("events").emit(mediaChangedEvent, {
      action: target ? "replace" : "upload",
      ids: [target?.id ?? stored.id],
      folder: false,
      userId: id,
    });
  return { id: target?.id ?? stored.id, duplicate: false };
};

export const copyMedia = async (
  c: MediaContext,
  actor: Actor,
  id: number,
  parentId?: number | null,
) => {
  const [row] = await c
    .get("db")
    .select()
    .from(files)
    .where(
      and(
        eq(files.id, id),
        eq(files.userId, actor.id),
        eq(files.visibility, "public"),
        isNull(files.mediaTrashedAt),
        isNull(files.mediaVersionOf),
      ),
    )
    .limit(1);
  if (!row || !row.mimeType) throw new HTTPException(404);
  const bytes = await c
    .get("storage")
    .readBytes(row.key, actor.policy.maxBytes);
  if (!bytes) throw new HTTPException(409);
  return (
    await storeMedia(
      c,
      actor,
      {
        file: new File([new Uint8Array(bytes)], row.name, {
          type: row.mimeType,
        }),
        folderId:
          (parentId === undefined ? row.mediaFolderId : parentId) ?? undefined,
        duplicate: "1",
      },
      true,
    )
  ).id;
};
