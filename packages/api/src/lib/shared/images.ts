import { thumbHashToAverageRGBA, thumbHashToDataURL } from "thumbhash";
import { z } from "zod";

/**
 * The widths, in pixels, an uploaded image is also stored at when
 * `storage.image` is on. Only widths smaller than the original are made, so a
 * 900px picture gets 320 and 640 and keeps its own size as the largest.
 */
export const IMAGE_VARIANT_WIDTHS: readonly number[] = [320, 640, 1080, 1920];

/** A variant is skipped when it would save less than this share of the width. */
const VARIANT_MIN_SHRINK = 0.9;

/** The variant widths to make for an image `width` pixels wide. */
export const imageVariantWidthsFor = (width: number): number[] =>
  IMAGE_VARIANT_WIDTHS.filter(
    variant => variant < Math.floor(width * VARIANT_MIN_SHRINK),
  );

/** One smaller copy of an image, as a reader receives it. */
export const zodImageVariant = z.object({
  src: z.string(),
  width: z.number().int().positive(),
});

export type ImageVariant = z.infer<typeof zodImageVariant>;

/** A ThumbHash is at most 25 bytes, so its base64 at most 36 characters. */
const PLACEHOLDER_MAX_LENGTH = 48;

const PLACEHOLDER_PATTERN = /^[A-Za-z0-9+/]+={0,2}$/;

const decodePlaceholder = (placeholder: unknown): null | Uint8Array => {
  if (
    typeof placeholder !== "string" ||
    placeholder.length > PLACEHOLDER_MAX_LENGTH ||
    !PLACEHOLDER_PATTERN.test(placeholder)
  ) {
    return null;
  }
  try {
    const binary = atob(placeholder);
    if (binary.length < 5) return null;

    return Uint8Array.from(binary, char => char.charCodeAt(0));
  } catch {
    return null;
  }
};

/**
 * The average colour of an image's ThumbHash placeholder, as `rgb(...)`, for a
 * background while the image loads. `null` for an image with transparency and
 * for anything that is not a valid placeholder. Browser-safe.
 */
export const imagePlaceholderColor = (placeholder: unknown): null | string => {
  const hash = decodePlaceholder(placeholder);
  if (!hash) return null;
  try {
    const { a, b, g, r } = thumbHashToAverageRGBA(hash);
    // Behind a see-through image the colour would stay visible after it loads.
    if (a < 0.99) return null;
    const channel = (value: number) =>
      Math.round(Math.min(1, Math.max(0, value)) * 255);

    return `rgb(${channel(r)} ${channel(g)} ${channel(b)})`;
  } catch {
    return null;
  }
};

/**
 * The blurred preview of an image's ThumbHash placeholder, as a tiny PNG data
 * URL (about 1-2 KB). Decode it in the browser rather than ship it in HTML.
 * `null` for anything that is not a valid placeholder. Browser-safe.
 */
export const imagePlaceholderDataUrl = (
  placeholder: unknown,
): null | string => {
  const hash = decodePlaceholder(placeholder);
  if (!hash) return null;
  try {
    return thumbHashToDataURL(hash);
  } catch {
    return null;
  }
};

/** Whether a value is a placeholder this module can decode. */
export const isImagePlaceholder = (value: unknown): value is string =>
  decodePlaceholder(value) !== null;

/**
 * The `srcset` of an image from its variants and, when its width is known,
 * the original as the largest candidate. `null` when there is nothing to pick
 * between. Sources are used as given: sanitise them first.
 *
 * @example
 * imageSrcSet([{ src: "/a-w640.webp", width: 640 }], { src: "/a.webp", width: 1600 });
 * // "/a-w640.webp 640w, /a.webp 1600w"
 */
export const imageSrcSet = (
  variants: readonly ImageVariant[],
  original?: { src: string; width: null | number },
): null | string => {
  const candidates = [...variants];
  const largest = original?.width;
  if (
    original &&
    largest &&
    !candidates.some(candidate => candidate.width >= largest)
  ) {
    candidates.push({ src: original.src, width: largest });
  }
  if (candidates.length < 2) return null;

  return candidates
    .toSorted((a, b) => a.width - b.width)
    .map(
      candidate =>
        `${candidate.src.replaceAll(" ", "%20").replaceAll(",", "%2C")} ${candidate.width}w`,
    )
    .join(", ");
};
