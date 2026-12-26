import type { MediaFile, MediaFolder } from "@vitnode/api/lib/media-contract";

import { describe, expect, it, vi } from "vitest";

import {
  ancestors,
  canSelect,
  changeSelection,
  destinationFolders,
  itemKey,
  visibleFolders,
} from "./model";

const now = "2026-03-16T02:25:00Z";
const folder = (
  id: number,
  parentId: number | null = null,
  trashedAt: string | null = null,
): MediaFolder => ({
  id,
  parentId,
  userId: 1,
  name: `Directory ${id}`,
  trashedAt,
});
const folders = [
  folder(1),
  folder(2, 1),
  folder(3, 2),
  folder(4),
  folder(5, 1, now),
  folder(6, 5, now),
];
const file: MediaFile = {
  id: 1,
  folderId: null,
  userId: 1,
  owner: "Alex",
  name: "photo.PNG",
  mimeType: "image/png",
  size: 500,
  favorite: false,
  url: "/photo",
  visibility: "public",
  pluginId: null,
  dimensions: null,
  tags: [],
  createdAt: now,
  updatedAt: now,
  trashedAt: null,
};

describe("Media Finder", () => {
  it("uses a separate key space for folders and files", () => {
    const row = folders[0];
    expect(itemKey(file)).not.toBe(itemKey(row));
    expect(changeSelection([row], file, "range", [file], 3)).toEqual([file]);
  });

  it("orders the breadcrumb and handles incomplete or cyclic trees", () => {
    expect(ancestors(folders, 3)).toEqual(folders.slice(0, 3));
    expect(ancestors(folders, 99)).toEqual([]);
    expect(ancestors([folder(1, 2), folder(2, 1)], 1)).toHaveLength(2);
  });

  it("shows relevant folders and one entry per trashed tree", () => {
    const children = visibleFolders(folders, { view: "folder", folderId: 1 });
    expect(children).toEqual([folders[1]]);
    expect(visibleFolders(folders, { view: "trash" })).toEqual([folders[4]]);
    const matches = visibleFolders(folders, { search: "DIRECTORY 3" });
    expect(matches).toEqual([folders[2]]);
    expect(visibleFolders(folders, { page: 2 })).toEqual([]);
    expect(visibleFolders(folders, { kind: "image" })).toEqual([]);
    expect(visibleFolders(folders, { view: "favorites" })).toEqual([]);
  });

  it("omits trashed move targets and selected subtrees", () => {
    expect(destinationFolders(folders, [folders[0]])).toEqual([
      { folder: folders[3], path: "Directory 4" },
    ]);
    expect(destinationFolders(folders, [file])[2].path).toBe(
      "Directory 1 / Directory 2 / Directory 3",
    );
  });

  it("handles reverse ranges and allows deselecting at the cap", () => {
    const range = changeSelection(
      [folders[2]],
      folders[0],
      "range",
      folders,
      3,
    );
    expect(range).toEqual(folders.slice(0, 3));
    const selected = folders.slice(0, 2);
    const add = (item: MediaFolder) =>
      changeSelection(selected, item, "add", folders, 2);
    expect(add(folders[2])).toEqual(selected);
    expect(add(folders[0])).toEqual([folders[1]]);
    expect(changeSelection([], file, "only", [file], 0)).toEqual([]);
  });

  it("checks all field restrictions before allowing reuse", () => {
    const opts = {
      onSelect: vi.fn(),
      allowedExtensions: [".png"],
      allowedMimeTypes: ["image/png"],
      maxBytes: file.size,
    };
    expect(canSelect(file, opts)).toBe(true);
    expect(canSelect({ ...file, size: file.size + 1 }, opts)).toBe(false);
    expect(canSelect({ ...file, name: "photo.jpg" }, opts)).toBe(false);
    expect(canSelect({ ...file, mimeType: "image/jpeg" }, opts)).toBe(false);
    expect(canSelect({ ...file, trashedAt: now }, opts)).toBe(false);
    expect(canSelect(file, { ...opts, excludeIds: [file.id] })).toBe(false);
    expect(canSelect(file, { ...opts, accepts: () => false })).toBe(false);
  });
});
