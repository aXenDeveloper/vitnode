import { z } from "zod";

import { zodStoredSiteNavigationDocument } from "@/lib/site-navigation";

/** What `GET /api/@vitnode/core/admin/site/navigation` answers. */
export const zodSiteNavigationAdmin = z.object({
  /** Send it back with the save; `0` before the first save. */
  revision: z.number().int(),
  updatedAt: z.string().nullable(),
  updatedBy: z
    .object({ id: z.number(), name: z.string(), nameCode: z.string() })
    .nullable(),
  /**
   * The published menus, or `null` while the configured menus apply. The
   * configured menus themselves live in the web app's config (React icons,
   * message keys), which the AdminCP reads directly.
   */
  document: zodStoredSiteNavigationDocument.nullable(),
});

export type SiteNavigationAdmin = z.output<typeof zodSiteNavigationAdmin>;

export const zodSiteNavigationSaved = z.object({
  /** The revision now stored: send it with the next save. */
  revision: z.number().int(),
  /** `false` when the submission matched what was stored: nothing written. */
  changed: z.boolean(),
});

export const zodSiteNavigationError = z.object({
  code: z.enum(["STALE_REVISION", "INVALID_NAVIGATION"]),
  /** For `STALE_REVISION`, the revision now stored. */
  revision: z.number().int().optional(),
  /** For `INVALID_NAVIGATION`, every problem, located by path. */
  issues: z
    .array(
      z.object({
        code: z.string(),
        path: z.array(z.union([z.string(), z.number()])),
        languageCode: z.string().optional(),
        count: z.number().optional(),
        max: z.number().optional(),
      }),
    )
    .optional(),
});

export type SiteNavigationErrorBody = z.output<typeof zodSiteNavigationError>;
