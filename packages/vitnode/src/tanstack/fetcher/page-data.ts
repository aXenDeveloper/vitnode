import type { PagePart } from "@vitnode/api/lib/page-data";

import type { UniversalFetcher } from "@/lib/fetcher-client";

import { buildApiUrl } from "@/lib/fetcher/raw";

interface PageRead {
  args?: {
    params?: Record<string, unknown>;
    query?: Record<string, string | string[]>;
  };
  method: string;
  module: string;
  options?: RequestInit;
  path: string;
  plugin: string;
}

/**
 * One loader's typed GETs share a page response. The first cache miss starts
 * the read. A part can only answer its own path and query, once. Release the
 * snapshot in the loader's finally block so future refetches use the API.
 * Pass the regular universal fetcher for misses, all writes and a failed read.
 */
export const createPageFetcher = (
  fallback: UniversalFetcher,
  load: () => Promise<readonly PagePart[]>,
) => {
  let pending: Promise<Map<string, PagePart>> | undefined;
  let active = true;
  const read = async (call: PageRead) => {
    if (active && call.method === "get" && !call.options) {
      const url = buildApiUrl({
        pluginId: call.plugin,
        module: call.module,
        path: call.path,
        params: call.args?.params,
        query: call.args?.query,
      });
      const key = url.pathname + url.search;
      pending ??= load()
        .catch((error: unknown): readonly PagePart[] => {
          // oxlint-disable-next-line no-console
          console.error(
            "[VitNode] The combined page read failed, so each part is read on its own.",
            error,
          );

          return [];
        })
        .then(parts => new Map(parts.map(part => [part.path, part])));
      const parts = await pending;
      const part = parts.get(key);
      if (active && part) {
        parts.delete(key);
        return Response.json(part.body, {
          headers: part.private ? { "Cache-Control": "private, no-store" } : {},
        });
      }
    }
    return await fallback(call as never);
  };
  return {
    fetcher: read as UniversalFetcher,
    release: () => {
      active = false;
      pending = undefined;
    },
  };
};
