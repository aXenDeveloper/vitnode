import type {
  CookieConsentIntegrationDescriptor,
  CookieConsentStorageItem,
} from "./cookie-consent";

import {
  OPTIONAL_COOKIE_CONSENT_PURPOSES,
  type OptionalCookieConsentPurpose,
} from "./cookie-consent-state";

/**
 * Policy rules the always-loaded browser store does not need: page-view path
 * masking, purpose fingerprints and descriptor validation. Browser-safe and
 * schema-free; re-exported by `@vitnode/api/lib/cookie-consent`.
 */

/** Segments that look like secrets (long random strings) in a path. */
const TOKEN_SEGMENT = /^(?=.*\d)[\w-]{24,}$|^[\da-f]{32,}$/i;

/** Paths whose views are never reported: AdminCP and credential flows. */
const UNTRACKED_PATH =
  /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?(?:admin|api|login|register|two-factor-setup|settings\/security)(?:\/|$)/i;

/**
 * The pathname a page view may report, or `null` when the page must not be
 * reported at all (AdminCP, API, sign-in, password reset and other credential
 * flows). Drops the query string and fragment and masks token-like segments
 * as `:token`. Pure.
 */
export const pageViewPathOf = (href: string): null | string => {
  const pathname = (href.split(/[?#]/, 1)[0] ?? "/").replace(/\/{2,}/g, "/");
  const path = pathname.startsWith("/") ? pathname : `/${pathname}`;
  if (UNTRACKED_PATH.test(path)) return null;

  return path
    .split("/")
    .map(segment => (TOKEN_SEGMENT.test(segment) ? ":token" : segment))
    .join("/")
    .slice(0, 512);
};

/** FNV-1a over a string, as 8 hex digits. Not a security primitive. */
const fnv1a = (value: string, seed: number): string => {
  let hash = seed >>> 0;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }

  return hash.toString(16).padStart(8, "0");
};

/** A short, stable digest of `value` (16 hex digits). Pure. */
export const cookieConsentDigest = (value: string): string =>
  fnv1a(value, 0x811c9dc5) + fnv1a(value, 0x01000193);

/**
 * The fingerprint of one purpose: which enabled integrations use it, at which
 * revision, with which provider. Changes only on a material change, never on
 * wording. `""` when no enabled integration uses it (the purpose is
 * inactive). Pure.
 */
export const cookieConsentPurposeFingerprint = (
  purpose: OptionalCookieConsentPurpose,
  enabled: readonly Pick<
    CookieConsentIntegrationDescriptor,
    "id" | "provider" | "purposes" | "revision"
  >[],
): string => {
  const parts = enabled
    .filter(integration => integration.purposes.includes(purpose))
    .map(
      integration =>
        `${integration.id}@${String(integration.revision)}:${integration.provider.name}:${[...integration.purposes].sort().join("+")}`,
    )
    .sort();

  return parts.length === 0
    ? ""
    : cookieConsentDigest(`${purpose}|${parts.join("|")}`);
};

/** One fingerprint per active purpose, in purpose order. Pure. */
export const cookieConsentPurposeFingerprints = (
  enabled: readonly Pick<
    CookieConsentIntegrationDescriptor,
    "id" | "provider" | "purposes" | "revision"
  >[],
): Partial<Record<OptionalCookieConsentPurpose, string>> => {
  const result: Partial<Record<OptionalCookieConsentPurpose, string>> = {};
  for (const purpose of OPTIONAL_COOKIE_CONSENT_PURPOSES) {
    const fingerprint = cookieConsentPurposeFingerprint(purpose, enabled);
    if (fingerprint) result[purpose] = fingerprint;
  }

  return result;
};

/** The policy version: one digest of every active purpose's fingerprint. */
export const cookieConsentPolicyVersion = (
  fingerprints: Partial<Record<OptionalCookieConsentPurpose, string>>,
): string => {
  const entries = OPTIONAL_COOKIE_CONSENT_PURPOSES.flatMap(purpose =>
    fingerprints[purpose] ? [`${purpose}=${fingerprints[purpose]}`] : [],
  );

  return entries.length === 0 ? "none" : cookieConsentDigest(entries.join("&"));
};

/** The integration id: lowercase letters, digits and dashes. */
export const COOKIE_CONSENT_INTEGRATION_ID_PATTERN = /^[a-z][\da-z-]{1,47}$/;

/** An event name, e.g. `page.viewed` or `checkout.started`. */
export const COOKIE_CONSENT_EVENT_NAME_PATTERN =
  /^[a-z][\da-z_]*(?:\.[a-z][\da-z_]*)+$/;

/** Where a storage item lives. */
export const COOKIE_CONSENT_STORAGE_KINDS = [
  "cookie",
  "localStorage",
  "sessionStorage",
  "indexedDB",
  "pixel",
  "other",
] as const;

export type CookieConsentStorageKind =
  (typeof COOKIE_CONSENT_STORAGE_KINDS)[number];

/** A descriptor that breaks the rules - a bug in the code registering it. */
export class CookieConsentDefinitionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CookieConsentDefinitionError";
  }
}

const DESCRIPTOR_LIMITS = { events: 50, storage: 50, text: 400, name: 120 };

/** Every problem with a descriptor, as `path: message`; empty when valid. Pure. */
export const cookieConsentDescriptorIssues = (
  descriptor: CookieConsentIntegrationDescriptor,
): string[] => {
  const issues: string[] = [];
  const text = (path: string, value: unknown, max: number, required = true) => {
    if (value === undefined && !required) return;
    if (
      typeof value !== "string" ||
      (required && value.trim() === "") ||
      value.length > max
    ) {
      issues.push(
        `${path}: expected text of at most ${String(max)} characters`,
      );
    }
  };
  if (!COOKIE_CONSENT_INTEGRATION_ID_PATTERN.test(descriptor.id)) {
    issues.push(
      "id: use lowercase letters, digits and dashes, starting with a letter",
    );
  }
  text("service", descriptor.service, DESCRIPTOR_LIMITS.name);
  text("description", descriptor.description, DESCRIPTOR_LIMITS.text);
  text("provider.name", descriptor.provider?.name, DESCRIPTOR_LIMITS.name);
  text("provider.location", descriptor.provider?.location, 80, false);
  const policy = descriptor.provider?.privacyPolicyUrl;
  if (policy !== undefined && !/^https?:\/\/\S+$/i.test(policy)) {
    issues.push("provider.privacyPolicyUrl: expected an http(s) URL");
  }
  if (!Number.isInteger(descriptor.revision) || descriptor.revision < 1) {
    issues.push("revision: expected a whole number from 1");
  }
  const purposes: readonly unknown[] = Array.isArray(descriptor.purposes)
    ? descriptor.purposes
    : [];
  if (
    purposes.length === 0 ||
    purposes.some(
      purpose =>
        !(OPTIONAL_COOKIE_CONSENT_PURPOSES as readonly unknown[]).includes(
          purpose,
        ),
    ) ||
    new Set(purposes).size !== purposes.length
  ) {
    issues.push("purposes: expected one or more distinct optional purposes");
  }
  const events: readonly unknown[] = Array.isArray(descriptor.events)
    ? descriptor.events
    : [null];
  if (
    events.length > DESCRIPTOR_LIMITS.events ||
    events.some(
      name =>
        typeof name !== "string" ||
        !COOKIE_CONSENT_EVENT_NAME_PATTERN.test(name),
    )
  ) {
    issues.push(
      "events: expected dotted lowercase names like checkout.started",
    );
  }
  const storage: readonly CookieConsentStorageItem[] = Array.isArray(
    descriptor.storage,
  )
    ? descriptor.storage
    : [];
  if (storage.length > DESCRIPTOR_LIMITS.storage)
    issues.push("storage: too many items");
  storage.forEach((item, index) => {
    text(`storage.${String(index)}.name`, item.name, 128);
    if (
      !(COOKIE_CONSENT_STORAGE_KINDS as readonly string[]).includes(item.kind)
    ) {
      issues.push(`storage.${String(index)}.kind: unknown kind`);
    }
    if (item.party !== "first" && item.party !== "third") {
      issues.push(`storage.${String(index)}.party: expected first or third`);
    }
  });
  if (!["complete", "none", "partial"].includes(descriptor.cleanup?.storage)) {
    issues.push("cleanup.storage: expected complete, partial or none");
  }

  return issues;
};

/**
 * Throws when a descriptor breaks the rules. The API runs it for every
 * registered integration when it starts.
 *
 * @throws {CookieConsentDefinitionError} for an invalid id, an unknown or
 * duplicated purpose, a malformed event name or storage entry.
 */
export const assertCookieConsentDescriptor = (
  descriptor: CookieConsentIntegrationDescriptor,
): void => {
  const issues = cookieConsentDescriptorIssues(descriptor);
  if (issues.length > 0) {
    throw new CookieConsentDefinitionError(
      `Cookie consent integration "${descriptor.id}" is invalid: ${issues.join("; ")}`,
    );
  }
};

/**
 * Refuses two integrations with one id. Call it with every registered
 * descriptor, from the app and its plugins together.
 *
 * @throws {CookieConsentDefinitionError} on a duplicate id.
 */
export const assertUniqueCookieConsentIntegrations = (
  descriptors: readonly Pick<CookieConsentIntegrationDescriptor, "id">[],
): void => {
  const seen = new Set<string>();
  for (const { id } of descriptors) {
    if (seen.has(id)) {
      throw new CookieConsentDefinitionError(
        `Cookie consent integration "${id}" is registered twice.`,
      );
    }
    seen.add(id);
  }
};
