import { z } from "zod";

import {
  zodCookieConsentIntegrationDescriptor,
  zodOptionalCookieConsentPurpose,
} from "@/lib/cookie-consent";

const zodText = z.array(
  z.object({ languageCode: z.string(), value: z.string() }),
);

/** The stored settings as the AdminCP form edits them. */
export const zodCookieConsentSettingsAdmin = z.object({
  enabledIntegrations: z.array(z.string()),
  lifetimeDays: z.number().int(),
  policyUrl: z.string().nullable(),
  copy: z.object({
    title: zodText.optional(),
    body: zodText.optional(),
    purposes: z
      .object({
        preferences: zodText.optional(),
        analytics: zodText.optional(),
        marketing: zodText.optional(),
      })
      .optional(),
    integrations: z.record(z.string(), zodText).optional(),
  }),
});

/** What `GET /api/@vitnode/core/admin/site/cookies` answers. */
export const zodCookieConsentAdmin = z.object({
  /** Send it back with the save; `0` before the first save. */
  revision: z.number().int(),
  updatedAt: z.string().nullable(),
  updatedBy: z
    .object({ id: z.number(), name: z.string(), nameCode: z.string() })
    .nullable(),
  settings: zodCookieConsentSettingsAdmin,
  /** The policy version visitors answer against now. */
  policyVersion: z.string(),
  /** Purposes in use by enabled, configured integrations. */
  activePurposes: z.array(zodOptionalCookieConsentPurpose),
  /** Every integration registered in code, enabled or not. */
  integrations: z.array(
    zodCookieConsentIntegrationDescriptor.extend({
      enabled: z.boolean(),
      /** `false` when it lacks its keys or endpoints: it never runs. */
      configured: z.boolean(),
      /** Whether it receives server-side events. */
      hasServerHandler: z.boolean(),
    }),
  ),
});

export type CookieConsentAdmin = z.output<typeof zodCookieConsentAdmin>;

export const zodCookieConsentSaved = z.object({
  /** The revision now stored: send it with the next save. */
  revision: z.number().int(),
  /** `false` when the submission matched what was stored: nothing written. */
  changed: z.boolean(),
  policyVersion: z.string(),
});

export const zodCookieConsentAdminError = z.object({
  code: z.enum(["STALE_REVISION", "UNKNOWN_INTEGRATION"]),
  /** For `STALE_REVISION`, the revision now stored. */
  revision: z.number().int().optional(),
  /** For `UNKNOWN_INTEGRATION`, the ids no code registers. */
  ids: z.array(z.string()).optional(),
});
