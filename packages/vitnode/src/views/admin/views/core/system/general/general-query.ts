import type { SiteSettingsUpdate } from "@vitnode/api/lib/site-settings";
import type {
  SiteSettingsAdmin,
  SiteSettingsAdminImage,
  zodSiteSettingsError,
} from "@vitnode/api/modules/admin/site/general.schema";
import type { z } from "zod";

import { keepPreviousData, queryOptions } from "@tanstack/react-query";
import { manifest } from "@vitnode/api/manifest";

import { fetcherClient } from "@/lib/fetcher-client";
import { RECORD_STALE_TIME } from "@/lib/query-freshness";
import { fetcher } from "@/tanstack/fetcher";
import { adminQueryRoot } from "@/views/admin/table/query";
import {
  type AdminMutationResult,
  runAdminJsonAction,
} from "@/views/admin/views/core/shared/admin-mutation";
import { readAdminJson } from "@/views/admin/views/core/shared/admin-read";

export type { SiteSettingsAdmin, SiteSettingsAdminImage };

/** The body of a refused save or upload. */
export type SiteSettingsErrorBody = z.infer<typeof zodSiteSettingsError>;

export const adminSiteSettingsQueryRoot = adminQueryRoot("site-settings");

/** The General screen's data: overrides, revision, referenced images. */
export const adminSiteSettingsQueryOptions = () =>
  queryOptions({
    queryFn: async (): Promise<SiteSettingsAdmin> => {
      const response = await fetcher({
        plugin: manifest.id,
        method: "get",
        module: "admin/site",
        path: "/general",
      });

      return await readAdminJson(response, "the general settings");
    },
    queryKey: adminSiteSettingsQueryRoot,
    retry: false,
    /** {@link RECORD_STALE_TIME} - it changes when an administrator saves it. */
    staleTime: RECORD_STALE_TIME,
  });

/** Root of every image picker search; an upload refreshes them all. */
export const adminSiteSettingsImagesQueryRoot = [
  ...adminSiteSettingsQueryRoot,
  "images",
] as const;

/** Public images of the file library, for the image picker. */
export const adminSiteSettingsImagesQueryOptions = (search: string) =>
  queryOptions({
    placeholderData: keepPreviousData,
    queryFn: async ({ signal }): Promise<SiteSettingsAdminImage[]> => {
      const response = await fetcher({
        plugin: manifest.id,
        args: { query: { search: search.trim() || undefined } },
        method: "get",
        module: "admin/site",
        options: { signal },
        path: "/general/images",
      });

      return (await readAdminJson(response, "the image library")).items;
    },
    queryKey: [...adminSiteSettingsImagesQueryRoot, search.trim()],
    // The picker unmounts with its dialog, often before an upload's refresh is in.
    refetchOnMount: true,
    retry: false,
    staleTime: RECORD_STALE_TIME,
  });

/** Publishes the whole form in one save. */
export const saveAdminSiteSettings = async (
  body: SiteSettingsUpdate,
): Promise<AdminMutationResult<{ changed: boolean; revision: number }>> =>
  await runAdminJsonAction(
    async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { body },
        method: "put",
        module: "admin/site",
        path: "/general",
      }),
  );

/** Uploads one branding image to the file library; it is not published yet. */
export const uploadAdminSiteImage = async (
  file: File,
): Promise<AdminMutationResult<SiteSettingsAdminImage>> => {
  const formData = new FormData();
  formData.append("file", file);

  return await runAdminJsonAction(
    async () =>
      await fetcherClient({
        plugin: manifest.id,
        formData,
        method: "post",
        module: "admin/site",
        path: "/general/images",
      }),
  );
};

/** Uploads the two generated app icon PNGs together. */
export const uploadAdminSiteAppIcon = async (icons: {
  icon192: Blob;
  icon512: Blob;
}): Promise<
  AdminMutationResult<{
    icon192: SiteSettingsAdminImage;
    icon512: SiteSettingsAdminImage;
  }>
> => {
  const formData = new FormData();
  formData.append("icon192", icons.icon192, "app-icon-192.png");
  formData.append("icon512", icons.icon512, "app-icon-512.png");

  return await runAdminJsonAction(
    async () =>
      await fetcherClient({
        plugin: manifest.id,
        formData,
        method: "post",
        module: "admin/site",
        path: "/general/app-icon",
      }),
  );
};
