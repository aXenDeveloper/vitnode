import { z } from "zod";

import { zodStoredSiteSettingsOverrides } from "@/lib/site-settings";

/** One image the General screen can show or publish. */
export const zodSiteSettingsAdminImage = z.object({
  id: z.number().int(),
  name: z.string(),
  mimeType: z.string().nullable(),
  width: z.number().int().nullable(),
  height: z.number().int().nullable(),
  size: z.number().int(),
  /** The public URL, or `null` when it has none (private, no adapter). */
  url: z.string().nullable(),
});

export type SiteSettingsAdminImage = z.output<typeof zodSiteSettingsAdminImage>;

/** What `GET /api/@vitnode/core/admin/site/general` answers. */
export const zodSiteSettingsAdmin = z.object({
  /** Send it back with the save; `0` before the first save. */
  revision: z.number().int(),
  updatedAt: z.string().nullable(),
  updatedBy: z
    .object({ id: z.number(), name: z.string(), nameCode: z.string() })
    .nullable(),
  /** The saved overrides; an absent key inherits, `null` is a clear. */
  overrides: zodStoredSiteSettingsOverrides,
  /** Every image the overrides reference, by file id. */
  images: z.array(zodSiteSettingsAdminImage),
  /**
   * The API's own code defaults (`metadata` in the API config), which emails
   * and the generated social card use for what is not overridden.
   */
  apiDefaults: z.object({
    title: z.string(),
    shortTitle: z.string().nullable(),
    description: z.string().nullable(),
  }),
});

export type SiteSettingsAdmin = z.output<typeof zodSiteSettingsAdmin>;

export const zodSiteSettingsSaved = z.object({
  /** The revision now stored: send it with the next save. */
  revision: z.number().int(),
  /** `false` when the submission matched what was stored: nothing written. */
  changed: z.boolean(),
});

export const zodSiteSettingsError = z.object({
  code: z.enum(["STALE_REVISION", "INVALID_IMAGE", "INVALID_UPLOAD"]),
  /** For `STALE_REVISION`, the revision now stored. */
  revision: z.number().int().optional(),
  /** For `INVALID_IMAGE`, the setting whose image is not eligible. */
  field: z.string().optional(),
  message: z.string().optional(),
});

export const zodSiteAppIconUpload = z.object({
  icon192: zodSiteSettingsAdminImage,
  icon512: zodSiteSettingsAdminImage,
});
