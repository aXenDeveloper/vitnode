import type { VitNodeApiConfig } from "@/vitnode.config";

import type {
  CookieConsentServerIntegration,
  ResolvedCookieConsentConfig,
} from "./cookie-consent.server";

import { rememberedConveniencesIntegration } from "./cookie-consent-core";
import {
  assertCookieConsentDescriptor,
  assertUniqueCookieConsentIntegrations,
} from "./cookie-consent-policy";

/** Default days a consent record is kept after its choice expired. */
export const DEFAULT_COOKIE_CONSENT_RECORD_RETENTION_DAYS = 365;

/**
 * Every registered integration - core's, the app's `privacy.integrations`,
 * then each plugin's `privacyIntegrations` - with the record retention.
 *
 * @throws `CookieConsentDefinitionError` at startup when a descriptor is
 * invalid or two integrations share an id, and `Error` for an invalid `recordRetentionDays`.
 */
export const resolveCookieConsentConfig = (
  privacy: VitNodeApiConfig["privacy"],
  plugins: readonly {
    privacyIntegrations?: CookieConsentServerIntegration[];
  }[],
): ResolvedCookieConsentConfig => {
  const integrations: CookieConsentServerIntegration[] = [
    { descriptor: rememberedConveniencesIntegration },
    ...(privacy?.integrations ?? []),
    ...plugins.flatMap(plugin => plugin.privacyIntegrations ?? []),
  ];
  for (const integration of integrations) {
    assertCookieConsentDescriptor(integration.descriptor);
  }
  assertUniqueCookieConsentIntegrations(
    integrations.map(integration => integration.descriptor),
  );

  const recordRetentionDays =
    privacy?.recordRetentionDays ??
    DEFAULT_COOKIE_CONSENT_RECORD_RETENTION_DAYS;
  if (
    !Number.isInteger(recordRetentionDays) ||
    recordRetentionDays < 0 ||
    recordRetentionDays > 3650
  ) {
    throw new Error(
      `privacy.recordRetentionDays must be a whole number of days from 0 to 3650, got ${String(recordRetentionDays)}.`,
    );
  }

  return { integrations, recordRetentionDays };
};
