import type {
  MediaFile,
  MediaFolder,
  MediaQuery,
} from "@vitnode/api/lib/media-contract";

import { validateFile } from "@vitnode/api/lib/file-constraints";

/** Scope and restrictions of the form field opening the picker. */
export interface MediaPickerOptions {
  /** Uses the AdminCP session and its file permissions. */
  admin?: boolean;
  /** Filter further for special fields, such as reaction icons. */
  accepts?: (file: MediaFile) => boolean;
  allowedExtensions?: readonly string[];
  allowedMimeTypes?: readonly string[];
  maxBytes?: number;
  multiple?: boolean;
  maxFiles?: number;
  /** Already attached files don't appear a second time. */
  excludeIds?: readonly number[];
  contentTypeId?: string;
  purpose?: "editor" | "field";
  /** Receives stored rows in selection order without re-uploading. */
  onSelect: (files: MediaFile[]) => void;
}

export type Item = MediaFile | MediaFolder;
export type Layout = "grid" | "list" | "columns";
export const isFolder = (item: Item): item is MediaFolder => "parentId" in item;
export const isFile = (item: Item): item is MediaFile => !isFolder(item);
export const itemKey = (item: Item) =>
  isFolder(item) ? `folder-${item.id}` : `file-${item.id}`;
export const idsOf = (items: Item[]) => items.map(item => item.id);

export const canSelect = (file: MediaFile, picker: MediaPickerOptions) =>
  !file.trashedAt &&
  !picker.excludeIds?.includes(file.id) &&
  !validateFile(
    {
      allowedExtensions: picker.allowedExtensions,
      allowedMimeTypes: picker.allowedMimeTypes,
      maxBytes: picker.maxBytes ?? Number.MAX_SAFE_INTEGER,
    },
    file,
  ) &&
  (picker.accepts?.(file) ?? true);

export const ancestors = (folders: MediaFolder[], id?: number | null) => {
  const byId = new Map(folders.map(folder => [folder.id, folder]));
  const path: MediaFolder[] = [];
  const seen = new Set<number>();
  let current = id;
  while (current && !seen.has(current)) {
    const row = byId.get(current);
    if (!row) break;
    seen.add(current);
    path.unshift(row);
    current = row.parentId;
  }
  return path;
};

export const visibleFolders = (folders: MediaFolder[], where: MediaQuery) => {
  if (
    where.kind ||
    where.view === "favorites" ||
    where.view === "recent" ||
    (where.page ?? 1) > 1
  )
    return [];
  const trash = where.view === "trash";
  const trashedIds = new Set(folders.filter(f => f.trashedAt).map(f => f.id));
  const term = where.search?.trim().toLowerCase();
  return folders
    .filter(folder => {
      if (Boolean(folder.trashedAt) !== trash) return false;
      if (term) return folder.name.toLowerCase().includes(term);
      if (trash) return !folder.parentId || !trashedIds.has(folder.parentId);
      return folder.parentId === (where.folderId ?? null);
    })
    .sort(
      (a, b) =>
        a.name.localeCompare(b.name) *
        (where.order === "desc" && where.sort === "name" ? -1 : 1),
    );
};

export const destinationFolders = (folders: MediaFolder[], items: Item[]) => {
  const unavailable = new Set(items.filter(isFolder).map(item => item.id));
  const children = new Map<number | null, MediaFolder[]>();
  for (const folder of folders) {
    if (folder.trashedAt || unavailable.has(folder.id)) continue;
    const siblings = children.get(folder.parentId) ?? [];
    siblings.push(folder);
    children.set(folder.parentId, siblings);
  }
  const options: { folder: MediaFolder; path: string }[] = [];
  const visit = (parentId: number | null, prefix: string) => {
    const rows = children.get(parentId);
    if (!rows) return;
    children.delete(parentId);
    for (const folder of rows.sort((a, b) => a.name.localeCompare(b.name))) {
      const path = prefix + folder.name;
      options.push({ folder, path });
      visit(folder.id, path + " / ");
    }
  };
  visit(null, "");
  return options;
};

export const changeSelection = (
  selected: Item[],
  item: Item,
  mode: "add" | "only" | "range",
  visible: Item[],
  limit: number,
) => {
  if (limit < 1) return [];
  const key = itemKey(item);
  if (
    mode === "only" ||
    limit === 1 ||
    !selected.length ||
    isFolder(item) !== isFolder(selected[0])
  )
    return [item];
  if (mode === "range") {
    const anchor = selected.at(-1);
    const start = anchor
      ? visible.findIndex(v => itemKey(v) === itemKey(anchor))
      : -1;
    const end = visible.findIndex(v => itemKey(v) === key);
    if (start >= 0 && end >= 0)
      return visible
        .slice(Math.min(start, end), Math.max(start, end) + 1)
        .slice(0, limit);
  }
  if (selected.some(v => itemKey(v) === key))
    return selected.filter(v => itemKey(v) !== key);
  return selected.length >= limit ? selected : [...selected, item];
};
