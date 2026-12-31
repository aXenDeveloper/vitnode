import { queryOptions } from "@tanstack/react-query";
import { manifest } from "@vitnode/api/manifest";

import { fetcherClient } from "@/lib/fetcher-client";
import { RECORD_STALE_TIME } from "@/lib/query-freshness";
import { fetcher } from "@/tanstack/fetcher";
import { adminQueryRoot } from "@/views/admin/table/query";
import { runAdminAction } from "@/views/admin/views/core/shared/admin-mutation";
import { readAdminJson } from "@/views/admin/views/core/shared/admin-read";

export const FILE_ALT_POLICIES = ["automatic", "manual", "disabled"] as const;
export type FileAltPolicy = (typeof FILE_ALT_POLICIES)[number];

export interface FileAltLanguage {
  code: string;
  name: string;
  origin: "ai" | "human" | null;
  stale: boolean;
  text: null | string;
  updatedAt: Date | null | string;
}

export interface FileAlt {
  altPolicy: FileAltPolicy;
  languages: FileAltLanguage[];
}

export type FileAltFetcher = (id: number) => Promise<FileAlt>;

export const fetchFileAlt: FileAltFetcher = async id => {
  const response = await fetcher({
    plugin: manifest.id,
    args: { params: { id } },
    method: "get",
    module: "admin/files",
    path: "/{id}/alt",
  });

  return await readAdminJson(response, "a file's alt text", `id=${id}`);
};

export const fileAltQueryRoot = adminQueryRoot("files-alt");

export const fileAltQueryKey = (id: number) =>
  [...fileAltQueryRoot, id] as const;

export const fileAltQueryOptions = (id: number) =>
  queryOptions({
    queryFn: async () => await fetchFileAlt(id),
    queryKey: fileAltQueryKey(id),
    // AI writes missing texts in the background, after the sheet has closed.
    refetchOnMount: true,
    retry: false,
    staleTime: RECORD_STALE_TIME,
  });

export const saveFileAlt = async (
  id: number,
  body: { languageCode: string; text: string },
) =>
  await runAdminAction(
    async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { body, params: { id } },
        method: "put",
        module: "admin/files",
        path: "/{id}/alt",
      }),
  );

export const removeFileAlt = async (id: number, languageCode: string) =>
  await runAdminAction(
    async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { params: { id }, query: { languageCode } },
        method: "delete",
        module: "admin/files",
        path: "/{id}/alt",
      }),
  );

export const saveFileAltPolicy = async (id: number, altPolicy: FileAltPolicy) =>
  await runAdminAction(
    async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { body: { altPolicy }, params: { id } },
        method: "put",
        module: "admin/files",
        path: "/{id}/alt-policy",
      }),
  );
