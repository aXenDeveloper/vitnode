export interface DiscoveryItem {
  key: string;
  publishedAt: number;
  authors?: readonly string[];
  containers?: readonly string[];
  tags?: readonly string[];
  views?: number;
  reactions?: number;
  comments?: number;
  /** Engagement accumulated inside the requested window only. */
  recent?: { views?: number; reactions?: number; comments?: number };
}
export interface DiscoveryOptions {
  mode:
    | "popular"
    | "trending"
    | "related"
    | "following"
    | "personalized"
    | "continue"
    | "similar";
  now: number;
  source?: DiscoveryItem;
  interests?: Omit<DiscoveryItem, "key" | "publishedAt">;
  progress?: ReadonlyMap<string, { fraction: number; at: number }>;
  similarity?: ReadonlyMap<string, number>;
  muted?: ReadonlySet<string>;
  limit?: number;
  windowHours?: number;
  weights?: Partial<
    Record<
      "tags" | "authors" | "containers" | "views" | "comments" | "reactions",
      number
    >
  >;
}
const overlap = (a: readonly string[] = [], b: readonly string[] = []) => {
  const left = new Set(a);
  const right = new Set(b);
  let count = 0;
  for (const entry of left) if (right.has(entry)) count++;
  return count / Math.max(1, left.size + right.size - count);
};
const positive = (n = 0) => (Number.isFinite(n) ? Math.max(0, n) : 0);

/** Rank a bounded page that the viewer can already read. Never resolves a private id. */
export const discoverContent = <T extends DiscoveryItem>(
  visible: readonly T[],
  options: DiscoveryOptions,
): T[] => {
  if (visible.length > 1000)
    throw new RangeError("Rank at most 1000 candidates.");
  const { mode, source, now, interests } = options;
  const weights = {
    tags: 0.5,
    containers: 0.3,
    authors: 0.2,
    views: 1,
    reactions: 3,
    comments: 5,
    ...options.weights,
  };
  if (
    !Number.isFinite(now) ||
    !Object.values(weights).every(n => Number.isFinite(n) && n >= 0)
  )
    throw new RangeError("Invalid clock or weights.");
  const windowHours = options.windowHours ?? 168;
  const limit = options.limit ?? 10;
  if (
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 100 ||
    !Number.isFinite(windowHours) ||
    windowHours <= 0
  )
    throw new RangeError("Invalid limit or window.");
  const seen = new Set<string>();
  const result: { item: T; score: number }[] = [];
  for (const item of visible) {
    if (
      !item.key ||
      item.key === source?.key ||
      options.muted?.has(item.key) ||
      seen.has(item.key) ||
      !Number.isFinite(item.publishedAt) ||
      item.publishedAt > now
    )
      continue;
    seen.add(item.key);
    const age = (now - item.publishedAt) / 3600000;
    const other = mode === "related" ? source : interests;
    const affinity = () =>
      overlap(item.tags, other?.tags) * weights.tags +
      overlap(item.containers, other?.containers) * weights.containers +
      overlap(item.authors, other?.authors) * weights.authors;
    const signal = mode === "trending" ? item.recent : item;
    const engagement =
      positive(signal?.views) * weights.views +
      positive(signal?.reactions) * weights.reactions +
      positive(signal?.comments) * weights.comments;
    let score = 0;
    switch (mode) {
      case "related":
        score = affinity();
        break;
      case "following":
        score = affinity() > 0 ? 1 : 0;
        break;
      case "personalized":
        score =
          (affinity() * (1 + Math.log1p(engagement))) / (1 + age / windowHours);
        break;
      case "popular":
        score = engagement;
        break;
      case "trending":
        score = engagement / Math.pow(1 + age / windowHours, 1.5);
        break;
      case "similar":
        score = positive(options.similarity?.get(item.key));
        break;
      case "continue": {
        const progress = options.progress?.get(item.key);
        if (
          progress &&
          progress.fraction > 0 &&
          progress.fraction < 1 &&
          progress.at <= now
        )
          score = progress.at;
        break;
      }
    }
    if (score > 0 && Number.isFinite(score)) result.push({ item, score });
  }
  return result
    .sort(
      (a, b) =>
        b.score - a.score ||
        b.item.publishedAt - a.item.publishedAt ||
        (a.item.key < b.item.key ? -1 : 1),
    )
    .slice(0, limit)
    .map(entry => entry.item);
};
