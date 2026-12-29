import type {
  SearchSourceItem,
  SearchSourceQuery,
} from "@vitnode/core/tanstack/search";

import { fetcher } from "@vitnode/core/tanstack/fetcher";
import { docsOptions, loadMarkdown } from "virtual:vitnode-docs";

import type { DocDetail } from "../api/types";
import type { FilePage } from "./catalog";
import type { DocsSearchPage } from "./search-pages";

import { docsUrl } from "./catalog";
import { filesFor } from "./data";
import { searchDocsPages } from "./search-pages";
import { adminSearchRecord } from "./search-record";

const metadata = (page: DocDetail | FilePage) => ({
  breadcrumbs: page.path.split("/").slice(0, -1),
  title: page.title,
  description: page.description ?? "",
  icon: page.icon,
  url: docsUrl(docsOptions.baseUrl, page.path),
});

const fromAdmin = (page: DocDetail): DocsSearchPage => ({
  ...adminSearchRecord(page),
  url: docsUrl(docsOptions.baseUrl, page.path),
});

const queryAdmin = async (
  term: string,
  locale: string,
  signal: AbortSignal,
) => {
  if (docsOptions.source === "files" || !term.trim()) return [];
  const response = await fetcher({
    plugin: "@vitnode/docs",
    module: "docs",
    method: "get",
    path: "/search",
    args: { query: { locale, term: term.trim().slice(0, 100) } },
    options: { cache: "no-store", signal },
  });
  if (response.status !== 200) return [];
  const { items } = await response.json();
  return items;
};

const fromFile = async (page: FilePage): Promise<DocsSearchPage> => {
  const markdown = await loadMarkdown(page.file);
  let heading: string | undefined;
  let inFence = false;
  return {
    ...metadata(page),
    sections: markdown
      .split("\n")
      .filter(Boolean)
      .map(text => {
        if (/^\s*(?:```|~~~)/.test(text)) inFence = !inFence;
        const match = inFence ? null : /^#{1,6}\s+(.+)/.exec(text);
        if (match)
          heading = match[1]
            .toLowerCase()
            .replace(/[^\p{Letter}\p{Number} -]/gu, "")
            .replaceAll(" ", "-");
        return { heading, isHeading: Boolean(match), text: match?.[1] ?? text };
      }),
  };
};

// The global search source is client-only. Hold the immutable file index for
// the last language searched and read current AdminCP content on each request.
let index: { locale: string; pages: Promise<DocsSearchPage[]> } | undefined;

const buildIndex = async (files: FilePage[]) => {
  const result: DocsSearchPage[] = [];
  for (let i = 0; i < files.length; i += 8) {
    result.push(...(await Promise.all(files.slice(i, i + 8).map(fromFile))));
  }
  return result;
};

export const search = async ({ term, locale, signal }: SearchSourceQuery) => {
  const files = filesFor(locale);
  if (index?.locale !== locale) {
    const pages = buildIndex([...files.values()]);
    index = { locale, pages };
    void pages.catch(() => {
      if (index?.pages === pages) index = undefined;
    });
  }
  const [mdx, admin] = await Promise.all([
    index.pages,
    queryAdmin(term, locale, signal),
  ]);
  signal.throwIfAborted();
  const results = searchDocsPages(
    [...mdx, ...admin.filter(page => !files.has(page.path)).map(fromAdmin)],
    term,
  );
  const items: SearchSourceItem[] = [];
  for (const [i, page] of results.entries()) {
    if (page.type !== "page") continue;
    const next = results[i + 1];
    const hit = next?.type === "page" ? undefined : next;
    items.push({
      id: page.id,
      icon: page.icon,
      title: page.content,
      url: page.content.toLowerCase().includes(term.toLowerCase())
        ? page.url
        : (hit?.url ?? page.url),
      context: page.breadcrumbs?.join(" / "),
      excerpt: hit?.content,
    });
    if (items.length === 5) break;
  }
  return items;
};
