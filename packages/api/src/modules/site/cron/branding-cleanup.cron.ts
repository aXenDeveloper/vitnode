import { and, eq, lte, notExists, or, sql } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import { core_files } from "@/database/files";
import { core_site_settings } from "@/database/site";
import { buildCron } from "@/lib/cron";
import { describeError } from "@/lib/error-details";
import {
  SITE_APP_ICON_SOURCE,
  SITE_SETTINGS_FOLDER,
} from "@/lib/site-settings";

/**
 * How long a generated app icon outlives its last use. Pages cached or
 * prerendered before a replacement may still point at it, and an icon an
 * administrator generated but never saved is kept as long, in case the save
 * is still on its way.
 */
export const SITE_APP_ICON_RETENTION_DAYS = 30;

const BATCH = 50;

/**
 * Removes generated PWA icons nothing references any more: replaced by a
 * newer icon, reset to the config default, or generated and never saved.
 * Uploaded branding images are library files and stay. A live reference
 * always survives - `core_site_settings` holds them with `ON DELETE RESTRICT`.
 */
export const siteBrandingCleanupCron = buildCron({
  name: "site-branding-cleanup",
  description:
    "Delete generated app icons the General settings no longer use, after a retention period",
  schedule: "41 3 * * *",
  handler: async c => {
    const db = c.get("db");
    const cutoff = new Date(
      Date.now() - SITE_APP_ICON_RETENTION_DAYS * 24 * 60 * 60 * 1000,
    );
    const stale = await db
      .select({ id: core_files.id })
      .from(core_files)
      .where(
        and(
          eq(core_files.folder, SITE_SETTINGS_FOLDER),
          sql`${core_files.metadata}->>'source' = ${SITE_APP_ICON_SOURCE}`,
          lte(core_files.createdAt, cutoff),
          notExists(
            db
              .select({ one: sql`1` })
              .from(core_site_settings)
              .where(
                or(
                  eq(core_site_settings.appIcon192FileId, core_files.id),
                  eq(core_site_settings.appIcon512FileId, core_files.id),
                ),
              ),
          ),
        ),
      )
      .limit(BATCH);

    const storage = c.get("storage");
    await Promise.all(
      stale.map(async ({ id }) =>
        storage.deleteFile(id).catch(async (error: unknown) => {
          // A save started using it since (409), or it is already gone (404).
          if (
            error instanceof HTTPException &&
            (error.status === 409 || error.status === 404)
          ) {
            return;
          }
          await c
            .get("log")
            .error(
              `[site-branding-cleanup] could not delete app icon #${id}: ${describeError(error)}`,
            );
        }),
      ),
    );
  },
});
