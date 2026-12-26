import { fetcher } from "@vitnode/core/tanstack/fetcher";
import { docsOptions, files, folders } from "virtual:vitnode-docs";

import type { DocDetail, DocItem } from "../api/types";

import { catalog, isPage, localizedFiles } from "./catalog";

export const filesFor = (locale: string) =>
  localizedFiles(docsOptions.source === "admin" ? [] : files, locale);

const readTree = async (locale: string) => {
  if (docsOptions.source === "files") return { items: [], redirects: {} };
  const response = await fetcher({
    plugin: "@vitnode/docs",
    module: "docs",
    method: "get",
    path: "/tree",
    args: { query: { locale } },
    options: { cache: "no-store" },
  });
  if (response.status !== 200)
    throw new Error("Cannot load documentation navigation.");
  return await response.json();
};

export const inventory = async (locale: string) => {
  const pages = filesFor(locale);
  const { items, redirects } = await readTree(locale);
  const entries: DocItem[] = items;
  const aliases: Record<string, string> = redirects;
  return {
    ...catalog(
      docsOptions.baseUrl,
      pages,
      docsOptions.source === "admin" ? [] : folders,
      entries,
    ),
    pages,
    admin: new Map(entries.filter(isPage).map(item => [item.path, item])),
    redirects: new Map<string, string>(Object.entries(aliases)),
  };
};

export const getAdminPage = async (locale: string, path: string) => {
  if (docsOptions.source === "files") return null;
  const response = await fetcher({
    plugin: "@vitnode/docs",
    module: "docs",
    method: "get",
    path: "/page",
    args: { query: { locale, path } },
    options: { cache: "no-store" },
  });
  if (response.status === 404) return null;
  if (response.status !== 200)
    throw new Error("Cannot read documentation page.");
  const { item } = await response.json();
  return item;
};

export const exportAdminPages = async (
  locale: string,
  signal?: AbortSignal,
) => {
  if (docsOptions.source === "files") return [];
  const response = await fetcher({
    plugin: "@vitnode/docs",
    module: "docs",
    method: "get",
    path: "/export",
    args: { query: { locale } },
    options: { cache: "no-store", signal },
  });
  if (response.status !== 200)
    throw new Error("Cannot read published documentation.");
  const { items } = await response.json();
  const published: DocDetail[] = items;
  return published.filter(isPage);
};
