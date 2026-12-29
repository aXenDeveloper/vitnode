import type { DocsSearchPage } from "../public/search-pages";

import { searchDocsPages } from "../public/search-pages";

export function fileDocsSearch(
  read: (origin: string) => Promise<DocsSearchPage[] | Response>,
  headers: HeadersInit,
) {
  return async ({ request }: { request: Request }) => {
    const url = new URL(request.url);
    const query = url.searchParams.get("query")?.trim();
    if (!query) return Response.json([], { headers });
    const pages = await read(url.origin);
    if (!Array.isArray(pages)) return pages;
    return Response.json(searchDocsPages(pages, query), { headers });
  };
}
