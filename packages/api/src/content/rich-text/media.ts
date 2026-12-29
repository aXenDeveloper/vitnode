import { z } from "zod";

import type { RichTextNode } from "./document";

import { EDITOR_IMAGE_MAX_ALT_LENGTH } from "../../lib/shared/editor-uploads";
import { isImagePlaceholder, zodImageVariant } from "../../lib/shared/images";
import {
  positiveInteger,
  richTextImageVariantsOf,
  sanitizeRichTextSrc,
} from "./elements";
import { RICH_TEXT_SPOILER_NODE } from "./spoiler";
import {
  RICH_TEXT_YOUTUBE_NODE,
  youtubeThumbnailUrl,
  youtubeVideoIdOf,
} from "./youtube";

/** One picture or video of a document, for a preview such as a feed card. */
export const zodRichTextMedia = z.discriminatedUnion("kind", [
  z.object({
    alt: z.string(),
    height: z.number().nullable(),
    kind: z.literal("image"),
    /** A ThumbHash for a blurred preview while the image loads. */
    placeholder: z.string().nullable(),
    src: z.string(),
    /** Smaller copies for `srcset`, when the upload made them. */
    variants: z.array(zodImageVariant),
    width: z.number().nullable(),
  }),
  z.object({
    kind: z.literal("youtube"),
    thumbnail: z.string(),
    videoId: z.string(),
  }),
]);

export type RichTextMedia = z.infer<typeof zodRichTextMedia>;

const MEDIA_MAX_DEPTH = 64;

/**
 * The images and YouTube videos of a rich-text document, in reading order,
 * at most `limit` of them. Image `src` is sanitised like the renderer does,
 * so pass a document already patched for the viewer (private files get a
 * signed URL on read). Media inside a spoiler is left out. Browser-safe.
 *
 * @example
 * const media = richTextMediaOf(topic.body, { limit: 4 });
 */
export const richTextMediaOf = (
  document: unknown,
  { limit = 4 }: { limit?: number } = {},
): RichTextMedia[] => {
  const found: RichTextMedia[] = [];
  const walk = (node: unknown, depth: number): void => {
    if (found.length >= limit || depth > MEDIA_MAX_DEPTH) return;
    if (typeof node !== "object" || node === null) return;
    const { attrs, content, type } = node as RichTextNode;
    if (type === RICH_TEXT_SPOILER_NODE) return;

    if (type === "image") {
      const src = sanitizeRichTextSrc(attrs?.src);
      if (src !== null) {
        found.push({
          alt:
            typeof attrs?.alt === "string"
              ? attrs.alt.slice(0, EDITOR_IMAGE_MAX_ALT_LENGTH)
              : "",
          height: positiveInteger(attrs?.naturalHeight),
          kind: "image",
          placeholder: isImagePlaceholder(attrs?.placeholder)
            ? attrs.placeholder
            : null,
          src,
          variants: richTextImageVariantsOf(attrs),
          width: positiveInteger(attrs?.naturalWidth),
        });
      }

      return;
    }
    if (type === RICH_TEXT_YOUTUBE_NODE) {
      const videoId = youtubeVideoIdOf(attrs?.src);
      if (videoId !== null) {
        found.push({
          kind: "youtube",
          thumbnail: youtubeThumbnailUrl(videoId),
          videoId,
        });
      }

      return;
    }
    if (Array.isArray(content)) {
      for (const child of content) walk(child, depth + 1);
    }
  };
  walk(document, 0);

  return found;
};
