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

/**
 * AdminCP → System → Cookies & privacy was saved with a change: integrations
 * were enabled or disabled, or the wording, policy link or choice lifetime
 * changed. Fires after the write has committed and the caches were expired.
 * `policyChanged` is `true` when the policy version moved, so visitors are
 * asked again about the purposes that changed.
 */
export const siteCookiesUpdatedEvent = defineEvent({
  pluginId,
  name: "site.cookies.updated",
  payload: z.object({
    /** The revision the save stored. */
    revision: z.number().int(),
    /** The policy version after the save. */
    policyVersion: z.string(),
    policyChanged: z.boolean(),
    enabledIntegrations: z.array(z.string()),
    updatedById: z.number().int().nullable(),
  }),
});

/**
 * A visitor saved, changed or withdrew their cookie choice. Pseudonymous on
 * purpose: no member, receipt, IP address or URL - only what was chosen.
 * Fires after the record has been stored.
 */
export const siteCookieConsentRecordedEvent = defineEvent({
  pluginId,
  name: "site.cookies.consent_recorded",
  payload: z.object({
    action: z.enum(["accept_all", "reject_optional", "save", "withdraw"]),
    source: z.enum(["banner", "settings"]),
    /** Purposes the visitor allowed. */
    granted: z.array(z.enum(["preferences", "analytics", "marketing"])),
    policyVersion: z.string(),
  }),
});

/**
 * A visitor asked to forget their cookie choice on this browser: its records
 * were deleted and the decision cookie cleared. Pseudonymous.
 */
export const siteCookieConsentForgottenEvent = defineEvent({
  pluginId,
  name: "site.cookies.consent_forgotten",
  payload: z.object({
    /** How many stored records were deleted. */
    records: z.number().int(),
  }),
});

/** Every `site.*` event core defines. */
export const siteEventDefinitions = [
  siteStatusUpdatedEvent,
  siteSettingsUpdatedEvent,
  siteNavigationUpdatedEvent,
  siteCookiesUpdatedEvent,
  siteCookieConsentRecordedEvent,
  siteCookieConsentForgottenEvent,
];
