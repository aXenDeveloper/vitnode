import type { Context } from "hono";

import { and, eq, inArray } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import { core_files } from "@/database/files";
import { describeError } from "@/lib/error-details";
import {
  REACTION_IMAGE_MIME_TYPES,
  REACTIONS_LIMITS,
} from "@/lib/reactions/const";

const FORMATS = {
  gif: "image/gif",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
} as const;

type Format = keyof typeof FORMATS;

const isFormat = (value: unknown): value is Format =>
  typeof value === "string" && value in FORMATS;

const FOLDER = "reactions";

/** `metadata.source` of the files {@link storeReactionImage} stores. */
const SOURCES = { image: "reaction", poster: "reaction-poster" } as const;

export interface StoredReactionImage {
  animated: boolean;
  fileId: number;
  height: null | number;
  posterFileId: null | number;
  posterUrl: null | string;
  url: string;
  width: null | number;
}

/**
 * Checks an uploaded reaction image by its real bytes (not its declared type),
 * scales it into a `REACTIONS_LIMITS.imageMaxSide` square keeping animation,
 * stores it and - for an animated image - a static PNG of its first frame.
 *
 * @throws `HTTPException(400)` for a file that is not PNG, JPEG, WebP or GIF, or too big.
 */
export const storeReactionImage = async (
  c: Context,
  file: File,
  userId: number,
): Promise<StoredReactionImage> => {
  if (file.size > REACTIONS_LIMITS.imageMaxBytes) {
    throw new HTTPException(400, {
      message: `This image is larger than ${REACTIONS_LIMITS.imageMaxBytes / 1024} KB. Choose a smaller one.`,
    });
  }

  const { default: sharp } = await import("sharp");
  const input = Buffer.from(await file.arrayBuffer());
  const metadata = await sharp(input, { animated: true })
    .metadata()
    .catch(() => null);
  if (!metadata || !isFormat(metadata.format)) {
    throw new HTTPException(400, {
      message: "Choose a PNG, JPEG, WebP or GIF image.",
    });
  }

  const format = metadata.format;
  const mimeType = FORMATS[format];
  const animated = (metadata.pages ?? 1) > 1;
  const side = REACTIONS_LIMITS.imageMaxSide;
  const height = metadata.pageHeight ?? metadata.height;
  const tooBig = metadata.width > side || height > side;

  const body = tooBig
    ? await sharp(input, { animated: true })
        .resize(side, side, { fit: "inside", withoutEnlargement: true })
        .toFormat(format)
        .toBuffer()
    : input;
  const scaled = tooBig
    ? await sharp(body, { animated: true }).metadata()
    : metadata;
  const finalWidth = scaled.width;
  const finalHeight = scaled.pageHeight ?? scaled.height;
  const baseName = file.name.replace(/\.[^.]+$/, "") || "reaction";
  const storage = c.get("storage");

  const stored = await storage.upload({
    allowedMimeTypes: [...REACTION_IMAGE_MIME_TYPES],
    file: new File([new Uint8Array(body)], `${baseName}.${format}`, {
      type: mimeType,
    }),
    folder: FOLDER,
    maxBytes: REACTIONS_LIMITS.imageMaxBytes,
    metadata: {
      animated,
      height: finalHeight,
      source: SOURCES.image,
      width: finalWidth,
    },
    userId,
  });

  let poster: null | { id: number; url: string } = null;
  if (animated) {
    const posterBody = await sharp(body).png().toBuffer();
    const storedPoster = await storage.upload({
      allowedMimeTypes: ["image/png"],
      file: new File([new Uint8Array(posterBody)], `${baseName}-poster.png`, {
        type: "image/png",
      }),
      folder: FOLDER,
      metadata: {
        animated: false,
        height: finalHeight,
        source: SOURCES.poster,
        width: finalWidth,
      },
      userId,
    });
    poster = { id: storedPoster.id, url: storedPoster.url };
  }

  return {
    animated,
    fileId: stored.id,
    height: finalHeight,
    posterFileId: poster?.id ?? null,
    posterUrl: poster?.url ?? null,
    url: stored.url,
    width: finalWidth,
  };
};

/** What each of `ids` was stored as here; every other file is left out. */
const reactionFileSources = async (
  c: Context,
  ids: readonly number[],
): Promise<Map<number, unknown>> => {
  if (ids.length === 0) return new Map();
  const rows = await c
    .get("db")
    .select({ id: core_files.id, metadata: core_files.metadata })
    .from(core_files)
    .where(
      and(
        inArray(core_files.id, [...ids]),
        eq(core_files.folder, FOLDER),
        eq(core_files.visibility, "public"),
      ),
    );
  const known = new Set<unknown>(Object.values(SOURCES));

  return new Map(
    rows
      .map(row => [row.id, row.metadata.source] as const)
      .filter(([, source]) => known.has(source)),
  );
};

interface ReactionFileIds {
  fileId: null | number;
  posterFileId: null | number;
}

/**
 * Whether a reaction may point at these files: only images and posters that
 * {@link storeReactionImage} stored, or the ones the reaction already has.
 */
export const canUseReactionFiles = async (
  c: Context,
  next: ReactionFileIds,
  current?: ReactionFileIds,
): Promise<boolean> => {
  const fileId = next.fileId === current?.fileId ? null : next.fileId;
  const posterFileId =
    next.posterFileId === current?.posterFileId ? null : next.posterFileId;
  const sources = await reactionFileSources(
    c,
    [fileId, posterFileId].filter(id => id !== null),
  );

  return (
    (fileId === null || sources.get(fileId) === SOURCES.image) &&
    (posterFileId === null || sources.get(posterFileId) === SOURCES.poster)
  );
};

/**
 * Deletes reaction image files no reaction points at any more. A file that was
 * not stored as a reaction image stays: `reactions:can_manage` does not allow
 * deleting it. Best effort.
 */
export const deleteReactionFiles = async (
  c: Context,
  ids: readonly (null | number)[],
): Promise<void> => {
  const storage = c.get("storage");
  const logFailure = async (error: unknown) => {
    await c
      .get("log")
      .warn(
        `[Reactions] Unused image files were not deleted: ${describeError(error)}`,
      )
      .catch(() => undefined);
  };
  const sources = await reactionFileSources(
    c,
    ids.filter(id => id !== null),
  ).catch(async (error: unknown) => {
    await logFailure(error);

    return new Map<number, unknown>();
  });
  await Promise.all(
    [...sources.keys()].map(async id =>
      storage.deleteFile(id).catch(async (error: unknown) => {
        // Another reaction still uses the file.
        if (error instanceof HTTPException && error.status === 409) return;
        await logFailure(error);
      }),
    ),
  );
};
