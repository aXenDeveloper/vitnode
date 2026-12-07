import type { Context } from "hono";

import { and, eq } from "drizzle-orm";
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
import { formatBytes } from "@/lib/format-bytes";
import {
  detectImageMimeType,
  isSignedImageMimeType,
} from "@/lib/image-signature";
import {
  findUserImageHolders,
  releaseUserImageHolders,
} from "@/lib/user-images";

import { enqueueAltAfterUpload } from "../lib/ai/alt";
import { releaseEditorFileReferences } from "../lib/editor-file-references";
import {
  imageVariantKey,
  type RenderedImageVariant,
  renderImagePlaceholder,
  renderImageVariants,
  type StoredImageVariant,
  storedImageVariantsOf,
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
  delete: (key: string) => Promise<void>;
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
    `This image is ${size}. The maximum is ${maxPixels.toLocaleString("en-US")} pixels in total - resize it and upload it again.`,
  );
};

const assertDeclaredImageType = (body: Buffer, mimeType: string): void => {
  if (!isSignedImageMimeType(mimeType)) return;

  const declared = imageFormatName(mimeType);
  if (body.length === 0) {
    throw new HTTPException(400, {
      message: `This ${declared} file is empty.`,
    });
  }

  const detected = detectImageMimeType(body);
  if (detected === mimeType) return;

  throw new HTTPException(400, {
    message: detected
      ? `This file was sent as ${declared}, but its contents are ${imageFormatName(detected)}. Save it as ${declared} or give it the right extension, then upload it again.`
      : `This file was sent as ${declared}, but its contents are not a ${declared} image. It may be truncated, or another format saved under the wrong extension.`,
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
 * Turns a failed re-encode into the most specific thing that can be said.
 *
 * Two outcomes, and both were previously "Invalid or corrupt image file":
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
    message: `This ${imageFormatName(mimeType)} file is damaged${reasonSuffix(error)}. Its header reads as ${size}, but the image data could not be decoded - the file is most likely truncated or was cut short in transfer.`,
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
      return {
        body,
        mimeType,
        extension: null,
        dimensions: null,
        placeholder: null,
        skippedConversion: null,
        variants: [],
      };
    }

    const quality = image.quality ?? DEFAULT_IMAGE_QUALITY;
    const toWebp = image.webp !== false;
    const maxPixels = image.maxPixels ?? DEFAULT_IMAGE_MAX_PIXELS;
    const sharpOptions = { limitInputPixels: maxPixels };

    let sharp;
    try {
      const { default: s } = await import("sharp");
      sharp = s;
      // oxlint-disable-next-line no-unused-vars
    } catch (err) {
      throw new HTTPException(500, {
        message:
          "The image optimization library (sharp) failed to load, so images cannot be processed. Install `sharp` on the API server, or remove `storage.image` from the API config to store images as they are uploaded.",
      });
    }

    // Reading and re-encoding are caught separately because they fail for
    // different reasons and only one of them means "bad file". A PNG that will
    // not decode at all is broken; a PNG that decodes and then will not
    // re-encode is usually too big for the target format, which is a limit
    // rather than a fault. Collapsing both into "Invalid or corrupt image file"
    // sent people off to re-export an image that was never corrupt.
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
        message: `Could not read this ${imageFormatName(mimeType)} file${reasonSuffix(error)}. It may be truncated, or another format saved under the wrong extension.`,
      });
    }

    if (!metadata.format) {
      return {
        body,
        mimeType,
        extension: null,
        dimensions: null,
        placeholder: null,
        skippedConversion: null,
        variants: [],
      };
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

  /**
   * Removes a stored file by its `core_files` id.
   *
   * **Database first, blob second**, and the order is the whole point. A Content
   * Engine file column references this table with `ON DELETE RESTRICT`, and so
   * does every retained revision's file pin - so the `DELETE` is what asks
   * Postgres "is anything still using this?", and it is the only thing that can
   * answer correctly under concurrency. Deleting the object first, as this used
   * to, meant a referenced file lost its bytes and *then* had its removal
   * refused: the article survived, pointing at a 404.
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
   * Everything else is unchanged: row removed -> the object is deleted,
   * best-effort (a missing object must not fail a delete that already
   * committed); no such row -> 404.
   *
   * An orphaned storage object is the failure this prefers. It costs disk; a
   * content record pointing at bytes that are gone costs a broken page nobody
   * can repair from the AdminCP.
   *
   * Pass `ownerId` to scope the delete to that user's own uploads.
   */
  async deleteFile(
    id: number,
    { force = false, ownerId }: StorageDeleteFileOptions = {},
  ): Promise<void> {
    const db = this.c.get("db");
    const where =
      ownerId === undefined
        ? eq(core_files.id, id)
        : and(eq(core_files.id, id), eq(core_files.userId, ownerId));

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

      let row:
        | undefined
        | { key: string; metadata: unknown; visibility: "private" | "public" };
      try {
        [row] = await tx.delete(core_files).where(where).returning({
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

      if (!row) {
        throw new HTTPException(404, { message: "File not found" });
      }

      if (!force && pins.length > 0) {
        throw storageFileInUse({ content: false, id, revisions: pins.length });
      }

      return { holders, row };
    });

    // After the commit, and best-effort: the row is gone either way, so a
    // provider that is down leaves an orphaned object rather than a file record
    // nobody can remove.
    const provider = this.c.get("core").storage?.adapter;
    if (provider) {
      await (
        deleted.row.visibility === "private"
          ? provider.private?.delete(deleted.row.key)
          : provider.delete(deleted.row.key)
      )?.catch(() => undefined);
      await this.deleteVariants(
        provider,
        storedImageVariantsOf(deleted.row.metadata),
      );
    }

    await releaseUserImageHolders(this.c, deleted.holders);
    await releaseEditorFileReferences(this.c, id);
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
  async makeFilePrivate(id: number): Promise<"moved" | "unchanged"> {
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

    const bytes = await this.readBytes(
      row.key,
      Math.max(row.size, 1) * 2 + 1024,
    );
    if (!bytes) {
      throw new HTTPException(404, {
        message: "The stored object is missing.",
      });
    }

    await store.upload({
      body: bytes,
      contentType: storedContentType(row.mimeType),
      key: row.key,
    });
    // The smaller copies are public objects too: they go with the original,
    // and the record stops naming them so nothing hands their URLs out again.
    const variants = storedImageVariantsOf(row.metadata);
    const { variants: _dropped, ...metadata } = row.metadata ?? {};
    await db
      .update(core_files)
      .set({ metadata, visibility: "private" })
      .where(eq(core_files.id, id));
    // Last: if this fails the file is private anyway and the public copy is
    // an orphan a retry removes.
    await provider.delete(row.key);
    await this.deleteVariants(provider, variants);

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

    const chunks: Uint8Array[] = [];
    let total = 0;
    const reader = response.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();

        return null;
      }
      chunks.push(value);
    }

    return Buffer.concat(chunks);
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
        message: `"${file.type || "unknown"}" is not an accepted file type here. Accepted: ${allowedMimeTypes.join(", ")}.`,
      });
    }

    const body = Buffer.from(await file.arrayBuffer());
    assertDeclaredImageType(body, file.type);

    const processed: ProcessedImage = keepFormat
      ? {
          body,
          dimensions: null,
          extension: null,
          mimeType: file.type,
          placeholder: null,
          skippedConversion: null,
          variants: [],
        }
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
          "The file was stored but could not be recorded in the database, so it cannot be referenced. Nothing was kept - try again.",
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
