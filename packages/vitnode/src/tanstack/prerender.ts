import { createIsomorphicFn } from "@tanstack/react-start";
import { getRequestHeader } from "@tanstack/react-start/server";
import {
  isPageCacheRenderMarker,
  PAGE_CACHE_RENDER_HEADER,
} from "@vitnode/api/page-cache/tags";

const PRERENDER_REQUEST_HEADER = "x-nitro-prerender";

export const isPrerenderRequest = createIsomorphicFn()
  .server(() => {
    try {
      return getRequestHeader(PRERENDER_REQUEST_HEADER) !== undefined;
    } catch {
      return false;
    }
  })
  .client(() => false);

/**
 * Whether this render's HTML is shared by every visitor: a prerender written
 * to a file at build time, or a page the HTML cache renders once and stores.
 * Either way it must not contain the visitor's session - the browser loads
 * the account UI after hydration. Always false in the browser. Use this in a
 * route loader to defer private queries, never to decide access to content.
 *
 * @example
 * ```ts
 * import { isSharedRenderRequest } from "@vitnode/core/tanstack/plugin-routes";
 *
 * if (!isSharedRenderRequest()) await queryClient.query(viewerOptions);
 * ```
 */
export const isSharedRenderRequest = createIsomorphicFn()
  .server(() => {
    try {
      return (
        getRequestHeader(PRERENDER_REQUEST_HEADER) !== undefined ||
        isPageCacheRenderMarker(getRequestHeader(PAGE_CACHE_RENDER_HEADER))
      );
    } catch {
      return false;
    }
  })
  .client(() => false);
