import type { DemoContext } from "../types";
import type { Client } from "./client";
import type { DemoImageAttrs } from "./images";
import type { DemoVideoAttrs } from "./videos";

import { isDemoImageKey } from "./images";
import { imageRefsOf, richText, videoRefsOf } from "./rich-text";
import { isDemoVideoKey } from "./videos";

/**
 * The photos and clips a post has uploaded, by key, so its edits reuse them.
 * `null`: an unknown key, or a photo that could not be had.
 */
export interface PostMedia {
  images: Map<string, DemoImageAttrs | null>;
  videos: Map<string, DemoVideoAttrs | null>;
}

export const newPostMedia = (): PostMedia => ({
  images: new Map(),
  videos: new Map(),
});

/**
 * The editor document for `text`. Each photo and clip it references is
 * uploaded as `uploader` the first time `media` sees it, and counted in
 * `counts`. `uploader.route` as in `DemoImageStore.prepare`.
 */
export const postDocument = async (
  { images, mention, videos }: DemoContext,
  {
    contentType,
    counts,
    media,
    text,
    uploader,
  }: {
    contentType: string;
    counts: { images: number; videos: number };
    media: PostMedia;
    text: string;
    uploader: { client: Client; route?: string };
  },
) => {
  for (const { alt, key } of imageRefsOf(text)) {
    if (media.images.has(key)) continue;
    const attrs = isDemoImageKey(key)
      ? await images.prepare(
          uploader.client,
          key,
          alt,
          contentType,
          uploader.route,
        )
      : null;
    media.images.set(key, attrs);
    if (attrs) counts.images++;
  }
  for (const { key, label } of videoRefsOf(text)) {
    if (media.videos.has(key)) continue;
    const attrs = isDemoVideoKey(key)
      ? await videos.prepare(
          uploader.client,
          key,
          label,
          contentType,
          uploader.route,
        )
      : null;
    media.videos.set(key, attrs);
    if (attrs) counts.videos++;
  }

  return richText(
    text,
    mention,
    key => {
      const attrs = media.images.get(key);

      return attrs ? { ...attrs } : undefined;
    },
    key => {
      const attrs = media.videos.get(key);

      return attrs ? { ...attrs } : undefined;
    },
  );
};
