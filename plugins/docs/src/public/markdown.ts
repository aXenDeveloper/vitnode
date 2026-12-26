import type { RichTextDocument } from "@vitnode/api/content/rich-text";

import { docsOptions, loadMarkdown } from "virtual:vitnode-docs";

import { docsUrl } from "./catalog";
import { exportAdminPages, filesFor, getAdminPage, inventory } from "./data";
import { richTextMarkdown } from "./rich-text";

interface DocumentText {
  content?: RichTextDocument;
  description?: string;
  file?: string;
  title: string;
}

export const documentText = async (item: DocumentText) => {
  const body = item.file ? await loadMarkdown(item.file) :
    item.content ? richTextMarkdown(item.content) : "";
  return [`# ${item.title}`, item.description, body.trim()].filter(Boolean).join("\n\n") + "\n";
};

interface ExportOptions {
  locale: string;
  origin: string;
}

const response = (body: string, type: string, canonical?: string) =>
  new Response(body, {
    headers: {
      "Content-Type": `${type}; charset=utf-8`,
      "Cache-Control": docsOptions.source === "files" ? "public, max-age=0, must-revalidate" : "no-store",
      "X-Content-Type-Options": "nosniff",
      ...(canonical ? { Link: `<${canonical}>; rel="canonical"` } : {}),
    },
  });

const absolute = (origin: string, path: string) =>
  new URL(docsUrl(docsOptions.baseUrl, path), origin).href;

/** Respond to a Markdown route using its relative slug without a .md suffix. */
export const docsMarkdown = async ({ locale, origin, path }: ExportOptions & { path: string }) => {
  const page = filesFor(locale).get(path) ?? await getAdminPage(locale, path);
  if (!page) return new Response(null, { status: 404 });
  return response(await documentText(page), "text/markdown", absolute(origin, path));
};

/** Published HTML paths for the host sitemap, without a locale prefix. */
export const docsSitemapUrls = async (locale: string) => {
  const { pages, admin } = await inventory(locale);
  const paths = new Set([...pages.keys(), ...admin.keys()]);
  if (paths.size) paths.add("");
  return [...paths].map(path => ({ path: docsUrl(docsOptions.baseUrl, path) }));
};

/** Generate the short or full agent view from the same public inventory. */
export const docsLlms = async ({ locale, origin, full }: ExportOptions & { full: boolean }) => {
  const pages = new Map<string, DocumentText>(filesFor(locale));
  const admin = full ? await exportAdminPages(locale) : (await inventory(locale)).admin.values();
  for (const page of admin) {
    if (!pages.has(page.path)) pages.set(page.path, page);
  }
  const lines = ["# Documentation"];
  const list = [...pages];
  // Avoid starting hundreds of dynamic imports at once on a Worker.
  for (let i = 0; i < list.length; i += 8) {
    const texts = await Promise.all(list.slice(i, i + 8).map(async ([path, page]) => {
      const url = absolute(origin, path);
      if (full) return `${await documentText(page)}\n<${url}>`;
      const title = page.title.replace(/[\n\r\[\]]/g, " ");
      return `- [${title}](${url})${page.description ? `: ${page.description}` : ""}`;
    }));
    lines.push(...texts);
  }
  return response(lines.join(full ? "\n\n" : "\n") + "\n", "text/plain");
};
