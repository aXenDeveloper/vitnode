import { z } from "zod";

import { manifest } from "@/manifest";

import { defineEvent } from "../lib/event-definition";

const pluginId = manifest.id;

/**
 * The site status was saved in the AdminCP: switched off or on, or its
 * message or opening time changed. Fires after the write has committed.
 */
export const siteStatusUpdatedEvent = defineEvent({
  pluginId,
  name: "site.status.updated",
  payload: z.object({
    offline: z.boolean(),
    /** Whether this save flipped `offline`. */
    switched: z.boolean(),
    opensAt: z.string().nullable(),
    changedById: z.number().int().nullable(),
  }),
});

/**
 * AdminCP → System → General was saved with a change: the site name,
 * branding, social sharing defaults or app colors. Fires after the write has
 * committed and the caches were expired. A save that changed nothing does
 * not fire it. Read the new values with `GET /api/@vitnode/core/site/settings`.
 */
export const siteSettingsUpdatedEvent = defineEvent({
  pluginId,
  name: "site.settings.updated",
  payload: z.object({
    /** The revision the save stored. */
    revision: z.number().int(),
    updatedById: z.number().int().nullable(),
  }),
});

/**
 * AdminCP → System → Navigation was saved with a change: new menus were
 * published, or "Restore menu from config" brought the configured menus back
 * (`mode: "inherit"`). Fires after the write has committed and the caches
 * were expired. A save that changed nothing does not fire it. Read the
 * published menus with `GET /api/@vitnode/core/site/navigation`.
 */
export const siteNavigationUpdatedEvent = defineEvent({
  pluginId,
  name: "site.navigation.updated",
  payload: z.object({
    /** The revision the save stored. */
    revision: z.number().int(),
    /** `override` when menus were published, `inherit` after a reset. */
    mode: z.enum(["inherit", "override"]),
    updatedById: z.number().int().nullable(),
  }),
});

/** Every `site.*` event core defines. */
export const siteEventDefinitions = [
  siteStatusUpdatedEvent,
  siteSettingsUpdatedEvent,
  siteNavigationUpdatedEvent,
];
