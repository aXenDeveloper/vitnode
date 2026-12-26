import type { MediaPolicy } from "./media-policy";
/** A virtual directory. Moving a directory never changes an object's storage key. */
export interface MediaFolder {
  id: number;
  name: string;
  parentId: number | null;
  userId: number;
  trashedAt: string | null;
}

/** A file visible to the requesting session. URLs are for display, never for persistence. */
export interface MediaFile {
  id: number;
  name: string;
  folderId: number | null;
  userId: number | null;
  owner: string | null;
  pluginId: string | null;
  mimeType: string | null;
  size: number;
  url: string | null;
  visibility: "public" | "private";
  dimensions: { width: number; height: number } | null;
  favorite: boolean;
  replaceable?: boolean;
  reaction?: { animated: boolean };
  tags: string[];
  createdAt: string;
  updatedAt: string;
  trashedAt: string | null;
}

/** Retained original bytes available for restoration. */
export interface MediaVersion {
  id: number;
  name: string;
  size: number;
  createdAt: string;
  url: string | null;
}

/** Query a page of at most 60 assets. Omit folderId for the root. */
export interface MediaQuery {
  folderId?: number;
  view?: "all" | "favorites" | "recent" | "trash" | "folder";
  kind?: "image" | "video" | "audio" | "document" | "archive";
  search?: string;
  sort?: "name" | "size" | "createdAt" | "mimeType";
  order?: "asc" | "desc";
  page?: number;
  detailId?: number;
  picker?: "1";
  contentTypeId?: string;
  purpose?: "editor" | "field";
}

/** Each operation is checked server-side, including every member of a selection. */
export type MediaAction =
  | {
      action: "createFolder";
      name: string;
      directory?: boolean;
      parentId?: number | null;
    }
  | { action: "rename"; id: number; folder?: boolean; name: string }
  | { action: "move"; ids: number[]; folder?: boolean; parentId: number | null }
  | { action: "favorite"; ids: number[]; value: boolean }
  | { action: "tags"; id: number; tags: string[] }
  | { action: "duplicate"; id: number; parentId?: number | null }
  | { action: "trash" | "restore" | "purge"; ids: number[]; folder?: boolean }
  | { action: "transfer"; id: number; userId: number }
  | { action: "revert"; id: number; versionId: number };

/** One Finder listing and optional per-file details. */
export interface MediaPage {
  files: MediaFile[];
  folders: MediaFolder[];
  total: number;
  usedBytes: number;
  policy: MediaPolicy;
  usage: string[];
  versions: MediaVersion[];
}
