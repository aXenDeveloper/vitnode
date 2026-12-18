/**
 * Names the data a response was built from, so a page rendered from it can be
 * invalidated when that data changes.
 *
 * An API route sets it (see `setPageCacheTags`); the server-side fetcher reads
 * it while a cached page renders, and the page is stored with every tag its
 * render read. Content Engine routes tag their responses on their own.
 */
export const PAGE_CACHE_TAGS_HEADER = "x-vitnode-cache-tags";

/**
 * Marks a request as a shared render: one whose HTML is stored and served to
 * every visitor, so it must not read the visitor's session. Set only by the
 * page cache on the request it renders, and stripped from incoming requests.
 */
export const PAGE_CACHE_RENDER_HEADER = "x-vitnode-shared-render";

const RENDER_TOKEN_KEY = Symbol.for("vitnode.page-cache.render-token");

export const pageCacheRenderToken = (): string => {
  const holder = globalThis as typeof globalThis & {
    [RENDER_TOKEN_KEY]?: string;
  };
  holder[RENDER_TOKEN_KEY] ??= crypto.randomUUID();

  return holder[RENDER_TOKEN_KEY];
};

export const isPageCacheRenderMarker = (
  value: null | string | undefined,
): boolean => value === pageCacheRenderToken();

/**
 * Where prerendered HTML is written in the public output, off the page's own
 * URL, so the server decides per request between that file and a render with
 * the published menus and General settings (see
 * `vitNodePrerenderedPagesNitroModule`).
 */
export const PRERENDERED_PAGES_DIR = "/_vitnode/prerendered";

/**
 * Marks a request for a prerendered page that VitNode's Nitro middleware hands
 * to the page cache because menus or General settings were published after
 * the build. Its value is the process's render token, so a visitor cannot set
 * it; the page cache strips it from every request it renders.
 */
export const PRERENDERED_PAGE_HEADER = "x-vitnode-prerendered-page";

/** `HIT`, `STALE`, `MISS`, `REVALIDATED` or `BYPASS` - for checking it works. */
export const PAGE_CACHE_STATUS_HEADER = "x-vitnode-cache";

/** A tag is any string; commas and whitespace are escaped on the wire. */
export const encodePageCacheTags = (tags: Iterable<string>): string =>
  [...new Set(tags)]
    .filter(tag => tag.length > 0)
    .map(tag => encodeURIComponent(tag))
    .join(",");

export const decodePageCacheTags = (
  value: null | string | undefined,
): string[] => {
  if (!value) return [];

  const tags: string[] = [];
  for (const part of value.split(",")) {
    const tag = part.trim();
    if (!tag) continue;
    try {
      tags.push(decodeURIComponent(tag));
    } catch {
      // Ignore only this malformed tag.
    }
  }
  return tags;
};
