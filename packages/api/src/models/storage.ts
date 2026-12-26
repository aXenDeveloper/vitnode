import type { Context } from "hono";

import { and, asc, eq, gt, or } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import { createHash } from "node:crypto";

import type { StorageFileInUseBody } from "@/lib/files/in-use";

import { core_content_file_refs } from "@/database/content";
import { core_files } from "@/database/files";
import { isPgReferenceViolation } from "@/lib/api/pg-error";
import {
  buildStorageKey,
  generateStorageFileName,
  replaceFileExtension,
  storedContentType,
} from "@/lib/api/upload";
import { STORAGE_FILE_IN_USE } from "@/lib/files/in-use";
import {
  type CommittedDeletion,
  copyToPrivate,
  finishDeletions,
  removeObjects,
  variantKeys,
} from "@/lib/files/recovery";
import { formatBytes } from "@/lib/format-bytes";
import {
  detectImageMimeType,
  isSignedImageMimeType,
} from "@/lib/image-signature";
import { readBoundedChunks } from "@/lib/read-bounded-chunks";
import { runWithConcurrency } from "@/lib/run-with-concurrency";
import {
  findUserImageHolders,
  releaseUserImageHolders,
} from "@/lib/user-images";
import {
  finishStorageWork,
  stageStorageWork,
  type StorageWork,
} from "@/modules/queue/tasks/storage-recovery.task";

import { enqueueAltAfterUpload } from "../lib/ai/alt";
import {
  imageVariantKey,
  type RenderedImageVariant,
  renderImagePlaceholder,
  renderImageVariants,
  type StoredImageVariant,
} from "./storage-image-variants";

const DEFAULT_IMAGE_QUALITY = 85;

export const DEFAULT_IMAGE_MAX_PIXELS = 40_000_000;

// Formats sharp can lossily re-encode. SVG/GIF are intentionally excluded to
// preserve vectors and animation.
const PROCESSABLE_IMAGE_MIME_TYPES = new Set([
  "image/avif",
  "image/jpeg",
  "image/png",
  "image/tiff",
  "image/webp",
]);

/** One object for a storage adapter to write. */
export interface StorageUploadArgs {
  /** The file's bytes, after any image processing. */
  body: Buffer;
  /** The MIME type to store with the object, when known. */
  contentType?: string;
  /** The full object key, e.g. `2026/07/avatars/{uuid}.webp`, already unique. */
  key: string;
}

/** What a storage adapter's `upload` returns. */
export interface StorageUploadResult {
  /** The key the object was stored under, normally the one it was given. */
  key: string;
  /** The object's public URL, usually `getUrl(key)`. */
  url: string;
}

/** An uploaded file, as {@link StorageModel.upload} recorded it. */
export interface StorageFileUploadResult extends StorageUploadResult {
  /** Pixel size when `storage.image` processing read the image; `null` otherwise. */
  dimensions: null | { height: number; width: number };
  /** The `core_files` row id - what content file fields reference. */
  id: number;
  mimeType: null | string;
  /** The display name as stored, which a format conversion may have changed. */
  name: string;
  /**
   * A ThumbHash of the image (base64, about 30 characters) for a blurred
   * preview while it loads; `null` without `storage.image` processing.
   */
  placeholder: null | string;
  /** Bytes stored, after any image processing. */
  size: number;
  /**
   * Smaller copies of a public image, made with `storage.image` processing,
   * for a `srcset`. Empty for other files, private files and small images.
   */
  variants: { height: number; url: string; width: number }[];
}

export type { StorageFileInUseBody } from "@/lib/files/in-use";
export { STORAGE_FILE_IN_USE } from "@/lib/files/in-use";

export interface StorageDeleteFileOptions {
  /** Purge only if this exact trash entry is still current. */
  mediaTrashedAt?: Date;
  /** Also drop pins held by retained content revisions. A live reference still refuses. */
  force?: boolean;
  /** Scopes the delete to one user's own uploads. */
  ownerId?: number;
}

const storageFileInUse = (body: Omit<StorageFileInUseBody, "code">) =>
  new HTTPException(409, {
    res: Response.json(
      { code: STORAGE_FILE_IN_USE, ...body } satisfies StorageFileInUseBody,
      { status: 409 },
    ),
  });

/**
 * Present only on disk-backed adapters (e.g. Local). The app's server entry
 * reads it to mount `serveStatic` for the stored files; core mounts nothing by
 * itself. Cloud adapters omit it.
 */
export interface StorageStaticConfig {
  /** The route pattern to mount, relative to the API app, e.g. `/uploads/*`. */
  mountPath: string;
  /** The folder the files are served from, e.g. `./public/uploads`. */
  root: string;
  /** Removed from the request path before looking the file up in `root`. */
  stripPrefix: string;
}

/** One private object, as {@link StoragePrivateStore.read} streams it. */
export interface StoragePrivateObject {
  body: ReadableStream<Uint8Array>;
  /** Bytes, when the store knows them up front. */
  size?: number;
}

/** One object, as {@link StoragePrivateStore.list} describes it. */
export interface StorageListedObject {
  /** The full key, as `upload` got it. */
  key: string;
  /** When it was stored, when the store knows. */
  modifiedAt?: Date;
  /** Bytes, when the store knows them. */
  size?: number;
}

/** Short-lived signed parts for private staging. The server verifies the completed object before publishing. */
export interface StorageMultipart {
  /** Return one HTTPS upload URL per exact part size in bytes, in part order. */
  start: (
    key: string,
    sizes: readonly number[],
    expiresIn: number,
  ) => Promise<{ uploadId: string; urls: string[] }>;
  /** Commit the ordered provider ETags to the private key only. */
  complete: (
    key: string,
    uploadId: string,
    tags: readonly string[],
  ) => Promise<void>;
  /** Discard part data from an interrupted upload. */
  abort: (key: string, uploadId: string) => Promise<void>;
}

/**
 * A place for objects no public URL reaches: a separate private bucket, or a
 * folder outside every static mount. VitNode serves them only through routes
 * that check who is asking - the protected attachments of content in a scope
 * with access rules.
 *
 * An adapter that cannot guarantee privacy (a bucket whose policy makes every
 * object public) must leave this out; attachment downloads then cannot be
 * restricted, and the AdminCP says so.
 */
export interface StoragePrivateStore {
  /** Optional direct uploads. Private staging objects must expire automatically. */
  multipart?: StorageMultipart;
  delete: (key: string) => Promise<void>;
  /**
   * One page of the objects under `prefix`, which always ends with `/`. Those
   * in folders below it may be left out. `cursor` is the one of the page
   * before, and `null` in the answer means that this was the last. Throw when
   * the store can't be read: an empty page says that nothing is there.
   *
   * Optional: without it, `listUnclaimedPrivateObjects` says that it can't look
   * for objects an interrupted upload left behind.
   */
  list?: (args: {
    cursor?: string;
    limit: number;
    prefix: string;
  }) => Promise<{ cursor: null | string; objects: StorageListedObject[] }>;
  /** Streams one object, or `null` when it is missing. */
  read: (key: string) => Promise<null | StoragePrivateObject>;
  /** Writes one object under `args.key`. It has no URL. */
  upload: (args: StorageUploadArgs) => Promise<{ key: string }>;
}

/**
 * What a storage adapter implements (e.g. `@vitnode/s3`,
 * `@vitnode/supabase-storage`); set it as the API config's `storage.adapter`.
 */
export interface StorageApiPlugin {
  /** Removes a stored object. Core also calls it to clean up an upload whose `core_files` row could not be written. */
  delete: (key: string) => Promise<void>;
  /** The public URL of a stored object. */
  getUrl: (key: string) => string;
  /**
   * Private objects, for protected attachments. Optional: without it every
   * file has a public URL and downloads cannot be restricted.
   */
  private?: StoragePrivateStore;
  /**
   * Reads an object's bytes, or `null` when missing. Optional: without it,
   * reads fetch `getUrl`.
   */
  read?: (
    key: string,
    options: { maxBytes: number },
  ) => Promise<null | Uint8Array>;
  /** How to serve stored files from disk; only for disk-backed adapters. */
  static?: StorageStaticConfig;
  /** Writes one object under `args.key` and returns its key and public URL. */
  upload: (args: StorageUploadArgs) => Promise<StorageUploadResult>;
}

export interface StorageUploadOptions {
  /** Allowed MIME types (e.g. `["image/png", "image/jpeg"]`). Omit to allow any. */
  allowedMimeTypes?: string[];
  /** The uploaded file, e.g. from `c.req.valid("form")`. */
  file: File;
  /** Sub-folder under the dated prefix, e.g. `avatars` -> `2026/07/avatars/…`. */
  folder: string;
  /**
   * Store the bytes exactly as uploaded, skipping `storage.image`
   * re-encoding (no WebP conversion, no smaller copies) - for files whose
   * format is the point, like a PNG app icon or an `.ico` favicon.
   */
  keepFormat?: boolean;
  /** Maximum file size in bytes. Omit for no limit. */
  maxBytes?: number;
  /** Extra data stored in the `core_files.metadata` JSON column. */
  metadata?: Record<string, unknown>;
  /** The owner recorded on the file. Defaults to the signed-in admin or user; `null` for none. */
  userId?: null | number;
  /**
   * `private` stores the object where no public URL reaches it - only with an
   * adapter that has a `private` store; it is refused otherwise rather than
   * stored publicly. Defaults to `public`.
   */
  visibility?: "private" | "public";
}

interface ProcessedImage {
  body: Buffer;
  dimensions: null | { height: number; width: number };
  // New extension (incl. leading dot) when the format changed, else null.
  extension: null | string;
  mimeType: string;
  placeholder: null | string;
  skippedConversion: null | string;
  variants: RenderedImageVariant[];
}

const unprocessedImage = (body: Buffer, mimeType: string): ProcessedImage => ({
  body,
  dimensions: null,
  extension: null,
  mimeType,
  placeholder: null,
  skippedConversion: null,
  variants: [],
});

export class StorageImageUnprocessableError extends HTTPException {
  constructor(message: string) {
    super(400, { message });

    this.name = "StorageImageUnprocessableError";
  }
}

/** The largest side libwebp will encode. Anything over it is refused outright. */
const WEBP_MAX_SIDE = 16383;

/** Marks a row whose WebP conversion was skipped for the reason below. */
const SKIPPED_WEBP_DIMENSIONS = "webp-dimension-limit";

const exceedsWebpLimit = (
  dimensions: null | { height: number; width: number },
): boolean =>
  dimensions !== null &&
  (dimensions.width > WEBP_MAX_SIDE || dimensions.height > WEBP_MAX_SIDE);

/** `image/png` -> `PNG`, for a sentence somebody reads rather than a header. */
const imageFormatName = (mimeType: string): string =>
  (mimeType.split("/")[1] ?? mimeType).toUpperCase();

const tooManyPixels = ({
  dimensions,
  maxPixels,
}: {
  dimensions: null | { height: number; width: number };
  maxPixels: number;
}): StorageImageUnprocessableError => {
  const size = dimensions
    ? `${dimensions.width}\u00d7${dimensions.height} pixels`
    : "larger than allowed";

  return new StorageImageUnprocessableError(
    `This image is ${size}. The maximum is ${maxPixels.toLocaleString("en-US")} pixels in total. Resize it and upload it again.`,
  );
};

const assertDeclaredImageType = (body: Buffer, mimeType: string): void => {
  if (!isSignedImageMimeType(mimeType)) return;

  const declared = imageFormatName(mimeType);
  if (body.length === 0) {
    throw new HTTPException(400, {
      message: `This ${declared} file is empty. Choose another file.`,
    });
  }

  const detected = detectImageMimeType(body);
  if (detected === mimeType) return;

  throw new HTTPException(400, {
    message: detected
      ? `This file was sent as ${declared}, but it’s ${imageFormatName(detected)}. Save it as ${declared} or give it the right extension, then upload it again.`
      : `This file was sent as ${declared}, but it’s not a ${declared} image. It may be truncated or saved with the wrong extension.`,
  });
};

const reasonSuffix = (error: unknown): string => {
  const first =
    error instanceof Error
      ? (error.message
          .split("\n")[0]
          ?.trim()
          .replace(/[.:]+$/, "") ?? "")
      : "";

  return first === "" ? "" : `: ${first.slice(0, 160)}`;
};

/**
 * Turns a failed re-encode into the most specific thing that can be said:
 *
 * - **over the format's pixel limit** - sharp says "too large for the WebP
 *   format" and the file itself is fine. `exceedsWebpLimit` heads this off for
 *   every image libvips could measure, so reaching it means an unmeasured image
 *   or a limit of some other target format - a backstop, and it still has to say
 *   which limit rather than "corrupt";
 * - **anything else** - the header read but the pixel data did not, which is a
 *   genuinely damaged or truncated file.
 */
const imageEncodeFailure = ({
  dimensions,
  error,
  mimeType,
  targetFormat,
}: {
  dimensions: null | { height: number; width: number };
  error: unknown;
  mimeType: string;
  targetFormat: string;
}): HTTPException => {
  const size = dimensions
    ? `${dimensions.width}\u00d7${dimensions.height} pixels`
    : "this size";
  const target = targetFormat.toUpperCase();
  const tooLarge =
    error instanceof Error &&
    /too large for the .* format/i.test(error.message);

  if (tooLarge) {
    const limit =
      targetFormat === "webp"
        ? ` ${target} allows at most ${WEBP_MAX_SIDE} pixels per side.`
        : "";

    return new StorageImageUnprocessableError(
      `This image is ${size}, which is too large to convert to ${target}.${limit} Resize it and upload it again.`,
    );
  }

  return new HTTPException(400, {
    message: `This ${imageFormatName(mimeType)} file is damaged${reasonSuffix(error)}. It should be ${size}, but part of the image is missing or unreadable. Save it again, then upload the new copy.`,
  });
};

/**
 * Stores files through the configured storage adapter and records each one in
 * `core_files`, read in a route as `c.get("storage")`.
 *
 * Every method except `deleteFile` throws `HTTPException(500)` when no
 * storage adapter is configured.
 */
export class StorageModel {
  constructor(c: Context) {
    this.c = c;
  }

  protected readonly c: Context;

  private async deleteStoredFile(
    id: number,
    { force = false, ownerId, mediaTrashedAt }: StorageDeleteFileOptions,
  ): Promise<CommittedDeletion[]> {
    const db = this.c.get("db");
    const where = and(
      eq(core_files.id, id),
      ownerId === undefined ? undefined : eq(core_files.userId, ownerId),
      mediaTrashedAt
        ? eq(core_files.mediaTrashedAt, mediaTrashedAt)
        : undefined,
    );

    // One transaction, whichever way it ends. The pins come out first *even when
    // `force` is false*, because that is what makes the answer exact: with them
    // gone, the `DELETE` still being refused means something live holds the file,
    // and it succeeding means only history did. A read of
    // `core_content_file_refs` could count the pins but never answer the first
    // question - the live side is one foreign key per content type in the
    // install, and enumerating them would be a guess that goes stale.
    //
    // Nothing is committed unless the caller asked for it: the un-forced refusal
    // throws, which rolls the pin delete back with it.
    const deleted = await db.transaction(async tx => {
      const holders = await findUserImageHolders(tx, id);

      const pins = await tx
        .delete(core_content_file_refs)
        .where(eq(core_content_file_refs.fileId, id))
        .returning({ id: core_content_file_refs.id });

      // Remove history in the same statement, including on legacy DELETE
      // routes. If the owner changed or the file was restored, the missing
      // primary row rolls back the entire operation, including its versions.
      let rows: {
        id: number;
        key: string;
        metadata: unknown;
        visibility: "private" | "public";
      }[];
      try {
        rows = await tx
          .delete(core_files)
          .where(or(where, eq(core_files.mediaVersionOf, id)))
          .returning({
            id: core_files.id,
            key: core_files.key,
            metadata: core_files.metadata,
            visibility: core_files.visibility,
          });
      } catch (error) {
        if (!isPgReferenceViolation(error)) throw error;

        // The bytes are still there, which is the point: whoever is using this
        // file still has a working file.
        throw storageFileInUse({ content: true, id, revisions: pins.length });
      }

      if (!rows.some(row => row.id === id)) {
        throw new HTTPException(404, { message: "File not found" });
      }

      if (!force && pins.length > 0) {
        throw storageFileInUse({ content: false, id, revisions: pins.length });
      }

      const pending: { work: StorageWork; taskId: number }[] = [];
      for (const row of rows) {
        const work: StorageWork = {
          id: row.id,
          key: row.key,
          action:
            row.visibility === "private" ? "delete-private" : "delete-public",
          variants: variantKeys(row.metadata),
        };
        pending.push({
          work,
          taskId: await stageStorageWork(this.c, work, tx),
        });
      }
      return { holders, pending };
    });

    const committed: CommittedDeletion[] = [];
    await runWithConcurrency(deleted.pending, 2, async ({ work, taskId }) => {
      const cleaned = await removeObjects(
        this.c.get("core").storage?.adapter,
        work,
      ).then(
        () => true,
        () => false,
      );
      committed.push({ id: work.id, taskId, cleaned });
    });
    await releaseUserImageHolders(this.c, deleted.holders);
    return committed;
  }

  // Best-effort, like the original's delete after a commit: a copy left
  // behind costs disk, never a broken page.
  private async deleteVariants(
    provider: StorageApiPlugin,
    variants: readonly StoredImageVariant[],
  ): Promise<void> {
    await Promise.all(
      variants.map(
        async variant =>
          await provider.delete(variant.key).catch(() => undefined),
      ),
    );
  }

  // Re-encodes images with sharp when `storage.image` is set: shrinks them at
  // the configured quality, converts to WebP unless disabled, and reads their
  // pixel dimensions. Non-image files (and everything when `image` is off) pass
  // through untouched. sharp is imported lazily so it only loads when used.
  private async processImage(
    body: Buffer,
    mimeType: string,
    { withVariants }: { withVariants: boolean },
  ): Promise<ProcessedImage> {
    const image = this.c.get("core")?.storage?.image;
    if (!image || !PROCESSABLE_IMAGE_MIME_TYPES.has(mimeType)) {
      return unprocessedImage(body, mimeType);
    }

    const quality = image.quality ?? DEFAULT_IMAGE_QUALITY;
    const toWebp = image.webp !== false;
    const maxPixels = image.maxPixels ?? DEFAULT_IMAGE_MAX_PIXELS;
    const sharpOptions = { limitInputPixels: maxPixels };

    let sharp;
    try {
      ({ default: sharp } = await import("sharp"));
    } catch {
      throw new HTTPException(500, {
        message:
          "The image optimization library (sharp) failed to load, so images cannot be processed. Install `sharp` on the API server, or remove `storage.image` from the API config to store images as they are uploaded.",
      });
    }

    // Reading and re-encoding are caught separately because they fail for
    // different reasons and only one of them means "bad file". A PNG that will
    // not decode at all is broken; a PNG that decodes and then will not
    // re-encode is usually too big for the target format, which is a limit
    // rather than a fault.
    let metadata;
    try {
      metadata = await sharp(body, sharpOptions).metadata();
    } catch (error) {
      if (
        error instanceof Error &&
        /exceeds pixel limit/i.test(error.message)
      ) {
        throw tooManyPixels({ dimensions: null, maxPixels });
      }

      throw new HTTPException(400, {
        message: `Couldn’t read this ${imageFormatName(mimeType)} file${reasonSuffix(error)}. It may be truncated or saved with the wrong extension.`,
      });
    }

    if (!metadata.format) {
      return unprocessedImage(body, mimeType);
    }

    const dimensions =
      metadata.width && metadata.height
        ? { width: metadata.width, height: metadata.height }
        : null;

    if (dimensions && dimensions.width * dimensions.height > maxPixels) {
      throw tooManyPixels({ dimensions, maxPixels });
    }

    // A 2944x16384 PNG is one pixel too tall for WebP and an entirely valid PNG,
    // so it is stored as a PNG. Checked here rather than caught from the encoder
    // because the right answer is not to refuse the upload: `storage.image.webp`
    // asks for smaller files, and it does not follow from that that an image the
    // format cannot hold should be rejected instead of kept as it arrived.
    //
    // Only the *format* is given up - never pixels. Downscaling to fit would be
    // the other way to keep WebP, and it is not this function's call to make:
    // nothing in the config asked for the image to be altered.
    const asWebp = toWebp && !exceedsWebpLimit(dimensions);
    const targetFormat = asWebp ? "webp" : metadata.format;

    let output: Buffer;
    try {
      output = await sharp(body, sharpOptions)
        .toFormat(targetFormat, { quality })
        .toBuffer();
    } catch (error) {
      throw imageEncodeFailure({
        dimensions,
        error,
        mimeType,
        targetFormat,
      });
    }

    // Smaller copies for `srcset`, and the blurred preview. Best-effort: the
    // original is what the upload promised, so a copy that fails to encode
    // only means readers download the full image.
    const [variants, placeholder] = await Promise.all([
      withVariants && dimensions
        ? renderImageVariants({
            body,
            format: targetFormat,
            quality,
            sharp,
            sharpOptions,
            width: dimensions.width,
          }).catch(() => [])
        : [],
      renderImagePlaceholder({ body, sharp, sharpOptions }),
    ]);

    return {
      body: output,
      mimeType: asWebp ? "image/webp" : mimeType,
      extension: asWebp ? ".webp" : null,
      dimensions,
      placeholder,
      skippedConversion: toWebp && !asWebp ? SKIPPED_WEBP_DIMENSIONS : null,
      variants,
    };
  }

  private requireProvider(): StorageApiPlugin {
    const provider = this.c.get("core").storage?.adapter;
    if (!provider) {
      throw new HTTPException(500, {
        message:
          "No storage adapter is configured, so there is nowhere to put this file. Set `storage.adapter` in the API config.",
      });
    }

    return provider;
  }

  /**
   * Deletes the stored object only, leaving any `core_files` row. To remove an
   * uploaded file, use {@link StorageModel.deleteFile}.
   */
  async delete(key: string): Promise<void> {
    await this.requireProvider().delete(key);
  }

  /** Account erasure keeps files pinned by live content. Scan rich text
   * once per page, including committed deletions when a later file fails. */
  async deleteAccountFiles(
    ownerId: number,
  ): Promise<{ deleted: number; kept: number }> {
    const pageSize = 50;
    let deleted = 0;
    let kept = 0;
    let after: number | undefined;
    for (;;) {
      const files = await this.c
        .get("db")
        .select({ id: core_files.id })
        .from(core_files)
        .where(
          and(
            eq(core_files.userId, ownerId),
            after === undefined ? undefined : gt(core_files.id, after),
          ),
        )
        .orderBy(asc(core_files.id))
        .limit(pageSize);
      if (!files.length) break;
      const removed: CommittedDeletion[] = [];
      try {
        // Stop on the first fatal error. Each delete may release the same profile.
        await runWithConcurrency(files, 1, async ({ id }) => {
          try {
            removed.push(
              ...(await this.deleteStoredFile(id, { force: true, ownerId })),
            );
          } catch (error) {
            if (!(error instanceof HTTPException)) throw error;
            if (error.status === 409) kept++;
            else if (error.status !== 404) throw error;
          }
        });
      } finally {
        await finishDeletions(this.c, removed);
      }
      deleted += removed.length;
      if (files.length < pageSize) break;
      after = files[files.length - 1].id;
    }
    return { deleted, kept };
  }

  /**
   * Removes a stored file by its `core_files` id.
   *
   * **Database first, blob second**, and the order is the whole point. A Content
   * Engine file column references this table with `ON DELETE RESTRICT`, and so
   * does every retained revision's file pin - so the `DELETE` is what asks
   * Postgres "is anything still using this?", and it is the only thing that can
   * answer correctly under concurrency. Deleting the object first would lose
   * the bytes of a referenced file whose removal is then refused.
   *
   * The two things that can hold a file are **not** the same thing, and this
   * says which one did:
   *
   * - a **live** reference - a content column, or a gallery's junction row - is
   *   a page that would break. Refused, always: `409 FILE_IN_USE` with
   *   `content: true`, and no `force` gets past it.
   * - a **retained revision's pin** is history. Refused by default too, but with
   *   `content: false` and the number of revisions holding it, so the caller can
   *   ask again with `force` - which drops those pins and lets the file go.
   *
   * Without that second door the Files screen is a dead end: a cover image
   * swapped once is pinned by the revision that recorded the swap, and retention
   * only prunes when that *same record* is written again - so a file nothing
   * displays any more stays undeletable, quite possibly for ever.
   *
   * A recovery task commits with the deletion. The request removes bytes
   * and patches documents inline, leaving failed work for the queue.
   *
   * Pass `ownerId` to scope the delete to that user's own uploads.
   */
  async deleteFile(
    id: number,
    options: StorageDeleteFileOptions = {},
  ): Promise<void> {
    const removed = await this.deleteStoredFile(id, options);
    await finishDeletions(this.c, removed);
  }

  /** The public URL of a stored object. Never call it for a private file. */
  getUrl(key: string): string {
    return this.requireProvider().getUrl(key);
  }

  /**
   * Moves one public file into the private store under the same key and
   * deletes the public object, so the URL that was handed out stops working.
   * Never the other way round: nothing here can publish a private file.
   *
   * @throws `HTTPException(409)` without a private store, `404` when the file or
   * its bytes are missing.
   */
  async makeFilePrivate(
    id: number,
    batch?: { familyId: string; tasks: number[] },
  ): Promise<"moved" | "unchanged"> {
    const provider = this.requireProvider();
    const store = provider.private;
    if (!store) {
      throw new HTTPException(409, {
        message: "The storage adapter has no private store.",
      });
    }

    const db = this.c.get("db");
    const [row] = await db
      .select({
        key: core_files.key,
        metadata: core_files.metadata,
        mimeType: core_files.mimeType,
        size: core_files.size,
        visibility: core_files.visibility,
      })
      .from(core_files)
      .where(eq(core_files.id, id))
      .limit(1);
    if (!row) throw new HTTPException(404, { message: "File not found" });
    if (row.visibility === "private") return "unchanged";

    const work: StorageWork = {
      action: "move",
      id,
      key: row.key,
      variants: variantKeys(row.metadata),
      ...(batch ? { familyId: batch.familyId } : {}),
    };
    const taskId = await stageStorageWork(this.c, work);
    await copyToPrivate(this.c, this, work, row);
    if (batch) batch.tasks.push(taskId);
    else await finishStorageWork(this.c, [taskId]);
    return "moved";
  }

  /**
   * Streams one stored file, public or private, for a route that already
   * decided the visitor may have it. `null` when the object is missing.
   */
  async openFile({
    key,
    visibility,
  }: {
    key: string;
    visibility: "private" | "public";
  }): Promise<null | StoragePrivateObject> {
    const provider = this.requireProvider();
    if (visibility === "private") {
      return (await provider.private?.read(key)) ?? null;
    }

    const response = await fetch(provider.getUrl(key)).catch(() => null);
    if (!response?.ok || !response.body) return null;
    const length = response.headers.get("content-length");
    const declared = length === null ? Number.NaN : Number(length);

    return {
      body: response.body,
      ...(Number.isInteger(declared) && declared >= 0
        ? { size: declared }
        : {}),
    };
  }

  /** An object's bytes, or `null` when it is missing, unreadable or larger than `maxBytes`. */
  async readBytes(key: string, maxBytes: number): Promise<Buffer | null> {
    const provider = this.requireProvider();
    if (provider.read) {
      const bytes = await provider.read(key, { maxBytes });

      return bytes && bytes.byteLength <= maxBytes ? Buffer.from(bytes) : null;
    }

    const response = await fetch(provider.getUrl(key));
    if (!response.ok || !response.body) return null;
    const declared = Number(response.headers.get("content-length") ?? "0");
    if (declared > maxBytes) {
      await response.body.cancel();

      return null;
    }

    const body = await readBoundedChunks(response.body, maxBytes, () => null);

    return body && Buffer.concat(body.chunks, body.size);
  }

  /** Whether the adapter can keep files private (protected attachments). */
  supportsPrivateFiles(): boolean {
    return this.c.get("core").storage?.adapter?.private !== undefined;
  }

  /**
   * Validates, stores and records one uploaded file, owned by the current
   * plugin and user.
   *
   * When the API config sets `storage.image`, JPEG, PNG, WebP, AVIF and TIFF
   * images are re-encoded at its quality and, by default, converted to WebP;
   * the key and name follow any new extension. A public image also gets
   * smaller copies (320 to 1920px wide, only below its own width) stored next
   * to it for `srcset`, and every processed image a ThumbHash placeholder;
   * both are recorded in `core_files.metadata`. SVG, GIF and other files are
   * stored as they are. An AI alt-text job is queued for images when that
   * feature is on.
   *
   * @throws `HTTPException(400)` when the file is over `maxBytes`, not an
   * allowed type, or an image that does not match its declared type, cannot be
   * decoded or exceeds `storage.image.maxPixels`.
   */
  async upload({
    allowedMimeTypes,
    file,
    folder,
    keepFormat = false,
    maxBytes,
    metadata,
    userId,
    visibility = "public",
  }: StorageUploadOptions): Promise<StorageFileUploadResult> {
    const provider = this.requireProvider();
    const privateStore = visibility === "private" ? provider.private : null;
    if (visibility === "private" && !privateStore) {
      throw new HTTPException(409, {
        message:
          "This file has to be stored privately, and the storage adapter has no private store.",
      });
    }

    if (maxBytes !== undefined && file.size > maxBytes) {
      throw new HTTPException(400, {
        message: `This file is ${formatBytes(file.size)}. The maximum is ${formatBytes(maxBytes)}.`,
      });
    }
    if (allowedMimeTypes && !allowedMimeTypes.includes(file.type)) {
      throw new HTTPException(400, {
        message: `“${file.type || "unknown"}” isn’t an accepted file type here. Accepted: ${allowedMimeTypes.join(", ")}.`,
      });
    }

    const body = Buffer.from(await file.arrayBuffer());
    assertDeclaredImageType(body, file.type);

    const processed: ProcessedImage = keepFormat
      ? unprocessedImage(body, file.type)
      : await this.processImage(body, file.type, {
          withVariants: !privateStore,
        });

    // When a conversion changed the format, reflect the new extension in both
    // the stored key and the display name so downloads and previews are honest.
    const displayName = processed.extension
      ? replaceFileExtension(file.name, processed.extension)
      : file.name;
    const key = buildStorageKey({
      folder,
      fileName: generateStorageFileName(
        file.name,
        processed.extension ?? undefined,
        processed.mimeType,
      ),
    });

    const stored = {
      key,
      body: processed.body,
      contentType: storedContentType(processed.mimeType),
    };
    // A private object has no URL: whoever serves it builds the route to it.
    const result: StorageUploadResult = privateStore
      ? { key: (await privateStore.upload(stored)).key, url: "" }
      : await provider.upload(stored);
    // Stored after the original, under its key with the width added. A copy
    // that fails to store is left out rather than failing the upload.
    const variants: (StoredImageVariant & { url: string })[] = (
      await Promise.all(
        processed.variants.map(async variant => {
          try {
            const stored = await provider.upload({
              body: variant.body,
              contentType: storedContentType(processed.mimeType),
              key: imageVariantKey(result.key, variant.width),
            });

            return [
              { ...stored, height: variant.height, width: variant.width },
            ];
          } catch {
            return [];
          }
        }),
      )
    ).flat();
    const removeStored = async () => {
      await (
        privateStore
          ? privateStore.delete(result.key)
          : provider.delete(result.key)
      ).catch(() => undefined);
      await this.deleteVariants(provider, variants);
    };

    const ownerId =
      userId !== undefined
        ? userId
        : (this.c.get("admin")?.user.id ?? this.c.get("user")?.id ?? null);

    const mimeType = processed.mimeType || null;
    const size = processed.body.length;

    let created: undefined | { id: number };
    try {
      // `.returning()` so the caller gets the identifier a reference is made of.
      // Looking the row back up by key would be a second statement answering a
      // question this one already knows.
      [created] = await this.c
        .get("db")
        .insert(core_files)
        .values({
          name: displayName,
          key: result.key,
          folder,
          mimeType,
          size,
          userId: ownerId,
          visibility,
          pluginId: this.c.get("plugin")?.id ?? null,
          fingerprint: createHash("sha256")
            .update(processed.body)
            .digest("hex"),
          metadata: {
            ...(metadata ?? {}),
            ...(processed.dimensions
              ? { dimensions: processed.dimensions }
              : {}),
            ...(processed.skippedConversion
              ? { skippedConversion: processed.skippedConversion }
              : {}),
            ...(processed.placeholder
              ? { placeholder: processed.placeholder }
              : {}),
            ...(variants.length > 0
              ? {
                  variants: variants.map(({ height, key, width }) => ({
                    height,
                    key,
                    width,
                  })),
                }
              : {}),
          },
        })
        .returning({ id: core_files.id });
    } catch (error) {
      await removeStored();
      throw error;
    }

    if (!created) {
      await removeStored();
      throw new HTTPException(500, {
        message:
          "The file couldn’t be recorded in the database, so nothing was kept. Try again in a moment.",
      });
    }

    await enqueueAltAfterUpload(this.c, { id: created.id, mimeType });

    return {
      ...result,
      dimensions: processed.dimensions,
      id: created.id,
      mimeType,
      name: displayName,
      placeholder: processed.placeholder,
      size,
      variants: variants.map(({ height, url, width }) => ({
        height,
        url,
        width,
      })),
    };
  }
}
