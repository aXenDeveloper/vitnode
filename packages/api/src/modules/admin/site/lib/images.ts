import type { Context } from "hono";

import type { SiteSettingsFileRow } from "@/lib/site-settings.server";

import { siteImageDimensions } from "@/lib/site-settings.server";
import { storageUrlOf } from "@/lib/storage-url";

import type { SiteSettingsAdminImage } from "../general.schema";

/** One `core_files` row as the General screen shows it. */
export const adminImageOf = (
  c: Context,
  file: SiteSettingsFileRow,
): SiteSettingsAdminImage => {
  const dimensions = siteImageDimensions(file.metadata);

  return {
    height: dimensions?.height ?? null,
    id: file.id,
    mimeType: file.mimeType,
    name: file.name,
    size: file.size,
    url: file.visibility === "public" ? storageUrlOf(c, file.key) : null,
    width: dimensions?.width ?? null,
  };
};
