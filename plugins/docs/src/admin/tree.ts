import type { AdminDocItem, DocSaveInput } from "@/api/types";

export interface FilePage {
  path: string;
  title: string;
  file: string;
  description?: string;
  icon?: string;
  locale?: string;
}

export interface FileFolder {
  path: string;
  title?: string;
  pages?: readonly string[];
}

export interface TreeRow {
  key: string;
  path: string;
  title: string;
  source: "admin" | "files" | "mixed";
  kind: DocSaveInput["kind"];
  status: AdminDocItem["status"] | "deployed" | "group";
  item?: AdminDocItem;
  file?: FilePage;
  children: TreeRow[];
}

export const parentPath = (path: string) =>
  path.slice(0, Math.max(0, path.lastIndexOf("/")));
export const leaf = (path: string) => path.slice(path.lastIndexOf("/") + 1);

export const slug = (title: string) =>
  title
    .trim()
    .toLowerCase()
    .replaceAll("ł", "l")
    .normalize("NFKD")
    .replace(/\p{M}+/gu, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

export const inputOf = (entry: DocSaveInput): DocSaveInput => ({
  id: entry.id,
  version: entry.version,
  kind: entry.kind,
  locale: entry.locale,
  title: entry.title,
  path: entry.path,
  position: entry.position,
  href: entry.href,
  icon: entry.icon,
  description: entry.description,
  content: entry.content,
});

export const emptyPage = (
  locale: string,
  folder: string,
  position: number,
): DocSaveInput => ({
  kind: "page",
  path: folder ? folder + "/" : "",
  position,
  locale,
  title: "",
  description: "",
  icon: "",
  href: "",
  content: { type: "doc", content: [{ type: "paragraph" }] },
});

/** Preserve fixed MDX slots, placing extra entries in the rest slot.
 * All files remain inspectable, even ones intentionally omitted from the sidebar.
 */
export const makeTree = (
  files: readonly FilePage[],
  folders: readonly FileFolder[],
  items: readonly AdminDocItem[],
  locale: string,
): TreeRow[] => {
  const rows: TreeRow[] = [];
  const parents = new Map<string, TreeRow>();
  const rules = new Map(folders.map(folder => [folder.path, folder] as const));
  const ensure = (path: string): TreeRow => {
    const found = parents.get(path);
    if (found) return found;
    if (path.includes("/")) ensure(parentPath(path));
    const folder: TreeRow = {
      key: "folder:" + path,
      path,
      title: rules.get(path)?.title ?? leaf(path),
      kind: "folder",
      status: "group",
      source: "files",
      children: [],
    };
    parents.set(path, folder);
    rows.push(folder);
    return folder;
  };
  for (const folder of folders) if (folder.path) ensure(folder.path);
  for (const item of items) {
    if (item.kind === "folder") {
      const row = ensure(item.path);
      row.item = item;
      row.source = "admin";
      row.title = item.title;
      row.status = item.status;
    } else {
      if (item.path.includes("/")) ensure(parentPath(item.path));
      rows.push({
        key: "item:" + String(item.id),
        item,
        source: "admin",
        path: item.path,
        kind: item.kind,
        status: item.status,
        title: item.title,
        children: [],
      });
    }
  }
  for (const file of files) {
    if (file.path.includes("/")) ensure(parentPath(file.path));
    rows.push({
      key: "file:" + file.file,
      file,
      source: "files",
      path: file.path,
      kind: "page",
      status: "deployed",
      title: file.title,
      children: [],
    });
  }
  const roots: TreeRow[] = [];
  for (const row of rows) {
    const owner =
      row.kind === "page" && row.path && parents.has(row.path)
        ? row.path
        : parentPath(row.path);
    (parents.get(owner)?.children ?? roots).push(row);
  }
  const byName = new Intl.Collator(locale, { numeric: true });
  const sort = (children: TreeRow[], parent: string) => {
    const pages = rules.get(parent)?.pages;
    const rank = new Map(pages?.map((path, index) => [path, index] as const));
    const other = rank.get("...") ?? rank.get("z...a") ?? Infinity;
    const slot = (row: TreeRow) =>
      row.path === parent ? -1 : (rank.get(leaf(row.path)) ?? other);
    const reverse = rank.has("z...a") ? -1 : 1;
    const byPosition = !rules.has(parent) && children.every(row => row.item);
    children.sort(
      (a, b) =>
        slot(a) - slot(b) ||
        (byPosition ? (a.item?.position ?? 0) - (b.item?.position ?? 0) : 0) ||
        reverse * byName.compare(a.path, b.path),
    );
    for (const row of children) {
      if (!row.children.length) continue;
      sort(row.children, row.path);
      if (row.children.some(child => child.source !== row.source))
        row.source = "mixed";
    }
  };
  sort(roots, "");
  return roots;
};

export const filterRows = (
  rows: TreeRow[],
  term: string,
  source: string,
  status: string,
): TreeRow[] => {
  const matches = (row: TreeRow) =>
    (!source || row.source === source || row.source === "mixed") &&
    (!status || row.status === status) &&
    (row.title + " " + row.path)
      .toLowerCase()
      .includes(term.trim().toLowerCase());
  const filter = (row: TreeRow): TreeRow[] => {
    const children = row.children.flatMap(filter);
    return children.length || matches(row) ? [{ ...row, children }] : [];
  };
  return rows.flatMap(filter);
};

export const reorderItems = (rows: TreeRow[], from: number, to: number) => {
  const items = rows.flatMap(row => (row.item ? [row.item] : []));
  if (items.length !== rows.length || from < 0 || to < 0 || to >= items.length)
    return [];
  const item = items[from];
  if (!item || from === to) return [];
  items.splice(from, 1);
  items.splice(to, 0, item);
  return items.map(({ id, version }, index) => ({
    id,
    version,
    position: (index + 1) * 10,
  }));
};
