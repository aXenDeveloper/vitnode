import type {
  MediaAction,
  MediaPage,
  MediaQuery,
} from "@vitnode/api/lib/media-contract";

import { manifest } from "@vitnode/api/manifest";

import { saveBlob } from "@/lib/save-blob";
import { fetcher } from "@/tanstack/fetcher";

export class MediaError extends Error {
  readonly status: number;
  constructor(status: number) {
    super("Media request failed");
    this.status = status;
  }
}

export const mediaPage = async (
  admin: boolean,
  query: MediaQuery,
  signal: AbortSignal,
): Promise<MediaPage> => {
  const response = await fetcher({
    plugin: manifest.id,
    module: admin ? "admin/files" : "users/files",
    path: "/media",
    method: "get",
    args: { query: { ...query } },
    options: { signal },
  });
  if (!response.ok) throw new MediaError(response.status);
  return await response.json();
};

export const mediaAction = async (admin: boolean, action: MediaAction) => {
  const response = await fetcher({
    plugin: manifest.id,
    module: admin ? "admin/files" : "users/files",
    path: "/media",
    method: "post",
    args: { body: action },
  });
  if (!response.ok) throw new MediaError(response.status);
  return await response.json();
};

export const downloadFile = async (
  admin: boolean,
  file: { id: number; name: string },
) => {
  const response = await fetcher({
    plugin: manifest.id,
    module: admin ? "admin/files" : "users/files",
    path: "/{id}/download",
    method: "get",
    args: { params: { id: String(file.id) }, query: {} },
  });
  if (!response.ok) throw new MediaError(response.status);
  saveBlob(await response.blob(), file.name, "attached");
};

export const expandSearch = async (admin: boolean, phrase: string) => {
  const response = await fetcher({
    plugin: manifest.id,
    module: admin ? "admin/files" : "users/files",
    method: "post",
    path: "/media/search-terms",
    args: { body: { phrase } },
  });
  if (response.status !== 200) throw new MediaError(response.status);
  const { terms } = await response.json();
  return [...new Set(terms)].join(" | ").slice(0, 255);
};
