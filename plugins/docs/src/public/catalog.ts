import type { DocItem } from "../api/types";

export interface FilePage {
  file: string;
  path: string;
  title: string;
  description?: string;
  icon?: string;
  locale?: string;
}

export interface FileFolder {
  path: string;
  title?: string;
  pages?: readonly string[];
  icon?: string;
  root?: boolean | string;
}

export const docsUrl = (baseUrl: string, path: string) =>
  path ? `${baseUrl}/${path}` : baseUrl;

export const isPage = (item: DocItem) =>
  item.kind === "page" || item.kind === "folder";

/** Prefer the requested language to a neutral source, never to another language. */
export const localizedFiles = (files: readonly FilePage[], locale: string) => {
  const pages = new Map<string, FilePage>();
  for (const file of files) {
    if (file.locale && file.locale !== locale) continue;
    if (file.locale || !pages.has(file.path)) pages.set(file.path, file);
  }
  return pages;
};

export interface Entry {
  path: string;
  name: string;
  icon?: string;
  href?: string;
  external?: boolean;
  kind: "folder" | "link" | "page" | "separator";
  root?: boolean | string;
  children?: Entry[];
}

const basename = (path: string) =>
  path ? path.slice(path.lastIndexOf("/") + 1) : "index";

const order = (children: Entry[], pages: readonly string[]) => {
  const entries = new Map(children.map(child => [basename(child.path), child]));
  const explicit = new Set(pages.map(page => page.replace(/^!|^\.\.\./, "")));
  const ordered: Entry[] = [];
  for (const [index, page] of pages.entries()) {
    if (page === "..." || page === "z...a") {
      const rest = children.filter(
        child => !explicit.has(basename(child.path)),
      );
      ordered.push(...(page === "..." ? rest : rest.reverse()));
    } else if (page.startsWith("...")) {
      ordered.push(...(entries.get(page.slice(3))?.children ?? []));
    } else if (page.startsWith("---") && page.endsWith("---")) {
      ordered.push({
        kind: "separator",
        name: page.slice(3, -3),
        path: `#${index}`,
      });
    } else {
      const link = /^(external:)?(?:\[([^\]]+)\])?\[([^\]]+)\]\((.+)\)$/.exec(
        page,
      );
      if (link) {
        ordered.push({
          kind: "link",
          path: `#${index}`,
          name: link[3],
          icon: link[2],
          external: Boolean(link[1]) || undefined,
          href: link[4],
        });
      } else {
        const child = entries.get(page);
        if (child) ordered.push(child);
      }
    }
  }
  return ordered;
};

/** A single inventory drives both the Fumadocs tree and the directory landing view. */
export const catalog = (
  baseUrl: string,
  files: ReadonlyMap<string, FilePage>,
  folders: readonly FileFolder[],
  items: readonly DocItem[],
) => {
  const metadata = new Map(folders.map(folder => [folder.path, folder]));
  const byPath = new Map<string, Entry>();
  const root: Entry = { children: [], kind: "folder", name: "", path: "" };
  byPath.set("", root);
  const ensure = (path: string): Entry => {
    const found = byPath.get(path);
    if (found) return found;
    const parent = ensure(path.slice(0, Math.max(0, path.lastIndexOf("/"))));
    const child: Entry = {
      kind: "folder",
      path,
      name: basename(path).replaceAll("-", " "),
    };
    parent.children ??= [];
    parent.kind = "folder";
    parent.children.push(child);
    byPath.set(path, child);
    return child;
  };

  const positions = new Map<string, number>();
  for (const item of items) {
    const entry = ensure(item.path);
    positions.set(item.path, item.position);
    entry.kind = entry.children ? "folder" : item.kind;
    entry.name = item.title;
    entry.icon = item.icon;
    if (item.kind === "link") entry.href = item.href;
    if (isPage(item)) entry.href = docsUrl(baseUrl, item.path);
  }
  for (const file of files.values()) {
    const entry = ensure(file.path);
    entry.kind = entry.children ? "folder" : "page";
    entry.name = file.title;
    entry.icon = file.icon;
    entry.href = docsUrl(baseUrl, file.path);
  }
  for (const folder of folders) {
    const entry = byPath.get(folder.path);
    if (!entry) continue;
    entry.name = folder.title ?? entry.name;
    entry.icon = folder.icon ?? entry.icon;
    entry.root = folder.root;
    entry.kind = "folder";
  }

  if (root.href) {
    root.children?.unshift({ ...root, children: undefined, kind: "page" });
  }
  const sort = (entry: Entry) => {
    const children = entry.children ?? [];
    children.forEach(sort);
    const meta = metadata.get(entry.path);
    const manual = !meta && (positions.has(entry.path) || !files.size);
    children.sort((a, b) => {
      const difference = manual
        ? (positions.get(a.path) ?? 0) - (positions.get(b.path) ?? 0)
        : 0;
      return difference || a.path.localeCompare(b.path, "en");
    });
    if (meta?.pages) entry.children = order(children, meta.pages);
  };
  sort(root);
  return { byPath, root };
};
