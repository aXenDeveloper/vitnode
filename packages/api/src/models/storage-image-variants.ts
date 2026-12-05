import type { FormatEnum, Sharp, SharpOptions } from "sharp";

import { rgbaToThumbHash } from "thumbhash";

import { imageVariantWidthsFor } from "@/lib/shared/images";

type SharpFactory = (input: Buffer, options?: SharpOptions) => Sharp;

/** One smaller copy of an uploaded image, recorded in `core_files.metadata.variants`. */
export interface StoredImageVariant {
  height: number;
  key: string;
  width: number;
}

/** A variant rendered and not yet stored. */
export interface RenderedImageVariant {
  body: Buffer;
  height: number;
  width: number;
}

/** ThumbHash encodes at most 100×100 pixels. */
const PLACEHOLDER_SIZE = 100;

/**
 * The smaller copies of an image, one per width in `IMAGE_VARIANT_WIDTHS`
 * below its own, encoded the same way as the stored original. Resized from the
 * uploaded bytes, not from the re-encoded original, so quality is lost once.
 */
export const renderImageVariants = async ({
  body,
  format,
  quality,
  sharp,
  sharpOptions,
  width,
}: {
  body: Buffer;
  format: keyof FormatEnum;
  quality: number;
  sharp: SharpFactory;
  sharpOptions: SharpOptions;
  width: number;
}): Promise<RenderedImageVariant[]> =>
  await Promise.all(
    imageVariantWidthsFor(width).map(async target => {
      const { data, info } = await sharp(body, sharpOptions)
        .resize({ width: target, withoutEnlargement: true })
        .toFormat(format, { quality })
        .toBuffer({ resolveWithObject: true });

      return { body: data, height: info.height, width: info.width };
    }),
  );

/**
 * A ThumbHash of the image as base64: about 30 characters that decode to a
 * blurred preview, shown while the image loads. `null` when sharp cannot read
 * it as pixels.
 */
export const renderImagePlaceholder = async ({
  body,
  sharp,
  sharpOptions,
}: {
  body: Buffer;
  sharp: SharpFactory;
  sharpOptions: SharpOptions;
}): Promise<null | string> => {
  try {
    const { data, info } = await sharp(body, sharpOptions)
      .resize(PLACEHOLDER_SIZE, PLACEHOLDER_SIZE, { fit: "inside" })
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });

    return Buffer.from(rgbaToThumbHash(info.width, info.height, data)).toString(
      "base64",
    );
  } catch {
    return null;
  }
};

/** `2026/07/editor/a1b2.webp` → `2026/07/editor/a1b2-w640.webp`. */
export const imageVariantKey = (key: string, width: number): string => {
  const slash = key.lastIndexOf("/");
  const dot = key.lastIndexOf(".");

  return dot > slash
    ? `${key.slice(0, dot)}-w${width}${key.slice(dot)}`
    : `${key}-w${width}`;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const positiveInteger = (value: unknown): null | number =>
  typeof value === "number" && Number.isInteger(value) && value > 0
    ? value
    : null;

/** The variants a `core_files.metadata` value records; `[]` when none. */
export const storedImageVariantsOf = (
  metadata: unknown,
): StoredImageVariant[] => {
  if (!isRecord(metadata) || !Array.isArray(metadata.variants)) return [];

  return metadata.variants.flatMap(item => {
    if (!isRecord(item) || typeof item.key !== "string") return [];
    const width = positiveInteger(item.width);
    const height = positiveInteger(item.height);

    return width === null || height === null
      ? []
      : [{ height, key: item.key, width }];
  });
};

/** The ThumbHash a `core_files.metadata` value records, or `null`. */
export const storedImagePlaceholderOf = (metadata: unknown): null | string =>
  isRecord(metadata) && typeof metadata.placeholder === "string"
    ? metadata.placeholder
    : null;
