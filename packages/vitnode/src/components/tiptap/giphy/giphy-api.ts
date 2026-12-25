import type { Editor } from "@tiptap/react";

import { Selection } from "@tiptap/pm/state";
import {
  giphyMediaUrlOf,
  RICH_TEXT_GIPHY_NODE,
} from "@vitnode/api/content/rich-text/giphy";
import { z } from "zod";

import type { EditorGiphyConfig } from "@/components/editor-provider";

export interface GiphyGif {
  alt: string;
  height: number;
  id: string;
  /** A 200px wide copy for the results grid, and its still frame. */
  preview: string;
  previewStill: null | string;
  src: string;
  still: null | string;
  width: number;
}

export interface GiphyPage {
  gifs: GiphyGif[];
  /** Where the next page starts, or `null` on the last one. */
  nextOffset: null | number;
}

export type GiphyErrorReason = "key" | "limit" | "network";

export class GiphyError extends Error {
  constructor(status: number) {
    super(`GIPHY answered ${status}`);
    this.reason =
      status === 401 || status === 403
        ? "key"
        : status === 429
          ? "limit"
          : "network";
  }

  /** `key`: the site's API key was refused. `limit`: it's used up for now. */
  readonly reason: GiphyErrorReason;
}

/** GIPHY's limit for the `q` parameter. */
export const GIPHY_QUERY_MAX_LENGTH = 50;

const PAGE_SIZE = 24;
// The last offsets GIPHY accepts.
const MAX_OFFSET = { search: 4999, trending: 499 };

const zodRendition = z.object({
  height: z.coerce.number().int().positive(),
  url: z.string(),
  webp: z.string().optional(),
  width: z.coerce.number().int().positive(),
});

const zodStill = z.object({ url: z.string() });

const zodGif = z.object({
  alt_text: z.string().optional(),
  id: z.string(),
  images: z.object({
    fixed_width: zodRendition,
    fixed_width_still: zodStill.optional(),
    original: zodRendition,
    original_still: zodStill.optional(),
  }),
  title: z.string().optional(),
});

const zodPage = z.object({
  data: z.array(z.unknown()),
  pagination: z.object({
    count: z.number(),
    offset: z.number(),
    total_count: z.number().optional(),
  }),
});

const toGif = (value: unknown): GiphyGif[] => {
  const parsed = zodGif.safeParse(value);
  if (!parsed.success) return [];

  const { alt_text, id, images, title } = parsed.data;
  const { fixed_width, fixed_width_still, original, original_still } = images;
  const src = giphyMediaUrlOf(original.webp) ?? giphyMediaUrlOf(original.url);
  const preview =
    giphyMediaUrlOf(fixed_width.webp) ?? giphyMediaUrlOf(fixed_width.url);
  if (src === null || preview === null) return [];

  return [
    {
      alt: [alt_text, title].find(text => text?.trim()) ?? "GIF",
      height: original.height,
      id,
      preview,
      previewStill: giphyMediaUrlOf(fixed_width_still?.url),
      src,
      still: giphyMediaUrlOf(original_still?.url),
      width: original.width,
    },
  ];
};

/** GIPHY takes two-letter codes, except for the two Chinese scripts. */
const giphyLanguageOf = (locale: string): string => {
  const { language, script } = new Intl.Locale(locale).maximize();
  if (language !== "zh") return language;

  return script === "Hant" ? "zh-TW" : "zh-CN";
};

/**
 * Searches GIPHY from the browser. GIPHY forbids proxying or caching its API,
 * so this never goes through the VitNode API.
 */
export const searchGiphy = async ({
  apiKey,
  locale,
  offset,
  query,
  rating = "pg",
  signal,
}: EditorGiphyConfig & {
  apiKey: string;
  locale: string;
  offset: number;
  /** Blank lists what is trending. */
  query: string;
  signal?: AbortSignal;
}): Promise<GiphyPage> => {
  const endpoint = query === "" ? "trending" : "search";
  const url = new URL(`https://api.giphy.com/v1/gifs/${endpoint}`);
  url.search = new URLSearchParams({
    api_key: apiKey,
    limit: String(PAGE_SIZE),
    offset: String(offset),
    rating,
    ...(query === "" ? {} : { lang: giphyLanguageOf(locale), q: query }),
  }).toString();

  const response = await fetch(url, { signal });
  if (!response.ok) throw new GiphyError(response.status);

  const { data, pagination } = zodPage.parse(await response.json());
  const next = pagination.offset + pagination.count;
  const isLast =
    pagination.count === 0 ||
    next > MAX_OFFSET[endpoint] ||
    next >= (pagination.total_count ?? Infinity);

  return { gifs: data.flatMap(toGif), nextOffset: isLast ? null : next };
};

export const insertGiphy = (editor: Editor, gif: GiphyGif): void => {
  const { alt, height, src, still, width } = gif;
  editor
    .chain()
    .focus()
    .insertContent({
      attrs: { alt, height, src, still, width },
      type: RICH_TEXT_GIPHY_NODE,
    })
    .run();
  // In an empty paragraph the GIF ends up selected, and typing would replace it.
  editor.commands.command(({ tr }) => {
    const after = Selection.findFrom(tr.doc.resolve(tr.selection.to), 1, true);
    if (after) tr.setSelection(after).scrollIntoView();

    return true;
  });
};
