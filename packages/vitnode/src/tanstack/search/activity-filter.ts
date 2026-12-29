import { z } from "zod";

import type { SearchFeedParams } from "@/views/search/search-feed-query";

export const streamSchema = z.object({
  name: z.string().max(48),
  search: z.string().max(200),
  tags: z.string().max(512),
  types: z.string().max(512),
  from: z.union([z.literal(""), z.iso.date()]),
  to: z.union([z.literal(""), z.iso.date()]),
  scope: z.enum(["all", "mine", "following", "recent"]),
  sort: z.enum(["newest", "oldest"]),
});
export type Stream = z.infer<typeof streamSchema>;

export const emptyStream: Stream = {
  name: "",
  search: "",
  tags: "",
  types: "",
  from: "",
  to: "",
  sort: "newest",
  scope: "all",
};
export const savedStreams = z.object({
  items: z.array(streamSchema).max(20),
  preferred: z.string().max(48),
});

export function streamParams(
  stream: Stream,
  viewer: string,
  now: number,
): SearchFeedParams {
  const { scope, sort, search, tags, types, from, to } = stream;
  const start = from ? new Date(from + "T00:00:00").toISOString() : undefined;

  return {
    viewer,
    scope: scope === "following" || scope === "mine" ? scope : undefined,
    search: search.trim() || undefined,
    tags: tags.trim() || undefined,
    types: types.trim() || undefined,
    sort,
    from:
      scope === "recent" ? new Date(now - 7 * 86400000).toISOString() : start,
    to: to ? new Date(to + "T23:59:59.999").toISOString() : undefined,
  };
}
